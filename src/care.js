// care.js — the memory-care logic: "did I take it?", "did I eat lunch?", repeated questions,
// daily routine, orientation and the digest sent to family. Pure functions (no DOM), tested in
// tests/care.test.mjs.
//
// Honesty rules:
// 1. Echo only knows what it was told. If nobody confirmed a tablet, Echo never says "you did not
//    take it" (they may have). It says "I have no record" and tells them NOT to take a second one
//    until family or the pill box confirms. That is the safe default against double doses.
// 2. Something OVERHEARD during all-day listening ("I took my tablet" said by anyone in the room) is
//    only a hint. It never marks a tablet as taken, so a reminder is never silenced by someone else's
//    words. Only the wearer telling Echo directly, a reminder's Done, or the pod button confirm it.

import { norm, topicWords, hasFuzzy, similar, knCanon } from './understand.js';

export const dayKeyOf = (d = new Date()) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

const MED_WORDS = ['tablet', 'tablets', 'medicine', 'medicines', 'dawai', 'dawa', 'goli', 'pill', 'pills', 'dose', 'capsule', 'syrup', 'injection', 'insulin', 'दवा', 'दवाई', 'गोली'];
const VERBS = ['take', 'taken', 'took', 'had', 'have', 'eat', 'ate', 'eaten', 'li', 'liya', 'le', 'kha', 'khaya', 'khayi', 'did', 'done', 'kiya', 'kar', 'your', 'mera', 'meri', 'mere', 'apni', 'apna', 'wali', 'wala'];
const GENERIC = new Set(['it', 'already', 'just', 'today', 'again', 'now', 'kya', 'ya', 'nahi', ...VERBS, ...MED_WORDS]);
// "my morning tablet": the part of the day, not a name.
const PART_WORDS = { morning: [5, 12], subah: [5, 12], afternoon: [12, 17], dopahar: [12, 17], evening: [17, 21], shaam: [17, 21], sham: [17, 21], night: [21, 29], raat: [21, 29] };

const dueMs = (time, now) => {
  const [hh, mm] = time.split(':').map(Number);
  const d = new Date(now);
  d.setHours(hh, mm, 0, 0);
  return d.getTime();
};

export const isMedicineLike = (name) => MED_WORDS.some((w) => hasFuzzy(norm(name), norm(w)));

const inPart = (time, [from, to]) => {
  const h = Number(time.split(':')[0]);
  return (h >= from && h < to) || (h + 24 >= from && h + 24 < to);
};

/** Which of today's reminders does "my BP tablet" / "it" / "my morning tablet" / "the plant" mean? */
function pool(meds, topic, now) {
  const key = dayKeyOf(new Date(now));
  const today = meds.filter((m) => !m.once || m.once === key);
  const all = topicWords(topic).map(knCanon); // Kannada "ಮಾತ್ರೆ" counts as "tablet"
  const parts = all.filter((w) => PART_WORDS[w]).map((w) => PART_WORDS[w]);
  const words = all.filter((w) => !GENERIC.has(w) && !PART_WORDS[w]);
  const mentionsMedicine = all.some((w) => MED_WORDS.includes(w));
  let list = words.length ? today.filter((m) => words.some((w) => hasFuzzy(norm(m.name), w))) : [];
  // "my tablet", "dawai", "my blood pressure tablet" (no reminder called that): all medicine reminders.
  if (!list.length && (!words.length || mentionsMedicine)) list = today.filter((m) => isMedicineLike(m.name));
  if (parts.length) list = list.filter((m) => parts.some((p) => inPart(m.time, p)));
  return list;
}

/** State of one reminder today. */
export function statusOf(m, medState, now = Date.now()) {
  const key = dayKeyOf(new Date(now));
  const st = (medState[m.id] || {})[key] || { attempts: 0, status: null };
  const due = dueMs(m.time, now);
  const state = st.status === 'taken' ? 'taken'
    : st.status === 'missed' ? 'missed'
      : st.attempts > 0 ? 'unanswered'
        : now < due ? 'upcoming' : 'unrecorded';
  return { id: m.id, name: m.name, time: m.time, state, at: st.takenAt || null, via: st.via || null, heardAt: st.heard ? st.heard.at : null };
}

/**
 * State of each matching reminder today.
 *  taken       confirmed (Done, pod button, or the wearer telling Echo "I took my tablet")
 *  missed      it rang twice and nobody answered
 *  unanswered  it rang once, no answer yet
 *  unrecorded  its time has passed and Echo has no confirmation
 *  upcoming    not due yet
 * heardAt is set when "I took it" was overheard but not confirmed.
 */
export function doseStatus(meds, medState, topic, now = Date.now()) {
  return pool(meds, topic, now).map((m) => statusOf(m, medState, now)).sort((a, b) => a.time.localeCompare(b.time));
}

/**
 * "I took my BP tablet" told to Echo: mark the matching reminder taken. Returns what was marked.
 * Prefers a dose that is already due (overdue) over one that is coming up.
 * via 'overheard' only leaves a hint and marks nothing.
 */
