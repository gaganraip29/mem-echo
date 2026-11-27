// store.js — everything stays in this browser (IndexedDB). No server, no account.
import { buildNote } from './notes.js';
// Internal names say medicines/visits; in the app they are general reminders and recorded conversations.

const DB_NAME = 'echo-yaad';
const STORE = 'kv';
let dbPromise = null;

function db() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

async function tx(mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(STORE, mode);
    const s = t.objectStore(STORE);
    const req = fn(s);
    t.oncomplete = () => resolve(req ? req.result : undefined);
    t.onerror = () => reject(t.error);
  });
}

export const kvGet = (key) => tx('readonly', (s) => s.get(key));
export const kvSet = (key, value) => tx('readwrite', (s) => s.put(value, key));
export const kvDel = (key) => tx('readwrite', (s) => s.delete(key));
export const kvKeys = () => tx('readonly', (s) => s.getAllKeys());

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// ---------- audio clips ----------

export async function saveClip(blob) {
  if (!blob || !blob.size) return null;
  const id = 'clip:' + uid();
  await kvSet(id, blob);
  return id;
}
export const getClip = (id) => (id ? kvGet(id) : Promise.resolve(null));
export const deleteClip = (id) => (id ? kvDel(id) : Promise.resolve());

// ---------- app state ----------

function svgAvatar(text, bg) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" fill="${bg}"/><text x="200" y="250" font-size="170" text-anchor="middle" fill="#fff" font-family="Arial, sans-serif" font-weight="bold">${text}</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

function pillPicture() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" fill="#fdf4e7"/><defs><clipPath id="c"><rect x="90" y="150" width="220" height="100" rx="50"/></clipPath></defs><g transform="rotate(-30 200 200)"><g clip-path="url(#c)"><rect x="90" y="150" width="110" height="100" fill="#fff"/><rect x="200" y="150" width="110" height="100" fill="#ea580c"/></g><rect x="90" y="150" width="220" height="100" rx="50" fill="none" stroke="#c2410c" stroke-width="8"/></g></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

function plantPicture() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" fill="#ecfdf5"/><path d="M200 300 C200 230 200 200 200 150" stroke="#15803d" stroke-width="12" fill="none"/><ellipse cx="160" cy="170" rx="50" ry="26" fill="#22c55e" transform="rotate(-30 160 170)"/><ellipse cx="240" cy="150" rx="50" ry="26" fill="#16a34a" transform="rotate(30 240 150)"/><ellipse cx="200" cy="110" rx="26" ry="44" fill="#22c55e"/><path d="M130 290 h140 l-20 70 h-100 z" fill="#c2410c"/></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

export function bellPicture() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" fill="#fff7ed"/><path d="M200 90 c-55 0 -90 40 -90 95 v60 l-30 40 h240 l-30 -40 v-60 c0 -55 -35 -95 -90 -95z" fill="#ea580c"/><circle cx="200" cy="310" r="26" fill="#c2410c"/></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

/** Two example notes, made by the real note engine, so the demo shows what a recording turns into. */
function demoNotes(yesterdayEvening) {
  const convo = [
    'Hello Mausi, how are you feeling today',
    "Sunday is Arjun's birthday so we are having lunch at our house at 1 pm",
    'Please bring your old photo album, Arjun wants to see it',
    "Don't forget to take your BP tablet before you leave",
    'Priya will pick you up on Sunday at 11 in the morning',
    'Also the electrician Ramesh will come tomorrow at 10 to fix the fan',
  ];
  const a = buildNote(convo, { people: ['Meena', 'Priya', 'Arjun'] });
  const quick = ['The electrician Ramesh number is 98450 12345'];
  const b = buildNote(quick, { kind: 'quick' });
  const doctor = [
    'Doctor said the knee is much better now',
    'You must walk for 20 minutes every morning',
    'Take the calcium tablet after lunch for one month',
    'Come back for a check up on 15 December',
  ];
  const c = buildNote(doctor, { people: ['Meena', 'Priya', 'Arjun'] });
  const chat = [
    'Ramesh called, the fan is fixed and the bill is 450 rupees',
    'He said the kitchen light also needs a new switch',
    'He will come back on Monday morning to change it',
  ];
  const d = buildNote(chat, { people: ['Meena', 'Priya', 'Arjun', 'Ramesh'] });
  const mk = (built, segments, kind, t) => ({
    id: uid(), t, kind, title: built.title, summary: built.summary, ai: false, people: built.people || [],
    todos: built.todos.map((text) => ({ id: uid(), text, done: false })),
    reminderIds: [], segments, transcript: segments.join('. '), clipId: null, clipIds: [],
  });
  const now = Date.now();
  return [
    mk(d, chat, 'conversation', now - 50 * 60000),
    mk(c, doctor, 'conversation', now - 3 * 3600000),
    mk(a, convo, 'conversation', yesterdayEvening - 1800000),
    mk(b, quick, 'quick', yesterdayEvening - 7200000),
  ];
}

