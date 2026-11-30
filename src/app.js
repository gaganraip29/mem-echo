// app.js — Echo Yaad: a record-first voice memory assistant, like an AI pendant.
// Echo listens through the day and writes every conversation down as a note (title, summary,
// to-dos, people), turns to-dos with times into reminders, and answers questions about your day:
// "What happened today?", "What do I need to do?", "What did Priya say?", "Where are my glasses?".

import { classify, detectLang, yesNo, itemKey, itemCanon, itemLabel, norm, extractSave, searchNotes, isQuestion, similar, topicWords } from './understand.js';
import { buildNote, noteText, matchingSentences, bestAnswer } from './notes.js';
import { doseStatus, markTaken, bumpRepeat, currentRoutine, nextStep, routineProgress, partOfDay, buildFamilyDigest, isMedicineLike, logActivity, findActivity, completedBy, activityMatches } from './care.js';
import { aiSummary } from './ai.js';
import { t, whenWords, clockWords, dayHeader, hhmmWords, LANGS, localeOf } from './i18n.js';
import { createListener, speechInputSupported, recordingSupported, unlockAudio, speak, stopSpeaking, playBlob, startRingtone, recordClip, trackRecognitionSupported, audio, detectEngine, engineInfo, preferBrowserSpeech, usesEchoModel } from './voice.js';
import { EchoPod, bluetoothSupported } from './pod.js';
import { loadState, saveState, demoState, saveClip, getClip, deleteClip, cleanupClips, resetAll, uid, bellPicture } from './store.js';

// ---------- state ----------

let S = null; // persisted
const ui = {
  mode: 'idle', // idle | listening | busy
  autoListen: 0,
  awaiting: null, // { type: 'confirm', pending } | { type: 'call' } | { type: 'undo', noteId }
  saveTries: 0,
  lastPending: null,
  ringing: null, // { med, token }
  capture: null, // all-day listening: { on, paused, listener, segments, blobs, lastAt, count }
  levelLog: [],
  gen: 0, // bumps whenever the user interrupts; long replies stop when it changes
};

const pod = new EchoPod(); // optional clip-on mic + button; the app works fully without it

const $ = (sel) => document.querySelector(sel);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Demo links (#shot=…) run on in-memory demo data and never touch the person's stored data.
const SHOT_MODE = typeof location !== 'undefined' && /^#shot=/.test(location.hash);
const persist = () => (SHOT_MODE ? Promise.resolve() : saveState(S));
const L = () => (LANGS.includes(S.settings.lang) ? S.settings.lang : 'en');
const LANG_NAMES = { en: 'English', hi: 'हिंदी', kn: 'ಕನ್ನಡ' };
const nextLang = (lang) => LANGS[(LANGS.indexOf(lang) + 1) % LANGS.length];
const cg = () => S.caregiver.name || 'family';
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** Tiny DOM helper: h('div', { class: 'x', onclick }, 'text', child) */
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : String(kid));
  return el;
}

// ---------- reply area ----------