export function markTaken(meds, medState, topic, now = Date.now(), via = 'told') {
  const key = dayKeyOf(new Date(now));
  const open = doseStatus(meds, medState, topic, now).filter((x) => x.state !== 'taken' && dueMs(x.time, now) <= now + 4 * 3600000);
  if (!open.length) return [];
  const rank = (x) => (x.state === 'upcoming' ? 1 : 0);
  const x = open.sort((a, b) => rank(a) - rank(b) || Math.abs(dueMs(a.time, now) - now) - Math.abs(dueMs(b.time, now) - now))[0];
  medState[x.id] = medState[x.id] || {};
  const st = (medState[x.id][key] = medState[x.id][key] || { attempts: 0, lastRing: 0, status: null });
  if (via === 'overheard') {
    st.heard = { at: now };
    return [{ ...x, hintOnly: true }];
  }
  st.status = 'taken';
  st.takenAt = now;
  st.via = via;
  return [x];
}

// ---------- activity log: "I had lunch" -> "Did I eat lunch?" ----------

// Words that mean the same thing, so "kya maine khana khaya" finds "I had lunch".
const CANON = [
  ['breakfast', ['breakfast', 'nashta', 'naashta', 'nasta']],
  ['lunch', ['lunch', 'dopahar']],
  ['dinner', ['dinner', 'supper', 'raat']],
  ['meal', ['eat', 'ate', 'eaten', 'food', 'meal', 'meals', 'khana', 'khaana', 'khaya', 'khayi', 'kha', 'bhojan']],
  ['tea', ['tea', 'chai', 'coffee']],
  ['bath', ['bath', 'bathe', 'bathed', 'shower', 'showered', 'naha', 'nahaya', 'nahayi', 'nahana', 'snan']],
  ['walk', ['walk', 'walked', 'sair', 'tehla', 'tahla', 'tehelna', 'ghoomne', 'ghooma']],
  ['call', ['call', 'called', 'phone', 'phoned', 'rang']],
  ['lock', ['lock', 'locked', 'band']],
  ['door', ['door', 'darwaza', 'darwaja', 'gate']],
  ['stove', ['stove', 'gas', 'chulha', 'burner']],
  ['water', ['water', 'watered', 'pani', 'paani']],
  ['brush', ['brush', 'brushed']],
  ['pay', ['pay', 'paid']],
  ['buy', ['buy', 'bought', 'kharida', 'liya']],
  ['clean', ['clean', 'cleaned', 'saaf']],
];
const MEALS = new Set(['breakfast', 'lunch', 'dinner']);
const ACT_STOP = new Set(['i', 'my', 'the', 'a', 'an', 'to', 'with', 'for', 'of', 'and', 'ka', 'ki', 'ke', 'ko', 'ne', 'se', 'maine', 'mene', 'main', 'mai', 'have', 'had', 'took', 'taken', 'take', 'did', 'done', 'kiya', 'liya', 'li', 'kar', 'le', 'diya', 'di', 'hai', 'tha', 'thi', 'just', 'already', 'today', 'aaj', 'go', 'went', 'gone', 'some', 'your', 'our', 'mera', 'meri', 'mere', 'apna', 'apni', 'off', 'on', 'it', 'kya', 'ya', 'nahi', 'gaya', 'gayi', 'ho']);

/** Canonical tokens: "dopahar ka khana khaya" -> {lunch, meal}; "called Meena" -> {call, meena}. */
export function activityTokens(text) {
  const out = new Set();
  for (const raw of norm(text).split(' ')) {
    const w = knCanon(raw);
    if (!w || ACT_STOP.has(w)) continue;
    const hit = CANON.find(([, words]) => words.includes(w));
    const tok = hit ? hit[0] : w;
    out.add(tok);
    if (MEALS.has(tok)) out.add('meal');
  }
  return out;
}

/** Does a question ("eat lunch") match something done ("had lunch")? Specific words must all match. */
export function activityMatches(question, done) {
  const q = activityTokens(question);
  const a = done instanceof Set ? done : activityTokens(done);
  if (!q.size || !a.size) return false;
  const specific = [...q].filter((x) => x !== 'meal');
  if (!specific.length) return a.has('meal');
  return specific.every((x) => a.has(x) || [...a].some((y) => similar(x, y)));
}

export function logActivity(state, text, now = Date.now(), via = 'told') {
  state.activities = state.activities || [];
  const item = { t: now, text: text.trim(), via };
  state.activities.unshift(item);
  if (state.activities.length > 300) state.activities.length = 300;
  return item;
}

/** Today's activities matching a question, newest first. */
export function findActivity(state, question, now = Date.now()) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  return (state.activities || []).filter((x) => x.t >= start.getTime() && x.t <= now && activityMatches(question, x.text));
}

