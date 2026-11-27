// Run: node tests/pod.test.mjs — Echo Pod audio packets (same protocol as the Android app)
import assert from 'node:assert/strict';
import { ImaAdpcm, decodeAudioPacket } from '../src/pod.js';
import { EchoPod } from '../src/pod.js';

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; } catch (e) { console.error('FAIL', name, '\n ', e.message); process.exitCode = 1; }
}

test('PCM16 packet', () => {
  const bytes = new Uint8Array([5, 0, 0, 0x01, 0x00, 0xff, 0xff, 0x00, 0x80]); // seq 5, codec 0, samples 1, -1, -32768
  const r = decodeAudioPacket(bytes, new ImaAdpcm(), -1);
  assert.equal(r.seq, 5);
  assert.deepEqual([...r.pcm], [1, -1, -32768]);
});

test('ADPCM decoding matches the Android decoder', () => {
  const a = new ImaAdpcm();
  // nibble 7 from rest: diff = 0 + 7 + 3 + 1 = 11; then nibble 0 with step 16: diff = 2 -> 13
  assert.deepEqual([...a.decode(new Uint8Array([0x07]))], [11, 13]);
});

test('lost packet resets the ADPCM decoder', () => {
  const a = new ImaAdpcm();
  decodeAudioPacket(new Uint8Array([1, 0, 1, 0x77]), a, -1);
  assert.notEqual(a.predictor, 0);
  decodeAudioPacket(new Uint8Array([9, 0, 1]), a, 1); // too short: ignored
  const r = decodeAudioPacket(new Uint8Array([9, 0, 1, 0x07]), a, 1); // seq jumped 1 -> 9
  assert.deepEqual([...r.pcm], [11, 13]);
});

test('sequence wraps at 65535', () => {
  const a = new ImaAdpcm();
  a.predictor = 500;
  decodeAudioPacket(new Uint8Array([0, 0, 1, 0x00]), a, 0xffff); // 65535 -> 0 is in order
  assert.notEqual(a.predictor, 0);
});

test('unknown codec ignored', () => assert.equal(decodeAudioPacket(new Uint8Array([0, 0, 9, 1, 2]), new ImaAdpcm(), -1), null));

test('STATUS: battery 255 means unknown, bit0 is the button', () => {
  const pod = new EchoPod();
  const presses = [];
  pod.onButton = (d) => presses.push(d);
  pod.handleStatus(Uint8Array.of(255, 1));
  assert.equal(pod.state.battery, null);
  pod.handleStatus(Uint8Array.of(80, 2));
  assert.equal(pod.state.battery, 80);
  assert.equal(pod.state.charging, true);
  assert.deepEqual(presses, ['down', 'up']);
});

console.log(`${passed} pod tests passed${process.exitCode ? ', some FAILED' : ''}`);
