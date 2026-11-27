// asr.mjs — Echo's own speech-to-text, using the SAME models and settings that won the benchmarks
// for the Echo Notes Android app (EchoNotes/eval/RESULTS.md):
//   • NVIDIA Parakeet-TDT 110M int8 ("Standard") or Parakeet-TDT 0.6B v2 int8 ("Best")
//   • Silero VAD v6.2 (threshold 0.45, min silence 0.45 s, min speech 0.25 s, max segment 14 s)
//   • sherpa-onnx 2.0.3 (the same version as the app's AAR), CPU only
// Two additions to the app's settings, measured on tests/audio (11 clips, run `node tests/speech.test.mjs`):
//  • modified beam search with "hotwords": the family's own names, boost 2.0. Indian names were the
//    commonest error ("Meena" heard as "Mina", "Ramesh" as "your mesh").
//  • 0.25 s of silence around each VAD segment, because Silero cuts tightly at speech onset.
// Result: Standard 6.2% -> 3.0% average word error; Best 0.7%, with every name right.
// It runs inside our own container: no cloud, no keys, no per-minute cost.
// English only (Parakeet is an English model); Hindi stays on the browser's recogniser.
//
// The browser streams 16 kHz mono Int16 PCM in small chunks to POST /api/asr?sid=…;
// each reply carries the finished speech segments and whether someone is speaking right now.
import { existsSync, readdirSync, statSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { cpus } from 'node:os';

const require = createRequire(import.meta.url);
const SAMPLE_RATE = 16000;
const WINDOW = 512; // Silero window, same as the app (VAD_WINDOW)
const PAD = Number(process.env.ASR_PAD || 4000); // 0.25 s of silence around each utterance
export const ASR_MODELS = {
  standard: { name: 'Parakeet-TDT 110M (int8)', dir: 'parakeet_110m', url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-nemo-parakeet_tdt_transducer_110m-en-36000-int8.tar.bz2' },
  best: { name: 'Parakeet-TDT 0.6B v2 (int8)', dir: 'parakeet_v2', url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8.tar.bz2' },
};
export const VAD_URL = 'https://raw.githubusercontent.com/snakers4/silero-vad/v6.2/src/silero_vad/data/silero_vad.onnx';
export const VAD_FILE = 'silero_vad_v6.2.onnx';

function findFile(dir, pred) {
  const hits = [];
  const walk = (d) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) walk(p); else if (pred(f)) hits.push(p);
    }
  };
  walk(dir);
  return hits.sort((a, b) => a.length - b.length)[0] || null;
}

