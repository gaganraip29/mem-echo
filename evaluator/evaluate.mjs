// Automated evaluator for Echo Yaad: a stand-in for the hackathon's first-pass evaluation.
// It does what a screening pipeline would do: build and start the app, check it answers, run
// project-specific scenarios, scan the code, read the pitch deck PDF, and cross-check the deck's
// claims against the code. No API keys needed.
//
//   node evaluator/evaluate.mjs                      local server, no Docker
//   node evaluator/evaluate.mjs --docker             docker compose up --build (docker on PATH)
//   node evaluator/evaluate.mjs --docker-wsl         same, with Docker inside WSL Ubuntu (Windows)
//   node evaluator/evaluate.mjs --deck path.pdf      deck to read (default deck/Echo-Yaad-pitch-deck.pdf)
//   ANTHROPIC_API_KEY=... node evaluator/evaluate.mjs --judge   optional LLM judge on top (off by default)
//
// Writes evaluator/REPORT.md and evaluator/report.json. Exit code 1 if the score is below 80.
import { spawnSync, spawn } from 'node:child_process';
import { readFileSync, existsSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const arg = (f, d) => (args.includes(f) ? args[args.indexOf(f) + 1] : d);
const DECK = join(ROOT, arg('--deck', 'deck/Echo-Yaad-pitch-deck.pdf'));
const read = (f) => readFileSync(join(ROOT, f), 'utf8');

const checks = [];
let score = 0;
function check(section, name, points, max, detail = '') {
  checks.push({ section, name, points, max, detail });
  score += points;
  console.log(`${points === max ? 'PASS' : points > 0 ? 'PART' : 'FAIL'}  [${section}] ${name} (${points}/${max}) ${detail}`);
}
const all = (arr) => arr.every(Boolean);

// ---------- helpers ----------
function walk(dir, out = []) {
  for (const f of readdirSync(join(ROOT, dir))) {
    if (['node_modules', '.git', 'deck', 'evaluator'].includes(f)) continue;
    const rel = join(dir, f);
    if (statSync(join(ROOT, rel)).isDirectory()) walk(rel, out); else out.push(rel);
  }
  return out;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(url, ms = 90000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { const r = await fetch(url); if (r.ok) return true; } catch { /* not up yet */ }
    await sleep(1000);
  }
  return false;
}

// ---------- 1. submission completeness (10) ----------
{
  const need = ['README.md', 'LICENSE', 'Dockerfile', 'docker-compose.yml', 'index.html', 'package.json', 'TESTING.md'];
  const have = need.filter((f) => existsSync(join(ROOT, f)));
  const deck = existsSync(DECK);
  const pts = Math.round((have.length / need.length) * 7) + (deck ? 3 : 0);
  check('Completeness', 'Required files and the pitch deck PDF exist', pts, 10, `missing: ${need.filter((f) => !have.includes(f)).join(', ') || 'none'}${deck ? '' : ' (deck PDF missing)'}`);
}

// ---------- 2. build and start (15) ----------
let base = '';
let stopApp = async () => {};
{
  let up = false;
  let how = 'local node server';
  if (flag('--docker') || flag('--docker-wsl')) {
    const wsl = flag('--docker-wsl');
    const run = (a) => (wsl
      ? spawnSync('wsl', ['-d', 'Ubuntu', '-u', 'root', '--cd', ROOT, '--', 'docker', ...a], { encoding: 'utf8' })
      : spawnSync('docker', a, { cwd: ROOT, encoding: 'utf8', shell: true }));
    how = wsl ? 'docker compose (WSL)' : 'docker compose';
    if (wsl) spawnSync('wsl', ['-d', 'Ubuntu', '-u', 'root', '--', 'service', 'docker', 'start'], { encoding: 'utf8' });
    const build = run(['compose', 'up', '--build', '-d']);
    base = 'http://localhost:8080';
    up = build.status === 0 && (await waitFor(base + '/api/health'));
    stopApp = async () => { run(['compose', 'down']); };
    if (!up) console.log((build.stderr || '').slice(-600));
  } else {
    const { createApp } = await import('../server/server.mjs');
    const app = createApp();
    await new Promise((r) => app.server.listen(0, r));
    base = `http://127.0.0.1:${app.server.address().port}`;
    up = await waitFor(base + '/api/health', 5000);
    stopApp = async () => { app.server.close(); };
  }
  check('Build and start', `Starts with no keys or extra steps (${how})`, up ? 10 : 0, 10);
  let page = false;
  let family = false;
  if (up) {
    const html = await (await fetch(base + '/')).text();
    page = /Echo/.test(html) && /<script type="module" src="src\/app\.js">/.test(html);
    family = (await fetch(base + '/family.html')).ok;
  }
  check('Build and start', 'App page and family page are served', page && family ? 5 : page ? 3 : 0, 5);
}

// ---------- 3. no secrets needed (5) ----------
{
  const files = walk('.').filter((f) => /\.(m?js|html|json|yml|md)$/.test(f) && !f.includes('package-lock'));
  const bad = [];
  for (const f of files) {
    const s = read(f);
    if (/\b(sk-[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{30,}|AKIA[0-9A-Z]{16})\b/.test(s)) bad.push(`${f}: key-like string`);
    if (/process\.env\.[A-Z_]*(API_KEY|SECRET|TOKEN)/.test(s) && !f.startsWith('evaluator')) bad.push(`${f}: needs a secret env var`);
  }
  const envFiles = files.filter((f) => /(^|[\\/])\.env($|\.)/.test(f));
  check('No secrets', 'No keys in the repo and none required to run', bad.length || envFiles.length ? 0 : 5, 5, [...bad, ...envFiles].join('; '));
}

// ---------- 4. own code (5) ----------
{
  const code = walk('.').filter((f) => /\.(mjs|js|html|css)$/.test(f) && !f.startsWith('tests'));
  let lines = 0;
  for (const f of code) lines += read(f).split('\n').filter((l) => l.trim() && !/^\s*(\/\/|\/\*|\*)/.test(l)).length;
  check('Own code', 'At least 300 lines of original code', lines >= 300 ? 5 : 0, 5, `${lines} non-blank, non-comment lines across ${code.length} files`);
}

// ---------- 5. unit tests (10) ----------
let testCount = 0;
{
  const r = spawnSync('npm', ['test'], { cwd: ROOT, encoding: 'utf8', shell: true });
  const out = (r.stdout || '') + (r.stderr || '');
  testCount = [...out.matchAll(/(\d+) (?!speech)[a-z ()]*tests? passed/g)].reduce((n, m) => n + Number(m[1]), 0);
  const failed = /FAIL /.test(out) || r.status !== 0;
  check('Tests', 'The project test suite passes', failed ? 0 : 10, 10, `${testCount} tests passed${failed ? ' (some failed)' : ''}`);
}

// ---------- 6. scenario pack: project-specific voice tests (25) + 7. voice-first coverage (10) ----------
const results = [];
{
  const pack = JSON.parse(read('evaluator/scenarios.json'));
  const { classify } = await import('../src/understand.js');
  const { bestAnswer } = await import('../src/notes.js');
  const { doseStatus, markTaken, activityMatches } = await import('../src/care.js');
  const at = (h) => { const d = new Date(); d.setHours(h, 0, 0, 0); return d.getTime(); };
  for (const s of pack.scenarios) {
    let ok = false;
    let got = '';
    if (s.type === 'intent' || s.type === 'notnote') {
      const r = classify(s.say);
      got = r.intent;
      ok = s.intent ? r.intent === s.intent : r.intent !== s.not;
      if (s.type === 'notnote' && s.intent == null) ok = r.intent !== s.not;
    } else if (s.type === 'answer') {
      const a = bestAnswer(pack.notes, s.topic);
      got = a ? (a.missing ? 'missing' : a.sentence) : 'none';
      ok = s.expectNone ? a === null : s.expectMissing ? !!(a && a.missing)
        : !!(a && a.sentence && (!s.mustContain || a.sentence.includes(s.mustContain)) && (!s.mustNotContain || !a.sentence.includes(s.mustNotContain)));
    } else if (s.type === 'activity') {
      got = String(activityMatches(s.ask, s.done));
      ok = got === String(s.expect);
    } else if (s.type === 'dose') {
      const state = {};
      if (s.afterTold) markTaken(pack.medicines, state, s.topic, at(s.hour));
      if (s.overheard) markTaken(pack.medicines, state, s.topic, at(s.hour) - 3600000, 'overheard');
      const d = doseStatus(pack.medicines, state, s.topic, at(s.hour));
      got = d.map((x) => `${x.id}:${x.state}`).join(',');
      ok = s.ids ? JSON.stringify(d.map((x) => x.id)) === JSON.stringify(s.ids) : d.length === 1 && d[0].state === s.state;
    }
    results.push({ ...s, ok, got });
    if (!ok) console.log(`  scenario ${s.id} failed: ${s.say || s.topic} -> ${got}`);
  }
  const passed = results.filter((r) => r.ok).length;
  check('Scenarios', `Voice scenarios pass (${results.length} cases)`, Math.round((passed / results.length) * 25), 25, `${passed}/${results.length}`);

  const want = { english: 'English', hinglish: 'Hinglish', hindi: 'Hindi (Devanagari)', correction: 'self-correction / cancel', filler: 'fillers and acknowledgements', noisy: 'misheard words', ambiguity: 'unknown or ambiguous request', confirmation: 'confirmation before saving', safety: 'safety (no false reassurance, lost)', care: 'memory-care features', orientation: 'orientation', routine: 'routine' };
  const covered = Object.keys(want).filter((tag) => results.some((r) => r.tags.includes(tag) && r.ok));
  check('Voice-first coverage', 'Scenarios cover the cases real users hit', Math.round((covered.length / Object.keys(want).length) * 10), 10, `covered: ${covered.length}/${Object.keys(want).length}; missing: ${Object.keys(want).filter((x) => !covered.includes(x)).join(', ') || 'none'}`);
}

// ---------- 8. live API against the running app (5) ----------
{
  const code = String(100000 + Math.floor(Math.random() * 900000));
  const call = async (p, m = 'GET', b) => { const r = await fetch(`${base}${p}?code=${code}`, { method: m, headers: { 'Content-Type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); return { s: r.status, b: await r.json().catch(() => ({})) }; };
  let ok = false;
  try {
    const unknown = await call('/api/state'); // the family side must not be able to create a home
    await call('/api/sync', 'POST', { digest: { name: 'Eval', notes: { count: 0, titles: [] } } }); // the phone creates it
    const add = await call('/api/reminders', 'POST', { text: 'Evaluator tablet', time: '08:30', daily: true, by: 'Evaluator' });
    const sync = await call('/api/sync', 'POST', {});
    const again = await call('/api/sync', 'POST', {});
    const state = await call('/api/state');
    const bad = await call('/api/reminders', 'POST', { text: '', time: '99:99' });
    ok = unknown.s === 404 && add.s === 201 && sync.b.reminders.length === 1 && again.b.reminders.length === 0 && state.b.digest.name === 'Eval' && bad.s === 400;
  } catch { /* leave false */ }
  check('Live API', 'Family link works against the running app (unknown code refused, reminder delivered once, bad input refused)', ok ? 5 : 0, 5);
}

// ---------- 8b. speech: Echo's own model on spoken test clips, through the running app (10) ----------
let speechSummary = 'not loaded';
{
  const { readWavPcm, wer } = await import('../tests/wav.mjs');
  const { classify } = await import('../src/understand.js');
  let info = { ready: false };
  // The server fetches its model in the background after start; give it a few minutes.
  const until = Date.now() + Number(arg('--speech-wait', '240')) * 1000;
  for (;;) {
    try { info = await (await fetch(base + '/api/asr')).json(); } catch { info = { ready: false, reason: 'not reachable' }; }
    if (info.ready || Date.now() > until || !/downloading/.test(info.reason || '')) break;
    await sleep(5000);
  }
  if (!info.ready) {
    // Not loaded (e.g. no internet): the app must still work, on the browser's recogniser.
    check('Speech model', "Echo's own speech model loaded; otherwise a clean fallback to the browser recogniser", info.reason ? 5 : 0, 10, `fallback: ${info.reason || 'not reachable'}`);
  } else {
    const cases = JSON.parse(read('tests/audio/cases.json'));
    const NAMES = encodeURIComponent('Meena,Priya,Arjun,Ramesh');
    let sum = 0; let intents = 0; const bad = [];
    for (const c of cases) {
      const pcm = readWavPcm(readFileSync(join(ROOT, 'tests/audio', c.file)));
      const sid = 'eval' + Math.random().toString(36).slice(2, 10);
      const heard = [];
      for (let i = 0; i < pcm.length; i += 6400) {
        const part = pcm.slice(i, i + 6400);
        const end = i + 6400 >= pcm.length;
        const r = await fetch(`${base}/api/asr?sid=${sid}${end ? '&end=1' : ''}${i === 0 ? '&names=' + NAMES : ''}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: Buffer.from(part.buffer) });
        (await r.json()).segments.forEach((x) => heard.push(x.text));
      }
      const text = heard.join(' ');
      const w = wer(c.text, text);
      sum += w;
      if (classify(text).intent === c.intent) intents++; else bad.push(`${c.file}: "${text}"`);
    }
    const avg = sum / cases.length;
    speechSummary = `${info.model}: ${(avg * 100).toFixed(1)}% word error, ${intents}/${cases.length} intents`;
    const pts = 3 + (avg <= 0.05 ? 4 : avg <= 0.1 ? 3 : avg <= 0.2 ? 1 : 0) + Math.round((intents / cases.length) * 3);
    check('Speech model', `Echo's own speech model understands spoken requests end to end (${cases.length} clips through the live API)`, pts, 10, `${speechSummary}${bad.length ? '; wrong: ' + bad.join('; ') : ''}`);
  }
}

// ---------- 9. deck structure (10) and 10. deck vs code (15) ----------
let deckText = '';
const claims = JSON.parse(read('evaluator/claims.json')).features;
{
  if (existsSync(DECK)) {
    const r = spawnSync('pdftotext', [DECK, '-'], { encoding: 'utf8' });
    deckText = r.status === 0 ? r.stdout : '';
    if (!deckText) {
      const py = spawnSync('python', ['-c', 'import sys,pypdf;print("\\n".join(p.extract_text() or "" for p in pypdf.PdfReader(sys.argv[1]).pages))', DECK], { encoding: 'utf8' });
      deckText = py.stdout || '';
    }
  }
  const low = deckText.toLowerCase();
  const pages = (deckText.match(/\f/g) || []).length;
  const sections = {
    'problem and solution': /problem/.test(low) && /solution/.test(low),
    'users and how many': /(how many|who it is for|households|people with dementia)/.test(low) && /(tam|sam|som|addressable)/.test(low),
    'addressable market': /addressable market/.test(low) && /assumption/.test(low),
    'dependencies, and what if they get costly or stop': /dependenc/.test(low) && /(costly|stops?|shut)/.test(low),
    'go-to-market plan': /go-to-market/.test(low),
    'built today vs planned': /built today/.test(low) && /planned/.test(low),
    'sources': /sources/.test(low) && /https?:\/\//.test(low),
  };
  const have = Object.entries(sections).filter(([, v]) => v).map(([k]) => k);
  const words = deckText.split(/\s+/).filter(Boolean).length;
  const readable = words > 400;
  const slideOk = pages >= 8 && pages <= 20;
  const claimsBad = /(clinically proven|cures|will cure|diagnos(e|es|ing) )/.test(low);
  const pts = Math.round((have.length / Object.keys(sections).length) * 6) + (readable ? 2 : 0) + (slideOk ? 1 : 0) + (claimsBad ? 0 : 1);
  check('Pitch deck', 'Deck is readable text and has every required section', deckText ? pts : 0, 10,
    deckText ? `${pages} pages, ${words} words; missing: ${Object.keys(sections).filter((k) => !sections[k]).join(', ') || 'none'}${claimsBad ? '; contains a medical claim' : ''}` : 'could not read the PDF');

  // Every IMPLEMENTED claim must have evidence in code or tests; the deck must show it and must not show PLANNED items as built.
  const missingEvidence = [];
  const notInDeck = [];
  for (const c of claims.filter((x) => x.status === 'IMPLEMENTED')) {
    const found = c.evidence.every((e) => existsSync(join(ROOT, e.file)) && new RegExp(e.regex).test(read(e.file)));
    if (!found) missingEvidence.push(c.id);
    if (deckText && !low.replace(/\s+/g, ' ').includes(c.title.toLowerCase().slice(0, 28))) notInDeck.push(c.id);
  }
  const planned = claims.filter((x) => x.status === 'PLANNED');
  const builtBlock = (deckText.replace(/\s+/g, ' ').match(/built today(.*?)planned/i) || [''])[0].toLowerCase();
  const plannedAsBuilt = planned.filter((c) => builtBlock.includes(c.title.toLowerCase().slice(0, 28))).map((c) => c.id);
  const deckCount = (low.match(/(\d+) automated tests/) || [])[1];
  const countOk = !deckCount || Number(deckCount) === testCount;
  const impl = claims.filter((x) => x.status === 'IMPLEMENTED').length;
  const good = impl - missingEvidence.length;
  const pts2 = Math.round((good / impl) * 7) + (notInDeck.length ? 0 : 3) + (plannedAsBuilt.length ? 0 : 3) + (countOk ? 2 : 0);
  check('Deck vs code', 'Every claim in the deck is backed by the code, and nothing planned is shown as built', deckText ? pts2 : 0, 15,
    `${good}/${impl} implemented claims have evidence; not in deck: ${notInDeck.join(', ') || 'none'}; planned shown as built: ${plannedAsBuilt.join(', ') || 'none'}; test count in deck ${deckCount ?? 'n/a'} vs ${testCount}`);
}

// ---------- optional LLM judge (not scored) ----------
let judge = '';
if (flag('--judge')) {
  if (!process.env.ANTHROPIC_API_KEY) judge = 'Skipped: set ANTHROPIC_API_KEY to enable.';
  else {
    try {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({ model: 'claude-sonnet-5-5', max_tokens: 900, messages: [{ role: 'user', content: `You are a strict hackathon evaluator. Voice-first healthcare prototype for memory loss. Score 1-10 each: problem clarity, fit of voice, honesty of claims, buildability, impact. Name the 3 biggest weaknesses.\n\nDECK TEXT:\n${deckText.slice(0, 12000)}\n\nTEST RESULTS: ${testCount} unit tests passed; scenarios ${results.filter((r) => r.ok).length}/${results.length}.` }] }),
      });
      judge = (await res.json()).content?.[0]?.text || 'No answer.';
    } catch (e) { judge = 'Judge call failed: ' + e.message; }
  }
}

await stopApp();

// ---------- report ----------
const max = checks.reduce((n, c) => n + c.max, 0);
const total = Math.round((score / max) * 100);
const md = [
  '# Echo Yaad — automated evaluation',
  '',
  `**Score: ${total} / 100** (${total >= 80 ? 'PASS' : 'BELOW THRESHOLD'}) · ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`,
  '',
  '| Section | Check | Points | Detail |', '|---|---|---|---|',
  ...checks.map((c) => `| ${c.section} | ${c.name} | ${c.points}/${c.max} | ${String(c.detail).replace(/\|/g, '/')} |`),
  '',
  '## Failed scenarios',
  ...(results.filter((r) => !r.ok).map((r) => `- ${r.id}: "${r.say || r.topic}" got \`${r.got}\``)),
  results.every((r) => r.ok) ? '- none' : '',
  '',
  '## Honest limits of this evaluator',
  '- It tests the language understanding, note engine, care logic, server, deck, and the speech model on synthetic spoken clips (Windows voices: clean audio, so real-world error rates are higher; see EchoNotes/eval/RESULTS.md for noisy benchmarks). It cannot test a real microphone, Hindi speech or a real Echo Pod.',
  '- Scenario results show the app does what we designed; they are not a measurement of benefit to patients.',
  judge ? `\n## LLM judge (optional, not scored)\n${judge}` : '',
].join('\n');
writeFileSync(join(ROOT, 'evaluator/REPORT.md'), md);
writeFileSync(join(ROOT, 'evaluator/report.json'), JSON.stringify({ score: total, checks, scenarios: results.map(({ id, ok, got }) => ({ id, ok, got })) }, null, 2));
console.log(`\nSCORE ${total}/100 — report in evaluator/REPORT.md`);
process.exit(total >= 80 ? 0 : 1);
