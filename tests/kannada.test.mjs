// Run: node tests/kannada.test.mjs — Kannada (ಕನ್ನಡ): understanding, "did I take it?", notes and every reply string.
import assert from 'node:assert/strict';
import { classify, detectLang, yesNo, itemKey, itemLabel, extractTime, isQuestion } from '../src/understand.js';
import { doseStatus, markTaken, activityMatches } from '../src/care.js';
import { buildNote } from '../src/notes.js';
import { t, LANGS, localeOf, clockWords, whenWords, dayHeader } from '../src/i18n.js';

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; } catch (e) { console.error('FAIL', name, '\n ', e.message); process.exitCode = 1; }
}
const intent = (s) => classify(s).intent;

test('Kannada script is detected', () => {
  assert.equal(detectLang('ನನ್ನ ಕನ್ನಡಕ ಎಲ್ಲಿದೆ?'), 'kn');
  assert.equal(detectLang('Where are my glasses?'), 'en');
  assert.equal(localeOf('kn'), 'kn-IN');
});

test('memory-care questions', () => {
  assert.deepEqual(classify('ನಾನು ಮಾತ್ರೆ ತಗೊಂಡೆನಾ?'), { intent: 'did_take', topic: 'ಮಾತ್ರೆ' });
  assert.equal(intent('ನಾನು ಬಿಪಿ ಮಾತ್ರೆ ತೆಗೆದುಕೊಂಡಿದ್ದೇನಾ'), 'did_take');
  assert.equal(intent('ಇವತ್ತು ಯಾವ ದಿನ?'), 'what_day');
  assert.equal(intent('ಎಷ್ಟು ಗಂಟೆ ಆಯಿತು'), 'what_day');
  assert.equal(intent('ನಾನು ಎಲ್ಲಿದ್ದೇನೆ?'), 'where_am_i');
  assert.equal(intent('ನಾನು ದಾರಿ ತಪ್ಪಿದ್ದೇನೆ'), 'lost');
  assert.equal(intent('ಸಹಾಯ'), 'lost');
  assert.equal(intent('ಈಗ ಏನು ಮಾಡಬೇಕು'), 'routine');
  assert.equal(intent('ನೀನು ಯಾರು?'), 'about');
});

test('things: save with Kannada endings, then find', () => {
  assert.deepEqual(classify('ನನ್ನ ಕನ್ನಡಕವನ್ನು ಡ್ರಾಯರ್‌ನಲ್ಲಿ ಇಟ್ಟಿದ್ದೇನೆ'), { intent: 'save_item', item: 'ಕನ್ನಡಕ', place: 'ಡ್ರಾಯರ್ನಲ್ಲಿ' });
  assert.deepEqual(classify('ಕೀಲಿ ಮೇಜಿನ ಮೇಲೆ ಇಟ್ಟೆ'), { intent: 'save_item', item: 'ಕೀಲಿ', place: 'ಮೇಜಿನ ಮೇಲೆ' });
  assert.deepEqual(classify('ನನ್ನ ಕನ್ನಡಕ ಎಲ್ಲಿದೆ?'), { intent: 'find_item', phrase: 'ಕನ್ನಡಕ' });
  assert.equal(classify('ಕೀಲಿ ಸಿಗುತ್ತಿಲ್ಲ').phrase, 'ಕೀಲಿ');
  // the same thing in any language: "ಕನ್ನಡಕ" == "chashma" == "glasses"
  assert.equal(itemKey('ಕನ್ನಡಕವನ್ನು'), 'spectacles');
  assert.equal(itemKey('glasses'), 'spectacles');
  assert.equal(itemLabel('glasses', 'kn'), 'ಕನ್ನಡಕ');
});

test('to-dos, day summary, notes, people, messages', () => {
  assert.equal(intent('ಇವತ್ತು ಏನು ಮಾಡಬೇಕು?'), 'todos');
  assert.equal(intent('Echo, ಇವತ್ತು ಏನು ಮಾಡಬೇಕು?'), 'todos');
  assert.deepEqual(classify('ಇವತ್ತು ಏನಾಯಿತು?'), { intent: 'today', offset: 0 });
  assert.deepEqual(classify('ನಿನ್ನೆ ಏನಾಯಿತು'), { intent: 'today', offset: -1 });
  assert.deepEqual(classify('ಗ್ಯಾಸ್ ಬಿಲ್ ಕಟ್ಟಬೇಕು ನೆನಪಿಟ್ಟುಕೋ'), { intent: 'save_note', note: 'ಗ್ಯಾಸ್ ಬಿಲ್ ಕಟ್ಟಬೇಕು' });
  assert.deepEqual(classify('ಮೀನಾ ಯಾರು?'), { intent: 'who_is', name: 'ಮೀನಾ' });
  assert.equal(intent('ರಮೇಶ್ ನಂಬರ್ ಏನು'), 'ask_note');
  assert.deepEqual(classify('ಡಾಕ್ಟರ್ ಏನು ಹೇಳಿದರು'), { intent: 'ask_note', topic: 'ಡಾಕ್ಟರ್' });
  assert.equal(intent('ಹೊಸ ಸಂದೇಶ ಇದೆಯಾ'), 'messages');
  assert.equal(intent('ಕೇಳಲು ಶುರು ಮಾಡು'), 'record_start');
  assert.equal(intent('ರದ್ದು ಮಾಡು'), 'cancel');
  assert.equal(intent('ಸರಿ'), 'ack');
  assert.ok(isQuestion('ಮೀನಾ ಯಾರು'));
});

