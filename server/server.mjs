// Echo Yaad server: serves the app and a small "family link" relay. No dependencies, no keys.
//
//   GET  /api/health                     -> { ok: true }
//   POST /api/sync?code=123456           patient app: { digest } -> new reminders and voice messages from family
//   GET  /api/state?code=123456          family page: digest, reminders, messages, alerts
//   POST /api/reminders?code=123456      family: { text, time:"HH:MM", daily, by, audio?, mime? }
//   POST /api/messages?code=123456       family: { by, audio (base64), mime }  a short voice message
//   GET  /api/voice?code=123456&id=...   the audio of a reminder or message
//   POST /api/alert?code=123456          patient app: { kind:"lost", address, lat, lon }
//   GET  /api/asr                        which speech model is loaded (Parakeet + Silero, see asr.mjs)
//   POST /api/asr?sid=...&end=1          16 kHz Int16 PCM chunk -> { segments:[{text}], speaking }
//
// The 6-digit code is shown on the patient's phone. Only the phone can create a home (by syncing);
// the family side gets 404 for unknown codes, guessing is rate-limited, and the digest holds counts,
// topics and statuses, never transcripts. It is a pairing code for a prototype, not a login.
import http from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { totalmem } from 'node:os';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAsr } from './asr.mjs';
import { ensureModels } from './models.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
const STATIC = new Set(['index.html', 'family.html']);
const MAX_BODY = 1024 * 1024; // a 30-second voice message is well under this
const MAX_VOICE = 700 * 1024;
const MAX_HOMES = 5000;
const VOICES_PER_HOME = 20;
const AUDIO_MIME = /^audio\/(webm|ogg|mp4|mpeg|wav|x-m4a|aac)(;\s*codecs=[\w.,-]+)?$/;

/** Memory available to this process: the container's cgroup limit if any, else total RAM. */
function memoryLimitMb() {
  let limit = totalmem();
  for (const f of ['/sys/fs/cgroup/memory.max', '/sys/fs/cgroup/memory/memory.limit_in_bytes']) {
    try {
      const v = readFileSync(f, 'utf8').trim();
      if (/^\d+$/.test(v)) limit = Math.min(limit, Number(v));
    } catch { /* not in a container */ }
  }
  return Math.round(limit / 1048576);
}

