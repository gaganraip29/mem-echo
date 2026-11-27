// Run: node tests/understand.test.mjs
import assert from 'node:assert/strict';
import { classify, extractSave, itemKey, itemLabel, itemCanon, yesNo, detectLang, keyPoints, extractTime, extractReminder, searchNotes } from '../src/understand.js';

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; } catch (e) { console.error('FAIL', name, '\n ', e.message); process.exitCode = 1; }
}

// save
test('english save', () => {
  const r = classify('I kept my spectacles in the top drawer of the bedroom almirah.');
  assert.equal(r.intent, 'save_item');
  assert.equal(r.item, 'spectacles');
  assert.equal(r.place, 'in the top drawer of the bedroom almirah');
});
test('english save multiword item', () => {
  const r = extractSave('I put my car keys on top of the fridge');
  assert.deepEqual(r, { item: 'car keys', place: 'on top of the fridge' });
});
test('english "are in"', () => {
  assert.deepEqual(extractSave('My glasses are in the blue box'), { item: 'glasses', place: 'in the blue box' });
});
test('hinglish save', () => {
  const r = classify('Mera chashma almirah ke top drawer mein rakha hai');
  assert.equal(r.intent, 'save_item');
  assert.equal(r.item, 'chashma');
  assert.equal(r.place, 'almirah ke top drawer mein');
});
test('hinglish save short', () => {
  assert.deepEqual(extractSave('chabi TV ke paas rakhi hai'), { item: 'chabi', place: 'tv ke paas' });
});
test('hinglish place after verb', () => {
  assert.deepEqual(extractSave('maine chabi rakhi TV ke upar'), { item: 'chabi', place: 'tv ke upar' });
});
test('devanagari save', () => {
  const r = classify('मेरा चश्मा अलमारी में रखा है');
  assert.equal(r.intent, 'save_item');
  assert.equal(r.item, 'चश्मा');
  assert.equal(r.place, 'अलमारी में');
});
test('save without place', () => {
  const r = classify('I kept my glasses');
  assert.equal(r.intent, 'save_item');
  assert.equal(r.place, null);
});

// find
test('english find', () => assert.deepEqual(classify('Where are my spectacles?'), { intent: 'find_item', phrase: 'spectacles' }));
test('english find wheres', () => assert.deepEqual(classify("Where's my phone"), { intent: 'find_item', phrase: 'phone' }));
test('english find did i keep', () => assert.deepEqual(classify('where did I keep my car keys'), { intent: 'find_item', phrase: 'car keys' }));
test('hinglish find', () => assert.deepEqual(classify('mera chashma kahan hai'), { intent: 'find_item', phrase: 'chashma' }));
test('devanagari find', () => assert.deepEqual(classify('मेरी चाबी कहाँ है?'), { intent: 'find_item', phrase: 'चाबी' }));

// item keys
test('synonyms share key', () => {
  assert.equal(itemKey('glasses'), 'spectacles');
  assert.equal(itemKey('chashma'), 'spectacles');
  assert.equal(itemKey('my spectacles'), 'spectacles');
  assert.equal(itemKey('चश्मा'), 'spectacles');
});
test('specific item keeps own words', () => {
  assert.equal(itemKey('car keys'), 'car keys');
  assert.equal(itemCanon('car keys'), 'keys');
  assert.equal(itemKey('blue bag'), 'blue bag');
  assert.equal(itemCanon('blue bag'), null);
});
test('labels', () => {
  assert.equal(itemLabel('chashma', 'en'), 'spectacles');
  assert.equal(itemLabel('glasses', 'hi'), 'चश्मा');
  assert.equal(itemLabel('blue bag', 'en'), 'blue bag');
});

// who
test('who is', () => assert.deepEqual(classify('Who is Meena?'), { intent: 'who_is', name: 'meena' }));
test('kaun hai', () => assert.deepEqual(classify('Meena kaun hai'), { intent: 'who_is', name: 'meena' }));
test('devanagari kaun', () => assert.deepEqual(classify('मीना कौन है'), { intent: 'who_is', name: 'मीना' }));

// medicine
test('done while ringing', () => assert.equal(classify('Done', { ringing: true }).intent, 'medicine_done'));
test('le li while ringing', () => assert.equal(classify('haan le li', { ringing: true }).intent, 'medicine_done'));
test('done not ringing', () => assert.notEqual(classify('Done').intent, 'medicine_done'));

// recording any conversation
test('record start', () => assert.equal(classify('start recording').intent, 'record_start'));
test('doctor visit still starts recording', () => assert.equal(classify('doctor visit start').intent, 'record_start'));
test('hindi record start', () => assert.equal(classify('रिकॉर्डिंग शुरू').intent, 'record_start'));
test('doctor question is not a recording', () => assert.notEqual(classify('when is my doctor').intent, 'record_start'));
test('record stop', () => assert.equal(classify('stop recording', { recording: true }).intent, 'record_stop'));
test('stop inside conversation is a note', () => assert.equal(classify('stop the BP tablet doctor says', { recording: true }).intent, 'record_note'));

