// voice.js — microphone, speech recognition, speech output, clip playback and ringtone.

const SR = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;

// Which speech-to-text runs: Echo's own models (Parakeet + Silero VAD on the Echo server, the same
// models as the Android app) for English, or the browser's recogniser (Hindi, Kannada, or when models are missing).
let engine = { ready: false };
let preferBrowser = false;
export async function detectEngine() {
  try {
    const r = await fetch('/api/asr', { cache: 'no-store' });
    engine = r.ok ? await r.json() : { ready: false };
  } catch { engine = { ready: false }; }
  return engine;
}
export const engineInfo = () => engine;
export function preferBrowserSpeech(v) { preferBrowser = !!v; }
const hasMic = () => typeof navigator !== 'undefined' && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && typeof AudioWorkletNode !== 'undefined';
/** Will this language be recognised by Echo's own model? */
export const usesEchoModel = (lang) => engine.ready && !preferBrowser && /^en/i.test(lang) && hasMic();
export const speechInputSupported = () => !!SR || (engine.ready && hasMic());
export const recordingSupported = () => !!(navigator.mediaDevices && window.MediaRecorder);

let audioCtx = null;
export function audio() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}

/** Call from a tap so the browser lets us play sound and speak later. */
export function unlockAudio() {
  audio();
  if ('speechSynthesis' in window) {
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    speechSynthesis.speak(u);
  }
}

