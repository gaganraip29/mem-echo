// notes.js — turns what was said (a conversation or a quick voice note) into a note:
// a title, a short summary, a to-do list and reminders with times.
// Rule-based and on-device, so it is free, fast and predictable. Pure functions; tested in tests/.

import { norm, extractTime, keyPoints, isStrongTodo, knTime, hasFuzzy, topicWords, wantsNumber } from './understand.js';

function has(text, phrase) {
  return (' ' + text + ' ').includes(' ' + phrase + ' ');
}

/** Split recognised speech into sentences (speech segments + punctuation). */
export function splitSentences(segments) {
  return segments
    .flatMap((s) => String(s).split(/(?<=[.?!।])\s+/))
    .map((s) => s.trim().replace(/[.?!।]+$/, ''))
    .filter((s) => s.split(/\s+/).length >= 2);
}

// Action words that make a sentence a to-do when the sentence starts with them ("Buy milk", "Call Ramesh").
const ACTION_START = ['buy', 'call', 'pay', 'bring', 'send', 'book', 'pick', 'collect', 'take', 'give', 'fix', 'check', 'visit', 'meet', 'renew', 'submit', 'order', 'get', 'clean', 'cook', 'water', 'switch', 'turn', 'lock', 'charge', 'go', 'ask', 'tell', 'email', 'message', 'text', 'return', 'drink', 'eat', 'walk', 'post', 'print', 'carry', 'keep', 'wake'];
const LEAD_FILLER = ['so', 'and', 'then', 'okay', 'ok', 'also', 'please', 'and then', 'but', 'haan', 'acha', 'achha', 'toh', 'to', 'aur', 'phir', 'papa', 'mummy', 'mumma', 'maa', 'mom', 'dad', 'beta', 'ji', 'dekho', 'suno', 'listen', 'ಮತ್ತೆ', 'ಮತ್ತು', 'ಆಮೇಲೆ', 'ಸರಿ', 'ಅಪ್ಪಾ', 'ಅಮ್ಮಾ', 'ನೋಡಿ', 'ಕೇಳಿ'];
const MODAL = [
  'you need to', 'we need to', 'i need to', 'need to', 'you have to', 'we have to', 'i have to', 'have to', 'you must', 'we must', 'i must', 'must',
  'you should', 'we should', 'i should', 'should', 'dont forget to', 'do not forget to', 'dont forget', 'do not forget', 'remember to', 'make sure to', 'make sure you', 'make sure',
  'remind me to', 'remind me', 'can you', 'could you', 'will you', 'i will', 'we will', 'you will', 'i am going to', 'we are going to', 'going to', 'lets',
];
const TAIL_FILLER = ['okay', 'ok', 'please', 'na', 'haan', 'right', 'alright', 'ji', 'hai na', 'theek hai'];

/** Is this sentence something someone has to do? */
export function isTodo(sentence) {
  const t = norm(sentence);
  if (isStrongTodo(t)) return true;
  const words = t.split(' ');
  while (words.length && LEAD_FILLER.includes(words[0])) words.shift();
  return ACTION_START.includes(words[0]) && words.length >= 2;
}