function setReply({ text, card = null, actions = [], heard = null }) {
  $('#reply-text').textContent = text || '';
  $('#reply-card').replaceChildren(...(card ? [card] : []));
  $('#reply-actions').replaceChildren(...actions);
  $('#heard').textContent = heard ? `${t(L()).youSaid}: “${heard}”` : '';
  $('#reply').hidden = !(text || card || heard);
  // On a phone the answer sits below the buttons: bring it into view so it can be read, not only heard.
  const box = $('#reply');
  if (!box.hidden && $('#home') && !$('#home').hidden) {
    const r = box.getBoundingClientRect();
    if (r.top > innerHeight * 0.6 || r.bottom < 0) box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

async function reply(text, lang, opts = {}) {
  text = cap(text);
  setReply({ text, ...opts });
  await speak(text, lang);
}

/** User spoke, typed or tapped while Echo was talking: stop talking. */
function interrupt() {
  stopSpeaking();
  ui.gen++;
  ui.mode = 'idle';
}

function tapAnswer(res) {
  if (ui.mode === 'listening') return;
  if (ui.mode === 'busy') interrupt();
  return handleInput(res);
}

function yesNoButtons(lang) {
  return [
    h('button', { class: 'big-btn yes', onclick: () => tapAnswer({ text: { hi: 'haan', kn: 'ಹೌದು' }[lang] || 'yes', confidence: null, typed: true }) }, t(lang).yes),
    h('button', { class: 'big-btn no', onclick: () => tapAnswer({ text: 'no', confidence: null, typed: true }) }, t(lang).no),
  ];
}

function callButton(lang) {
  return h('button', { class: 'big-btn call', onclick: () => callCaregiver(lang) }, '📞 ' + t(lang).call(cg()));
}

async function callCaregiver(lang) {
  ui.awaiting = null;
  if (S.caregiver.phone) {
    await reply(t(lang).calling(cg()), lang);
    window.location.href = 'tel:' + S.caregiver.phone.replace(/[^\d+]/g, '');
  } else {
    await reply(t(lang).noPhone(cg()), lang);
  }
}

// ---------- main voice handler (the Tell / Ask button and typing) ----------

const CANCEL_STRONG = /\s(cancel|undo|delete|remove|hata do|hatao|mita do|never mind|nevermind|chhodo|कैंसल|हटा दो)\s/;
const CANCEL_WORDS = ['cancel', 'undo', 'delete', 'remove', 'wrong', 'galat', 'hata do', 'hatao', 'mita do', 'कैंसल', 'हटा दो', 'गलत'];

async function onUtterance({ text, confidence, blob = null, error = null, typed = false }) {
  const uiLang = L();
  if (error === 'not-allowed' || error === 'service-not-allowed') return reply(t(uiLang).micBlocked, uiLang);
  if (error === 'audio-capture' && S.settings.saveClips && !text) {
    // Some phones can't record and recognise at the same time: fall back to recognition only.
    S.settings.saveClips = false;
    await persist();
    return reply(t(uiLang).notCaught, uiLang);
  }
  if (!text || (confidence != null && confidence < 0.6)) {
    if (ui.awaiting && ui.awaiting.type === 'confirm') return reply(t(uiLang).yesOrNo, uiLang, { heard: text || null, actions: yesNoButtons(uiLang), card: pendingCard(ui.awaiting.pending, uiLang) });
    if (ui.saveTries > 0 && blob && ui.lastPending) return failedSaveTry(uiLang, await saveClip(blob), text);
    return reply(t(uiLang).notCaught, uiLang, { heard: text || null });
  }

  // Typed English in a Hindi or Kannada app still gets its answer in the app's language.
  const lang = typed ? (detectLang(text) !== 'en' ? detectLang(text) : uiLang) : detectLang(text);
  const clipId = blob ? await saveClip(blob) : null;
  const heard = typed ? null : text;

  // A reminder is ringing: only "done" matters.
  if (ui.ringing) {
    const r = classify(text, { ringing: true });
    if (r.intent === 'medicine_done') return reminderDone(lang);
    return reply(t(lang).medWait, lang, { heard });
  }

  // Just made a note: "cancel" removes it.
  if (ui.awaiting && ui.awaiting.type === 'undo') {
    const noteId = ui.awaiting.noteId;
    ui.awaiting = null;
    const n = norm(text);
    if (yesNo(text) === 'no' || CANCEL_WORDS.some((w) => (' ' + n + ' ').includes(' ' + norm(w) + ' '))) return undoNote(noteId, lang);
  }

  // Waiting for yes/no on "where I kept it" read-back.
  if (ui.awaiting && ui.awaiting.type === 'confirm') {
    const yn = yesNo(text);
    const pending = ui.awaiting.pending;
    if (CANCEL_STRONG.test(' ' + norm(text) + ' ')) {
      ui.awaiting = null; ui.lastPending = null; ui.saveTries = 0;
      return reply(t(lang).notSaved, lang, { heard });
    }
    if (yn === 'yes') return commitSave(pending, lang);
    if (yn === 'no') { ui.awaiting = null; return failedSaveTry(lang, pending.clipId, pending.transcript); }
    const again = classify(text);
    if (again.intent === 'unknown' || again.intent === 'empty') return reply(t(lang).yesOrNo, lang, { heard, actions: yesNoButtons(lang), card: pendingCard(pending, lang) });
    ui.awaiting = null; // a different clear request: drop the read-back and answer it
  }

  // Offered to call the family.
  if (ui.awaiting && ui.awaiting.type === 'call') {
    const yn = yesNo(text);
    ui.awaiting = null;
    if (yn === 'yes') return callCaregiver(lang);
    if (yn === 'no') return reply(t(lang).okay, lang);
  }

  const r = classify(text);
  if (r.clean) text = r.clean; // "Hey Echo, …" is not part of the note
  ui.saveTries = r.intent === 'save_item' ? ui.saveTries : 0;

  // Asking the same thing again and again is normal with memory loss: answer kindly every time,
  // never scold, and let family see it in the digest.
  // Dementia-care guidance: never point out that a question was already asked. Answer as if it is new.
  // When an orientation question keeps coming back (often a sign of worry), add calm reassurance.
  const rk = repeatKey(r);
  let repeatCount = 0;
  if (rk) {
    repeatCount = bumpRepeat(S.repeats, rk.key, rk.label);
    if (repeatCount === 3 || repeatCount === 6) log('repeat', `Asked ${repeatCount} times today: ${rk.label}`);
    await persist();
  }
  ui.reassure = repeatCount >= 3 && ['what_day', 'where_am_i', 'who_lives', 'routine'].includes(r.intent);

  switch (r.intent) {
    case 'about': return reply(t(lang).about + ' ' + (usesEchoModel(localeOf(lang)) ? t(lang).aboutEcho(engineInfo().model) : t(lang).aboutBrowser), lang, { heard });
    case 'did_take': return handleDidTake(r, lang, heard);
    case 'took_it': return handleDone(r.topic, text, lang, heard);
    case 'messages': return playMessages(lang);
    case 'what_day': return handleWhatDay(lang, heard);
    case 'where_am_i': return reply(calm(S.profile.address ? t(lang).youAreAt(S.profile.address) : t(lang).noAddress(cg()), lang), lang, { heard });
    case 'who_lives': return reply(calm(S.profile.livesWith || t(lang).noAddress(cg()), lang), lang, { heard });
    case 'routine': return handleRoutine(lang, heard);
    case 'lost': return showLost(lang);
    case 'ack': return reply(t(lang).okay, lang, { heard });
    // Undo of the note just made is handled above (ui.awaiting.undo). A bare "no" or "cancel" later
    // must never delete anything.
    case 'cancel': return reply(CANCEL_STRONG.test(' ' + norm(text) + ' ') ? t(lang).nothingToCancel : t(lang).okay, lang, { heard });
    case 'record_start': return startCapture();
    case 'record_stop': return stopCapture();
    case 'todos': return handleTodos(lang, heard);
    case 'save_item': return handleSave(r, text, clipId, lang, heard);
    case 'find_item': return handleFind(r.phrase, lang, heard);
    case 'who_is': return handleWho(r.name, lang, heard);
    case 'today': return handleToday(lang, heard, r.offset || 0);
    case 'ask_note': return handleAsk(r.topic, lang, heard);
    case 'save_note': return quickNote(original(text, r.note), clipId, lang, heard);
    case 'set_reminder': return quickNote(text, clipId, lang, heard, r);
    default:
      if (isQuestion(text)) return handleAsk(text, lang, heard);
      // Anything else is something to remember: note it straight away.
      return quickNote(text, clipId, lang, heard);
  }
}

// ---------- notes: the heart of the app ----------

/** Recover the user's own capitals ("level B2", "Meena") for a phrase found in normalised text. */
function original(text, phrase) {
  const i = text.toLowerCase().indexOf(phrase.toLowerCase());
  return i >= 0 ? text.slice(i, i + phrase.length) : phrase;
}

function reminderWhen(time, tomorrow = false) {
  const now = new Date();
  const d = new Date(now);
  if (time.inMinutes != null) d.setTime(now.getTime() + time.inMinutes * 60000);
  else d.setHours(time.hh, time.mm, 0, 0);
  if (tomorrow && time.inMinutes == null) d.setDate(d.getDate() + 1);
  else if (d.getTime() < now.getTime() - 60000) d.setDate(d.getDate() + 1); // already passed today -> tomorrow
  return d;
}

function hhmm(d) {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function whenLabel(d, lang) {
  return dayKey(d) === dayKey() ? t(lang).todayAt(clockWords(d, lang)) : t(lang).tomorrowAt(clockWords(d, lang));
}

/**
 * Make a note from speech and set its reminders.
 * override: { todos, reminders } from a direct "remind me…" command.
 */
async function createNote({ segments, kind, clipId = null, clipIds = [], override = null }) {
  const built = buildNote(segments, { people: S.people.map((p) => p.name), kind });
  if (override) Object.assign(built, override);
  const transcript = segments.join('. ');
  let summary = built.summary;
  let ai = false;
  if (kind === 'conversation') {
    const better = await aiSummary(transcript);
    if (better) { summary = better; ai = true; }
  }
  const note = {
    id: uid(), t: Date.now(), kind, title: built.title, summary, ai,
    todos: built.todos.map((text) => ({ id: uid(), text, done: false })),
    reminderIds: [], segments, transcript, clipId, clipIds, people: built.people || [],
  };
  const set = [];
  for (const r of built.reminders) {
    if (!r.time || !r.what) continue;
    const when = reminderWhen(r.time, r.tomorrow);
    // A short quick note rings back in the person's own voice; a long conversation clip would not.
    const rem = { id: uid(), name: r.what, time: hhmm(when), once: dayKey(when), photo: bellPicture(), clipId: kind === 'quick' ? clipId : null, noteId: note.id };
    S.medicines.push(rem);
    note.reminderIds.push(rem.id);
    set.push({ what: r.what, when });
  }
  if (kind === 'conversation') {
    // "I took my BP tablet" overheard during the day may have been anyone in the room: keep it as a
    // hint for "did I take it?", never as a confirmation (the reminder still rings).
    segments.flatMap((seg) => String(seg).split(/(?<=[.?!])\s+/)).forEach((sent) => {
      const c = classify(sent);
      if (c.intent !== 'took_it') return;
      if (doseStatus(S.medicines, S.medState, c.topic).length) markTaken(S.medicines, S.medState, c.topic, Date.now(), 'overheard');
      else logActivity(S, sent, Date.now(), 'overheard');
    });
  }
  S.notes.unshift(note);
  log('note_saved', `Note: ${note.title}`, null, { title: note.title });
  await persist();
  renderHome();
  return { note, set };
}

async function quickNote(text, clipId, lang, heard, cmd = null) {
  // "Remember I kept the keys in the drawer" is really "where I kept it".
  const asItem = extractSave(text);
  if (!cmd && asItem && asItem.place && !/\b(need|have|must|remind)\b/i.test(text)) return handleSave(asItem, text, clipId, lang, heard);

  let override = null;
  if (cmd) {
    if (!cmd.what) return reply(t(lang).remindNoWhat, lang, { heard });
    const what = cap(original(text, cmd.what));
    override = { title: what, todos: [what], reminders: cmd.time ? [{ what, time: cmd.time, tomorrow: cmd.tomorrow }] : [] };
  }
  const { note, set } = await createNote({ segments: [text], kind: 'quick', clipId, override });
  const T = t(lang);
  let say = T.noted(note.title);
  if (set.length) say += ' ' + set.map((s) => T.willRemind(s.what, whenLabel(s.when, lang))).join(' ');
  else if (cmd) say += ' ' + T.todoNoTime;
  say += ' ' + T.sayCancel;
  ui.awaiting = { type: 'undo', noteId: note.id };
  await reply(say, lang, { heard, card: noteCard(note, lang), actions: [h('button', { class: 'big-btn no', onclick: () => tapAnswer({ text: 'cancel', confidence: null, typed: true }) }, '↶ ' + T.undo)] });
}

async function undoNote(noteId, lang) {
  removeNote(noteId);
  await persist();
  renderHome();
  await reply(t(lang).removed, lang);
}

function removeNote(noteId) {
  const note = S.notes.find((n) => n.id === noteId);
  if (!note) return;
  S.medicines = S.medicines.filter((m) => m.noteId !== noteId);
  S.notes = S.notes.filter((n) => n.id !== noteId);
  [note.clipId, ...(note.clipIds || [])].filter(Boolean).forEach((id) => deleteClip(id));
}

/** Play a note's recording (a conversation may be several clips in a row). */
async function playNote(note) {
  const ids = [note.clipId, ...(note.clipIds || [])].filter(Boolean);
  for (const id of ids) { if (!(await playBlob(await getClip(id)))) break; }
}

const hasAudio = (note) => !!(note.clipId || (note.clipIds && note.clipIds.length));

// ---------- listening all day (like an AI pendant) ----------
// Echo keeps listening and writes every conversation down as a note. When nobody has spoken for
// settings.splitSeconds, the conversation is closed and saved, and the next one starts.
// Saying "Echo, …" gives a command instead of being written down.

const WAKE = /^(?:hey\s+|hi\s+|ok\s+|okay\s+)?(?:echo|eco|ईको|इको)\b[\s,.!]*(.*)$/i;
const wordCount = (segs) => segs.join(' ').split(/\s+/).filter(Boolean).length;

async function startCapture({ sim = false } = {}) {
  const lang = L();
  if (ui.capture) return;
  if (!sim && !speechInputSupported()) { openTyping(); return reply(t(lang).noVoice, lang); }
  interrupt();
  ui.awaiting = null;
  ui.capture = { on: true, sim, paused: false, listener: null, segments: [], blobs: [], lastAt: Date.now(), startedAt: Date.now(), count: 0, live: '' };
  ui.capture.watch = setInterval(captureTick, 2000);
  if (pod.connected) await pod.startStreaming();
  try { if (navigator.wakeLock) ui.capture.wake = await navigator.wakeLock.request('screen'); } catch { /* keep going without it */ }
  log('capture_on', 'Started listening');
  setReply({});
  startBlock();
  renderCapture();
}

function startBlock() {
  const c = ui.capture;
  if (!c || !c.on || c.paused || c.listener || c.sim) return;
  c.listener = createListener({
    lang: localeOf(L()),
    continuous: true,
    wantClip: S.settings.saveClips,
    podStream: podStream(),
    names: knownNames(),
    onInterim: (txt) => { c.live = txt.slice(-160); renderCaptureLive(); },
    onSegment: onCaptureSegment,
  });
}

/** Stop the current recogniser and keep its audio. */
async function endBlock() {
  const c = ui.capture;
  const l = c && c.listener;
  if (!l) return;
  c.listener = null;
  l.stop();
  const res = await l.done;
  if (res.blob && res.blob.size) c.blobs.push(res.blob);
}

function onCaptureSegment(seg) {
  const c = ui.capture;
  if (!c) return;
  c.lastAt = Date.now();
  c.live = '';
  const wake = seg.trim().match(WAKE);
  if (wake) {
    const cmd = wake[1].trim();
    if (cmd) captureCommand(cmd);
    return;
  }
  if (classify(seg).intent === 'record_stop') { stopCapture(); return; }
  c.segments.push(seg);
  renderCaptureLive();
}

/** "Echo, remind me to call Meena at 8" while listening: answer it, then keep listening. */
async function captureCommand(text) {
  if (classify(text).intent === 'record_stop') return stopCapture();
  await handleInput({ text, confidence: null, typed: false });
}

async function captureTick() {
  const c = ui.capture;
  if (!c || c.paused || c.busy) return;
  const quiet = Date.now() - c.lastAt > (Number(S.settings.splitSeconds) || 45) * 1000;
  const tooLong = Date.now() - c.startedAt > 20 * 60000;
  if (!c.segments.length || !(quiet || tooLong)) return;
  c.busy = true;
  await endBlock();
  await saveCaptured();
  c.busy = false;
  startBlock();
}

/** Turn what was heard since the last note into a new note. */
async function saveCaptured() {
  const c = ui.capture;
  const segments = c.segments;
  const blobs = c.blobs;
  c.segments = [];
  c.blobs = [];
  c.startedAt = Date.now();
  if (wordCount(segments) < 4) return null; // a cough or "hmm" is not a note
  const clipIds = [];
  for (const b of blobs) clipIds.push(await saveClip(b));
  const { note } = await createNote({ segments, kind: 'conversation', clipIds });
  c.count++;
  c.lastNote = note.title;
  renderCapture();
  return note;
}

/** Pause listening (Echo is about to speak, ring or use the mic). Returns true if it paused. */
async function pauseCapture() {
  const c = ui.capture;
  if (!c || c.paused) return false;
  c.paused = true;
  await endBlock();
  renderCapture();
  return true;
}

function resumeCapture() {
  const c = ui.capture;
  if (!c || !c.on || !c.paused || c.userPaused) return;
  c.paused = false;
  startBlock();
  renderCapture();
}

async function togglePause() {
  const c = ui.capture;
  if (!c) return;
  if (c.userPaused) { c.userPaused = false; resumeCapture(); return; }
  await pauseCapture();
  c.userPaused = true;
  if (c.segments.length) await saveCaptured();
  renderCapture();
}

async function stopCapture() {
  const c = ui.capture;
  if (!c || c.stopping) return;
  c.stopping = true;
  c.on = false;
  clearInterval(c.watch);
  await endBlock();
  const note = c.segments.length ? await saveCaptured() : null;
  try { if (c.wake) c.wake.release(); } catch { /* already released */ }
  ui.capture = null;
  if (pod.connected) pod.stopStreaming();
  log('capture_off', `Stopped listening (${c.count} notes)`);
  renderCapture();
  const lang = L();
  await reply(t(lang).captureStopped(c.count), lang, note ? { card: noteCard(note, lang), actions: [h('button', { class: 'big-btn', onclick: () => openNote(note.id) }, t(lang).open)] } : {});
}

// ---------- demo: a sample day through the real listening pipeline (no microphone needed) ----------

const SAMPLE_DAY = {
  en: [
    ["Hello Papa, we are coming on Saturday with the kids", 'Please keep the old photo album ready, Arjun wants to see it', 'And remember to pay the LIC premium tomorrow at 11 am', 'Echo, what do I need to do?'],
    ['The plumber Suresh will come on Monday morning', 'He needs 500 rupees for the new tap', 'Keep the money ready before he comes'],
  ],
  hi: [
    ['Papa hum Saturday ko bachchon ke saath aa rahe hain', 'Purana photo album nikaal ke rakhna, Arjun dekhna chahta hai', 'Aur kal subah 11 baje LIC ka premium bharna hai', 'Echo, aaj kya karna hai?'],
    ['Plumber Suresh Monday subah aayega', 'Naye nal ke liye 500 rupaye chahiye', 'Paise pehle se ready rakhna hai'],
  ],
  kn: [
    ['ಅಪ್ಪಾ, ನಾವು ಶನಿವಾರ ಮಕ್ಕಳ ಜೊತೆ ಬರುತ್ತಿದ್ದೇವೆ', 'ಹಳೆಯ ಫೋಟೋ ಆಲ್ಬಮ್ ತೆಗೆದು ಇಡಬೇಕು, ಅರ್ಜುನ್ ನೋಡಬೇಕಂತೆ', 'ಮತ್ತೆ ನಾಳೆ ಬೆಳಿಗ್ಗೆ 11 ಗಂಟೆಗೆ LIC ಪ್ರೀಮಿಯಂ ಕಟ್ಟಬೇಕು', 'Echo, ಇವತ್ತು ಏನು ಮಾಡಬೇಕು?'],
    ['ಪ್ಲಂಬರ್ ಸುರೇಶ್ ಸೋಮವಾರ ಬೆಳಿಗ್ಗೆ ಬರುತ್ತಾರೆ', 'ಹೊಸ ನಲ್ಲಿಗೆ 500 ರೂಪಾಯಿ ಬೇಕು', 'ಅವರು ಬರುವ ಮೊದಲು ದುಡ್ಡು ರೆಡಿ ಇಡಬೇಕು'],
  ],
};
/** Speak a saved text in its own language (a Kannada note stays Kannada in an English app). */
const speechLang = (text, lang) => (detectLang(text) !== 'en' ? detectLang(text) : lang);

async function simulateDay() {
  if (ui.capture) await stopCapture();
  await startCapture({ sim: true });
  const c = ui.capture;
  for (const convo of SAMPLE_DAY[L()] || SAMPLE_DAY.en) {
    for (const line of convo) {
      if (!ui.capture) return;
      c.live = line;
      renderCaptureLive();
      await sleep(1400);
      onCaptureSegment(line);
      await sleep(300);
      while (ui.mode !== 'idle' || c.paused) await sleep(300); // let Echo answer a command first
    }
    c.lastAt = 0; // a long silence: this conversation is over
    await captureTick();
    await sleep(1200);
  }
  await stopCapture();
}

function renderCaptureLive() {
  const c = ui.capture;
  if (!c) return;
  const last = c.segments.slice(-2).join(' … ');
  $('#capture-live').textContent = c.paused ? '' : (c.live || last || t(L()).captureWaiting);
}

function renderCapture() {
  const c = ui.capture;
  const T = t(L());
  document.body.classList.toggle('capturing', !!c && !c.paused);
  $('#capture-off').hidden = !!c;
  $('#capture-on').hidden = !c;
  if (!c) return;
  $('#capture-status').textContent = c.paused ? T.capturePaused : T.captureOn;
  $('#capture-count').textContent = T.captureCount(c.count) + (c.lastNote ? ` · ${T.captureLast}: ${c.lastNote}` : '');
  $('#capture-pause').textContent = c.userPaused ? '▶ ' + T.resume : '❚❚ ' + T.pause;
  $('#capture-stop').textContent = '■ ' + T.stop;
  renderCaptureLive();
}

async function announceNote(note, set, lang) {
  const T = t(lang);
  const parts = [T.convSaved(note.title), ...note.summary.slice(0, 2)];
  if (note.todos.length) parts.push(T.todoCount(note.todos.length));
  set.forEach((s) => parts.push(T.willRemind(s.what, whenLabel(s.when, lang))));
  setReply({ text: T.convSaved(note.title), card: noteCard(note, lang, true), actions: [h('button', { class: 'big-btn', onclick: () => openNote(note.id) }, T.open)] });
  await speak(parts.join(' '), speechLang(note.transcript, lang));
}

// ---------- asking ----------

async function handleTodos(lang, heard) {
  const open = openTodos();
  if (!open.length) return reply(t(lang).todosNone, lang, { heard });
  const list = open.slice(0, 6);
  const card = h('div', { class: 'card' }, todoList(list, lang));
  await reply(`${t(lang).todosIntro(open.length)} ${list.map((x, i) => `${i + 1}. ${x.todo.text}`).join('. ')}.`, lang, { heard, card });
}

async function handleAsk(topic, lang, heard) {
  const ans = bestAnswer(S.notes, topic);
  if (ans && ans.missing) return reply(t(lang).noNumber(cap(topicWords(topic).join(' ') || topic)), lang, { heard });
  if (!ans) {
    if (matchItems(S.items, topic).length) return handleFind(topic, lang, heard);
    ui.awaiting = { type: 'call' };
    return reply(t(lang).askNone(topic, cg()), lang, { heard, actions: [callButton(lang)] });
  }
  // Answer with the one sentence asked for, not everything known about the person.
  const n = ans.note;
  const gen = ui.gen;
  const card = h('div', { class: 'card answer-card' },
    h('div', { class: 'card-when' }, `${whenWords(n.t, lang)} · ${n.title}`),
    h('div', { class: 'answer-text' }, ans.sentence),
    h('button', { class: 'small-btn', onclick: () => openNote(n.id) }, t(lang).openNote || 'Open note'));
  const intro = n.kind === 'quick' ? t(lang).foundIntro(whenWords(n.t, lang)) : t(lang).inNote(whenWords(n.t, lang), n.title);
  setReply({ text: ans.sentence, card, heard });
  await speak(intro, lang);
  if (ui.gen !== gen) return;
  const blob = n.kind === 'quick' && n.clipId && (n.segments || []).length === 1 ? await getClip(n.clipId) : null;
  if (blob && (await playBlob(blob))) return;
  if (ui.gen === gen) await speak(ans.sentence, detectLang(ans.sentence));
}

// ---------- where I kept it ----------

function pendingCard(p, lang) {
  return h('div', { class: 'card item-card pending' },
    h('div', { class: 'card-title' }, itemLabel(p.item, lang)),
    h('div', { class: 'card-place' }, p.place));
}

function itemCard(item, lang) {
  return h('div', { class: 'card item-card' },
    h('div', { class: 'card-title' }, itemLabel(item.phrase, lang)),
    h('div', { class: 'card-place' }, item.place),
    h('div', { class: 'card-when' }, whenWords(item.t, lang)),
    item.clipId ? h('button', { class: 'small-btn', onclick: async () => playBlob(await getClip(item.clipId)) }, '▶ ' + t(lang).youSaid) : null);
}

async function handleSave(r, text, clipId, lang, heard) {
  const label = itemLabel(r.item, lang);
  ui.lastPending = { item: r.item, place: r.place, transcript: text, clipId };
  if (!r.place) {
    ui.saveTries++;
    if (ui.saveTries >= 2) return saveUnclear(lang, clipId, text);
    return reply(t(lang).needPlace(label), lang, { heard });
  }
  ui.awaiting = { type: 'confirm', pending: ui.lastPending };
  await reply(t(lang).confirmSave(label, r.place), lang, { heard, card: pendingCard(ui.lastPending, lang), actions: yesNoButtons(lang) });
}

async function failedSaveTry(lang, clipId, transcript) {
  ui.saveTries++;
  if (ui.saveTries >= 2) return saveUnclear(lang, clipId || (ui.lastPending && ui.lastPending.clipId), transcript || (ui.lastPending && ui.lastPending.transcript));
  return reply(t(lang).sayAgain, lang);
}

async function saveUnclear(lang, clipId, transcript) {
  log('item_unclear', `Unclear: “${transcript || '(no words heard)'}”`, clipId);
  ui.saveTries = 0;
  ui.lastPending = null;
  ui.awaiting = null;
  await persist();
  return reply(t(lang).savedUnclear(cg()), lang);
}

async function commitSave(p, lang) {
  const key = itemKey(p.item);
  let item = S.items.find((i) => i.key === key);
  if (item) {
    item.history = [{ phrase: item.phrase, place: item.place, transcript: item.transcript, clipId: item.clipId, t: item.t }, ...(item.history || [])].slice(0, 10);
    Object.assign(item, { phrase: p.item, place: p.place, transcript: p.transcript, clipId: p.clipId, t: Date.now() });
  } else {
    item = { id: uid(), phrase: p.item, key, canon: itemCanon(p.item), place: p.place, transcript: p.transcript, clipId: p.clipId, t: Date.now(), history: [] };
    S.items.push(item);
  }
  log('item_saved', `Saved: ${itemLabel(p.item, 'en')} — ${p.place}`, null, { item: p.item, place: p.place });
  ui.awaiting = null;
  ui.saveTries = 0;
  ui.lastPending = null;
  await persist();
  await reply(t(lang).saved(cap(itemLabel(p.item, lang)), p.place), lang, { card: itemCard(item, lang) });
}

export function matchItems(items, phrase) {
  const key = itemKey(phrase);
  const canon = itemCanon(phrase);
  const pureSynonym = canon && key === canon;
  let list = pureSynonym ? items.filter((i) => i.canon === canon || i.key === key) : items.filter((i) => i.key === key);
  if (!list.length) list = items.filter((i) => i.key.includes(key) || key.includes(i.key) || (canon && i.canon === canon));
  if (!list.length) list = items.filter((i) => i.key.split(' ').some((a) => key.split(' ').some((b) => similar(a, b))));
  return list.sort((a, b) => b.t - a.t);
}

async function handleFind(phrase, lang, heard) {
  const found = matchItems(S.items, phrase);
  const label = itemLabel(phrase, lang);
  if (!found.length) {
    // "Where is my car?" may be in a note ("my car is on level B2").
    if (searchNotes(S.notes, phrase, noteText).length) return handleAsk(phrase, lang, heard);
    ui.awaiting = { type: 'call' };
    return reply(t(lang).notFound(label, cg()), lang, { heard, actions: [callButton(lang)] });
  }
  const cards = h('div', { class: 'stack' }, ...found.slice(0, 3).map((i) => itemCard(i, lang)));
  if (found.length > 1) await reply(t(lang).foundMany(found.length, label), lang, { heard, card: cards });
  const gen = ui.gen;
  for (const item of found.slice(0, 3)) {
    if (ui.gen !== gen) return;
    const intro = t(lang).foundIntro(whenWords(item.t, lang));
    setReply({ text: intro, card: cards, heard });
    await speak(intro, lang);
    if (ui.gen !== gen) return;
    // Always play the person's own words; fall back to reading the saved sentence.
    const blob = item.clipId ? await getClip(item.clipId) : null;
    const played = blob ? await playBlob(blob) : false;
    if (ui.gen !== gen) return;
    if (!played) await speak(item.transcript || `${itemLabel(item.phrase, lang)} — ${item.place}`, detectLang(item.transcript || item.place));
    setReply({ text: `${itemLabel(item.phrase, lang)} — ${item.place}`, card: cards, heard });
    await sleep(400);
  }
}

// ---------- who is / today ----------

async function handleWho(name, lang, heard) {
  const n = norm(name);
  const p = S.people.find((x) => [x.name, ...(x.aliases || '').split(',')].map(norm).filter(Boolean).some((a) => a === n || n.includes(a) || a.includes(n)));
  if (!p) {
    // "Who is coming tomorrow?" is a question about notes, not a person card.
    if (searchNotes(S.notes, name, noteText).length) return handleAsk(name, lang, heard);
    ui.awaiting = { type: 'call' };
    return reply(t(lang).whoUnknown(name, cg()), lang, { heard, actions: [callButton(lang)] });
  }
  await reply(t(lang).whoIs(p), lang, {
    heard,
    card: h('div', { class: 'card person-card' }, h('img', { src: p.photo, alt: p.name }), h('div', { class: 'card-title' }, p.name), h('div', { class: 'card-place' }, p.relation), p.fact ? h('div', { class: 'card-when' }, p.fact) : null),
  });
  if (p.clipId) await playBlob(await getClip(p.clipId));
}

function dayStart(offset = 0) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offset);
  return d.getTime();
}

/** Everything about one day: its notes, people met, new and finished to-dos. */
function digest(offset = 0) {
  const from = dayStart(offset);
  const to = from + 86400000;
  const notes = S.notes.filter((n) => n.t >= from && n.t < to).sort((a, b) => a.t - b.t);
  const people = [...new Set(notes.flatMap((n) => n.people || []))];
  const newTodos = notes.flatMap((n) => n.todos);
  const done = S.notes.flatMap((n) => n.todos).filter((x) => x.doneAt && x.doneAt >= from && x.doneAt < to);
  return { notes, people, newTodos, done, offset };
}

function digestCard(d, lang) {
  const T = t(lang);
  return h('div', { class: 'card day-card' },
    h('div', { class: 'day-stats' },
      h('span', {}, h('b', {}, String(d.notes.length)), ' ' + T.statNotes),
      h('span', {}, h('b', {}, String(d.newTodos.length)), ' ' + T.statTodos),
      h('span', {}, h('b', {}, String(d.done.length)), ' ' + T.statDone)),
    d.people.length ? h('div', { class: 'day-people' }, `${T.metWith}: ${d.people.join(', ')}`) : null,
    d.notes.length
      ? h('ul', { class: 'day-lines' }, ...d.notes.slice(-6).map((n) => h('li', {}, h('b', {}, clockWords(n.t, lang)), ` — ${n.title}${n.summary[0] && n.summary[0] !== n.title ? ': ' + n.summary[0] : ''}`)))
      : h('p', { class: 'muted' }, T.dayEmpty),
    h('button', { class: 'small-btn primary', onclick: () => tapAnswer({ text: d.offset === -1 ? 'what happened yesterday' : 'summarize my day', confidence: null, typed: true }) }, '🔊 ' + T.hearDay));
}

async function handleToday(lang, heard, offset = 0) {
  const T = t(lang);
  const d = digest(offset);
  if (!d.notes.length && !d.done.length) return reply(offset === -1 ? T.yesterdayNone : T.todayNone, lang, { heard });
  const parts = [T.daySay(offset, d.notes.length)];
  d.notes.forEach((n) => parts.push(`${clockWords(n.t, lang)}, ${n.title}${n.summary[0] && n.summary[0] !== n.title ? '. ' + n.summary[0] : ''}.`));
  if (d.people.length) parts.push(T.dayPeople(d.people.join(', ')));
  if (d.newTodos.length) parts.push(T.dayTodos(d.newTodos.filter((x) => !x.done).length));
  if (d.done.length) parts.push(T.dayDone(d.done.length));
  await reply(parts.join(' '), lang, { heard, card: digestCard(d, lang) });
}

// ---------- reminders (from notes, from "remind me…", or daily ones set by family) ----------

function dayKey(d = new Date()) {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function medDay(med) {
  S.medState[med.id] = S.medState[med.id] || {};
  const k = dayKey();
  S.medState[med.id][k] = S.medState[med.id][k] || { attempts: 0, lastRing: 0, status: null };
  return S.medState[med.id][k];
}

function dueTime(med) {
  const [hh, mm] = med.time.split(':').map(Number);
  const d = new Date();
  d.setHours(hh, mm, 0, 0);
  return d.getTime();
}

const activeToday = (m) => !m.once || m.once === dayKey();

async function checkMeds() {
  if (!S || ui.ringing) return;
  const now = Date.now();
  const retry = (Number(S.settings.retryMinutes) || 5) * 60000;
  for (const med of S.medicines) {
    if (!activeToday(med)) continue;
    const st = medDay(med);
    if (st.status) continue;
    const due = dueTime(med);
    if (st.attempts === 0 && now >= due && now - due < 2 * 3600000) return ring(med);
    if (st.attempts === 1 && now - st.lastRing >= retry) return ring(med);
    if (st.attempts >= 2 && now - st.lastRing >= retry) {
      st.status = 'missed';
      log('med_missed', `Missed: ${med.name} ${hhmmWords(med.time, 'en')}`, null, { med: med.name });
      await persist();
      renderHome();
      if (!$('#family').hidden) renderFamily();
    }
  }
}

async function ring(med, { test = false } = {}) {
  const st = medDay(med);
  if (test) { st.attempts = 0; st.status = null; }
  st.attempts++;
  st.lastRing = Date.now();
  await persist();
  const token = uid();
  const resume = await pauseCapture(); // don't write the ringtone into a note
  ui.ringing = { med, token, resume };
  const lang = L();
  $('#ring-photo').src = med.photo || bellPicture();
  $('#ring-name').textContent = med.name;
  $('#ring-time').textContent = hhmmWords(med.time, lang);
  $('#ring-title').textContent = med.once ? t(lang).incomingSelf : `${t(lang).incoming} · ${cg()}`;
  $('#ring-done').textContent = '✓ ' + t(lang).done;
  $('#ring-talk-label').textContent = t(lang).holdToTalk;
  $('#ring-screen').hidden = false;

  const active = () => ui.ringing && ui.ringing.token === token;
  const started = Date.now();
  while (active() && Date.now() - started < 60000) {
    if (ui.mode !== 'idle') { await sleep(400); continue; }
    const stopTone = startRingtone();
    await sleep(2600);
    stopTone();
    if (!active() || ui.mode !== 'idle') continue;
    const blob = med.clipId ? await getClip(med.clipId) : null;
    const played = blob ? await playBlob(blob) : false;
    if (!played && active() && ui.mode === 'idle') await speak(t(lang).medSay(hhmmWords(med.time, lang), med.name), speechLang(med.name, lang));
    await sleep(1500);
  }
  if (active()) endRing(); // nobody answered; checkMeds rings again, then marks it missed
}

function endRing() {
  const resume = ui.ringing && ui.ringing.resume;
  ui.ringing = null;
  stopSpeaking();
  $('#ring-screen').hidden = true;
  if (resume) resumeCapture();
}

async function reminderDone(lang) {
  if (!ui.ringing) return;
  const med = ui.ringing.med;
  const stDone = medDay(med);
  Object.assign(stDone, { status: 'taken', takenAt: Date.now(), via: 'reminder' });
  log('med_taken', `Done: ${med.name}`, null, { med: med.name });
  // A reminder that came from a note's to-do also ticks that to-do.
  if (med.noteId) {
    const note = S.notes.find((n) => n.id === med.noteId);
    const todo = note && note.todos.find((x) => !x.done && norm(x.text).includes(norm(med.name)));
    if (todo) { todo.done = true; todo.doneAt = Date.now(); }
  }
  await persist();
  endRing();
  renderHome();
  await reply(t(lang).medDone(med.name), lang);
}

// ---------- memory care: did I take it, orientation, routine, lost, family link ----------

/** What counts as "the same question again" for the family digest. */
function repeatKey(r) {
  const labels = { did_take: 'Did I take my tablet?', what_day: 'What day / time is it?', where_am_i: 'Where am I?', who_lives: 'Who lives with me?', routine: 'What should I do now?', todos: 'What do I need to do?', today: 'What happened today?' };
  if (labels[r.intent]) return { key: r.intent, label: labels[r.intent] };
  if (r.intent === 'find_item') return { key: 'find:' + itemKey(r.phrase), label: `Where is my ${r.phrase}?` };
  if (r.intent === 'ask_note') return { key: 'ask:' + norm(r.topic), label: cap(r.topic) };
  return null;
}

function markTakenFromText(topic, via) {
  const done = markTaken(S.medicines, S.medState, topic, Date.now(), via);
  done.forEach((x) => log('med_taken', `Told Echo (${via}): ${x.name}`, null, { med: x.name }));
  return done;
}

/** Names Echo should expect to hear (family, people in notes): helps the speech model spell them. */
function knownNames() {
  const names = new Set();
  for (const p of S.people) [p.name, ...(p.aliases || '').split(',')].forEach((x) => x && names.add(x.trim()));
  S.notes.slice(0, 50).forEach((n) => (n.people || []).forEach((x) => names.add(x)));
  if (S.caregiver && S.caregiver.name) names.add(S.caregiver.name);
  names.add('Echo'); // the wake word, so "Hey Echo" is not heard as "Here you go"
  return [...names];
}

const calm = (text, lang) => (ui.reassure ? `${text} ${t(lang).reassure}` : text);

/** "Did I take my tablet?" "Did I eat lunch?" "Did I lock the door?" — answered only from records. */
async function handleDidTake(r, lang, heard) {
  const T = t(lang);
  const list = doseStatus(S.medicines, S.medState, r.topic);
  if (list.length) return answerDose(list, lang, heard);
  const at = (ts) => clockWords(new Date(ts), lang);
  const act = findActivity(S, r.topic)[0];
  if (act) return reply(act.via === 'overheard' ? T.didHeard(at(act.t), act.text) : T.didYes(at(act.t), act.text), lang, { heard });
  const doneMap = routineDoneToday();
  const step = (S.routines || []).flatMap((x) => x.steps).find((s) => doneMap[s.id] && activityMatches(r.topic, s.text));
  if (step) return reply(T.didYesStep(at(doneMap[step.id]), step.text), lang, { heard });
  const todo = S.notes.flatMap((n) => n.todos).find((x) => x.done && x.doneAt >= dayStart(0) && activityMatches(r.topic, x.text));
  if (todo) return reply(T.didYesStep(at(todo.doneAt), todo.text), lang, { heard });
  ui.awaiting = { type: 'call' };
  return reply(T.noRecordOf(cg()), lang, { heard, actions: [callButton(lang)] });
}

async function answerDose(list, lang, heard) {
  const T = t(lang);
  const taken = list.filter((x) => x.state === 'taken');
  const upcoming = list.filter((x) => x.state === 'upcoming');
  const noRecord = list.filter((x) => x.state !== 'taken' && x.state !== 'upcoming');
  const medsNoRecord = noRecord.filter((x) => isMedicineLike(x.name));
  const tasksNoRecord = noRecord.filter((x) => !isMedicineLike(x.name));
  const parts = [];
  taken.forEach((x) => parts.push(T.doseTaken(x.name, x.at ? clockWords(new Date(x.at), lang) : hhmmWords(x.time, lang))));
  // Never claim "you did not take it": Echo only knows what it was told.
  if (medsNoRecord.length) parts.push(T.doseNoRecord(medsNoRecord.map((x) => x.name).join(', '), hhmmWords(medsNoRecord[0].time, lang), cg()));
  if (tasksNoRecord.length) parts.push(T.taskNoRecord(tasksNoRecord.map((x) => x.name).join(', '), hhmmWords(tasksNoRecord[0].time, lang)));
  noRecord.filter((x) => x.heardAt).forEach((x) => parts.push(T.heardHint(clockWords(new Date(x.heardAt), lang))));
  upcoming.forEach((x) => parts.push(T.doseUpcoming(x.name, hhmmWords(x.time, lang))));
  const icon = { taken: '✅', upcoming: '⏳', missed: '⚠️', unanswered: '⚠️', unrecorded: '⚠️' };
  const card = h('div', { class: 'card' }, ...list.map((x) => h('div', { class: 'row' }, `${icon[x.state]} ${x.name} · ${hhmmWords(x.time, lang)}${x.state === 'taken' && x.at ? ' · ' + clockWords(new Date(x.at), lang) : ''}`)));
  if (medsNoRecord.length) {
    ui.awaiting = { type: 'call' };
    log('dose_unconfirmed', `Asked "did I take it": no record for ${medsNoRecord.map((x) => x.name).join(', ')}`);
    syncFamily();
  }
  await reply(parts.join(' '), lang, { heard, card, actions: medsNoRecord.length ? [callButton(lang)] : [] });
}

/** "I took my BP tablet" / "I had lunch" / "I paid the electricity bill", said to Echo. */
async function handleDone(topic, text, lang, heard) {
  const T = t(lang);
  const now = Date.now();
  const doneMap = routineDoneToday();
  const openSteps = (S.routines || []).flatMap((r) => r.steps).filter((s) => !doneMap[s.id]);
  const tickSteps = () => completedBy(text, openSteps).map((s) => { doneMap[s.id] = now; return s.text; });
  const meds = doseStatus(S.medicines, S.medState, topic);
  if (meds.length) {
    const marked = markTakenFromText(topic, 'told');
    if (marked.length) {
      tickSteps();
      await persist(); renderHome(); syncFamily();
      return reply(T.takenNoted(marked[0].name, hhmmWords(marked[0].time, lang)), lang, { heard });
    }
    const taken = meds.find((x) => x.state === 'taken');
    if (taken) return reply(T.alreadyTaken(taken.name, clockWords(new Date(taken.at || now), lang)), lang, { heard });
  }
  // Not a tablet: write it down as something done, and tick the to-dos and routine steps it completes.
  logActivity(S, cap(text.trim()), now, 'told');
  const todos = completedBy(text, S.notes.flatMap((n) => n.todos).filter((x) => !x.done));
  todos.forEach((x) => { x.done = true; x.doneAt = now; });
  const ticked = [...todos.map((x) => x.text), ...tickSteps()];
  log('activity', `Done: ${text}`);
  await persist(); renderHome(); syncFamily();
  return reply(T.activityNoted(clockWords(new Date(now), lang)) + (ticked.length ? ' ' + T.alsoTicked(ticked.join(', ')) : ''), lang, { heard });
}

async function handleWhatDay(lang, heard) {
  const now = new Date();
  const loc = localeOf(lang);
  const part = t(lang)['part_' + partOfDay(now.getHours())];
  await reply(calm(t(lang).dayIs(now.toLocaleDateString(loc, { weekday: 'long' }), now.toLocaleDateString(loc, { day: 'numeric', month: 'long', year: 'numeric' }), part, clockWords(now, lang)), lang), lang, { heard });
}

function renderOrient() {
  if (!S) return;
  const now = new Date();
  const lang = L();
  const loc = localeOf(lang);
  $('#orient').replaceChildren(
    h('div', { class: 'orient-day' }, now.toLocaleDateString(loc, { weekday: 'long' })),
    h('div', { class: 'orient-date' }, now.toLocaleDateString(loc, { day: 'numeric', month: 'long', year: 'numeric' })),
    // Hindi and Kannada clock words already name the part of the day ("ಮಧ್ಯಾಹ್ನ 1:25 ಗಂಟೆ")
    h('div', { class: 'orient-part' }, lang === 'en' ? `${cap(t(lang)['part_' + partOfDay(now.getHours())])} · ${clockWords(now, lang)}` : clockWords(now, lang)),
    S.profile && S.profile.address ? h('div', { class: 'orient-where' }, '🏠 ' + S.profile.address) : null);
}

// ----- routine -----

const routineDoneToday = () => (S.routineDone[dayKey()] = S.routineDone[dayKey()] || {});

function activeRoutine() {
  return currentRoutine(S.routines || [], Date.now(), routineDoneToday());
}

async function toggleStep(step) {
  const done = routineDoneToday();
  if (done[step.id]) delete done[step.id];
  else {
    done[step.id] = Date.now();
    log('routine_step', `Done: ${step.text}`);
    if (isMedicineLike(step.text)) markTakenFromText(step.text, 'routine'); // ticking "Take your BP tablet" confirms it
  }
  await persist();
  renderHome();
  syncFamily();
}

function renderRoutine() {
  const lang = L();
  const T = t(lang);
  const r = activeRoutine();
  $('#routine-title').textContent = r ? `${r.name} · ${hhmmWords(r.time, lang)}` : 'Routine';
  if (!r) { $('#routine-box').replaceChildren(h('p', { class: 'muted' }, T.routineNone)); return; }
  const done = routineDoneToday();
  const p = routineProgress(r, done);
  const nx = nextStep(r, done);
  $('#routine-box').replaceChildren(h('div', { class: 'card routine-card' },
    h('div', { class: 'routine-head' }, h('b', {}, T.routineStepsDone(p.done, p.total))),
    h('div', { class: 'routine-bar' }, h('div', { style: `width:${p.total ? (100 * p.done) / p.total : 0}%` })),
    ...r.steps.map((s) => h('button', { class: 'step' + (done[s.id] ? ' done' : '') + (nx && nx.id === s.id ? ' next' : ''), onclick: () => toggleStep(s) },
      h('span', { class: 'box' }, done[s.id] ? '✓' : ''), s.text))));
}

async function handleRoutine(lang, heard) {
  const T = t(lang);
  const r = activeRoutine();
  if (!r) return reply(T.routineNone, lang, { heard });
  const nx = nextStep(r, routineDoneToday());
  await reply(calm(nx ? T.routineNext(r.name, nx.text) : T.routineAllDone(r.name), lang), lang, { heard });
}

/** At a routine's time, say its first undone step once. */
async function checkRoutines() {
  if (!S || ui.ringing || ui.mode !== 'idle') return;
  const key = dayKey();
  S.routinePrompted[key] = S.routinePrompted[key] || {};
  for (const r of S.routines || []) {
    const due = dueTime({ time: r.time });
    const now = Date.now();
    if (now < due || now - due > 2 * 3600000 || S.routinePrompted[key][r.id]) continue;
    const nx = nextStep(r, routineDoneToday());
    S.routinePrompted[key][r.id] = true;
    await persist();
    if (!nx) return;
    const resume = await pauseCapture();
    await reply(t(L()).routinePrompt(r.name, nx.text), L());
    if (resume) resumeCapture();
    return;
  }
}

// ----- I'm lost -----

async function postFamily(path, body) {
  const code = S.settings.pairCode;
  const res = await fetch(`/api/${path}?code=${code}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

async function showLost(lang) {
  const T = t(lang);
  const address = S.profile.address;
  log('lost', "“I'm lost” pressed" + (address ? '' : ' (no home address saved)'));
  const status = h('p', { class: 'status' }, '…');
  const screen = $('#lost-screen');
  const close = () => { screen.hidden = true; stopSpeaking(); };
  screen.replaceChildren(...[
    h('h1', {}, T.lostCalm),
    address ? h('div', { class: 'big-address' }, address) : h('p', {}, T.noAddress(cg())),
    status,
    S.caregiver.phone ? h('a', { class: 'big-btn call', href: 'tel:' + S.caregiver.phone.replace(/[^\d+]/g, '') }, '📞 ' + T.call(cg())) : null,
    h('button', { class: 'big-btn', onclick: () => sendLocation(status, lang) }, '📍 ' + T.lostShare),
    h('button', { class: 'big-btn yes', onclick: close }, T.lostClose)].filter(Boolean));
  screen.hidden = false;
  const told = (S.settings.familyLink ? postFamily('alert', { kind: 'lost', address }) : Promise.reject(new Error('family link off')))
    .then(() => { status.textContent = T.lostTold(cg()); return true; })
    .catch(() => { status.textContent = T.lostFailed(cg()); return false; });
  syncFamily();
  const resume = await pauseCapture();
  await speak(T.lostCalm, lang);
  if (address) await speak(T.lostHome(address), lang);
  await speak((await told) ? T.lostTold(cg()) : T.lostFailed(cg()), lang);
  if (resume) resumeCapture();
}

function sendLocation(status, lang) {
  if (!navigator.geolocation) return;
  navigator.geolocation.getCurrentPosition(
    (pos) => postFamily('alert', { kind: 'lost', address: S.profile.address, lat: pos.coords.latitude, lon: pos.coords.longitude })
      .then(() => { status.textContent = t(lang).lostTold(cg()); }).catch(() => { status.textContent = t(lang).lostFailed(cg()); }),
    () => { status.textContent = t(lang).lostFailed(cg()); },
    { enableHighAccuracy: true, timeout: 10000 });
}

// ----- family link: digest goes up, reminders from family come down -----

let syncing = false;
async function fetchVoice(id) {
  const res = await fetch(`/api/voice?code=${S.settings.pairCode}&id=${encodeURIComponent(id)}`);
  if (!res.ok) throw new Error(String(res.status));
  return saveClip(await res.blob());
}

async function syncFamily() {
  if (!S || !S.settings.familyLink || syncing) return;
  syncing = true;
  try {
    const out = await postFamily('sync', { digest: buildFamilyDigest(S) });
    let changed = false;
    for (const r of out.reminders || []) {
      if (S.medicines.some((m) => m.id === r.id)) continue;
      const day = new Date();
      const [hh, mm] = r.time.split(':').map(Number);
      const due = new Date(day); due.setHours(hh, mm, 0, 0);
      if (!r.daily && due.getTime() < Date.now() - 2 * 3600000) day.setDate(day.getDate() + 1);
      // A reminder can carry the family member's own voice; it plays when the reminder rings.
      const clipId = r.voiceId ? await fetchVoice(r.voiceId).catch(() => null) : null;
      S.medicines.push({ id: r.id, name: r.text, time: r.time, photo: bellPicture(), clipId, once: r.daily ? undefined : dayKey(day), source: 'family', by: r.by });
      log('family_reminder', `${r.by} added: ${r.text} at ${r.time}${clipId ? ' (with voice)' : ''}`);
      setReply({ text: t(L()).famAdded(r.by, r.text, hhmmWords(r.time, L())) });
      if (ui.mode === 'idle' && !ui.ringing && !ui.capture) speak(t(L()).famAdded(r.by, r.text, hhmmWords(r.time, L())), L());
      changed = true;
    }
    for (const m of out.messages || []) {
      if (S.messages.some((x) => x.id === m.id)) continue;
      const clipId = await fetchVoice(m.voiceId).catch(() => null);
      if (!clipId) continue;
      S.messages.unshift({ id: m.id, by: m.by, t: m.t, clipId, heardAt: null });
      S.messages = S.messages.slice(0, 20);
      log('family_message', `Voice message from ${m.by}`);
      changed = true;
      if (ui.mode === 'idle' && !ui.ringing && !ui.capture) announceMessage(S.messages[0]);
    }
    if (changed) { await persist(); renderHome(); }
  } catch { /* offline or no server: everything else keeps working */ } finally { syncing = false; }
}

// ----- family voice messages -----

async function playMessage(m) {
  const blob = await getClip(m.clipId);
  if (!blob) return false;
  const resume = await pauseCapture();
  const ok = await playBlob(blob);
  if (ok && !m.heardAt) { m.heardAt = Date.now(); await persist(); syncFamily(); renderMessages(); }
  if (resume) resumeCapture();
  return ok;
}

async function announceMessage(m) {
  const lang = L();
  setReply({ text: t(lang).newMessage(m.by), actions: [h('button', { class: 'big-btn yes', onclick: () => playMessage(m) }, '▶ ' + t(lang).playMsg)] });
  await speak(t(lang).newMessage(m.by), lang);
  await playMessage(m);
}

async function playMessages(lang) {
  const list = S.messages.filter((m) => !m.heardAt);
  const queue = list.length ? list.reverse() : S.messages.slice(0, 1);
  if (!queue.length) return reply(t(lang).noMessages, lang);
  for (const m of queue) {
    await reply(t(lang).newMessage(m.by), lang);
    await playMessage(m);
  }
}

function renderMessages() {
  const box = $('#messages-box');
  if (!box) return;
  const lang = L();
  const recent = (S.messages || []).slice(0, 3);
  box.hidden = !recent.length;
  box.replaceChildren(...recent.map((m) => h('button', { class: 'msg' + (m.heardAt ? '' : ' new'), onclick: () => { unlockAudio(); playMessage(m); } },
    h('span', { class: 'msg-play' }, '▶'), h('span', {}, h('b', {}, t(lang).messageFrom(m.by)), h('div', { class: 'muted' }, whenWords(m.t, lang))))));
}

// ---------- to-dos ----------

function openTodos() {
  return S.notes.flatMap((note) => note.todos.filter((x) => !x.done).map((todo) => ({ note, todo })));
}

async function toggleTodo(noteId, todoId) {
  const note = S.notes.find((n) => n.id === noteId);
  const todo = note && note.todos.find((x) => x.id === todoId);
  if (!todo) return;
  todo.done = !todo.done;
  todo.doneAt = todo.done ? Date.now() : null;
  if (todo.done) log('todo_done', `Done: ${todo.text}`, null, { todo: todo.text });
  await persist();
  renderHome();
  if (!$('#note-screen').hidden) openNote(noteId);
}

function todoList(entries, lang, showSource = true) {
  return h('ul', { class: 'todo-list' }, ...entries.map(({ note, todo }) => h('li', { class: todo.done ? 'done' : '' },
    h('label', {},
      h('input', { type: 'checkbox', checked: todo.done, onchange: () => toggleTodo(note.id, todo.id) }),
      h('span', { class: 'todo-text' }, todo.text)),
    showSource ? h('button', { class: 'link', onclick: () => openNote(note.id) }, `${t(lang).fromNote}: ${note.title}`) : null)));
}

// ---------- note views ----------

function noteCard(note, lang, expanded = false) {
  const T = t(lang);
  const rems = S.medicines.filter((m) => m.noteId === note.id);
  return h('div', { class: 'card note-card', onclick: (e) => { if (!expanded && e.target.tagName !== 'BUTTON') openNote(note.id); } },
    h('div', { class: 'note-head' }, h('span', { class: 'note-kind' }, note.kind === 'conversation' ? '🎙' : '✎'), h('b', {}, note.title)),
    h('div', { class: 'card-when' }, expanded ? whenWords(note.t, lang) : clockWords(note.t, lang)),
    expanded
      ? h('ul', { class: 'summary' }, ...note.summary.map((s) => h('li', {}, s)))
      : h('div', { class: 'note-snippet' }, note.summary[0] || ''),
    expanded && note.todos.length ? h('div', {}, h('div', { class: 'mini-title' }, T.todoTitle), todoList(note.todos.map((todo) => ({ note, todo })), lang, false)) : null,
    expanded && rems.length ? h('div', {}, h('div', { class: 'mini-title' }, T.remindersTitle), h('ul', {}, ...rems.map((m) => h('li', {}, `🔔 ${hhmmWords(m.time, lang)} — ${m.name}`)))) : null,
    !expanded && (note.todos.length || rems.length)
      ? h('div', { class: 'badges' },
        note.todos.length ? h('span', { class: 'badge' }, T.todosShort(note.todos.filter((x) => !x.done).length)) : null,
        rems.length ? h('span', { class: 'badge orange' }, '🔔 ' + T.remindersShort(rems.length)) : null)
      : null);
}

function openNote(noteId) {
  const note = S.notes.find((n) => n.id === noteId);
  if (!note) return;
  const lang = L();
  const T = t(lang);
  const rems = S.medicines.filter((m) => m.noteId === note.id);
  $('#note-body').replaceChildren(...[
    h('div', { class: 'note-head big' }, h('span', { class: 'note-kind' }, note.kind === 'conversation' ? '🎙' : '✎'), h('h1', {}, note.title)),
    h('div', { class: 'card-when' }, whenWords(note.t, lang)),
    hasAudio(note) ? h('button', { class: 'big-btn', onclick: () => playNote(note) }, T.playRecording) : null,
    note.people && note.people.length ? h('div', { class: 'day-people' }, `${T.metWith}: ${note.people.join(', ')}`) : null,
    h('h2', {}, T.summaryTitle),
    h('div', { class: 'draft-tag' }, note.ai ? T.aiMade : T.autoMade),
    h('ul', { class: 'summary' }, ...note.summary.map((s) => h('li', {}, s))),
    note.todos.length ? h('h2', {}, T.todoTitle) : null,
    note.todos.length ? todoList(note.todos.map((todo) => ({ note, todo })), lang, false) : null,
    rems.length ? h('h2', {}, T.remindersTitle) : null,
    rems.length ? h('ul', { class: 'rem-list' }, ...rems.map((m) => h('li', {},
      `🔔 ${m.once && m.once !== dayKey() ? T.tomorrowAt(hhmmWords(m.time, lang)) : T.todayAt(hhmmWords(m.time, lang))} — ${m.name} `,
      h('button', { class: 'small-btn danger', onclick: async () => { S.medicines = S.medicines.filter((x) => x !== m); note.reminderIds = note.reminderIds.filter((x) => x !== m.id); await persist(); renderHome(); openNote(note.id); } }, '✕')))) : null,
    h('details', {}, h('summary', {}, T.transcriptTitle), h('p', { class: 'transcript' }, note.transcript)),
    h('button', { class: 'small-btn danger', onclick: async () => { removeNote(note.id); await persist(); closeNote(); renderHome(); } }, T.deleteNote),
  ].filter(Boolean));
  $('#note-back').textContent = T.back;
  $('#note-screen').hidden = false;
  $('#note-screen').scrollTop = 0;
}

function closeNote() {
  $('#note-screen').hidden = true;
}

// ---------- Echo Pod (optional hardware) ----------

const podStream = () => (pod.connected && pod.streaming ? pod.stream : null);

/** Short tones so you know the pod button worked without looking at the phone. */
function chime(kind) {
  try {
    const ctx = audio();
    const notes = kind === 'start' ? [660, 880] : kind === 'stop' ? [880, 520] : [740];
    notes.forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      const t0 = ctx.currentTime + i * 0.13;
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.3, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
      o.connect(g).connect(ctx.destination);
      o.start(t0);
      o.stop(t0 + 0.13);
    });
  } catch { /* no audio yet */ }
}

async function scanPod() {
  const lang = L();
  if (pod.connected) { pod.disconnect(); return; }
  if (!bluetoothSupported()) return reply(t(lang).podNoBluetooth, lang);
  try {
    await pod.scan();
    chime('ok');
    await reply(t(lang).podConnected(pod.state.name), lang);
  } catch (e) {
    if (e && e.name === 'NotFoundError') return; // picker closed
    await reply(t(lang).podFailed, lang);
  }
}

// Pod button: a short press starts or stops listening all day; hold to tell or ask;
// any press while a reminder rings means "done".
let podPress = null;
pod.onButton = (dir) => {
  if (dir === 'down') {
    if (ui.ringing) { reminderDone(L()); return; }
    const press = { hold: false };
    press.timer = setTimeout(() => { press.hold = true; chime('start'); beginListening(); }, 600);
    podPress = press;
    return;
  }
  const press = podPress;
  podPress = null;
  if (!press) return;
  clearTimeout(press.timer);
  if (press.hold) { stopListening(); return; }
  if (ui.capture) { chime('stop'); stopCapture(); } else { chime('start'); startCapture(); }
};

pod.onState = (st) => {
  if (st.status === 'connected' && !pod.loggedConnect) { pod.loggedConnect = true; log('pod', `Echo Pod connected (${st.name})`); }
  if (st.status === 'off') pod.loggedConnect = false;
  // Reconnected while listening: switch the recording back to the pod mic.
  if (st.status === 'connected' && ui.capture && !ui.capture.paused && !pod.streaming) {
    pod.startStreaming().then(() => { pauseCapture().then((p) => p && resumeCapture()); });
  }
  renderPod();
};

function renderPod() {
  if (!S) return;
  const T = t(L());
  const st = pod.state;
  const box = $('#pod-bar');
  if (!bluetoothSupported()) {
    box.replaceChildren(h('span', { class: 'pod-icon' }, '🎧'), h('span', { class: 'pod-text muted' }, T.podNoBluetoothShort));
    return;
  }
  const status = st.status === 'connected'
    ? [h('b', {}, st.name || 'Echo Pod'), ` · ${st.battery != null ? st.battery + '%' : ''}${st.charging ? ' ⚡' : ''}`, h('div', { class: 'pod-sub' }, trackRecognitionSupported() || usesEchoModel(localeOf(L())) ? T.podMicInUse : T.podMicRecords)]
    : st.status === 'connecting'
      ? [h('b', {}, T.podConnecting)]
      : [h('b', {}, T.podNone), h('div', { class: 'pod-sub' }, T.podOptional)];
  box.replaceChildren(
    h('span', { class: 'pod-icon' + (st.status === 'connected' ? ' on' : '') }, '🎧'),
    h('span', { class: 'pod-text' }, ...status),
    h('button', { class: 'small-btn' + (st.status === 'connected' ? '' : ' primary'), onclick: () => { unlockAudio(); scanPod(); } }, st.status === 'connected' ? T.podDisconnect : '🔍 ' + T.podScan));
  document.body.classList.toggle('pod-on', st.status === 'connected');
}

// ---------- log ----------

function log(type, text, clipId = null, data = null) {
  S.log.unshift({ id: uid(), t: Date.now(), type, text, clipId, data });
  if (S.log.length > 500) S.log.length = 500;
  persist();
}

// ---------- tell / ask button ----------

let listener = null;
let pressStart = 0;

function levelWarnings(level) {
  const now = performance.now();
  ui.levelLog.push([now, level]);
  ui.levelLog = ui.levelLog.filter(([ts]) => now - ts < 1500);
  $('#level-bar').style.width = Math.min(100, level * 600) + '%';
  if (now - ui.listenStart < 1500) return;
  const max = Math.max(...ui.levelLog.map(([, l]) => l));
  const min = Math.min(...ui.levelLog.map(([, l]) => l));
  const msg = min > 0.06 ? t(L()).noisy : max < 0.012 ? t(L()).speakLouder : '';
  $('#hint-msg').textContent = msg;
  $('#ring-hint').textContent = msg;
}

async function beginListening() {
  if (!speechInputSupported()) { openTyping(); return; }
  // Family can forbid sending voice to the browser's speech service (Google in Chrome).
  const lang = localeOf(L());
  if (!usesEchoModel(lang) && S.settings.allowBrowserSpeech === false) { openTyping(); setReply({ text: t(L()).browserSpeechOff }); return; }
  stopSpeaking();
  ui.resumeAfterTell = await pauseCapture();
  ui.mode = 'listening';
  ui.levelLog = [];
  ui.listenStart = performance.now();
  renderTalk();
  if (pod.connected && !pod.streaming) { await pod.startStreaming(); ui.stopPodAfterTell = true; }
  listener = createListener({
    lang: localeOf(L()),
    wantClip: S.settings.saveClips,
    podStream: podStream(),
    names: knownNames(),
    onLevel: levelWarnings,
    onInterim: (txt) => { $('#heard').textContent = txt ? `“${txt}”` : ''; $('#reply').hidden = false; },
  });
  listener.done.then((res) => {
    listener = null;
    $('#level-bar').style.width = '0';
    $('#hint-msg').textContent = '';
    $('#ring-hint').textContent = '';
    if (ui.stopPodAfterTell) { ui.stopPodAfterTell = false; if (!ui.capture) pod.stopStreaming(); }
    return handleInput(res).then(() => { if (ui.resumeAfterTell) { ui.resumeAfterTell = false; resumeCapture(); } });
  });
}

/** Run one utterance; buttons stay usable (pressing one interrupts the reply). */
async function handleInput(res) {
  const gen = ++ui.gen;
  const paused = await pauseCapture();
  ui.mode = 'busy';
  renderTalk();
  try { await onUtterance(res); } catch (e) { console.error(e); }
  if (ui.gen === gen) { ui.mode = 'idle'; renderTalk(); }
  if (paused) resumeCapture();
  // Echo asked a yes/no question: open the mic by itself so nobody has to find the button.
  const waiting = ui.awaiting && (ui.awaiting.type === 'confirm' || ui.awaiting.type === 'call');
  if (waiting && !res.typed && ui.gen === gen && ui.autoListen < 2 && speechInputSupported()) { ui.autoListen++; beginListening(); }
  else if (!waiting) ui.autoListen = 0;
}

function stopListening() {
  if (listener) listener.stop();
}

function bindTalk(btn) {
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    unlockAudio();
    if (ui.mode === 'listening') { stopListening(); return; } // second tap ends tap-mode listening
    if (ui.mode === 'busy') interrupt();
    pressStart = Date.now();
    try { btn.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    beginListening();
  });
  const release = () => {
    if (ui.mode !== 'listening') return;
    if (Date.now() - pressStart < 400) return; // quick tap: keep listening until speech ends or next tap
    stopListening();
  };
  btn.addEventListener('pointerup', release);
  btn.addEventListener('pointercancel', release);
}

function renderTalk() {
  const T = t(L());
  const label = ui.mode === 'listening' ? T.listening : ui.mode === 'busy' ? T.thinking : pod.connected ? T.tellAskPod : T.tellAsk;
  $('#talk-label').textContent = label;
  $('#ring-talk-label').textContent = ui.mode === 'listening' ? T.listening : T.holdToTalk;
  document.body.classList.toggle('listening', ui.mode === 'listening');
  document.body.classList.toggle('busy', ui.mode === 'busy');
}

function openTyping() {
  $('#type-box').open = true;
  $('#type-input').focus();
}

// ---------- home ----------

function nextReminder() {
  const now = Date.now();
  return S.medicines
    .filter(activeToday)
    .map((m) => ({ m, due: dueTime(m), st: medDay(m) }))
    .filter((x) => !x.st.status && x.due >= now - 2 * 3600000)
    .sort((a, b) => a.due - b.due)[0] || null;
}

/** Notes grouped by day, newest first: "Today", "Yesterday", "Tuesday 25 November". */
function timeline(lang) {
  const groups = new Map();
  for (const n of [...S.notes].sort((a, b) => b.t - a.t).slice(0, 40)) {
    const d = new Date(n.t);
    const k = dayKey(d);
    if (!groups.has(k)) groups.set(k, { t: n.t, notes: [] });
    groups.get(k).notes.push(n);
  }
  const T = t(lang);
  return [...groups.values()].map((g) => {
    const label = g.t >= dayStart(0) ? T.todayLabel : g.t >= dayStart(-1) ? T.yesterdayLabel : new Date(g.t).toLocaleDateString(localeOf(lang), { weekday: 'long', day: 'numeric', month: 'long' });
    return h('div', { class: 'day-group' }, h('h3', { class: 'day-label' }, label), ...g.notes.map((n) => noteCard(n, lang)));
  });
}

function renderHome() {
  const lang = L();
  const T = t(lang);
  document.documentElement.lang = lang;
  $('#day').textContent = dayHeader(lang);
  // The button names the language it switches to: English -> हिंदी -> ಕನ್ನಡ -> English
  $('#lang-btn').textContent = LANG_NAMES[nextLang(lang)];
  $('#family-btn').textContent = '⚙ ' + T.family;
  const nx = nextReminder();
  $('#next-card').textContent = nx ? `🔔 ${T.next}: ${nx.m.name} — ${hhmmWords(nx.m.time, lang)}` : T.noReminder;
  $('#capture-label').textContent = T.startListening;
  $('#capture-hint').textContent = T.startListeningHint;
  $('#day-title').textContent = T.yourDay;
  $('#day-box').replaceChildren(digestCard(digest(0), lang));
  renderCapture();
  renderPod();
  renderOrient();
  renderRoutine();
  $('#lost-btn').textContent = '🆘 ' + T.lostBtn;
  renderMessages();
  $('#type-summary').textContent = T.typeInstead;
  $('#type-send').textContent = T.send;

  // To-do: open items, plus what was ticked today.
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const entries = S.notes.flatMap((note) => note.todos.filter((x) => !x.done || (x.doneAt && x.doneAt >= today.getTime())).map((todo) => ({ note, todo })));
  $('#todo-title').textContent = `${T.todoTitle} (${entries.filter((e) => !e.todo.done).length})`;
  $('#todo-box').replaceChildren(entries.length ? todoList(entries.slice(0, 10), lang) : h('p', { class: 'muted' }, T.todosNone));

  $('#notes-title').textContent = T.timeline;
  $('#notes-list').replaceChildren(...(S.notes.length ? timeline(lang) : [h('p', { class: 'muted' }, T.noNotes)]));
  $('#hints').replaceChildren(...T.tryHints.map((x) => h('span', { class: 'hint' }, x)));
  if (!speechInputSupported()) $('#support-note').hidden = false;
  renderTalk();
}

// ---------- family screen ----------

async function photoToDataUrl(file) {
  const img = await new Promise((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = reject;
    i.src = URL.createObjectURL(file);
  });
  const scale = Math.min(1, 480 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * scale);
  c.height = Math.round(img.height * scale);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(img.src);
  return c.toDataURL('image/jpeg', 0.8);
}

function voiceButtons(obj, label) {
  const wrap = h('span', { class: 'row-actions' });
  const play = h('button', { class: 'small-btn', disabled: !obj.clipId, onclick: async () => playBlob(await getClip(obj.clipId)) }, '▶ Play');
  let rec = null;
  const recBtn = h('button', {
    class: 'small-btn',
    onclick: async () => {
      if (!recordingSupported()) return alert('This browser cannot record audio.');
      if (!rec) {
        try { rec = await recordClip(); } catch { return alert('Microphone not allowed.'); }
        recBtn.textContent = '■ Stop recording';
        recBtn.classList.add('rec');
      } else {
        const blob = await rec.stop();
        rec = null;
        if (obj.clipId) await deleteClip(obj.clipId);
        obj.clipId = await saveClip(blob);
        await persist();
        renderFamily();
      }
    },
  }, obj.clipId ? '🎙 Re-record ' + label : '🎙 Record ' + label);
  wrap.append(recBtn, play);
  return wrap;
}

const section = (title, ...kids) => h('section', { class: 'fam-section' }, h('h2', {}, title), ...kids);
const field = (label, input) => h('label', { class: 'field' }, h('span', {}, label), input);
const fmt = (ts) => new Date(ts).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

function renderFamily() {
  const parts = [];

  const cgName = h('input', { value: S.caregiver.name });
  const cgRel = h('input', { value: S.caregiver.relation });
  const cgPhone = h('input', { value: S.caregiver.phone, type: 'tel', placeholder: '+91…' });
  const pin = h('input', { value: S.pin, inputmode: 'numeric', maxlength: 4 });
  parts.push(section('Main family contact',
    h('div', { class: 'grid' }, field('Name', cgName), field('Relation', cgRel), field('Phone', cgPhone), field('Family PIN', pin)),
    h('button', {
      class: 'small-btn primary',
      onclick: async () => {
        S.caregiver = { name: cgName.value.trim() || 'Family', relation: cgRel.value.trim(), phone: cgPhone.value.trim() };
        if (/^\d{4}$/.test(pin.value)) S.pin = pin.value;
        await persist();
        renderFamily();
        renderHome();
      },
    }, 'Save')));

  // daily digest for family (counts and titles only)
  const dg = buildFamilyDigest(S);
  parts.push(section('Today at a glance',
    dg.flags.length ? h('div', {}, ...dg.flags.map((f) => h('div', { class: 'digest-flag' }, '⚠ ' + f))) : h('p', { class: 'muted' }, 'Nothing unusual today.'),
    h('div', { class: 'row' }, h('span', {}, `${dg.notes.count} notes · ${dg.todos.open} to-dos open · ${dg.todos.done} done today`)),
    ...dg.meds.map((m) => h('div', { class: 'row' }, h('span', {}, `${m.time} · ${m.name}`), h('b', {}, { taken: '✅ Done', upcoming: '⏳ Not due yet', missed: '⚠ Missed', unanswered: '⚠ Rang, no answer', unrecorded: '⚠ No record' }[m.state]))),
    ...dg.routines.map((r) => h('div', { class: 'row' }, h('span', {}, `${r.name} routine`), h('b', {}, `${r.done} of ${r.total}`))),
    ...dg.repeats.map((r) => h('div', { class: 'row' }, h('span', {}, 'Asked: ' + r.label), h('b', {}, r.count + '×')))));

  // speech engine
  const eng = engineInfo();
  const engSel = h('select', {},
    h('option', { value: 'echo' }, eng.ready ? `Echo's own model: ${eng.model} + ${eng.vad} (English)` : "Echo's own model (not loaded on this server)"),
    h('option', { value: 'browser' }, "Browser's speech service (Google in Chrome)"));
  engSel.value = S.settings.speechEngine === 'browser' ? 'browser' : 'echo';
  engSel.addEventListener('change', async () => { S.settings.speechEngine = engSel.value; preferBrowserSpeech(engSel.value === 'browser'); await persist(); renderFamily(); });
  parts.push(section('Speech recognition',
    field('Engine for English', engSel),
    h('p', { class: 'muted' }, eng.ready
      ? `Same models as the Echo Notes Android app, chosen by benchmark (Parakeet beat Moonshine in every noisy test). Runs on the Echo server (${eng.engine}), not Google; no keys, no per-minute cost. Hindi, Hinglish and Kannada use the browser's service, because Parakeet is an English model.`
      : `Not loaded: ${eng.reason || 'server not reachable'}. Using the browser's speech service.`),
    (() => {
      const allow = h('input', { type: 'checkbox' });
      allow.checked = S.settings.allowBrowserSpeech !== false;
      allow.addEventListener('change', async () => { S.settings.allowBrowserSpeech = allow.checked; await persist(); });
      return h('label', { class: 'field inline' }, allow, h('span', {}, "Allow voice through the browser's speech service (Google in Chrome) for Hindi and Kannada, or when Echo's model is not loaded. Off = type instead; no audio goes to Google."));
    })(),
    h('table', { class: 'data-table' },
      h('tr', {}, h('th', {}, 'Data'), h('th', {}, 'Stored'), h('th', {}, 'Processed')),
      h('tr', {}, h('td', {}, 'Notes, transcripts, recordings, reminders'), h('td', {}, 'Only on this phone'), h('td', {}, 'On this phone')),
      h('tr', {}, h('td', {}, 'English speech'), h('td', {}, 'Not stored'), h('td', {}, 'Echo server you run, in memory, then discarded')),
      h('tr', {}, h('td', {}, 'Hindi and Kannada speech'), h('td', {}, 'Not stored by Echo'), h('td', {}, "Browser's speech service (Google in Chrome), if allowed above")),
      h('tr', {}, h('td', {}, 'Family digest'), h('td', {}, 'Echo server'), h('td', {}, 'Topics, statuses and counts only')))));

  // family link (relay)
  const linkOn = h('input', { type: 'checkbox' });
  linkOn.checked = !!S.settings.familyLink;
  linkOn.addEventListener('change', async () => { S.settings.familyLink = linkOn.checked; await persist(); syncFamily(); });
  parts.push(section('Family link — see the day and add reminders from your own phone',
    h('p', {}, 'Open ', h('b', {}, `${location.origin}/family.html`), ' on your phone and enter this code:'),
    h('div', { class: 'big-address' }, S.settings.pairCode),
    h('label', { class: 'field inline' }, linkOn, h('span', {}, 'Share the daily digest with family (counts and note titles only; never recordings or transcripts)')),
    h('button', { class: 'small-btn', onclick: () => { syncFamily(); } }, 'Sync now')));

  // orientation profile
  const prName = h("input", { value: S.profile.name });
  const pAddr = h('input', { value: S.profile.address, placeholder: 'House number, street, area, city' });
  const pLives = h('input', { value: S.profile.livesWith, placeholder: 'You live at home with …' });
  parts.push(section('About the person (used for "Where am I?", "I\'m lost" and "Who lives with me?")',
    h('div', { class: 'grid' }, field("Name", prName), field("Home address", pAddr), field('Who lives with them', pLives)),
    h('button', { class: 'small-btn primary', onclick: async () => { S.profile = { name: prName.value.trim(), address: pAddr.value.trim(), livesWith: pLives.value.trim() }; await persist(); renderFamily(); renderHome(); } }, 'Save')));

  // routines
  parts.push(section('Daily routines (spoken at the set time, with tick boxes on the home screen)',
    ...S.routines.map((r) => {
      const rn = h('input', { value: r.name });
      const rt = h('input', { type: 'time', value: r.time });
      const rs = h('textarea', { rows: 4 }, r.steps.map((x) => x.text).join('\n'));
      return h('div', { class: 'row' },
        h('div', { class: 'row-main' }, h('div', { class: 'grid' }, field('Name', rn), field('Time', rt)), field('Steps (one per line)', rs)),
        h('span', { class: 'row-actions' }, h('button', {
          class: 'small-btn primary',
          onclick: async () => {
            r.name = rn.value.trim() || r.name;
            r.time = rt.value || r.time;
            const old = new Map(r.steps.map((x) => [x.text, x.id]));
            r.steps = rs.value.split('\n').map((x) => x.trim()).filter(Boolean).map((text) => ({ id: old.get(text) || uid(), text }));
            await persist();
            renderFamily();
            renderHome();
          },
        }, 'Save')));
    })));

  // notes
  parts.push(section(`Notes (${S.notes.length}) — made from recordings and voice notes`,
    S.notes.length ? null : h('p', { class: 'muted' }, 'No notes yet.'),
    ...S.notes.map((n) => h('div', { class: 'row' },
      h('div', { class: 'row-main' }, h('b', {}, (n.kind === 'conversation' ? '🎙 ' : '✎ ') + n.title), h('div', { class: 'muted' }, fmt(n.t)),
        h('ul', {}, ...n.summary.slice(0, 3).map((s) => h('li', {}, s))),
        n.todos.length ? h('div', { class: 'muted' }, 'To do: ' + n.todos.map((x) => (x.done ? '✓ ' : '☐ ') + x.text).join(' · ')) : null),
      h('span', { class: 'row-actions' },
        h('button', { class: 'small-btn', onclick: () => { hideFamily(); openNote(n.id); } }, 'Open'),
        h('button', { class: 'small-btn danger', onclick: async () => { removeNote(n.id); await persist(); renderFamily(); renderHome(); } }, 'Delete'))))));

  // reminders
  const mName = h('input', { placeholder: 'e.g. Take sugar tablet / Water the plants' });
  const mTime = h('input', { type: 'time', value: '21:00' });
  const mPhoto = h('input', { type: 'file', accept: 'image/*' });
  parts.push(section('Reminders (from notes, from voice, or daily ones added here)',
    ...S.medicines.map((m) => {
      const st = activeToday(m) ? medDay(m) : { status: null };
      return h('div', { class: 'row' },
        h('img', { src: m.photo || bellPicture(), alt: '' }),
        h('div', { class: 'row-main' }, h('b', {}, m.name), ` · ${hhmmWords(m.time, 'en')}${m.once ? ` · once (${m.once})` : ' · daily'}`,
          h('span', { class: 'tag ' + (st.status || 'pending') }, st.status || (activeToday(m) ? 'not yet today' : 'upcoming'))),
        m.once ? null : voiceButtons(m, 'voice message'),
        h('span', { class: 'row-actions' },
          h('button', { class: 'small-btn', onclick: () => { hideFamily(); ring(m, { test: true }); } }, '🔔 Ring now (test)'),
          h('button', { class: 'small-btn danger', onclick: async () => { S.medicines = S.medicines.filter((x) => x !== m); if (!m.noteId) await deleteClip(m.clipId); await persist(); renderFamily(); renderHome(); } }, 'Delete')));
    }),
    h('div', { class: 'grid add' }, field('Daily reminder', mName), field('Time', mTime), field('Photo', mPhoto)),
    h('button', {
      class: 'small-btn primary',
      onclick: async () => {
        if (!mName.value.trim()) return;
        const photo = mPhoto.files[0] ? await photoToDataUrl(mPhoto.files[0]) : bellPicture();
        S.medicines.push({ id: uid(), name: mName.value.trim(), time: mTime.value || '09:00', photo, clipId: null });
        await persist();
        renderFamily();
        renderHome();
      },
    }, '+ Add daily reminder')));

  // people
  const pName = h('input', { placeholder: 'Name' });
  const pAlias = h('input', { placeholder: 'Other spellings, e.g. मीना' });
  const pRel = h('input', { placeholder: 'e.g. grandson' });
  const pFact = h('input', { placeholder: 'One fact, e.g. He studies in Pune.' });
  const pPhoto = h('input', { type: 'file', accept: 'image/*' });
  parts.push(section('People ("Who is…?" — names also become note titles)',
    ...S.people.map((p) => h('div', { class: 'row' },
      h('img', { src: p.photo || '', alt: '' }),
      h('div', { class: 'row-main' }, h('b', {}, p.name), ` · ${p.relation}`, h('div', { class: 'muted' }, p.fact)),
      voiceButtons(p, 'their voice'),
      h('button', { class: 'small-btn danger', onclick: async () => { S.people = S.people.filter((x) => x !== p); await deleteClip(p.clipId); await persist(); renderFamily(); } }, 'Delete'))),
    h('div', { class: 'grid add' }, field('Name', pName), field('Also called', pAlias), field('Relation', pRel), field('Fact', pFact), field('Photo', pPhoto)),
    h('button', {
      class: 'small-btn primary',
      onclick: async () => {
        if (!pName.value.trim()) return;
        const photo = pPhoto.files[0] ? await photoToDataUrl(pPhoto.files[0]) : '';
        S.people.push({ id: uid(), name: pName.value.trim(), aliases: pAlias.value.trim(), relation: pRel.value.trim(), fact: pFact.value.trim(), photo, clipId: null });
        await persist();
        renderFamily();
      },
    }, '+ Add person')));

  // items
  const unclear = S.log.filter((e) => e.type === 'item_unclear');
  parts.push(section('Where things are kept',
    S.items.length ? null : h('p', { class: 'muted' }, 'Nothing saved yet.'),
    ...[...S.items].sort((a, b) => b.t - a.t).map((i) => h('div', { class: 'row' },
      h('div', { class: 'row-main' }, h('b', {}, itemLabel(i.phrase, 'en')), ` — ${i.place}`,
        h('div', { class: 'muted' }, `${fmt(i.t)} · “${i.transcript}”${i.history && i.history.length ? ` · ${i.history.length} older` : ''}`)),
      h('span', { class: 'row-actions' },
        i.clipId ? h('button', { class: 'small-btn', onclick: async () => playBlob(await getClip(i.clipId)) }, '▶ Their words') : null,
        h('button', { class: 'small-btn danger', onclick: async () => { S.items = S.items.filter((x) => x !== i); await persist(); renderFamily(); } }, 'Delete')))),
    unclear.length ? h('h3', { class: 'warn' }, 'Unclear recordings — please listen') : null,
    ...unclear.map((e) => h('div', { class: 'row unclear' },
      h('div', { class: 'row-main' }, h('span', { class: 'tag missed' }, 'unclear'), ` ${fmt(e.t)} · ${e.text}`),
      e.clipId ? h('button', { class: 'small-btn', onclick: async () => playBlob(await getClip(e.clipId)) }, '▶ Listen') : null))));

  // log
  parts.push(section('Activity log',
    h('ul', { class: 'log' }, ...S.log.slice(0, 40).map((e) => h('li', { class: e.type === 'med_missed' || e.type === 'item_unclear' ? 'missed' : '' }, `${fmt(e.t)} — ${e.text}`)))));

  // settings
  const retry = h('input', { type: 'number', min: 1, max: 30, value: S.settings.retryMinutes });
  const split = h('input', { type: 'number', min: 10, max: 600, value: S.settings.splitSeconds || 45 });
  const clips = h('input', { type: 'checkbox', checked: S.settings.saveClips });
  parts.push(section('Settings',
    h('div', { class: 'grid' },
      field('Ring again after (minutes)', retry),
      field('New note after silence of (seconds)', split),
      h('label', { class: 'field check' }, clips, h('span', {}, 'Save voice recordings (turn off if voice input fails on this phone)'))),
    h('button', {
      class: 'small-btn primary',
      onclick: async () => {
        S.settings.retryMinutes = Math.max(1, Math.min(30, Number(retry.value) || 5));
        S.settings.splitSeconds = Math.max(10, Math.min(600, Number(split.value) || 45));
        S.settings.saveClips = clips.checked;
        await persist();
        renderFamily();
      },
    }, 'Save settings'),
    h('button', {
      class: 'small-btn danger',
      onclick: async () => {
        if (!confirm('Delete everything on this phone and load the demo data again?')) return;
        await resetAll();
        S = demoState();
        await persist();
        renderFamily();
        renderHome();
      },
    }, 'Reset to demo data'),
    h('button', { class: 'small-btn', onclick: () => { hideFamily(); simulateDay(); } }, '▶ Simulate listening to a day (demo, no mic needed)'),
    h('p', { class: 'muted' }, 'Echo Yaad is a general memory assistant, not a medical device. Everything is stored only in this browser on this phone; nothing is uploaded by Echo. In this web prototype the browser’s own speech recognition (Chrome) may send audio to Google to turn it into text; the Android app does this on the phone.')));

  $('#family-body').replaceChildren(...parts);
}

function showFamily() {
  $('#pin-input').value = '';
  $('#pin-error').textContent = '';
  $('#pin-dialog').hidden = false;
  $('#pin-input').focus();
}

function hideFamily() {
  $('#family').hidden = true;
  $('#home').hidden = false;
}

function bindFamily() {
  $('#family-btn').addEventListener('click', showFamily);
  $('#pin-cancel').addEventListener('click', () => { $('#pin-dialog').hidden = true; });
  $('#pin-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if ($('#pin-input').value === S.pin) {
      $('#pin-dialog').hidden = true;
      $('#home').hidden = true;
      $('#family').hidden = false;
      renderFamily();
    } else {
      $('#pin-error').textContent = 'Wrong PIN (demo PIN is 1234)';
    }
  });
  $('#family-close').addEventListener('click', hideFamily);
}

