// Run: node tests/notes.test.mjs
import assert from 'node:assert/strict';
import { buildNote, isTodo, cleanTodo, reminderFrom, matchingSentences } from '../src/notes.js';
import { classify, isQuestion } from '../src/understand.js';

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; } catch (e) { console.error('FAIL', name, '\n ', e.message); process.exitCode = 1; }
}

const convo = [
  'Hello Mausi how are you feeling today',
  "Sunday is Arjun's birthday so we are having lunch at our house at 1 pm",
  'Please bring your old photo album, Arjun wants to see it',
  "Don't forget to take your BP tablet before you leave",
  'Priya will pick you up on Sunday at 11 in the morning',
  'Also the electrician Ramesh will come tomorrow at 10 to fix the fan',
  'You need to call Ramesh tomorrow at 9 am and tell him the address',
];

test('to-do detection', () => {
  assert.ok(isTodo('Please bring your old photo album'));
  assert.ok(isTodo("Don't forget to take your BP tablet"));
  assert.ok(isTodo('You need to call Ramesh tomorrow'));
  assert.ok(isTodo('Buy milk on the way'));
  assert.ok(isTodo('doodh lana hai shaam ko'));
  assert.ok(!isTodo('Hello Mausi how are you feeling today'));
  assert.ok(!isTodo('She called me yesterday'));
});

test('to-do cleaning', () => {
  assert.equal(cleanTodo("Don't forget to take your BP tablet before you leave"), 'Take your bp tablet before you leave');
  assert.equal(cleanTodo('So you need to pay the electricity bill okay'), 'Pay the electricity bill');
  assert.equal(cleanTodo('Please bring your old photo album'), 'Bring your old photo album');
});

test('reminder from sentence', () => {
  const r = reminderFrom('You need to call Ramesh tomorrow at 9 am');
  assert.equal(r.what, 'Call ramesh'); // reminderFrom alone has no name map
  assert.equal(r.time.hh, 9);
  assert.equal(r.tomorrow, true);
  assert.equal(reminderFrom('Please bring the photo album'), null);
});

test('conversation note', () => {
  const n = buildNote(convo, { people: ['Meena', 'Arjun', 'Priya'] });
  assert.equal(n.title, 'Birthday plans with Arjun and Priya');
  assert.ok(n.todos.some((t) => t.startsWith('Bring your old photo album')));
  assert.ok(n.todos.some((t) => t.startsWith('Take your BP tablet')));
  assert.ok(n.todos.some((t) => t.startsWith('Call Ramesh')));
  assert.equal(n.reminders[0].what, 'Call Ramesh and tell him the address');
  assert.equal(n.reminders.length, 1);
  assert.equal(n.reminders[0].time.hh, 9);
  assert.ok(n.summary.length >= 1 && n.summary.length <= 4);
  assert.ok(!n.summary.some((s) => s.startsWith("Don't forget")), 'to-dos not repeated in summary');
});

test('quick note with to-do and time', () => {
  const n = buildNote(['I need to pay the electricity bill tomorrow at 11 am'], { kind: 'quick' });
  assert.deepEqual(n.todos, ['Pay the electricity bill tomorrow at 11 am']);
  assert.equal(n.reminders[0].what, 'Pay the electricity bill');
  assert.equal(n.reminders[0].tomorrow, true);
  assert.equal(n.reminders[0].time.hh, 11);
});

test('doctor conversation', () => {
  const n = buildNote(['Doctor said the knee is fine.', 'You must walk for 20 minutes every morning.', 'Take the calcium tablet after lunch.', 'Come back for a check up on 15 December.', 'Also get the blood test done tomorrow at 9 am.']);
  assert.equal(n.title, 'Doctor visit');
  assert.ok(n.summary.includes('Doctor said the knee is fine'));
  assert.equal(n.todos.length, 3);
  assert.equal(n.reminders[0].what, 'Get the blood test done');
});

test('quick note title is the task', () => {
  assert.equal(buildNote(['I need to pay the electricity bill tomorrow at 11 am'], { kind: 'quick' }).title, 'Pay the electricity bill');
});

test('quick fact note has no to-do', () => {
  const n = buildNote(['The electrician Ramesh number is 98450 12345'], { kind: 'quick' });
  assert.equal(n.todos.length, 0);
  assert.equal(n.title, 'The electrician Ramesh number is 98450 12345');
});

test('hindi reminder phrasing', () => {
  const n = buildNote(['mujhe shaam 7 baje Meena ko phone karna yaad dilana'], { kind: 'quick', people: ['Meena'] });
  assert.equal(n.reminders.length, 1);
  assert.equal(n.reminders[0].time.hh, 19);
  assert.ok(n.reminders[0].what.startsWith('Meena ko phone karna'), n.reminders[0].what);
});

test('hinglish to-do with time', () => {
  const n = buildNote(['kal subah 8 baje doodh lana hai'], { kind: 'quick' });
  assert.equal(n.todos.length, 1);
  assert.equal(n.reminders[0].time.hh, 8);
  assert.equal(n.reminders[0].tomorrow, true);
  assert.equal(n.reminders[0].what, 'Doodh lana');
  assert.equal(n.title, 'Doodh lana');
});

test('matching sentences', () => {
  const s = matchingSentences({ segments: convo }, 'electrician');
  assert.ok(s[0].includes('electrician Ramesh will come'));
});

test('intents for record-first', () => {
  assert.equal(classify('What do I need to do today?').intent, 'todos');
  assert.equal(classify('aaj kya karna hai').intent, 'todos');
  assert.deepEqual(classify('What did Meena say?'), { intent: 'ask_note', topic: 'meena' });
  assert.equal(classify('Meena ne kya kaha').intent, 'ask_note');
  assert.equal(classify('I have to put the files in the bank locker').intent, 'unknown');
  assert.equal(classify('I kept the files in the bank locker').intent, 'save_item');
  assert.ok(isQuestion('kab aayega electrician'));
  assert.ok(!isQuestion('Ramesh will come tomorrow'));
});

test('a time said in words is not left in the reminder title', () => {
  const r = reminderFrom('I need to pay the electricity bill tomorrow at eleven AM');
  assert.equal(r.what, 'Pay the electricity bill');
  assert.equal(r.time.hh, 11);
  assert.equal(r.tomorrow, true);
});

console.log(`${passed} note tests passed${process.exitCode ? ', some FAILED' : ''}`);
