// Tiny helpers shared by the speech test and the evaluator.

/** 16-bit PCM WAV -> Int16Array (mono, as written by tools/make-test-audio.ps1). */
export function readWavPcm(buf) {
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') throw new Error('not a WAV file');
  let o = 12;
  while (o + 8 <= buf.length) {
    const id = buf.toString('ascii', o, o + 4);
    const size = buf.readUInt32LE(o + 4);
    if (id === 'data') {
      const data = buf.subarray(o + 8, o + 8 + size);
      return new Int16Array(data.buffer.slice(data.byteOffset, data.byteOffset + (data.length & ~1)));
    }
    o += 8 + size + (size & 1);
  }
  throw new Error('no data chunk');
}

const NUM = { seven: '7', twenty: '20', ten: '10', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', eight: '8', nine: '9' };
const words = (s) => String(s).toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean).map((w) => NUM[w] || w);

/** Word error rate: (substitutions + deletions + insertions) / reference words. */
export function wer(reference, hypothesis) {
  const r = words(reference);
  const h = words(hypothesis);
  const d = Array.from({ length: r.length + 1 }, (_, i) => [i, ...Array(h.length).fill(0)]);
  for (let j = 1; j <= h.length; j++) d[0][j] = j;
  for (let i = 1; i <= r.length; i++) for (let j = 1; j <= h.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (r[i - 1] === h[j - 1] ? 0 : 1));
  return r.length ? d[r.length][h.length] / r.length : 0;
}
