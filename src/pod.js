// pod.js — Echo Pod over Bluetooth LE (Web Bluetooth, Chrome on Android/desktop).
// The pod is a small clip-on microphone with one button; the phone does all the processing.
// Same GATT protocol as the Android app (EchoNotes/pod/PodManager.kt):
//   Service  e5c0a000-…
//   AUDIO    notify: [seq u16 LE][codec u8: 0 = PCM16LE 16 kHz mono, 1 = IMA ADPCM][payload]
//   CONTROL  write:  0x01 start streaming, 0x02 stop, 0x03 bookmark
//   STATUS   read/notify: [battery %][flags]   flags bit0 = button held down, bit1 = charging
// The app works fully without a pod; the pod only replaces the phone's mic and screen taps.

export const POD_SERVICE = 'e5c0a000-6f2b-4a8c-9d4e-0c1a2b3c4d5e';
const AUDIO = 'e5c0a001-6f2b-4a8c-9d4e-0c1a2b3c4d5e';
const CONTROL = 'e5c0a002-6f2b-4a8c-9d4e-0c1a2b3c4d5e';
const STATUS = 'e5c0a003-6f2b-4a8c-9d4e-0c1a2b3c4d5e';
const SAMPLE_RATE = 16000;

export const bluetoothSupported = () => typeof navigator !== 'undefined' && !!navigator.bluetooth;

// ---------- IMA ADPCM (4 bits per sample, low nibble first) ----------

const INDEX_TABLE = [-1, -1, -1, -1, 2, 4, 6, 8, -1, -1, -1, -1, 2, 4, 6, 8];
const STEPS = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767];

export class ImaAdpcm {
  constructor() { this.reset(); }
  reset() { this.predictor = 0; this.index = 0; }
  step(nibble) {
    const step = STEPS[this.index];
    let diff = step >> 3;
    if (nibble & 4) diff += step;
    if (nibble & 2) diff += step >> 1;
    if (nibble & 1) diff += step >> 2;
    this.predictor += nibble & 8 ? -diff : diff;
    this.predictor = Math.max(-32768, Math.min(32767, this.predictor));
    this.index = Math.max(0, Math.min(88, this.index + INDEX_TABLE[nibble]));
    return this.predictor;
  }
  decode(bytes) {
    const out = new Int16Array(bytes.length * 2);
    let o = 0;
    for (const b of bytes) { out[o++] = this.step(b & 0x0f); out[o++] = this.step((b >> 4) & 0x0f); }
    return out;
  }
}

/** Decode one AUDIO notification. Returns { seq, pcm } or null. */
export function decodeAudioPacket(bytes, adpcm, lastSeq) {
  if (bytes.length <= 3) return null;
  const seq = bytes[0] | (bytes[1] << 8);
  if (lastSeq >= 0 && seq !== ((lastSeq + 1) & 0xffff)) adpcm.reset(); // lost packet: resync
  const payload = bytes.subarray(3);
  let pcm;
  if (bytes[2] === 0) {
    pcm = new Int16Array(payload.length >> 1);
    for (let i = 0; i < pcm.length; i++) pcm[i] = (payload[2 * i] | (payload[2 * i + 1] << 8)) << 16 >> 16;
  } else if (bytes[2] === 1) pcm = adpcm.decode(payload);
  else return null;
  return { seq, pcm };
}

// ---------- the pod ----------

/**
 * Pod connection. Events (set as properties):
 *   onState({ status: 'off'|'connecting'|'connected', name, battery, charging })
 *   onButton('down'|'up')
 * pod.stream is a MediaStream carrying the pod's microphone while it streams.
 */
export class EchoPod {
  constructor() {
    this.device = null;
    this.server = null;
    this.control = null;
    this.state = { status: 'off', name: '', battery: null, charging: false };
    this.adpcm = new ImaAdpcm();
    this.lastSeq = -1;
    this.buttonDown = false;
    this.streaming = false;
    this.ctx = null;
    this.dest = null;
    this.playhead = 0;
    this.lastAudioAt = 0;
    this.onState = () => {};
    this.onButton = () => {};
  }

  get connected() { return this.state.status === 'connected'; }
  /** True when pod audio arrived in the last 2 seconds. */
  get live() { return this.streaming && Date.now() - this.lastAudioAt < 2000; }
  get stream() { return this.dest ? this.dest.stream : null; }

  setState(patch) {
    this.state = { ...this.state, ...patch };
    this.onState(this.state);
  }

  /** Show Chrome's Bluetooth picker (needs a tap) and connect. */
  async scan() {
    if (!bluetoothSupported()) throw new Error('no-bluetooth');
    const device = await navigator.bluetooth.requestDevice({
      filters: [{ services: [POD_SERVICE] }, { namePrefix: 'Echo' }],
      optionalServices: [POD_SERVICE, 'battery_service'],
    });
    await this.connectTo(device);
    try { localStorage.setItem('echo-pod-id', device.id); } catch { /* private mode */ }
  }

