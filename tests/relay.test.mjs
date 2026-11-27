// Run: node tests/relay.test.mjs — the family link API (starts the real server on a free port)
import assert from 'node:assert/strict';
import { createApp } from '../server/server.mjs';

let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; } catch (e) { console.error('FAIL', name, '\n ', e.message); process.exitCode = 1; }
}

const app = createApp({ limits: { perIp: 1000, unknownPerIp: 5 } });
await new Promise((r) => app.server.listen(0, r));
const base = `http://127.0.0.1:${app.server.address().port}`;
const call = async (path, method = 'GET', body) => {
  const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null), res };
};
const CODE = '123456';
const VOICE = Buffer.from('fake-opus-audio-bytes').toString('base64');

await test('health check answers without a key', async () => {
  const r = await call('/api/health');
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
});

await test('the app and the family page are served; server code is not', async () => {
  for (const p of ['/', '/family.html', '/src/app.js']) assert.equal((await fetch(base + p)).status, 200, p);
  assert.equal((await fetch(base + '/server/server.mjs')).status, 404);
  assert.equal((await fetch(base + '/package.json')).status, 404);
  assert.equal((await fetch(base + '/')).headers.get('x-content-type-options'), 'nosniff');
});

await test('a bad code is refused', async () => {
  assert.equal((await call('/api/state?code=12')).status, 400);
  assert.equal((await call('/api/sync?code=abcdef', 'POST', {})).status, 400);
});

await test('family cannot use a code the phone has not created', async () => {
  assert.equal((await call('/api/state?code=999999')).status, 404);
  assert.equal((await call('/api/reminders?code=999999', 'POST', { text: 'x', time: '10:00' })).status, 404);
  assert.equal(app.homes.has('999999'), false); // nothing was created by guessing
});

await test('the phone creates its home by syncing', async () => {
  const r = await call(`/api/sync?code=${CODE}`, 'POST', { digest: { name: 'Meena', notes: { count: 2, titles: [] } } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { reminders: [], messages: [] });
});

await test('family reminder reaches the phone exactly once', async () => {
  assert.equal((await call(`/api/reminders?code=${CODE}`, 'POST', { text: 'Take your sugar tablet', time: '21:00', daily: true, by: 'Priya' })).status, 201);
  const first = await call(`/api/sync?code=${CODE}`, 'POST', {});
  assert.equal(first.body.reminders.length, 1);
  assert.equal(first.body.reminders[0].text, 'Take your sugar tablet');
  assert.equal(first.body.reminders[0].by, 'Priya');
  assert.equal(first.body.reminders[0].voiceId, null);
  const second = await call(`/api/sync?code=${CODE}`, 'POST', {});
  assert.equal(second.body.reminders.length, 0);
});

await test('family page sees the digest and the delivery status', async () => {
  const r = await call(`/api/state?code=${CODE}`);
  assert.equal(r.body.digest.name, 'Meena');
  assert.equal(r.body.reminders[0].delivered, true);
});

await test('a reminder in the family member\'s own voice: the phone can fetch the audio', async () => {
  assert.equal((await call(`/api/reminders?code=${CODE}`, 'POST', { text: 'Drink water', time: '16:00', by: 'Priya', audio: VOICE, mime: 'audio/webm;codecs=opus' })).status, 201);
  const sync = await call(`/api/sync?code=${CODE}`, 'POST', {});
  const id = sync.body.reminders[0].voiceId;
  assert.ok(id);
  const audio = await fetch(`${base}/api/voice?code=${CODE}&id=${id}`);
  assert.equal(audio.status, 200);
  assert.equal(audio.headers.get('content-type'), 'audio/webm');
  assert.equal(Buffer.from(await audio.arrayBuffer()).toString(), 'fake-opus-audio-bytes');
  assert.equal((await fetch(`${base}/api/voice?code=654321&id=${id}`)).status, 404); // another home can't read it
});

await test('voice message is delivered once and family sees it reached the phone', async () => {
  assert.equal((await call(`/api/messages?code=${CODE}`, 'POST', { by: 'Arjun', audio: VOICE, mime: 'audio/ogg' })).status, 201);
  const sync = await call(`/api/sync?code=${CODE}`, 'POST', {});
  assert.equal(sync.body.messages.length, 1);
  assert.equal(sync.body.messages[0].by, 'Arjun');
  assert.equal((await call(`/api/sync?code=${CODE}`, 'POST', {})).body.messages.length, 0);
  const st = await call(`/api/state?code=${CODE}`);
  assert.equal(st.body.messages.at(-1).delivered, true);
});

await test('bad audio is refused', async () => {
  assert.equal((await call(`/api/messages?code=${CODE}`, 'POST', { audio: VOICE, mime: 'text/html' })).status, 400);
  assert.equal((await call(`/api/messages?code=${CODE}`, 'POST', { audio: '<script>', mime: 'audio/webm' })).status, 400);
  assert.equal((await call(`/api/messages?code=${CODE}`, 'POST', { audio: 'A'.repeat(1000000), mime: 'audio/webm' })).status, 400);
});

await test('bad reminders are rejected and text is sanitised', async () => {
  assert.equal((await call(`/api/reminders?code=${CODE}`, 'POST', { text: '', time: '21:00' })).status, 400);
  assert.equal((await call(`/api/reminders?code=${CODE}`, 'POST', { text: 'x', time: '25:99' })).status, 400);
  await call(`/api/reminders?code=${CODE}`, 'POST', { text: '<script>alert(1)</script>', time: '10:00' });
  const sync = await call(`/api/sync?code=${CODE}`, 'POST', {});
  assert.ok(!sync.body.reminders[0].text.includes('<'));
});

await test('lost alert is stored for family', async () => {
  assert.equal((await call(`/api/alert?code=${CODE}`, 'POST', { kind: 'lost', address: '14 Lake View Road', lat: 12.97, lon: 77.59 })).status, 201);
  const r = await call(`/api/state?code=${CODE}`);
  assert.equal(r.body.alerts.at(-1).address, '14 Lake View Road');
  assert.equal(r.body.alerts.at(-1).lat, 12.97);
});

await test('oversized bodies are refused', async () => {
  const res = await fetch(`${base}/api/sync?code=${CODE}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ digest: { x: 'a'.repeat(1200000) } }) }).catch(() => ({ status: 413 }));
  assert.ok([400, 413].includes(res.status));
});

await test('guessing codes gets rate-limited', async () => {
  let last = 0;
  for (let i = 0; i < 8; i++) last = (await call(`/api/state?code=${String(200000 + i)}`)).status;
  assert.equal(last, 429);
});

app.server.close();
console.log(`${passed} relay tests passed`);
