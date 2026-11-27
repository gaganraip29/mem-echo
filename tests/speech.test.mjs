// Run: node tests/speech.test.mjs — Echo's own speech model end to end:
// spoken audio -> Silero VAD v6.2 -> Parakeet -> Echo's understanding -> the right intent.
// Streams each file in 0.4 s chunks exactly like the browser does. Skips (does not fail) when the
// models are not downloaded, so the rest of the suite runs anywhere.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAsr } from '../server/asr.mjs';
import { classify } from '../src/understand.js';
import { readWavPcm, wer } from './wav.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const asr = createAsr({ modelsDir: join(ROOT, 'models') });
if (!asr.ready) {
  console.log(`speech tests skipped: ${asr.reason}`);
  process.exit(0);
}

let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; } catch (e) { console.error('FAIL', name, '\n ', e.message); process.exitCode = 1; }
}

// The demo family's names, as the app sends them.
const NAMES = ['Meena', 'Priya', 'Arjun', 'Ramesh'];
const cases = JSON.parse(readFileSync(join(ROOT, 'tests/audio/cases.json'), 'utf8'));
const rows = [];
for (const c of cases) {
  await test(`${c.file}: "${c.text}"`, async () => {
    const pcm = readWavPcm(readFileSync(join(ROOT, 'tests/audio', c.file)));
    const out = [];
    for (let i = 0; i < pcm.length; i += 6400) {
      const r = await asr.feed('test-' + c.file, pcm.subarray(i, i + 6400), i + 6400 >= pcm.length, NAMES);
      r.segments.forEach((s) => out.push(s.text));
    }
    const heard = out.join(' ');
    const w = wer(c.text, heard);
    const intent = classify(heard).intent;
    rows.push({ file: c.file, heard, wer: w, intent });
    assert.ok(w <= 0.25, `too many word errors (${(w * 100).toFixed(0)}%): "${heard}"`);
    assert.equal(intent, c.intent, `heard "${heard}"`);
  });
}

const avg = rows.reduce((n, r) => n + r.wer, 0) / Math.max(1, rows.length);
console.log(`speech: ${asr.model}, average word error ${(avg * 100).toFixed(1)}% on ${rows.length} clips`);
for (const r of rows) console.log(`  ${r.file.padEnd(17)} ${(r.wer * 100).toFixed(0).padStart(3)}%  ${r.intent.padEnd(12)} ${r.heard}`);
console.log(`${passed} speech tests passed`);
process.exit(process.exitCode || 0);
