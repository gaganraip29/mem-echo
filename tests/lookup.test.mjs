// Run: node tests/lookup.test.mjs — asking, cancelling and misheard names
import assert from 'node:assert/strict';
import { classify, similar, isCancelOnly } from '../src/understand.js';
import { bestAnswer } from '../src/notes.js';

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; } catch (e) { console.error('FAIL', name, '\n ', e.message); process.exitCode = 1; }
}

const notes = [
  { t: 2, title: 'Ramesh chat', kind: 'conversation', segments: ['Ramesh called, the fan is fixed and the bill is 450 rupees', 'He will come back on Monday'] },
  { t: 1, title: 'Electrician', kind: 'quick', segments: ['The electrician Ramesh number is 98450 12345'] },
];

test('"Tell me Ramesh number" is a lookup, not a note', () => {
  assert.equal(classify('Tell me Ramesh number').intent, 'ask_note');
  assert.equal(classify('Ramesh number').intent, 'ask_note');
  assert.equal(classify('what is the electrician number').intent, 'ask_note');
  assert.equal(classify('Ramesh ka number batao').intent, 'ask_note');
});
test('"which AI model are you" is answered, never saved', () => {
  assert.equal(classify('which AI model are you').intent, 'about');
  assert.equal(classify('who are you').intent, 'about');
});
test('cancel words never become notes', () => {
  for (const s of ['cancel', 'not correct cancel', 'galat hai', 'no', 'cancel it']) assert.equal(isCancelOnly(s), true, s);
  assert.equal(classify('not correct cancel').intent, 'cancel');
  assert.equal(classify('okay').intent, 'ack');
  assert.notEqual(classify('I need to cancel the milk tomorrow').intent, 'cancel');
});
test('misheard by a letter or two still matches', () => {
  assert.ok(similar('rameshh', 'ramesh'));
  assert.ok(similar('drawyer', 'drawer'));
  assert.ok(!similar('ramesh', 'suresh'));
});
test('the answer is one sentence with the number, not everything about Ramesh', () => {
  const a = bestAnswer(notes, 'rameshh number');
  assert.ok(a.sentence.includes('98450 12345'));
  assert.ok(!a.sentence.includes('bill'));
});
test('known person with no number says so', () => {
  const only = [notes[0]];
  assert.equal(bestAnswer(only, 'ramesh number').missing, true);
});
test('unknown topic returns nothing', () => {
  assert.equal(bestAnswer(notes, 'passport'), null);
});


import { extractSave } from '../src/understand.js';
test('"spectacles are in the drawyer" is where-I-kept-it', () => {
  const r = extractSave('spectacles are in the drawyer');
  assert.equal(r.item, 'spectacles');
  assert.equal(r.place, 'in the drawyer');
  assert.equal(extractSave('Meena is at home'), null);
});

test('things that are lost are searched for; only a PERSON being lost opens the help screen', () => {
  assert.equal(classify('mera chashma kho gaya').intent, 'find_item');
  assert.equal(classify('mera chashma kho gaya').phrase, 'chashma');
  assert.equal(classify('help me find my glasses').intent, 'find_item');
  assert.equal(classify('I lost my keys').intent, 'find_item');
  assert.equal(classify('chabi nahi mil rahi').intent, 'find_item');
  assert.equal(classify('mujhe ghar pe khana banana hai').intent === 'lost', false);
  assert.equal(classify('main kho gaya').intent, 'lost');
  assert.equal(classify('mujhe ghar jana hai').intent, 'lost');
  assert.equal(classify('help me').intent, 'lost');
});

test('"what time is the doctor coming" is a question about notes, not the clock', () => {
  assert.notEqual(classify('what time is the doctor coming').intent, 'what_day');
  assert.notEqual(classify('doctor kitne baje aayega').intent, 'what_day');
  assert.equal(classify('what time is it').intent, 'what_day');
  assert.equal(classify('abhi kitne baje hain').intent, 'what_day');
});

test('other false alarms fixed', () => {
  assert.equal(classify('tell me about my day').intent, 'today');
  assert.notEqual(classify('Priya said your name is on the list').intent, 'about');
  assert.equal(classify('what is your name').intent, 'about');
  assert.equal(classify('I had to pay the bill').intent === 'took_it', false);
  assert.equal(classify('play my messages').intent, 'messages');
});

test('a bare "no" is a cancel word but a sentence with "no" asks for nothing special', () => {
  assert.equal(classify('no').intent, 'cancel');
  assert.equal(bestAnswer(notes, 'is there no milk'), null);
});

test('a one-word match out of several is not an answer', () => {
  assert.equal(bestAnswer(notes, 'what time is the electrician coming tomorrow evening'), null);
  assert.ok(bestAnswer(notes, 'ramesh bill').sentence.includes('450'));
});

test('real recorded voice (Indian English, Parakeet output) is understood', () => {
  // Exact transcripts of the user's own voice clips, misheard wake words included.
  assert.equal(classify('Here you go. Did I take my tablets today?').intent, 'did_take');
  assert.equal(classify('Vehicles Did I take my tablets today?').intent, 'did_take');
  assert.equal(classify('Hey Echo, who is Priya?').intent, 'who_is');
  assert.equal(classify('Hey, Ko, can you tell me the electrician Ramesh number?').intent, 'ask_note');
  assert.equal(classify('Tell me all the remaining tasks that I have to do today which I have forgot.').intent, 'todos');
  const note = classify('Echo. I need to pay the electricity bill tomorrow at eleven am, set a reminder.');
  assert.equal(note.intent, 'unknown'); // a note with a to-do and a reminder
  assert.ok(note.clean.startsWith('I need to pay'));
  assert.ok(!/reminder/.test(note.clean), note.clean); // the spoken instruction is not part of the note
  assert.equal(classify('Here you go, I had lunch').intent, 'took_it');
  assert.equal(classify('Meena said the plumber will come').intent, 'unknown'); // ordinary notes stay notes
});

test('language: misheard "Hey Ko" does not turn an English question into Hindi', async () => {
  const { detectLang } = await import('../src/understand.js');
  assert.equal(detectLang('Hey Ko, can you tell me the electrician Ramesh number?'), 'en');
  assert.equal(detectLang('mera chashma kahan hai'), 'hi');
  assert.equal(detectLang('Mujhe shaam 7 baje Meena ko phone karna yaad dilana'), 'hi');
  assert.equal(detectLang('kya maine khana khaya'), 'hi');
  assert.equal(detectLang('Where are my glasses?'), 'en');
});

console.log(`${passed} lookup tests passed`);
