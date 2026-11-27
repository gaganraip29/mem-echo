// Run: node tests/care.test.mjs — "did I take it?", repeats, routine, family digest
import assert from 'node:assert/strict';
import { doseStatus, markTaken, bumpRepeat, topRepeats, currentRoutine, nextStep, routineProgress, partOfDay, buildFamilyDigest, dayKeyOf, activityMatches, logActivity, findActivity, completedBy, safeTitle } from '../src/care.js';
import { classify } from '../src/understand.js';

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; } catch (e) { console.error('FAIL', name, '\n ', e.message); process.exitCode = 1; }
}

const at = (h, m = 0) => { const d = new Date(); d.setHours(h, m, 0, 0); return d.getTime(); };
const meds = () => [
  { id: 'bp', name: 'Take your BP tablet', time: '09:00' },
  { id: 'sugar', name: 'Take sugar tablet', time: '21:00' },
  { id: 'tulsi', name: 'Water the tulsi plant', time: '18:00' },
];

test('intents are recognised in English and Hinglish', () => {
  assert.equal(classify('Did I take my tablet').intent, 'did_take');
  assert.equal(classify('have I taken my BP tablet').topic, 'taken my bp tablet');
  assert.equal(classify('kya maine dawai li').intent, 'did_take');
  assert.equal(classify('I took my BP tablet').intent, 'took_it');
  assert.equal(classify('maine goli le li').intent, 'took_it');
  assert.equal(classify('what day is it').intent, 'what_day');
  assert.equal(classify('where am I').intent, 'where_am_i');
  assert.equal(classify('I am lost').intent, 'lost');
  assert.equal(classify('help me').intent, 'lost');
  assert.equal(classify('what is my routine').intent, 'routine');
});

test('no record after the due time says "unrecorded", never "not taken"', () => {
  const s = doseStatus(meds(), {}, 'my BP tablet', at(11));
  assert.equal(s.length, 1);
  assert.equal(s[0].state, 'unrecorded');
});

test('before the due time is "upcoming"', () => {
  assert.equal(doseStatus(meds(), {}, 'sugar tablet', at(11))[0].state, 'upcoming');
});

test('"my tablet" with no name checks every medicine reminder, not the plant', () => {
  const s = doseStatus(meds(), {}, 'my tablet', at(22));
  assert.deepEqual(s.map((x) => x.id), ['bp', 'sugar']);
});

test('telling Echo marks it taken, and the answer reports the time', () => {
  const state = {};
  const marked = markTaken(meds(), state, 'bp tablet', at(9, 10), 'told');
  assert.equal(marked.length, 1);
  const s = doseStatus(meds(), state, 'bp tablet', at(11))[0];
  assert.equal(s.state, 'taken');
  assert.equal(s.at, at(9, 10));
  assert.equal(s.via, 'told');
});

test('"I took lunch" does not mark anything', () => {
  assert.equal(markTaken(meds(), {}, 'lunch', at(9)).length, 0);
});

test('rang twice with no answer is missed; rang once is unanswered', () => {
  const k = dayKeyOf();
  assert.equal(doseStatus(meds(), { bp: { [k]: { attempts: 2, status: 'missed' } } }, 'bp tablet', at(10))[0].state, 'missed');
  assert.equal(doseStatus(meds(), { bp: { [k]: { attempts: 1, status: null } } }, 'bp tablet', at(10))[0].state, 'unanswered');
});

test('repeated questions are counted per day', () => {
  const r = {};
  assert.equal(bumpRepeat(r, 'time', 'What time is it'), 1);
  bumpRepeat(r, 'time', 'What time is it');
  assert.equal(bumpRepeat(r, 'time', 'What time is it'), 3);
  assert.equal(topRepeats(r, Date.now(), 2)[0].count, 3);
  assert.equal(topRepeats(r, Date.now(), 4).length, 0);
});

test('routine: current step, progress, and next routine', () => {
  const routines = [
    { id: 'm', name: 'Morning', time: '08:00', steps: [{ id: 'a', text: 'Wash face' }, { id: 'b', text: 'Tablet' }] },
    { id: 'e', name: 'Evening', time: '20:00', steps: [{ id: 'c', text: 'Brush teeth' }] },
  ];
  assert.equal(currentRoutine(routines, at(9), {}).id, 'm');
  assert.equal(nextStep(routines[0], { a: 1 }).id, 'b');
  assert.deepEqual(routineProgress(routines[0], { a: 1 }), { done: 1, total: 2 });
  assert.equal(currentRoutine(routines, at(9), { a: 1, b: 1 }).id, 'e'); // morning finished: show evening
  assert.equal(currentRoutine(routines, at(7), {}).id, 'm');
});

