// Run: node tests/firmware.test.mjs — the ESP32 firmware's audio packets, decoded by the app.
// firmware/test/packets_*.bin are made by the firmware's own pod_audio.h (firmware/test/pack_wav.c)
// from tests/audio/11-doctor.wav. Here the app's decoder (src/pod.js, same logic as the Android app)
// turns them back into sound, and we check the sound is faithful, including after a dropped packet.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ImaAdpcm, decodeAudioPacket } from '../src/pod.js';
import { readWavPcm, wer } from './wav.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; } catch (e) { console.error('FAIL', name, '\n ', e.message); process.exitCode = 1; }
}

const original = readWavPcm(readFileSync(join(ROOT, 'tests/audio/11-doctor.wav')));

function decodeFile(file) {
  const buf = readFileSync(join(ROOT, 'firmware/test', file));
  const out = new Int16Array(original.length);
  const covered = new Uint8Array(original.length);
  const adpcm = new ImaAdpcm();
  let lastSeq = -1;
  let gaps = 0;
  let packets = 0;
  for (let o = 0; o < buf.length;) {
    const start = buf.readUInt32LE(o);
    const len = buf.readUInt16LE(o + 4);
    const pkt = new Uint8Array(buf.subarray(o + 6, o + 6 + len));
    o += 6 + len;
    const seq = pkt[0] | (pkt[1] << 8);
    if (lastSeq >= 0 && seq !== ((lastSeq + 1) & 0xffff)) gaps++;
    const d = decodeAudioPacket(pkt, adpcm, lastSeq);
    lastSeq = d.seq;
    out.set(d.pcm, start);
    covered.fill(1, start, start + d.pcm.length);
    packets++;
  }
  return { out, covered, gaps, packets };
}

function snrDb(a, b, mask) {
  let sig = 0;
  let noise = 0;
  for (let i = 0; i < a.length; i++) {
    if (!mask[i]) continue;
    sig += a[i] * a[i];
    noise += (a[i] - b[i]) ** 2;
  }
  return 10 * Math.log10(sig / Math.max(1, noise));
}

// Reference: a textbook IMA encoder decoded by the app. 4-bit ADPCM is a lossy codec; this is the
// best it can do on this clip (about 18-19 dB), and speech recognition still works at that quality.
function referenceSnr() {
  // At every sample, try all 16 codes with the app's own decoder arithmetic and keep the closest:
  // the best a 4-bit IMA stream can do here.
  const dec = new ImaAdpcm();
  let sig = 0;
  let noise = 0;
  for (const x of original) {
    let best = 0;
    let bestErr = Infinity;
    for (let c = 0; c < 16; c++) {
      const t = new ImaAdpcm();
      t.predictor = dec.predictor;
      t.index = dec.index;
      const e = Math.abs(x - t.step(c));
      if (e < bestErr) { bestErr = e; best = c; }
    }
    const y = dec.step(best);
    sig += x * x;
    noise += (x - y) ** 2;
  }
  return 10 * Math.log10(sig / noise);
}

const big = decodeFile('packets_240.bin');
const small = decodeFile('packets_20.bin');

await test('large packets (good MTU): decoded speech is faithful', () => {
  const snr = snrDb(original, big.out, big.covered);
  assert.ok(snr > 16, `SNR ${snr.toFixed(1)} dB`);
});

await test('the firmware encoder is as good as the best possible 4-bit choice per sample (within 3 dB)', () => {
  const best = referenceSnr();
  const fw = snrDb(original, big.out, big.covered);
  assert.ok(fw > best - 3, `firmware ${fw.toFixed(1)} dB vs best-choice ${best.toFixed(1)} dB`);
});

await test('a dropped packet only loses that packet; the next one decodes correctly', () => {
  // packet 30 was dropped on purpose: the firmware skipped a sequence number and reset its encoder,
  // so the app's decoder resets too and stays in step.
  const after = new Uint8Array(original.length);
  const firstAfterDrop = 31 * 480; // 240-byte ADPCM payload = 480 samples per packet
  after.fill(1, firstAfterDrop, firstAfterDrop + 480 * 3);
  const snr = snrDb(original, big.out, after);
  assert.ok(snr > 16, `SNR right after the drop ${snr.toFixed(1)} dB`);
  assert.ok(big.covered[30 * 480 + 10] === 0, 'the dropped packet is a gap, not garbage');
});

await test('periodic resync: sequence numbers are skipped on purpose and nothing is lost', () => {
  assert.ok(small.gaps >= 50, `only ${small.gaps} resyncs in ${small.packets} packets`);
  const missing = small.covered.reduce((n, c) => n + (c ? 0 : 1), 0);
  assert.equal(missing, 0, `${missing} samples missing`);
  const snr = snrDb(original, small.out, small.covered);
  assert.ok(snr > 16, `SNR ${snr.toFixed(1)} dB`);
});

await test('end to end: pod packets -> app decoder -> speech model -> the same words', async () => {
  const { createAsr } = await import('../server/asr.mjs');
  const asr = createAsr({ modelsDir: join(ROOT, 'models') });
  if (!asr.ready) { console.log('  (speech model not installed: end-to-end part skipped)'); return; }
  const heard = [];
  for (let i = 0; i < small.out.length; i += 6400) {
    const r = await asr.feed('fw-test', small.out.subarray(i, i + 6400), i + 6400 >= small.out.length);
    r.segments.forEach((s) => heard.push(s.text));
  }
  const ref = 'The doctor said the knee is much better now. You must walk for twenty minutes every morning, and come back for a check up next month.';
  const w = wer(ref, heard.join(' '));
  assert.ok(w <= 0.15, `word error ${(w * 100).toFixed(0)}%: "${heard.join(' ')}"`);
});

console.log(`${passed} firmware tests passed (SNR ${snrDb(original, big.out, big.covered).toFixed(1)} dB at 240-byte packets, ${snrDb(original, small.out, small.covered).toFixed(1)} dB at 20-byte)`);
process.exit(process.exitCode || 0);