// notes
test('remember that', () => assert.deepEqual(classify('Remember that my car is parked on level B2'), { intent: 'save_note', note: 'my car is parked on level b2' }));
test('yaad rakhna', () => assert.equal(classify('yaad rakhna ki Ramesh ka number 98450 12345 hai').intent, 'save_note'));
test('ask about', () => assert.deepEqual(classify('What did I say about the electrician?'), { intent: 'ask_note', topic: 'electrician' }));
test('ke baare mein', () => assert.equal(classify('Ramesh ke baare mein kya bataya tha').intent, 'ask_note'));
test('search notes', () => {
  const notes = [{ text: 'the electrician Ramesh number is 98450 12345', t: 1 }, { text: 'my car is parked on level b2', t: 2 }];
  assert.equal(searchNotes(notes, 'electrician')[0].t, 1);
  assert.equal(searchNotes(notes, 'car')[0].t, 2);
  assert.equal(searchNotes(notes, 'banana').length, 0);
});

// reminders by voice
test('remind me at 7 pm', () => {
  const r = classify('Remind me to call Meena at 7 pm');
  assert.equal(r.intent, 'set_reminder');
  assert.equal(r.what, 'call meena');
  assert.deepEqual([r.time.hh, r.time.mm], [19, 0]);
});
test('remind me in 10 minutes', () => {
  const r = extractReminder('remind me to switch off the gas in 10 minutes');
  assert.equal(r.what, 'switch off the gas');
  assert.equal(r.time.inMinutes, 10);
});
test('number that is not a time', () => {
  const r = extractReminder('remind me to take 2 tablets at 9 pm');
  assert.equal(r.time.hh, 21);
  assert.equal(r.what, 'take 2 tablets');
});
test('hinglish reminder', () => {
  const r = classify('mujhe shaam 7 baje Meena ko phone karna yaad dilana');
  assert.equal(r.intent, 'set_reminder');
  assert.equal(r.time.hh, 19);
  assert.equal(r.what, 'meena ko phone karna');
});
test('subah 8:30', () => assert.deepEqual([extractTime('subah 8:30 baje').hh, extractTime('subah 8:30 baje').mm], [8, 30]));
test('kal is tomorrow', () => {
  const r = extractReminder('mujhe kal subah 8 baje doodh lana yaad dilana');
  assert.equal(r.what, 'doodh lana');
  assert.equal(r.tomorrow, true);
  assert.equal(r.time.hh, 8);
});
test('reminder without time', () => assert.equal(classify('remind me to buy milk').time, null));

// today, unknown, yes/no, language
test('today', () => assert.equal(classify('What did I do today?').intent, 'today'));
test('summarize my day', () => assert.deepEqual(classify('Summarize my day'), { intent: 'today', offset: 0 }));
test('yesterday', () => assert.deepEqual(classify('What happened yesterday?'), { intent: 'today', offset: -1 }));
test('kal kya hua', () => assert.deepEqual(classify('kal kya hua'), { intent: 'today', offset: -1 }));
test('start listening', () => assert.equal(classify('start listening').intent, 'record_start'));
test('stop listening', () => assert.equal(classify('stop listening').intent, 'record_stop'));
test('aaj kya', () => assert.equal(classify('aaj maine kya kiya').intent, 'today'));
test('unknown', () => assert.equal(classify('what is the weather').intent, 'unknown'));
test('yes', () => { assert.equal(yesNo('Yes'), 'yes'); assert.equal(yesNo('haan sahi hai'), 'yes'); assert.equal(yesNo('हाँ'), 'yes'); });
test('no', () => { assert.equal(yesNo('No'), 'no'); assert.equal(yesNo('nahi galat hai'), 'no'); assert.equal(yesNo('not correct'), 'no'); });
test('neither', () => assert.equal(yesNo('banana'), null));
test('lang', () => {
  assert.equal(detectLang('Where are my keys'), 'en');
  assert.equal(detectLang('mera chashma kahan hai'), 'hi');
  assert.equal(detectLang('चश्मा कहाँ है'), 'hi');
});

// summary
test('key points pick instructions', () => {
  const s = keyPoints([
    'Good morning how are you feeling',
    'Take the BP tablet 5 mg every morning after food',
    'We will do a blood test next week',
    'The weather is nice today isnt it',
    'Come back for review in 4 weeks',
  ]);
  assert.ok(s.includes('Take the BP tablet 5 mg every morning after food'));
  assert.ok(s.includes('Come back for review in 4 weeks'));
  assert.ok(!s.includes('The weather is nice today isnt it'));
});

console.log(`${passed} tests passed${process.exitCode ? ', some FAILED' : ''}`);