/** Open to-dos and routine steps that a statement like "I paid the electricity bill" completes. */
export function completedBy(text, todos) {
  const a = activityTokens(text);
  return todos.filter((x) => activityMatches(x.text, a));
}

// ---------- repeated questions ----------

/** Count how often the same thing was asked today. Returns the new count. */
export function bumpRepeat(repeats, key, label, now = Date.now()) {
  const day = dayKeyOf(new Date(now));
  const days = Object.keys(repeats).sort((a, b) => (a < b ? 1 : -1));
  days.slice(7).forEach((k) => { delete repeats[k]; });
  repeats[day] = repeats[day] || {};
  const r = (repeats[day][key] = repeats[day][key] || { label, count: 0 });
  r.count++;
  r.last = now;
  return r.count;
}

export function topRepeats(repeats, now = Date.now(), min = 2) {
  const today = repeats[dayKeyOf(new Date(now))] || {};
  return Object.values(today).filter((r) => r.count >= min).sort((a, b) => b.count - a.count).slice(0, 5).map(({ label, count }) => ({ label, count }));
}

// ---------- daily routine ----------

export const routineProgress = (routine, done = {}) => ({
  done: routine.steps.filter((s) => done[s.id]).length,
  total: routine.steps.length,
});

export const nextStep = (routine, done = {}) => routine.steps.find((s) => !done[s.id]) || null;

/** The routine to show now: the latest one whose time has come and isn't finished, else the next one. */
export function currentRoutine(routines, now = Date.now(), doneToday = {}) {
  const started = routines.filter((r) => dueMs(r.time, now) <= now).sort((a, b) => dueMs(b.time, now) - dueMs(a.time, now));
  const open = started.find((r) => nextStep(r, doneToday));
  if (open) return open;
  const later = routines.filter((r) => dueMs(r.time, now) > now).sort((a, b) => dueMs(a.time, now) - dueMs(b.time, now))[0];
  return later || started[0] || null;
}

// ---------- orientation ----------

export function partOfDay(hour) {
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 21) return 'evening';
  return 'night';
}

// ---------- digest for family ----------

/** Note titles can hold private details ("…number is 98450 12345"): quick notes show no title, digits are masked. */
export const safeTitle = (n) => (n.kind === 'quick' ? 'Quick note' : String(n.title).replace(/\d[\d\s-]{2,}\d/g, '•••'));

/**
 * What family sees. Counts, conversation topics and statuses only: never transcripts or recordings.
 * state = the patient's app state; now = a timestamp.
 */
export function buildFamilyDigest(state, now = Date.now()) {
  const key = dayKeyOf(new Date(now));
  const from = new Date(now);
  from.setHours(0, 0, 0, 0);
  const start = from.getTime();
  const notes = state.notes.filter((n) => n.t >= start);
  const meds = state.medicines.filter((m) => !m.once || m.once === key).map((m) => {
    const x = statusOf(m, state.medState || {}, now);
    return { name: m.name, time: m.time, state: x.state, at: x.at, heardAt: x.heardAt, by: m.by || null };
  }).sort((a, b) => a.time.localeCompare(b.time));
  const routines = (state.routines || []).map((r) => ({ name: r.name, ...routineProgress(r, (state.routineDone || {})[key] || {}) }));
  const alerts = (state.log || []).filter((e) => e.type === 'lost' && e.t >= start).map((e) => ({ t: e.t, text: e.text }));
  const activities = (state.activities || []).filter((a) => a.t >= start).slice(0, 12).map((a) => ({ t: a.t, text: a.text.replace(/\d[\d\s-]{2,}\d/g, '•••'), heard: a.via === 'overheard' }));
  const messages = (state.messages || []).slice(0, 10).map((m) => ({ by: m.by, t: m.t, heardAt: m.heardAt || null }));
  const flags = [];
  const missed = meds.filter((m) => m.state === 'missed' || m.state === 'unrecorded' || m.state === 'unanswered');
  if (missed.length) flags.push(`${missed.length} reminder${missed.length > 1 ? 's' : ''} with no confirmation: ${missed.map((m) => m.name).join(', ')}`);
  const rep = topRepeats(state.repeats || {}, now, 3);
  if (rep.length) flags.push(`Asked several times today: ${rep.map((r) => `${r.label} (${r.count}×)`).join(', ')}`);
  if (alerts.length) flags.push(`${alerts.length} “I'm lost” alert${alerts.length > 1 ? 's' : ''} today`);
  return {
    name: (state.profile && state.profile.name) || '',
    day: key,
    notes: { count: notes.length, titles: notes.slice(0, 8).map(safeTitle) },
    todos: { open: state.notes.flatMap((n) => n.todos).filter((x) => !x.done).length, done: state.notes.flatMap((n) => n.todos).filter((x) => x.doneAt && x.doneAt >= start).length },
    meds,
    routines,
    activities,
    messages,
    repeats: topRepeats(state.repeats || {}, now, 2),
    alerts,
    flags,
    generatedAt: now,
  };
}