export function createApp({ dataDir = process.env.DATA_DIR || '', limits = {}, speech = true, modelsDir = process.env.MODELS_DIR || join(root, 'models') } = {}) {
  let asr = speech ? createAsr({ modelsDir }) : { ready: false, reason: 'disabled' };

  /**
   * Called after the server is listening: if the speech models are missing, fetch them in the
   * background (ASR_MODEL=standard by default: small and fast; "best" is opt-in) and switch to them.
   * Never blocks startup; on any failure the app keeps using the browser's recogniser.
   */
  async function startSpeech({ log = console.log } = {}) {
    if (!speech || asr.ready || process.env.ASR_AUTO_DOWNLOAD === '0') return asr;
    const model = process.env.ASR_MODEL === 'best' ? 'best' : 'standard';
    // Never risk the app: in a small container, loading a model could get the server killed.
    const needMb = model === 'best' ? 2500 : 1000;
    const haveMb = memoryLimitMb();
    if (haveMb < needMb) {
      asr = { ready: false, reason: `only ${haveMb} MB of memory (needs ${needMb} MB); using the browser's recogniser` };
      log(`speech: ${asr.reason}`);
      return asr;
    }
    asr = { ready: false, reason: 'downloading the speech model in the background' };
    try {
      await ensureModels({ modelsDir, model, log: (m) => log(`speech: ${m}`) });
      asr = createAsr({ modelsDir, model });
      log(asr.ready ? `speech: using ${asr.model} + ${asr.vad}` : `speech: ${asr.reason}`);
    } catch (e) {
      asr = { ready: false, reason: `model download failed (${e.message}); using the browser's recogniser` };
      log(`speech: ${asr.reason}`);
    }
    return asr;
  }
  /** code -> { digest, reminders, messages, alerts, voices: { id: { mime, data, t } } } */
  const homes = new Map();
  const file = dataDir ? join(dataDir, 'echo-relay.json') : '';
  const LIMIT = { perIp: 300, unknownPerIp: 20, windowMs: 5 * 60000, ...limits };
  const hits = new Map(); // ip -> { n, bad, reset }
  let saving = Promise.resolve();

  async function load() {
    if (!file || !existsSync(file)) return;
    try {
      for (const [k, v] of Object.entries(JSON.parse(await readFile(file, 'utf8')))) homes.set(k, { messages: [], voices: {}, ...v });
    } catch { /* start empty */ }
  }
  function save() {
    if (!file) return;
    saving = saving.then(async () => {
      await mkdir(dataDir, { recursive: true });
      await writeFile(file, JSON.stringify(Object.fromEntries(homes)));
    }).catch(() => {});
  }
  const clean = (s, n = 200) => String(s || '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, n);
  const newId = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  function json(res, status, body) {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(JSON.stringify(body));
  }
  function readBody(req) {
    return new Promise((resolve, reject) => {
      let size = 0;
      const chunks = [];
      req.on('data', (c) => {
        size += c.length;
        if (size > MAX_BODY) { reject(new Error('too big')); req.destroy(); } else chunks.push(c);
      });
      req.on('end', () => {
        try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}); } catch (e) { reject(e); }
      });
      req.on('error', reject);
    });
  }
  function limited(ip, bad = false) {
    const now = Date.now();
    let h = hits.get(ip);
    if (!h || now > h.reset) { h = { n: 0, bad: 0, reset: now + LIMIT.windowMs }; hits.set(ip, h); }
    if (bad) h.bad++; else h.n++;
    if (hits.size > 10000) for (const [k, v] of hits) if (now > v.reset) hits.delete(k);
    return h.n > LIMIT.perIp || h.bad > LIMIT.unknownPerIp;
  }
  /** Store a base64 voice clip; returns its id, or an error string. */
  function addVoice(h, audio, mime) {
    if (!AUDIO_MIME.test(String(mime || ''))) return { error: 'audio must be webm, ogg, mp4, mpeg, wav or aac' };
    if (typeof audio !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(audio)) return { error: 'audio must be base64' };
    if (audio.length * 0.75 > MAX_VOICE) return { error: 'voice message too long (max about 30 seconds)' };
    const id = newId('v');
    h.voices[id] = { mime, data: audio, t: Date.now() };
    const ids = Object.keys(h.voices).sort((a, b) => h.voices[a].t - h.voices[b].t);
    ids.slice(0, Math.max(0, ids.length - VOICES_PER_HOME)).forEach((x) => { delete h.voices[x]; });
    return { id };
  }

  function readRaw(req, max) {
    return new Promise((resolve, reject) => {
      let size = 0;
      const chunks = [];
      req.on('data', (c) => {
        size += c.length;
        if (size > max) { reject(new Error('too big')); req.destroy(); } else chunks.push(c);
      });
      req.on('end', () => resolve(Buffer.concat(chunks)));
      req.on('error', reject);
    });
  }

  async function speechApi(req, res, url) {
    if (req.method === 'GET') return json(res, 200, asr.ready ? asr.info() : { ready: false, reason: asr.reason });
    if (!asr.ready) return json(res, 503, { error: 'speech model not loaded', reason: asr.reason });
    const sid = url.searchParams.get('sid') || '';
    if (!/^[A-Za-z0-9_-]{6,48}$/.test(sid)) return json(res, 400, { error: 'sid required' });
    let buf;
    try { buf = await readRaw(req, 4 * 1024 * 1024); } catch { return json(res, 413, { error: 'chunk too large' }); }
    const pcm = new Int16Array(buf.buffer, buf.byteOffset, Math.floor(buf.length / 2));
    try {
      const names = (url.searchParams.get('names') || '').split(',').slice(0, 60);
      return json(res, 200, await asr.feed(sid, Int16Array.from(pcm), url.searchParams.get('end') === '1', names));
    } catch (e) {
      return json(res, 500, { error: 'recognition failed' });
    }
  }

  async function api(req, res, url) {
    const path = url.pathname;
    if (path === '/api/health') return json(res, 200, { ok: true, service: 'echo-yaad', speech: asr.ready ? asr.model : 'browser' });
    if (path === '/api/asr') return speechApi(req, res, url); // the app's own microphone stream: not rate-limited per request
    const ip = req.socket.remoteAddress || '?';
    if (limited(ip)) return json(res, 429, { error: 'too many requests, try again in a few minutes' });
    const code = url.searchParams.get('code') || '';
    if (!/^\d{6}$/.test(code)) return json(res, 400, { error: 'code must be 6 digits' });
    let body = {};
    if (req.method === 'POST') {
      try { body = await readBody(req); } catch { return json(res, 400, { error: 'bad or too large request' }); }
    }

    // Only the patient's phone creates a home, by syncing.
    if (path === '/api/sync' && req.method === 'POST') {
      if (!homes.has(code)) {
        if (homes.size >= MAX_HOMES) return json(res, 503, { error: 'server is full' });
        homes.set(code, { digest: null, reminders: [], messages: [], alerts: [], voices: {} });
      }
      const h = homes.get(code);
      if (body.digest && typeof body.digest === 'object') h.digest = { ...body.digest, syncedAt: Date.now() };
      const fresh = h.reminders.filter((r) => !r.delivered);
      const msgs = h.messages.filter((m) => !m.delivered);
      fresh.forEach((r) => { r.delivered = true; });
      msgs.forEach((m) => { m.delivered = true; });
      save();
      return json(res, 200, {
        reminders: fresh.map(({ id, text, time, daily, by, voiceId }) => ({ id, text, time, daily, by, voiceId: voiceId || null })),
        messages: msgs.map(({ id, by, voiceId, t }) => ({ id, by, voiceId, t })),
      });
    }

    const h = homes.get(code);
    if (!h) {
      limited(ip, true);
      return json(res, 404, { error: 'code not found: open Echo Yaad on the phone first, then try again' });
    }

    if (path === '/api/state' && req.method === 'GET') {
      return json(res, 200, {
        digest: h.digest,
        reminders: h.reminders.slice(-30).map(({ voiceId, ...r }) => ({ ...r, withVoice: !!voiceId })),
        messages: h.messages.slice(-20).map(({ id, by, t, delivered }) => ({ id, by, t, delivered })),
        alerts: h.alerts.slice(-10),
      });
    }
    if (path === '/api/reminders' && req.method === 'POST') {
      const text = clean(body.text);
      const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(body.time || '') ? body.time : null;
      if (!text || !time) return json(res, 400, { error: 'text and time (HH:MM) are required' });
      if (h.reminders.filter((r) => !r.delivered).length >= 100) return json(res, 429, { error: 'too many pending reminders' });
      let voiceId = null;
      if (body.audio) {
        const v = addVoice(h, body.audio, body.mime);
        if (v.error) return json(res, 400, { error: v.error });
        voiceId = v.id;
      }
      const r = { id: newId('f'), text, time, daily: !!body.daily, by: clean(body.by, 40) || 'Family', t: Date.now(), delivered: false, voiceId };
      h.reminders.push(r);
      h.reminders = h.reminders.slice(-200);
      save();
      return json(res, 201, { ok: true, id: r.id });
    }
    if (path === '/api/messages' && req.method === 'POST') {
      const v = addVoice(h, body.audio, body.mime);
      if (v.error) return json(res, 400, { error: v.error });
      const m = { id: newId('m'), by: clean(body.by, 40) || 'Family', voiceId: v.id, t: Date.now(), delivered: false };
      h.messages.push(m);
      h.messages = h.messages.slice(-50);
      save();
      return json(res, 201, { ok: true, id: m.id });
    }
    if (path === '/api/voice' && req.method === 'GET') {
      const v = h.voices[url.searchParams.get('id') || ''];
      if (!v) return json(res, 404, { error: 'voice not found' });
      const buf = Buffer.from(v.data, 'base64');
      res.writeHead(200, { 'Content-Type': v.mime.split(';')[0], 'Content-Length': buf.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      return res.end(buf);
    }
    if (path === '/api/alert' && req.method === 'POST') {
      const a = { kind: clean(body.kind, 20) || 'help', address: clean(body.address), lat: Number(body.lat) || null, lon: Number(body.lon) || null, t: Date.now() };
      h.alerts.push(a);
      h.alerts = h.alerts.slice(-50);
      save();
      return json(res, 201, { ok: true });
    }
    return json(res, 404, { error: 'not found' });
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      if (url.pathname.startsWith('/api/')) return await api(req, res, url);
      let path = normalize(decodeURIComponent(url.pathname)).split('\\').join('/').replace(/^\/+/, '');
      if (path.startsWith('..')) { res.writeHead(403).end(); return; }
      if (!path) path = 'index.html';
      if (!STATIC.has(path) && !path.startsWith('src/')) { res.writeHead(404).end('Not found'); return; }
      const body = await readFile(join(root, path));
      res.writeHead(200, {
        'Content-Type': TYPES[extname(path)] || 'application/octet-stream',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Permissions-Policy': 'microphone=(self), geolocation=(self)',
      });
      res.end(body);
    } catch {
      res.writeHead(404).end('Not found');
    }
  });
  return { server, load, homes, startSpeech, get asr() { return asr; } };
}

if (process.argv[1] && process.argv[1].endsWith('server.mjs')) {
  const port = Number(process.argv[2] || process.env.PORT || 8080);
  const app = createApp();
  await app.load();
  app.server.listen(port, () => {
    console.log(`Echo Yaad running at http://localhost:${port} · speech: ${app.asr.ready ? app.asr.model + ' + Silero VAD v6.2' : 'browser for now'}`);
    app.startSpeech();
  });
}