/** Load the models. Returns { ready:false, reason } when they are missing, so the app falls back to the browser. */
export function createAsr({ modelsDir, model = process.env.ASR_MODEL || '', threads = Math.max(1, Math.min(4, Math.floor(cpus().length / 2))) } = {}) {
  // Default: "Best" (Parakeet 0.6B v2) when it is downloaded, else "Standard" (110M).
  if (!ASR_MODELS[model]) model = existsSync(join(modelsDir, ASR_MODELS.best.dir)) ? 'best' : 'standard';
  const spec = ASR_MODELS[model];
  let sherpa;
  try { sherpa = require('sherpa-onnx-node'); } catch { return { ready: false, reason: 'sherpa-onnx-node is not installed (npm install)' }; }
  const dir = join(modelsDir, spec.dir);
  const vadFile = join(modelsDir, VAD_FILE);
  if (!existsSync(dir) || !existsSync(vadFile)) return { ready: false, reason: 'speech models not downloaded (node tools/get-models.mjs)' };
  const pick = (pre) => findFile(dir, (f) => f.startsWith(pre) && f.endsWith('.onnx'));
  const recognizer = new sherpa.OfflineRecognizer({
    featConfig: { sampleRate: SAMPLE_RATE, featureDim: 80 },
    modelConfig: {
      transducer: { encoder: pick('encoder'), decoder: pick('decoder'), joiner: pick('joiner') },
      tokens: findFile(dir, (f) => f === 'tokens.txt'),
      numThreads: threads,
      provider: 'cpu',
      debug: 0,
      modelType: 'nemo_transducer',
    },
    decodingMethod: 'modified_beam_search',
    maxActivePaths: 4,
    hotwordsScore: 2.0,
  });
  // Hotwords must be given as model tokens: split each name greedily into pieces from tokens.txt.
  const tokensFile = findFile(dir, (f) => f === 'tokens.txt');
  const vocab = new Set(readFileSync(tokensFile, 'utf8').split(/\r?\n/).map((l) => l.split(' ')[0]).filter(Boolean));
  function tokenizeName(name) {
    const out = [];
    for (const w of name.split(/\s+/)) {
      let rest = '▁' + w;
      while (rest) {
        let k = rest.length;
        while (k > 0 && !vocab.has(rest.slice(0, k))) k--;
        if (!k) return null;
        out.push(rest.slice(0, k));
        rest = rest.slice(k);
      }
    }
    return out.join(' ');
  }
  /** ['Ramesh','Meena'] -> "▁R ame s h/▁M een a" (latin names only, at most 60). */
  function hotwordString(names = []) {
    const seen = new Set();
    const list = [];
    for (const n of names) {
      const name = String(n || '').trim();
      if (!/^[A-Za-z][A-Za-z ]{1,30}$/.test(name) || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      const tok = tokenizeName(name.charAt(0).toUpperCase() + name.slice(1));
      if (tok) list.push(tok);
      if (list.length >= 60) break;
    }
    return list.join('/');
  }
  const vadConfig = {
    sileroVad: { model: vadFile, threshold: 0.45, minSilenceDuration: 0.45, minSpeechDuration: 0.25, windowSize: WINDOW, maxSpeechDuration: 14 },
    sampleRate: SAMPLE_RATE,
    numThreads: 1,
    debug: false,
  };

  async function transcribe(samples, hot = '') {
    const stream = hot ? recognizer.createStream(hot) : recognizer.createStream();
    stream.acceptWaveform({ samples, sampleRate: SAMPLE_RATE });
    const r = await recognizer.decodeAsync(stream);
    // Drop empty or punctuation-only results (Parakeet's rare "phantom" output on noise bursts).
    const text = String(r.text || '').trim();
    return /[\p{L}\p{N}]/u.test(text) ? text : '';
  }

  /** sid -> { vad, rest: Float32Array, last, chain } */
  const sessions = new Map();
  const MAX_SESSIONS = 64;
  setInterval(() => {
    const now = Date.now();
    for (const [k, s] of sessions) if (now - s.last > 60000) sessions.delete(k);
  }, 30000).unref();

  async function step(s, pcm, end) {
    // Int16 -> float, then feed Silero in 512-sample windows.
    let samples = new Float32Array(s.rest.length + pcm.length);
    samples.set(s.rest);
    for (let i = 0; i < pcm.length; i++) samples[s.rest.length + i] = pcm[i] / 32768;
    let i = 0;
    for (; i + WINDOW <= samples.length; i += WINDOW) s.vad.acceptWaveform(samples.subarray(i, i + WINDOW));
    s.rest = samples.slice(i);
    if (end) s.vad.flush();
    const segments = [];
    while (!s.vad.isEmpty()) {
      const seg = s.vad.front(false); // a copy, safe after pop()
      s.vad.pop();
      // Pad with a little silence: Silero cuts tightly at speech onset, and Parakeet hears the
      // first syllable better with some lead-in ("Ramesh" instead of "your mesh").
      const padded = new Float32Array(seg.samples.length + 2 * PAD);
      padded.set(seg.samples, PAD);
      const text = await transcribe(padded, s.hot);
      if (text) segments.push({ text, start: seg.start / SAMPLE_RATE, seconds: seg.samples.length / SAMPLE_RATE });
    }
    return { segments, speaking: !end && s.vad.isDetected() };
  }

  /** Feed one chunk of a listening session. Chunks of a session are processed in order. */
  function feed(sid, pcm, end = false, names = []) {
    let s = sessions.get(sid);
    if (!s) {
      if (sessions.size >= MAX_SESSIONS) {
        const oldest = [...sessions.entries()].sort((a, b) => a[1].last - b[1].last)[0];
        sessions.delete(oldest[0]);
      }
      s = { vad: new sherpa.Vad(vadConfig, 60), rest: new Float32Array(0), last: Date.now(), chain: Promise.resolve(), hot: hotwordString(names) };
      sessions.set(sid, s);
    }
    s.last = Date.now();
    const result = s.chain.then(() => step(s, pcm, end));
    s.chain = result.catch(() => {});
    if (end) result.finally(() => sessions.delete(sid)).catch(() => {});
    return result;
  }

  return {
    ready: true,
    model: spec.name,
    engine: 'sherpa-onnx 2.0.3',
    vad: 'Silero VAD v6.2',
    language: 'en',
    transcribe: (samples, names) => transcribe(samples, hotwordString(names)),
    feed,
    hotwordString,
    info: () => ({ ready: true, model: spec.name, engine: 'sherpa-onnx 2.0.3', vad: 'Silero VAD v6.2', language: 'en', sessions: sessions.size }),
  };
}