/** "So you need to pay the electricity bill okay" -> "Pay the electricity bill" */
export function cleanTodo(sentence) {
  let t = norm(sentence);
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of LEAD_FILLER) if (t.startsWith(f + ' ')) { t = t.slice(f.length + 1); changed = true; }
    for (const m of MODAL) if (t.startsWith(m + ' ')) { t = t.slice(m.length + 1); changed = true; }
  }
  for (const f of TAIL_FILLER) if (t.endsWith(' ' + f)) t = t.slice(0, -f.length - 1);
  t = t.replace(/^(?:mujhe|muje|mujhko|मुझे)\s+/, '');
  t = t.replace(/\s+(?:yaad se|zaroor|mat bhoolna|bhoolna mat|yaad dilana|yaad dila dena|याद से|ज़रूर|मत भूलना|याद दिलाना)(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
  if (t.length > 90) t = t.slice(0, 87).replace(/\s+\S*$/, '') + '…';
  return t.charAt(0).toUpperCase() + t.slice(1);
}

const DAY_WORDS = /(?:^|\s)(?:today|tonight|tomorrow|aaj|kal|आज|कल|ಇವತ್ತು|ಇಂದು|ನಾಳೆ)(?=\s|$)/gi;

/** A to-do sentence with a time becomes a reminder: { what, time, tomorrow } */
export function reminderFrom(sentence) {
  const time = extractTime(sentence);
  if (!time) return null;
  const tomorrow = /(?:^|\s)(?:tomorrow|kal|कल|ನಾಳೆ)(?=\s|$)/.test(norm(sentence));
  let what = knTime(cleanTodo(sentence)); // Kannada time words read the same way extractTime reads them
  // "at eleven am": extractTime reads number words as digits, so do the same before cutting the time out
  what = what.replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?=\s+(?:am|pm|a m|p m|baje|o clock|in the)\b)/gi,
    (w) => String(['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'].indexOf(w.toLowerCase()) + 1));
  const phrase = time.phrase;
  what = (' ' + what + ' ').replace(new RegExp('\\s' + phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s', 'i'), ' ');
  what = what.replace(DAY_WORDS, ' ').replace(/\s+(?:hai|hain|है|हैं)\s*$/i, '').replace(/\s+(?:at|on|by|ko|को|ka|ki|ke)\s*$/i, '').replace(/\s+/g, ' ').trim();
  if (!what) return null;
  return { what: what.charAt(0).toUpperCase() + what.slice(1), time, tomorrow };
}

/**
 * Build a note from speech.
 * segments: recognised sentences; opts.people: names the family added ("Meena").
 */
// A few everyday topics make clearer note titles than the first sentence.
const TOPICS = [
  [/\b(?:doctor|dr|daktar|clinic|hospital|डॉक्टर)\b/, 'Doctor visit'],
  [/\b(?:bank|atm|pension|passbook|बैंक)\b/, 'Bank'],
  [/\b(?:birthday|janamdin|जन्मदिन)\b/, 'Birthday plans'],
  [/\b(?:wedding|shaadi|शादी)\b/, 'Wedding plans'],
  [/\b(?:meeting|office)\b/, 'Meeting'],
];

/** Words that were capitalised mid-sentence in what was said (names, BP, ATM…). */
function properNouns(sentences) {
  const map = new Map();
  for (const s of sentences) {
    s.split(/\s+/).slice(1).forEach((w) => {
      const clean = w.replace(/[^\p{L}\p{N}]/gu, '');
      if (clean && /\p{Lu}/u.test(clean)) map.set(clean.toLowerCase(), clean);
    });
  }
  return map;
}

function restoreCase(text, map) {
  const out = text.split(' ').map((w) => map.get(w.toLowerCase()) || w).join(' ');
  return out.charAt(0).toUpperCase() + out.slice(1);
}

export function buildNote(segments, { people = [], kind = 'conversation' } = {}) {
  const sentences = splitSentences(segments);
  const all = sentences.length ? sentences : segments.map((s) => String(s).trim()).filter(Boolean);
  const names = properNouns([...all, ...people.map((p) => 'x ' + p)]);
  const todoSentences = all.filter(isTodo);
  const todos = [...new Set(todoSentences.map((s) => restoreCase(cleanTodo(s), names)))].filter((x) => x.length > 2);
  const reminders = todoSentences.map(reminderFrom).filter(Boolean).map((r) => ({ ...r, what: restoreCase(r.what, names) }));
  const text = norm(all.join(' '));
  const mentioned = people.filter((p) => p && has(text, norm(p)));

  const upper = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  let summary;
  if (kind === 'quick' || all.length <= 2) summary = all.map(upper);
  else {
    // The to-dos get their own list, so the summary keeps the facts.
    const todoSet = new Set(todoSentences);
    const facts = all.filter((s) => !todoSet.has(s));
    if (facts.length <= 4) summary = facts.length ? facts.map(upper) : all.slice(0, 2).map(upper);
    else {
      const pts = keyPoints(facts, 4);
      summary = (pts.length ? pts : facts.slice(0, 3)).map(upper);
    }
  }

  let title;
  const topic = TOPICS.find(([re]) => re.test(text));
  if (kind === 'quick') title = (reminders[0] && reminders[0].what) || todos[0] || all[0] || 'Note';
  else if (topic) title = topic[1] + (mentioned.length ? ` with ${mentioned.slice(0, 2).join(' and ')}` : '');
  else if (mentioned.length) title = `Talk with ${mentioned.slice(0, 2).join(' and ')}`;
  else title = summary[0] || todos[0] || 'Conversation';
  title = title.charAt(0).toUpperCase() + title.slice(1);
  if (title.length > 60) title = title.slice(0, 57).replace(/\s+\S*$/, '') + '…';

  return { title, summary, todos, reminders, people: mentioned };
}

/** Words to search a note by. */
export function noteText(note) {
  return [note.title, ...(note.summary || []), ...(note.todos || []).map((t) => t.text), note.transcript].join(' ');
}

/** Sentences of a note that mention the topic words, best first. */
export function matchingSentences(note, topic) {
  const q = topicWords(topic);
  const sents = splitSentences(note.segments || [note.transcript || '']);
  return sents
    .map((s) => ({ s, score: q.filter((w) => hasFuzzy(norm(s), w)).length }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.s);
}

/**
 * The ONE best sentence that answers "Ramesh number" / "what did Priya say".
 * Returns { note, sentence }, or { missing: true } when the person is known but has no number saved.
 */
export function bestAnswer(notes, topic) {
  const q = topicWords(topic);
  if (!q.length) return null;
  const needNum = wantsNumber(topic);
  let best = null;
  let sawTopic = false;
  for (const n of notes) {
    for (const s of splitSentences(n.segments || [n.transcript || ''])) {
      const score = q.filter((w) => hasFuzzy(norm(s), w)).length;
      if (!score) continue;
      sawTopic = true;
      // "what time is the doctor coming": one word out of three is not an answer.
      if (score < Math.ceil(q.length / 2)) continue;
      // A phone number has 6+ digits (spaces and dashes ignored); "450 rupees" is not one.
      const digits = /\d{6,}/.test(s.replace(/[\s-]/g, '')) || (/\b(address|pata)\b/.test(norm(s)) && /address|pata/.test(norm(topic)));
      if (needNum && !digits) continue;
      const total = score * 10 + (digits ? 3 : 0) + (n.t || 0) / 1e14;
      if (!best || total > best.total) best = { note: n, sentence: s, total };
    }
  }
  if (best) return { note: best.note, sentence: best.sentence };
  return sawTopic && needNum ? { missing: true } : null;
}