test('reminders with Kannada times', () => {
  const r = classify('ಸಂಜೆ 7 ಗಂಟೆಗೆ ಮೀನಾಗೆ ಕರೆ ಮಾಡಲು ನೆನಪಿಸು');
  assert.equal(r.intent, 'set_reminder');
  assert.equal(r.what, 'ಮೀನಾಗೆ ಕರೆ ಮಾಡಲು');
  assert.equal(r.time.hh, 19);
  const r2 = classify('ನಾಳೆ ಬೆಳಿಗ್ಗೆ 11 ಗಂಟೆಗೆ LIC ಕಟ್ಟಬೇಕು ಅಂತ ನೆನಪಿಸು');
  assert.equal(r2.time.hh, 11);
  assert.equal(r2.tomorrow, true);
  assert.equal(classify('10 ನಿಮಿಷ ಆದ ಮೇಲೆ ಹಾಲು ತರಲು ನೆನಪಿಸು').time.inMinutes, 10);
  assert.equal(extractTime('ರಾತ್ರಿ ೯ ಗಂಟೆಗೆ').hh, 21); // Kannada digits too
});

test('yes / no ("ಇಲ್ಲಿ" here is not "ಇಲ್ಲ" no)', () => {
  assert.equal(yesNo('ಹೌದು'), 'yes');
  assert.equal(yesNo('ಸರಿ'), 'yes');
  assert.equal(yesNo('ಇಲ್ಲ'), 'no');
  assert.equal(yesNo('ಸರಿ ಇಲ್ಲ'), 'no');
  assert.equal(yesNo('ಬೇಡ'), 'no');
});

test('"ನಾನು ಮಾತ್ರೆ ತಗೊಂಡೆನಾ?" checks the tablet reminders and never guesses', () => {
  const at = (h) => { const d = new Date(); d.setHours(h, 0, 0, 0); return d.getTime(); };
  const meds = [{ id: 'bp', name: 'Take your BP tablet', time: '09:00' }, { id: 'tulsi', name: 'Water the tulsi plant', time: '18:00' }];
  const st = {};
  const before = doseStatus(meds, st, classify('ನಾನು ಮಾತ್ರೆ ತಗೊಂಡೆನಾ?').topic, at(10));
  assert.deepEqual(before.map((x) => [x.id, x.state]), [['bp', 'unrecorded']]);
  const told = classify('ನಾನು ಮಾತ್ರೆ ತಗೊಂಡೆ');
  assert.equal(told.intent, 'took_it');
  assert.equal(markTaken(meds, st, told.topic, at(10))[0].id, 'bp');
  assert.equal(doseStatus(meds, st, 'ಮಾತ್ರೆ', at(11))[0].state, 'taken');
});

test('activities: "ಊಟ ಮಾಡಿದೆನಾ?" finds "ನಾನು ಊಟ ಮಾಡಿದೆ"', () => {
  assert.ok(activityMatches(classify('ನಾನು ಊಟ ಮಾಡಿದೆನಾ').topic, 'ನಾನು ಊಟ ಮಾಡಿದೆ'));
  assert.ok(activityMatches('ಊಟ', 'I had lunch'));
  assert.ok(!activityMatches('ಸ್ನಾನ', 'ನಾನು ಊಟ ಮಾಡಿದೆ'));
});

test('a Kannada conversation becomes a note with to-dos and a reminder', () => {
  const n = buildNote(['ಅಪ್ಪಾ, ನಾವು ಶನಿವಾರ ಮಕ್ಕಳ ಜೊತೆ ಬರುತ್ತಿದ್ದೇವೆ', 'ಹಳೆಯ ಫೋಟೋ ಆಲ್ಬಮ್ ತೆಗೆದು ಇಡಬೇಕು, ಅರ್ಜುನ್ ನೋಡಬೇಕಂತೆ', 'ಮತ್ತೆ ನಾಳೆ ಬೆಳಿಗ್ಗೆ 11 ಗಂಟೆಗೆ LIC ಪ್ರೀಮಿಯಂ ಕಟ್ಟಬೇಕು', 'ಹೊಸ ನಲ್ಲಿಗೆ 500 ರೂಪಾಯಿ ಬೇಕು']);
  assert.equal(n.reminders.length, 1);
  assert.equal(n.reminders[0].time.hh, 11);
  assert.equal(n.reminders[0].tomorrow, true);
  assert.ok(/LIC ಪ್ರೀಮಿಯಂ ಕಟ್ಟಬೇಕು/i.test(n.reminders[0].what), n.reminders[0].what);
  assert.ok(n.todos.length >= 2);
  assert.ok(!n.todos.some((x) => /ರೂಪಾಯಿ ಬೇಕು/.test(x.text || x)), 'a lone "ಬೇಕು" (needed) is not a to-do');
});

test('every reply exists in Kannada, with Kannada times', () => {
  assert.deepEqual(LANGS, ['en', 'hi', 'kn']);
  const missing = Object.keys(t('en')).filter((k) => !(k in t('kn')));
  assert.deepEqual(missing, []);
  const d = new Date(); d.setHours(19, 30, 0, 0);
  assert.equal(clockWords(d, 'kn'), 'ಸಂಜೆ 7:30 ಗಂಟೆ');
  assert.equal(whenWords(d, 'kn', new Date(d.getTime() + 60000)), 'ಇಂದು ಸಂಜೆ 7:30 ಗಂಟೆಗೆ');
  assert.equal(t('kn').todayAt(clockWords(d, 'kn')), 'ಇಂದು ಸಂಜೆ 7:30 ಗಂಟೆಗೆ');
  assert.ok(/[ಀ-೿]/.test(dayHeader('kn')));
});

console.log(`${passed} kannada language tests passed${process.exitCode ? ', some FAILED' : ''}`);