test('part of day', () => {
  assert.equal(partOfDay(7), 'morning');
  assert.equal(partOfDay(14), 'afternoon');
  assert.equal(partOfDay(19), 'evening');
  assert.equal(partOfDay(2), 'night');
});

test('family digest has counts and titles, no transcripts, and flags unconfirmed reminders', () => {
  const state = {
    profile: { name: 'Meena' },
    notes: [{ t: at(8), title: 'Doctor visit', transcript: 'SECRET WORDS', summary: ['x'], todos: [{ text: 'Walk', done: false }] }],
    medicines: meds(),
    medState: {},
    routines: [],
    repeats: { [dayKeyOf()]: { time: { label: 'What time is it', count: 4 } } },
    log: [{ type: 'lost', t: at(10), text: 'I am lost pressed' }],
  };
  const d = buildFamilyDigest(state, at(11));
  assert.equal(d.notes.count, 1);
  assert.ok(!JSON.stringify(d).includes('SECRET WORDS'));
  assert.ok(d.flags.some((f) => /no confirmation/.test(f)));
  assert.ok(d.flags.some((f) => /Asked several times/.test(f)));
  assert.ok(d.flags.some((f) => /lost/.test(f)));
  assert.equal(d.alerts.length, 1);
});


test('overheard "I took my tablet" is only a hint: the reminder is NOT marked taken', () => {
  const state = {};
  const r = markTaken(meds(), state, 'took my bp tablet', at(9, 5), 'overheard');
  assert.equal(r[0].hintOnly, true);
  const s = doseStatus(meds(), state, 'bp tablet', at(11))[0];
  assert.equal(s.state, 'unrecorded');
  assert.equal(s.heardAt, at(9, 5));
});

test('"I took my tablet" in the afternoon marks the overdue morning dose, not the coming evening one', () => {
  const state = {};
  const m = markTaken(meds(), state, 'took my tablet', at(18), 'told');
  assert.equal(m[0].id, 'bp');
});

test('"my morning tablet" means the morning medicine reminders', () => {
  assert.deepEqual(doseStatus(meds(), {}, 'take my morning tablet', at(22)).map((x) => x.id), ['bp']);
  assert.deepEqual(doseStatus(meds(), {}, 'raat ki dawai', at(22)).map((x) => x.id), ['sugar']);
});

test('"did I water the plant" checks the plant reminder; "did I eat lunch" does not touch tablets', () => {
  assert.deepEqual(doseStatus(meds(), {}, 'water the plant', at(20)).map((x) => x.id), ['tulsi']);
  assert.equal(doseStatus(meds(), {}, 'eat lunch', at(14)).length, 0);
});

test('activity log answers "did I eat lunch?" across English and Hinglish', () => {
  const state = {};
  logActivity(state, 'I had lunch', at(13, 15));
  assert.equal(findActivity(state, 'eat lunch', at(15)).length, 1);
  assert.equal(findActivity(state, 'khana khaya', at(15)).length, 1);
  assert.equal(findActivity(state, 'eat breakfast', at(15)).length, 0);
  assert.equal(findActivity(state, 'lock the door', at(15)).length, 0);
  assert.equal(findActivity(state, 'eat lunch', at(12)).length, 0); // not before it happened
});

test('matching is strict on specifics: calling Meena is not calling Priya', () => {
  assert.equal(activityMatches('call priya', 'called Meena'), false);
  assert.equal(activityMatches('call meena', 'I called Meena'), true);
  assert.equal(activityMatches('had bath', 'maine naha liya'), true);
});

test('saying it is done ticks the matching to-do or routine step', () => {
  const todos = [{ text: 'Pay the electricity bill' }, { text: 'Call Ramesh tomorrow' }];
  assert.deepEqual(completedBy('I paid the electricity bill', todos).map((x) => x.text), ['Pay the electricity bill']);
  assert.deepEqual(completedBy('I brushed my teeth', [{ text: 'Brush your teeth' }, { text: 'Have your dinner' }]).map((x) => x.text), ['Brush your teeth']);
});

test('family digest hides quick-note text and masks numbers', () => {
  assert.equal(safeTitle({ kind: 'quick', title: 'The electrician Ramesh number is 98450 12345' }), 'Quick note');
  assert.equal(safeTitle({ kind: 'conversation', title: 'Call 98450 12345 tomorrow' }), 'Call ••• tomorrow');
});

console.log(`${passed} care tests passed`);