function pickRecorderType() {
  const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  return types.find((t) => window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || '';
}

function startLevelMeter(stream, onLevel) {
  if (!onLevel) return () => {};
  const ctx = audio();
  const src = ctx.createMediaStreamSource(stream);
  const an = ctx.createAnalyser();
  an.fftSize = 1024;
  src.connect(an);
  const buf = new Float32Array(an.fftSize);
  let raf = 0;
  const tick = () => {
    an.getFloatTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    onLevel(Math.sqrt(sum / buf.length));
    raf = requestAnimationFrame(tick);
  };
  tick();
  return () => { cancelAnimationFrame(raf); try { src.disconnect(); } catch { /* already gone */ } };
}

/**
 * Can this browser's speech recogniser listen to an audio track (the Echo Pod) instead of the phone mic?
 * Recent Chrome versions accept recognition.start(audioTrack); they also expose the newer on-device options.
 */
export function trackRecognitionSupported() {
  return !!SR && ('processLocally' in SR.prototype || typeof SR.available === 'function');
}

/**
 * Listen once (or continuously all day).
 * podStream: when the Echo Pod is connected, record (and if supported, recognise) its audio instead of the phone mic.
 * Resolves `done` with { text, confidence, blob, segments, error }.
 * confidence is null when the browser doesn't report it (Chrome on Android often sends 0).
 */
// Captures 16 kHz mono audio for Echo's server model.
const PCM_WORKLET = `class EchoPcm extends AudioWorkletProcessor {
  process(inputs) { const c = inputs[0] && inputs[0][0]; if (c) this.port.postMessage(c.slice(0)); return true; }
}
registerProcessor('echo-pcm', EchoPcm);`;

/**
 * Listen with Echo's own model: stream audio to /api/asr, where Silero VAD cuts it into utterances
 * and Parakeet writes them down. Same contract as the browser listener.
 * One-shot mode ends after ~1.8 s of quiet once something was said (older speakers pause a lot),
 * after 8 s with nothing said, or after 45 s.
 */
function createServerListener({ continuous = false, wantClip = true, onLevel, onInterim, onSegment, podStream = null, names = [] } = {}) {
  const namesQ = encodeURIComponent(names.filter((n) => /^[A-Za-z][A-Za-z ]{1,30}$/.test(n)).slice(0, 60).join(','));
  let first = true;
  const sid = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  let stream = null; let ctx = null; let src = null; let node = null; let mr = null;
  const chunks = []; const finals = [];
  let pcm = []; let pcmLen = 0;
  let error = null; let stopped = false; let finished = false;
  let speaking = false; let heard = false;
  const t0 = performance.now();
  let lastVoice = t0;
  let timer = 0;
  let stopMeter = () => {};
  let sending = Promise.resolve();
  let resolveDone;
  const done = new Promise((r) => { resolveDone = r; });

  async function send(end) {
    const out16 = new Int16Array(pcmLen);
    let o = 0;
    for (const c of pcm) for (let i = 0; i < c.length; i++) { const v = Math.max(-1, Math.min(1, c[i])); out16[o++] = v < 0 ? v * 32768 : v * 32767; }
    pcm = []; pcmLen = 0;
    const res = await fetch(`/api/asr?sid=${sid}${end ? '&end=1' : ''}${first && namesQ ? '&names=' + namesQ : ''}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: out16.buffer });
    if (!res.ok) throw new Error('asr ' + res.status);
    first = false;
    const out = await res.json();
    speaking = !!out.speaking;
    if (speaking) { heard = true; lastVoice = performance.now(); }
    for (const seg of out.segments || []) {
      finals.push(seg.text);
      heard = true;
      lastVoice = performance.now();
      if (onSegment) onSegment(seg.text);
    }
    if (onInterim && ((out.segments || []).length || speaking)) onInterim((finals.join(' ') + (speaking ? ' …' : '')).trim());
  }
  const queue = (end) => { sending = sending.then(() => send(end)).catch(() => { error = error || 'network'; }); return sending; };

  function finish() {
    if (finished) return;
    finished = true;
    clearInterval(timer);
    stopMeter();
    try { if (src) src.disconnect(); if (node) node.disconnect(); } catch { /* gone */ }
    try { if (ctx) ctx.close(); } catch { /* closed */ }
    if (stream && stream !== podStream) stream.getTracks().forEach((t) => t.stop());
    const blob = chunks.length ? new Blob(chunks, { type: (mr && mr.mimeType) || 'audio/webm' }) : null;
    resolveDone({ text: finals.join(' ').trim(), confidence: null, blob, segments: [...finals], error: finals.length ? null : error });
  }

  function tick() {
    if (stopped) return;
    if (pcmLen) queue(false);
    if (continuous) return;
    const now = performance.now();
    if ((heard && !speaking && now - lastVoice > 1800) || (!heard && now - t0 > 8000) || now - t0 > 45000) stop();
  }

  async function start() {
    try {
      stream = podStream || await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: true, channelCount: 1 } });
    } catch (e) {
      error = e && e.name === 'NotAllowedError' ? 'not-allowed' : 'audio-capture';
      return finish();
    }
    if (stopped) return finish();
    ctx = new AudioContext({ sampleRate: 16000 }); // the browser resamples the mic to 16 kHz
    await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([PCM_WORKLET], { type: 'text/javascript' })));
    src = ctx.createMediaStreamSource(stream);
    node = new AudioWorkletNode(ctx, 'echo-pcm');
    node.port.onmessage = (e) => { pcm.push(e.data); pcmLen += e.data.length; };
    const mute = ctx.createGain();
    mute.gain.value = 0;
    src.connect(node);
    node.connect(mute).connect(ctx.destination);
    if (wantClip && recordingSupported()) {
      try {
        const type = pickRecorderType();
        mr = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
        mr.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
        mr.start(250);
      } catch { mr = null; }
    }
    stopMeter = startLevelMeter(stream, onLevel);
    timer = setInterval(tick, 400);
    if (stopped) stop();
  }

  async function stop() {
    if (stopped && finished) return;
    stopped = true;
    clearInterval(timer);
    if (ctx) await queue(true);
    if (mr && mr.state !== 'inactive') await new Promise((r) => { mr.onstop = r; mr.stop(); });
    finish();
  }

  start().catch(() => { error = 'start-failed'; finish(); });
  return { stop, done, engine: 'echo' };
}

export function createListener(opts = {}) {
  if (usesEchoModel(opts.lang || 'en-IN')) return createServerListener(opts);
  return createBrowserListener(opts);
}

function createBrowserListener({ lang = 'en-IN', continuous = false, wantClip = true, onLevel, onInterim, onSegment, podStream = null } = {}) {
  let rec = null;
  let mr = null;
  let stream = null;
  let stopMeter = () => {};
  const chunks = [];
  const finals = [];
  const confs = [];
  let interim = '';
  let stopped = false;
  let error = null;
  let resolveDone;
  const done = new Promise((r) => { resolveDone = r; });
  let recEnded = !SR;
  let mrEnded = true;

  const finish = () => {
    if (!recEnded || !mrEnded) return;
    stopMeter();
    if (stream && stream !== podStream) stream.getTracks().forEach((t) => t.stop());
    const blob = chunks.length ? new Blob(chunks, { type: (mr && mr.mimeType) || 'audio/webm' }) : null;
    let text = finals.join(' ').trim();
    if (!text && interim.trim()) text = interim.trim();
    const real = confs.filter((c) => c > 0);
    const confidence = real.length ? real.reduce((a, b) => a + b, 0) / real.length : null;
    resolveDone({ text, confidence, blob, segments: [...finals], error });
  };

  async function start() {
    if (wantClip && recordingSupported()) {
      try {
        stream = podStream || await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        const type = pickRecorderType();
        mr = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
        mr.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
        mr.onstop = () => { mrEnded = true; finish(); };
        mrEnded = false;
        mr.start(250);
        stopMeter = startLevelMeter(stream, onLevel);
      } catch (e) {
        error = e && e.name === 'NotAllowedError' ? 'not-allowed' : null;
        stream = null;
        mr = null;
        mrEnded = true;
      }
    }
    if (stopped) { stop(); return; }
    if (!SR) { finish(); return; }
    rec = new SR();
    rec.lang = lang;
    rec.continuous = continuous;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) {
          const seg = r[0].transcript.trim();
          if (seg) { finals.push(seg); confs.push(r[0].confidence); if (onSegment) onSegment(seg); }
        } else {
          interim += r[0].transcript;
        }
      }
      if (onInterim) onInterim((finals.join(' ') + ' ' + interim).trim());
    };
    rec.onerror = (e) => { if (e.error !== 'aborted') error = e.error; };
    rec.onend = () => {
      // Chrome ends continuous sessions after silence; keep going until the user stops.
      if (continuous && !stopped && !['not-allowed', 'audio-capture', 'service-not-allowed'].includes(error)) {
        error = null;
        try { startRec(); return; } catch { /* fall through and finish */ }
      }
      recEnded = true;
      if (mr && mr.state !== 'inactive') mr.stop();
      finish();
    };
    recEnded = false;
    try { startRec(); } catch (e) { error = 'start-failed'; recEnded = true; if (mr && mr.state !== 'inactive') mr.stop(); finish(); }
  }

  // Recognise the pod's audio when the browser can; otherwise the phone mic hears the words
  // while the pod's audio is what gets recorded into the note.
  function startRec() {
    const track = podStream && trackRecognitionSupported() ? podStream.getAudioTracks()[0] : null;
    if (track) {
      try { rec.start(track); return; } catch { /* older Chrome: fall back to the phone mic */ }
    }
    rec.start();
  }

  function stop() {
    stopped = true;
    if (rec) { try { rec.stop(); } catch { /* not started */ } }
    else if (mr && mr.state !== 'inactive') mr.stop();
  }

  start();
  return { stop, done };
}

/** Record a voice clip without recognition (family voice messages). */
export async function recordClip() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const type = pickRecorderType();
  const mr = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
  const chunks = [];
  mr.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  const stopped = new Promise((r) => { mr.onstop = r; });
  mr.start(250);
  return {
    async stop() {
      if (mr.state !== 'inactive') mr.stop();
      await stopped;
      stream.getTracks().forEach((t) => t.stop());
      return new Blob(chunks, { type: mr.mimeType || 'audio/webm' });
    },
  };
}

// ---------- output ----------

let voices = [];
function loadVoices() { voices = 'speechSynthesis' in window ? speechSynthesis.getVoices() : []; }
if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  loadVoices();
  speechSynthesis.onvoiceschanged = loadVoices;
}

function pickVoice(lang) {
  const want = ['hi', 'kn'].includes(lang) ? lang : 'en';
  const exact = `${want}-IN`;
  const norm = (v) => v.lang.replace('_', '-');
  return voices.find((v) => norm(v) === exact) || voices.find((v) => norm(v).startsWith(want)) || null;
}

let currentAudio = null; // { a, end }

export function stopSpeaking() {
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  if (currentAudio) { currentAudio.a.pause(); currentAudio.end(false); }
}

export function speak(text, lang = 'en') {
  return new Promise((resolve) => {
    if (!('speechSynthesis' in window) || !text) return resolve();
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const v = pickVoice(lang);
    // No Kannada voice on this device (common on desktop; Android has one): an English voice would garble
    // the Kannada script, so the answer is shown on screen only.
    if (!v && lang === 'kn') return resolve();
    if (v) u.voice = v;
    u.lang = ['hi', 'kn'].includes(lang) ? `${lang}-IN` : 'en-IN';
    u.rate = 0.85;
    const guard = setTimeout(resolve, 2000 + text.length * 120);
    u.onend = u.onerror = () => { clearTimeout(guard); resolve(); };
    speechSynthesis.speak(u);
  });
}

export function playBlob(blob) {
  return new Promise((resolve) => {
    if (!blob) return resolve(false);
    const url = URL.createObjectURL(blob);
    const a = new Audio(url);
    let finished = false;
    const end = (ok) => {
      if (finished) return;
      finished = true;
      URL.revokeObjectURL(url);
      if (currentAudio && currentAudio.a === a) currentAudio = null;
      resolve(ok);
    };
    currentAudio = { a, end };
    a.onended = () => end(true);
    a.onerror = () => end(false);
    a.play().catch(() => end(false));
  });
}

/** Phone-style ring until stop() is called. */
export function startRingtone() {
  const ctx = audio();
  let alive = true;
  let timer = 0;
  const ring = () => {
    if (!alive) return;
    const t0 = ctx.currentTime;
    for (let k = 0; k < 2; k++) {
      const start = t0 + k * 0.5;
      [440, 480].forEach((f) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, start);
        g.gain.exponentialRampToValueAtTime(0.25, start + 0.02);
        g.gain.setValueAtTime(0.25, start + 0.38);
        g.gain.exponentialRampToValueAtTime(0.0001, start + 0.4);
        o.connect(g).connect(ctx.destination);
        o.start(start);
        o.stop(start + 0.42);
      });
    }
    timer = setTimeout(ring, 2500);
  };
  ring();
  return () => { alive = false; clearTimeout(timer); };
}