export function demoState() {
  const now = Date.now();
  const yesterday7pm = new Date();
  yesterday7pm.setDate(yesterday7pm.getDate() - 1);
  yesterday7pm.setHours(19, 0, 0, 0);
  return {
    version: 5,
    profile: { name: 'Meena', address: '14 Lake View Road, Indiranagar, Bengaluru', livesWith: 'You live at home with your husband Suresh. Your daughter Priya visits every Sunday.' },
    routines: defaultRoutines(),
    routineDone: {},
    routinePrompted: {},
    repeats: {},
    activities: [],
    messages: [],
    caregiver: { name: 'Priya', relation: 'daughter', phone: '' },
    pin: '1234',
    settings: { lang: 'en', retryMinutes: 5, saveClips: true, splitSeconds: 45, familyLink: true, pairCode: pairCode() },
    people: [
      { id: uid(), name: 'Meena', aliases: 'मीना, meena ji', relation: 'niece', fact: 'She lives in Pune and visits on Sundays.', photo: svgAvatar('M', '#7c3aed'), clipId: null },
      { id: uid(), name: 'Priya', aliases: 'प्रिया', relation: 'daughter', fact: 'She lives in Bengaluru and calls every evening.', photo: svgAvatar('P', '#0f766e'), clipId: null },
    ],
    medicines: [
      { id: uid(), name: 'Take your BP tablet', time: '09:00', photo: pillPicture(), clipId: null },
      { id: uid(), name: 'Water the tulsi plant', time: '18:00', photo: plantPicture(), clipId: null },
    ],
    notes: demoNotes(yesterday7pm.getTime()),
    items: [
      { id: uid(), phrase: 'keys', key: 'keys', canon: 'keys', place: 'on the hook near the door', transcript: 'I kept my keys on the hook near the door', clipId: null, t: yesterday7pm.getTime(), history: [], status: 'ok' },
    ],
    log: [
      { id: uid(), t: yesterday7pm.getTime(), type: 'item_saved', text: 'Saved: keys — on the hook near the door' },
    ],
    medState: {},
    createdAt: now,
  };
}

export const pairCode = () => String(100000 + Math.floor(Math.random() * 900000));

export function defaultRoutines() {
  return [
    { id: uid(), name: 'Morning', time: '08:00', steps: ['Wash your face and brush your teeth', 'Have your breakfast', 'Take your BP tablet', 'Open the curtains and drink some water'].map((text) => ({ id: uid(), text })) },
    { id: uid(), name: 'Evening', time: '20:00', steps: ['Have your dinner', 'Take your night tablet', 'Brush your teeth', 'Lock the door and switch off the stove'].map((text) => ({ id: uid(), text })) },
  ];
}

/** Older saved data keeps working: add the memory-care fields instead of wiping everything. */
function upgrade(s) {
  if (!s) return null;
  if (s.version === 4) {
    Object.assign(s, { version: 5, profile: { name: '', address: '', livesWith: '' }, routines: defaultRoutines(), routineDone: {}, routinePrompted: {}, repeats: {}, activities: [], messages: [] });
    s.settings = { familyLink: true, pairCode: pairCode(), ...s.settings };
  }
  return s.version === 5 ? s : null;
}

export async function loadState() {
  return upgrade(await kvGet('state'));
}

export const saveState = (state) => kvSet('state', state);

export async function resetAll() {
  const keys = await kvKeys();
  await Promise.all(keys.map((k) => kvDel(k)));
}

/** Remove clips older than `days` that nothing important points to. */
export async function cleanupClips(state, days = 14) {
  const keep = new Set();
  state.items.forEach((i) => { keep.add(i.clipId); (i.history || []).forEach((h) => keep.add(h.clipId)); });
  state.people.forEach((p) => keep.add(p.clipId));
  state.medicines.forEach((m) => keep.add(m.clipId));
  (state.notes || []).forEach((n) => { keep.add(n.clipId); (n.clipIds || []).forEach((id) => keep.add(id)); });
  const cutoff = Date.now() - days * 86400000;
  let changed = false;
  for (const e of state.log) {
    if (e.clipId && !keep.has(e.clipId) && e.t < cutoff) {
      await deleteClip(e.clipId);
      e.clipId = null;
      changed = true;
    }
  }
  return changed;
}