  /** Reconnect to the pod picked last time, without the picker (Chrome supports getDevices on recent versions). */
  async reconnectKnown() {
    if (!bluetoothSupported() || !navigator.bluetooth.getDevices) return false;
    const id = localStorage.getItem('echo-pod-id');
    if (!id) return false;
    const device = (await navigator.bluetooth.getDevices()).find((d) => d.id === id);
    if (!device) return false;
    await this.connectTo(device);
    return true;
  }

  async connectTo(device) {
    this.device = device;
    this.manualDisconnect = false;
    device.addEventListener('gattserverdisconnected', () => this.handleDisconnect());
    this.setState({ status: 'connecting', name: device.name || 'Echo Pod' });
    this.server = await device.gatt.connect();
    const service = await this.server.getPrimaryService(POD_SERVICE);
    const audio = await service.getCharacteristic(AUDIO);
    audio.addEventListener('characteristicvaluechanged', (e) => this.handleAudio(new Uint8Array(e.target.value.buffer)));
    await audio.startNotifications();
    this.control = await service.getCharacteristic(CONTROL);
    try {
      const status = await service.getCharacteristic(STATUS);
      status.addEventListener('characteristicvaluechanged', (e) => this.handleStatus(new Uint8Array(e.target.value.buffer)));
      await status.startNotifications();
      this.handleStatus(new Uint8Array((await status.readValue()).buffer));
    } catch { /* older firmware without STATUS */ }
    this.setState({ status: 'connected' });
    if (this.wantStream) await this.startStreaming();
  }

  async handleDisconnect() {
    this.streaming = false;
    if (this.buttonDown) { this.buttonDown = false; this.onButton('up'); }
    if (this.manualDisconnect || !this.device) { this.setState({ status: 'off' }); return; }
    // Walked out of range or the pod rebooted: keep trying quietly.
    this.setState({ status: 'connecting' });
    for (let i = 0; i < 20 && !this.manualDisconnect; i++) {
      await new Promise((r) => setTimeout(r, Math.min(30000, 2000 * (i + 1))));
      try { await this.connectTo(this.device); return; } catch { /* try again */ }
    }
    this.setState({ status: 'off' });
  }

  disconnect() {
    this.manualDisconnect = true;
    this.wantStream = false;
    try { if (this.device && this.device.gatt.connected) this.device.gatt.disconnect(); } catch { /* gone */ }
    this.setState({ status: 'off', battery: null });
  }

  async write(cmd) {
    if (!this.control) return;
    try { await this.control.writeValueWithResponse(new Uint8Array([cmd])); } catch { /* pod busy or gone */ }
  }

  /** Ask the pod to start sending microphone audio. */
  async startStreaming() {
    this.wantStream = true;
    this.ensureAudioGraph();
    if (!this.connected) return;
    this.adpcm.reset();
    this.lastSeq = -1;
    this.streaming = true;
    await this.write(0x01);
  }

  async stopStreaming() {
    this.wantStream = false;
    this.streaming = false;
    await this.write(0x02);
  }

  bookmark() { return this.write(0x03); }

  ensureAudioGraph() {
    if (this.ctx) return;
    this.ctx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: SAMPLE_RATE });
    this.dest = this.ctx.createMediaStreamDestination();
    this.playhead = 0;
  }

  handleAudio(bytes) {
    const pkt = decodeAudioPacket(bytes, this.adpcm, this.lastSeq);
    if (!pkt || !this.ctx) return;
    this.lastSeq = pkt.seq;
    this.lastAudioAt = Date.now();
    const f = new Float32Array(pkt.pcm.length);
    for (let i = 0; i < f.length; i++) f[i] = pkt.pcm[i] / 32768;
    const buf = this.ctx.createBuffer(1, f.length, SAMPLE_RATE);
    buf.copyToChannel(f, 0);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.dest);
    // Queue packets back to back; if Bluetooth stalled, restart a little ahead to avoid clicks.
    const now = this.ctx.currentTime;
    if (this.playhead < now || this.playhead > now + 1) this.playhead = now + 0.05;
    src.start(this.playhead);
    this.playhead += buf.duration;
  }

  handleStatus(bytes) {
    if (!bytes.length) return;
    const flags = bytes.length > 1 ? bytes[1] : 0;
    this.setState({ battery: bytes[0] <= 100 ? bytes[0] : null, charging: !!(flags & 2) }); // 255 = no battery sensor
    const down = !!(flags & 1);
    if (down !== this.buttonDown) {
      this.buttonDown = down;
      this.onButton(down ? 'down' : 'up');
    }
  }
}