// ---------- start ----------

async function init() {
  S = SHOT_MODE ? demoState() : (await loadState()) || demoState();
  if (!SHOT_MODE && (await cleanupClips(S))) await persist();
  await persist();

  await detectEngine();
  preferBrowserSpeech(S.settings.speechEngine === 'browser');
  S.activities = S.activities || [];
  S.messages = S.messages || [];
  bindTalk($('#talk'));
  bindTalk($('#ring-talk'));
  bindFamily();
  $('#capture-btn').addEventListener('click', () => { unlockAudio(); startCapture(); });
  $('#demo-day').addEventListener('click', () => { unlockAudio(); simulateDay(); });
  $('#capture-pause').addEventListener('click', togglePause);
  $('#capture-stop').addEventListener('click', stopCapture);
  $('#note-back').addEventListener('click', closeNote);
  $('#lost-btn').addEventListener('click', () => { unlockAudio(); showLost(L()); });
  $('#ring-done').addEventListener('click', () => reminderDone(L()));
  $('#lang-btn').addEventListener('click', async () => {
    S.settings.lang = nextLang(L());
    await persist();
    renderHome();
  });
  $('#type-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = $('#type-input').value.trim();
    if (!text || ui.mode === 'listening') return;
    $('#type-input').value = '';
    unlockAudio();
    if (ui.mode === 'busy') interrupt();
    // Several sentences typed at once are treated like a recorded conversation.
    const sentences = text.split(/(?<=[.?!।])\s+/).filter(Boolean);
    if (sentences.length >= 3) {
      const { note, set } = await createNote({ segments: sentences, kind: 'conversation' });
      return announceNote(note, set, L());
    }
    await handleInput({ text, confidence: null, typed: true });
  });
  document.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || e.repeat || !$('#family').hidden || ['INPUT', 'BUTTON'].includes(document.activeElement.tagName)) return;
    e.preventDefault();
    if (ui.mode === 'busy') interrupt();
    if (ui.mode === 'idle') { unlockAudio(); pressStart = 0; beginListening(); }
  });
  document.addEventListener('keyup', (e) => {
    if (e.code === 'Space' && ui.mode === 'listening' && document.activeElement.tagName !== 'INPUT') stopListening();
  });

  $('#start-btn').textContent = t(L()).tapToStart;
  $('#start-note').textContent = t(L()).startNote;
  $('#start-btn').addEventListener('click', () => {
    unlockAudio();
    $('#start-screen').hidden = true;
    $('#home').hidden = false;
    renderHome();
  });

  renderHome();
  pod.reconnectKnown().catch(() => {}); // reconnect the pod used last time, if the browser allows it
  setInterval(() => { checkMeds(); checkRoutines(); renderOrient(); $('#day').textContent = dayHeader(L()); }, 15000);
  setInterval(syncFamily, 20000);
  // The server may still be fetching its speech model: switch to it as soon as it is ready.
  const engineTimer = setInterval(async () => { if ((await detectEngine()).ready) clearInterval(engineTimer); }, 15000);
  syncFamily();
  setTimeout(checkMeds, 3000);
  // Demo links for screenshots and judges: #shot=voice | note | ring | family (see deck/screens.mjs)
  const shot = (location.hash.match(/^#shot=(\w+)/) || [])[1];
  if (shot) runShot(shot);
}

/** Opens one screen with demo data, so it can be shown or screenshotted without a microphone. */
async function runShot(shot) {
  $('#start-screen').hidden = true;
  $('#home').hidden = false;
  renderHome();
  if (shot === 'voice') {
    simulateDay();
  } else if (shot === 'note') {
    const { note } = await createNote({
      kind: 'conversation',
      segments: [
        'Doctor said the knee is much better now',
        'You must walk for 20 minutes every morning',
        'Take the calcium tablet after lunch for one month',
        'You must come back for a check up tomorrow at 11 am',
      ],
    });
    openNote(note.id);
  } else if (shot === 'ring') {
    const med = S.medicines.find((m) => isMedicineLike(m.name)) || S.medicines[0];
    if (med) ring(med, { test: true });
  } else if (shot === 'family') {
    // Make a realistic day through the app's own handlers, then send the digest to the family page.
    S.settings.pairCode = '424242';
    S.settings.familyLink = true;
    for (const text of ['I had lunch', 'what day is it', 'what day is it', 'what day is it', 'I brushed my teeth', 'did I take my tablet']) {
      await handleInput({ text, confidence: null, typed: true });
    }
    await persist();
    while (syncing) await sleep(100); // the start-up sync may still be running
    await syncFamily();
  }
}

init();
