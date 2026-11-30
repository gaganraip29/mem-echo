// Builds the investor-style pitch deck PDF from evaluator/claims.json, so the deck can only claim what the code has.
//   node deck/build-deck.mjs      -> deck/deck.html and deck/Echo-Yaad-pitch-deck.pdf (needs Chrome or Edge)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const claims = JSON.parse(readFileSync(join(ROOT, 'evaluator/claims.json'), 'utf8')).features;
const built = claims.filter((c) => c.status === 'IMPLEMENTED');
const planned = claims.filter((c) => c.status === 'PLANNED');

// Count tests by running them, so the number on the slide is the real one.
const run = spawnSync('npm', ['test'], { cwd: ROOT, encoding: 'utf8', shell: true });
const testCount = [...(run.stdout + run.stderr).matchAll(/(\d+) (?!speech)[a-z ()]*tests? passed/g)].reduce((n, m) => n + Number(m[1]), 0);

const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const li = (items) => `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>`;
const table = (head, rows) => `<table><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`;

const slides = [];
const slide = (title, body, cls = '') => slides.push(`<section class="slide ${cls}"><h2>${title}</h2>${body}<div class="foot">Echo Yaad · Scaler × Wispr Flow Build for Bharat · Healthcare access</div></section>`);

// 1 Title
slides.push(`<section class="slide title">
  <div class="logo">Echo <span>Yaad</span></div>
  <p class="tag">Your day, written down. Ask when you forget.</p>
  <p class="sub">A voice memory assistant for people with memory loss, Alzheimer's and dementia, and the families who care for them. Anyone who forgets things can use it too.</p>
  <p class="meta">Theme: Healthcare access · Voice first · English, Hindi, Hinglish and Kannada · Best with the <b>Echo Pod</b>, a 20 mm wearable button and microphone, so the phone can stay in a pocket; works on a phone alone too</p>
  <p class="meta">Code: public GitHub repository, started with <b>docker compose up</b> (no keys, no accounts)</p>
</section>`);

// 2 Problem
slide('The problem', `
  <p class="lead">People with memory loss lose what they heard and what they meant to do. Their families carry the load, often from another city.</p>
  ${li([
    '<b>About 8.8 million Indians over 60 live with dementia</b>: 7.4% of adults aged 60+ (LASI-DAD, Lee et al. 2023; partly modelled from a clinically rated subsample). Using DSM-5 criteria on the same survey, <b>17.6% have mild neurocognitive disorder</b> and 7.2% major (Gross et al. 2024): many more people have milder memory problems.',
    '<b>Family is the care system.</b> Informal care is the backbone of dementia support in India and formal long-term care is scarce. A national study of LASI-DAD caregivers reports significant emotional and psychological strain.',
    '<b>Daily slips matter.</b> What the doctor said. Whether the tablet was already taken. Whether lunch was eaten. Where the spectacles are. The same question asked ten times.',
    '<b>Medication is a heavy job.</b> A systematic review estimates caregivers do about 10 medication tasks a day. The Alzheimer\'s Society (UK) notes that reminders lose effect as dementia progresses, so the family loop matters.',
    '<b>What we heard.</b> We spoke with two people living with memory loss about the problems they face every day, and built Echo Yaad around their feedback.',
  ])}`);

// 3 Existing solutions
slide('Why today\'s tools fall short', table(
  ['Tool', 'What it does', 'Gap for memory loss'],
  [
    ['Reminder apps', 'Alarms and calendars', 'The person must type and learn. Research shows people with mild impairment can learn phone aids, but only with training (Scullin RCT, 52 people).'],
    ['GPS and SOS trackers (₹2,700 to ₹5,000)', 'Location and an alarm button', 'Nothing helps the person remember. No notes, no answers.'],
    ['Elder-care platforms (Emoha ₹107 to ₹9,999 a month, MemoTag about ₹15,000 a year)', 'Sensors, wearables, services', 'Built around movement and emergencies, not around conversations and daily recall.'],
    ['AI recorders (Plaud, Bee: $75 to $179 plus subscriptions)', 'Record and summarise meetings', 'Cloud, English, built for professionals. No dose log, no family loop, no safety rules.'],
  ]) + '<p class="note">Also on record: a large trial of full telecare packages (ATTILA, 495 people) found no benefit over a basic alarm. More gadgets are not better care, so Echo Yaad stays simple for the person and puts the intelligence on the family side.</p>');

// 4 Solution
slide('Our solution', `
  <p class="lead">Echo Yaad is record first: it listens, writes your day down as notes, and answers when you forget. A care layer keeps the person safe and the family informed.</p>
  <div class="cols3">
    <div class="box"><h3>1. Speak or just live</h3><p>Tap Start listening, or press the Echo Pod button. Echo splits the day into separate notes: title, summary, to-dos, people, reminders. Or say one thing and it is noted and reminded.</p></div>
    <div class="box"><h3>2. Ask when you forget</h3><p>"What day is it?" "Did I take my tablet?" "Did I eat lunch?" "Tell me Ramesh's number." "Where are my glasses?" Short, calm, in the same language.</p></div>
    <div class="box"><h3>3. Family stays in the loop</h3><p>A family page shows today's digest and flags anything unconfirmed. Family add reminders and voice messages in their own voice. An "I'm lost" button speaks the home address and alerts them.</p></div>
  </div>
  <p class="note">Positioning: a general memory assistant, not a medical device. No diagnosis, treatment or cure claims.</p>`);

// 4b Architecture (text, so people and machines can read it)
const layer = (name, items) => `<div class="layer"><div class="lname">${name}</div><div class="chips">${items.map((x) => `<span>${x}</span>`).join('')}</div></div>`;
slide('Architecture', `<div class="arch">
  ${layer('People', ['Person with memory loss', 'Family member, often in another city'])}
  <div class="down">↓</div>
  ${layer('1. Input', ['Voice: phone microphone', 'Echo Pod: button + microphone over Bluetooth LE', 'Typing'])}
  <div class="down">↓</div>
  ${layer('2. Speech recognition + intent processing', ['Silero VAD v6.2 → Parakeet-TDT (English, Echo server)', 'Browser speech service (Hindi, Kannada)', 'Intent rules for English, Hindi, Hinglish, Kannada; fuzzy names'])}
  <div class="down">↓</div>
  ${layer('3. Memory engine (on the phone)', ['Notes and summaries', 'Reminders', 'Medication log', 'Activity log', 'Where things are kept', 'Retrieval: one-sentence answers'])}
  <div class="down">↓</div>
  ${layer('4. Family dashboard (Echo server)', ['Daily digest', 'Unconfirmed activities', 'Alerts: “I\'m lost”', 'Reminders and voice messages from family'])}
</div>
<p class="note">Code map: input and speech in src/voice.js, src/pod.js, server/asr.mjs; understanding in src/understand.js; memory engine in src/notes.js, src/care.js, src/app.js; family dashboard in server/server.mjs and family.html.</p>`, 'dense');

// 4c Screens
const shotBox = (file, title, caption) => `<figure><img src="screens/${file}" alt="${title}"><figcaption><b>${title}</b><br>${caption}</figcaption></figure>`;
slide('What it looks like', `<div class="shots">
  ${shotBox('1-voice.png', '1. Listening and talking', 'Big day and time, live listening card, hold-to-talk button, “I\'m lost” button.')}
  ${shotBox('2-notes.png', '2. A note with to-dos and a reminder', 'A doctor visit turned into a summary, three to-dos and a reminder for tomorrow 11 am.')}
  ${shotBox('3-medication.png', '3. Medication confirmation', 'The reminder rings like a call; Done, “ho gaya” or the pod button confirms it.')}
  ${shotBox('4-family.png', '4. Family dashboard', 'Repeated questions flagged, tablets with status, what was done today, topics only.')}
</div>`, 'dense');

// 4d Echo Pod
slide('Echo Pod: the phone can stay in your pocket', `<div class="pod">
  <div class="podimgs">
    <figure><img src="../hardware/3d/mini/renders/pod.png" alt="Echo Pod"><figcaption>Echo Pod Mini, 20 × 15 × 9 mm</figcaption></figure>
    <figure><img src="../hardware/3d/mini/renders/in_pendant.png" alt="Pendant"><figcaption>Pendant</figcaption></figure>
    <figure><img src="../hardware/3d/mini/renders/in_strap.png" alt="Wrist strap"><figcaption>Wrist strap</figcaption></figure>
    <figure><img src="../hardware/3d/mini/renders/in_clip.png" alt="Clip"><figcaption>Pocket or shirt clip</figcaption></figure>
  </div>
  <div class="podtext">${li([
    '<b>Why:</b> people with memory loss forget to take out, unlock and hold a phone. The pod is worn all day; one press starts listening, a hold asks a question, a press confirms a reminder.',
    '<b>Design:</b> curved diamond, 20 × 15 × 9 mm, one button and one LED; snaps into a pendant, a wrist-strap holder or a clip. Printable files in hardware/3d/mini.',
    '<b>Built:</b> app side (Bluetooth LE, auto-reconnect, audio decoding, button events) and <b>ESP32 firmware</b> (INMP441 microphone, 4:1 compressed audio, button, LED). In automated tests the app decodes the firmware audio packets and they still transcribe correctly.',
    '<b>Honest status:</b> print-ready files and a parts list (about ₹700) exist; no pod is printed or flashed yet. A larger prototype case fits a XIAO ESP32-S3 today. An ESP32 lasts about an hour on 150 mAh, so all-day wear needs the planned low-power nRF52 version.',
  ])}</div>
</div>`, 'dense');

// 5 Voice flow
slide('The voice flow, and what happens when it goes wrong', `
  <div class="flow"><span>Speak</span><b>→</b><span>Listen: our own Parakeet + Silero model (English) or the browser (Hindi, Kannada), or typed</span><b>→</b><span>Understand intent (English, Hindi, Hinglish, Kannada)</span><b>→</b><span>Confirm before saving</span><b>→</b><span>Note, reminder or answer</span><b>→</b><span>Reply by voice and screen</span></div>
  ${li([
    '<b>Misheard words:</b> names and places match even with a wrong letter ("rameshh" finds Ramesh, "drawyer" means drawer).',
    '<b>Unclear or low confidence:</b> it says it did not catch it and asks again. It never guesses. After two failures the raw recording is kept for family.',
    '<b>Corrections:</b> "cancel", "not correct", "galat hai" remove what was just saved or drop a read-back. They are never saved as notes.',
    '<b>Confirmation:</b> where-I-kept-it is read back first. After a yes/no question the microphone opens by itself, so nobody has to find a button.',
    '<b>Own voice is the record:</b> answers play the person\'s original recording, so a wrong transcript cannot mislead someone who struggles to tell true from false memories.',
    '<b>Repeated questions:</b> answered as if asked for the first time, never "you already asked" (as dementia-care guidance advises), with calm reassurance when an orientation question keeps returning. Counted quietly for family.',
    '<b>Lost thing vs lost person:</b> "mera chashma kho gaya" starts a search for the glasses; only "main kho gaya" or "I am lost" opens the help screen.',
    '<b>No microphone or no network:</b> typing works for everything, and the app runs without the server.',
  ])}`);

// 5b Speech accuracy and speed
slide('Speech: measured, not assumed', `
  <p class="lead">Echo uses the same speech models our Echo Notes app chose by benchmark: <b>NVIDIA Parakeet-TDT</b> with <b>Silero VAD v6.2</b>, run by sherpa-onnx inside our own container. No Google, no keys, no per-minute cost.</p>
  ${table(['Word error rate (lower is better), laptop CPU', 'Moonshine base', 'Parakeet 110M (default)', 'Parakeet 0.6B v2 (Best)'], [
    ['Clean speech', '3.7%', '2.8%', '1.9%'],
    ['Light café noise', '11.1%', '7.3%', '3.7%'],
    ['Busy café', '30.8%', '21.6%', '11.5%'],
    ['Indian English lectures (NPTEL)', '36.2%', '25.3%', '24.6%'],
    ['Invented words per minute in pure noise', '109.9', '76.9', '52.5'],
    ['Echo test clips, through the live app (synthetic voices, names boosted)', '—', '3.0%', '0.7%'],
  ])}
  <p class="note">Speed: Parakeet 110M transcribes about 20× faster than real time on a laptop CPU. <b>docker compose up</b> builds in about a minute and the app answers in about 4 seconds; the model is fetched in the background (about 80 seconds, once) and the browser's recogniser covers the gap, or covers everything if there is no internet or under 1 GB of memory. We added two things to the app's settings, both measured: the family's own names as "hotwords" (Indian names were the commonest error: "Meena" was heard as "Mina") and 0.25 s of padding around each utterance. Benchmarks: EchoNotes/eval/RESULTS.md. Synthetic test voices are clean, so real-world error is higher.</p>`, 'dense');

// 6 Built today
slide('Built today', `<p class="lead">Every line below is backed by code and tests in the repository. ${testCount} automated tests pass, plus 11 speech tests on recorded clips once the speech model is installed, and an evaluator script checks the claims in this deck against the code.</p>
  <ul class="two">${built.map((c) => `<li>${esc(c.title)}</li>`).join('')}</ul>
  <p class="note">How we built it: requirements, prompts and much of the README were dictated with Wispr Flow and turned into code with an AI coding assistant (Claude Code). Every claim on this slide is checked against the code by <b>node evaluator/evaluate.mjs</b>.</p>`, 'dense');

// 8 Safety
slide('Safe and honest by design', `
  ${li([
    '<b>It never reassures falsely.</b> Asked "Did I take my tablet?" with nothing recorded, Echo says: "I have no record that this was done. Please do not take another one yet. Check your pill box, or call Priya." It never says "you did not take it", because it only knows what it was told.',
    '<b>Overheard is not confirmed.</b> If "I took my tablet" is overheard during all-day listening, it may have been anyone in the room, so it is kept only as a hint and the reminder still rings. Only the person telling Echo, a Done tap, or the pod button confirm a dose.',
    '<b>Speech recognition is weaker for dementia speech</b> (a 2026 study of adults with cognitive impairment reports higher error rates). That is why every important action is read back, and why Echo plays the person\'s own recording.',
    '<b>False memories are a real risk in Alzheimer\'s.</b> Summaries are labelled "made automatically, please check", and the transcript and recording are one tap away.',
    '<b>Law:</b> India\'s DPDP Act 2023 applies; its Rules were notified in November 2025 and most duties apply from about May 2027. We design for consent of the person or a guardian now.',
  ])}`);

// 8b Where data goes
slide('Where your data goes', table(['Data', 'Stored', 'Processed', 'Who can see it'], [
    ['Notes, transcripts, recordings, reminders, where things are', '<b>Only on the phone</b> (browser storage)', 'On the phone', 'The person; family through the PIN on that phone'],
    ['English speech', '<b>Not stored</b>', 'Streamed to the Echo server you run, transcribed in memory, then discarded', 'Nobody'],
    ['Hindi, Hinglish and Kannada speech', 'Not stored by Echo', 'The browser\'s speech service (Google in Chrome)', 'Google, under the browser\'s terms. Family can switch this off; then Hindi and Kannada users type'],
    ['Family digest', 'Echo server', 'Topics, statuses and counts only', 'Family members with the code'],
    ['Family voice messages and reminders', 'Echo server until the phone picks them up, then on the phone', '—', 'The person'],
  ]) + '<p class="note">Stored and processed are different: nothing personal is stored anywhere except the phone, apart from the family digest and messages waiting for delivery. India\'s DPDP Act 2023 applies; its Rules were notified in November 2025 and most duties apply from about May 2027. We design for consent of the person or a guardian now.</p>', 'dense');

// 9 Users
slide('Who it is for, and how many', `
  <p class="lead">Early-stage memory loss (mild cognitive impairment and mild dementia) and the adult children who help from near or far.</p>
  ${table(['Step', 'Estimate', 'Basis'], [
    ['<b>TAM</b>: Indians over 60 with dementia', '8.8 million', 'LASI-DAD national study'],
    ['Urban (about 30%)', '2.6 million', 'Assumption'],
    ['Early stage, where a phone aid fits (about 50%)', '1.3 million', 'Assumption'],
    ['<b>SAM</b>: family with an Android phone, comfortable in English or Hindi (about 15%)', 'about 200,000 households', 'Assumption'],
    ['Aware of the problem and actively seeking help (20 to 30%)', '<b>about 40,000 to 60,000 households</b>', 'Assumption'],
    ['<b>SOM</b>: first-year target', '1,000 paying families', 'Target, not traction'],
  ])}
  <p class="note">The addressable market is built bottom-up from one measured number and clearly labelled assumptions, not copied from a market-research headline. For context, market-research firms put dementia care products and technology at roughly US$8 to US$27 billion worldwide, but their scopes differ and the figures are not comparable. Beyond dementia, 17.6% of Indians over 60 have mild neurocognitive disorder, and anyone who forgets things can use the app: a larger second market we have not sized. We have not run a paid pilot yet, so we claim no users or revenue today.</p>`, 'dense');

// 10 Dependencies
slide('Dependencies, and what happens if they get costly or stop', table(
  ['Dependency', 'Used for', 'If it becomes costly or stops'],
  [
    ['Our speech model: Parakeet-TDT + Silero VAD (open models, sherpa-onnx, fetched from GitHub releases after start)', 'English speech to text', 'Already free and self-hosted, so it cannot get costly. If the download is blocked or memory is short, the browser\'s recogniser is used automatically; typing always works.'],
    ['Browser speech recognition (Web Speech API; in Chrome the audio goes to Google; free, no key)', 'Hindi, Hinglish and Kannada, and the fallback for English', 'If it stops: English keeps working on our model; Hindi falls back to typing until we add a Hindi speech model (next step). We chose not to add a cloud AI API: a key, rate limits and sending health conversations to a third party would hurt speed, reliability and privacy.'],
    ['Web Bluetooth (Chrome)', 'Echo Pod microphone and button', 'The phone microphone works alone. The Android app uses native Bluetooth.'],
    ['Our small Node server (no database, no keys)', 'Family page, reminders and voice messages from family, lost alerts', 'The patient app keeps working offline. Only the family link pauses. Any small host can run it.'],
    ['Echo Pod hardware (about ₹700 of parts, nRF52, two MEMS microphones)', 'Hands-free listening', 'Optional. The app is the product; the pod is an upgrade.'],
    ['Regulation (DPDP Act, medical-device rules)', 'Consent and claims', 'Claim-free positioning, consent screens, personal notes stored only on the phone.'],
  ]), 'dense');

// 11 GTM
slide('Go-to-market and business model', `
  ${table(['Phase', 'What we do', 'Money'], [
    ['<b>1. Pilot (first 3 months)</b>', 'About 20 families through memory clinics and caregiver groups. Target partners include ARDSI and Dementia India Alliance chapters (conversations to start, nothing signed). Measure whether reminders get confirmed and whether family finds the digest useful.', 'Free'],
    ['<b>2. Adult children (months 3 to 9)</b>', 'Sell to the person who feels the distance: children in another city, including NRIs. Doctors and geriatricians suggest "record the visit and use the reminders", kept claim-free. Caregiver communities and content.', 'Care app ₹199 a month or ₹1,999 a year. Care kit (pod) ₹2,999 once.'],
    ['<b>3. Care homes and day care</b>', 'Day care already costs about ₹12,000 to ₹15,000 a month, so a small tool is easy to justify. Needs a consent pack.', '₹2,000 to ₹5,000 a month per facility'],
  ])}
  <p class="note">Costs stay low: the Android app is designed to run speech on the user's device, so there is no per-minute AI bill, and the server is a small container. Prices are proposals to test in the pilot. Key metrics: families still active after 30 days, share of reminders confirmed, unconfirmed doses flagged to family, and family check-in calls saved.</p>`, 'dense');

// 12 Roadmap
slide('Next 90 days and what we need', `
  ${li([
    '<b>Weeks 1 to 4:</b> test with real caregivers, fix what confuses people, record Hindi and regional-accent test sets.',
    '<b>Weeks 4 to 8:</b> a Hindi and Hinglish speech model, speech on the phone itself (Chrome processLocally and the Android app), push and SMS alerts to family, an optional home boundary for wandering alerts.',
    '<b>Weeks 8 to 12:</b> pilot with 20 families and one clinician reviewer; Echo Pod firmware and the Android app.',
    '<b>Evidence plan:</b> we claim no clinical benefit. The pilot measures confirmation rates, flagged unconfirmed doses and caregiver time saved, then we publish what we learn, including failures.',
    '<b>What we need:</b> a clinician advisor, 20 pilot families, and Wispr Flow to speed up building by voice.',
  ])}
  <h3 class="sub3">Planned, not built yet</h3>${li(planned.map((c) => esc(c.title)))}
  <p class="note">Try it: <b>docker compose up</b> (about 1 minute), open localhost:8080 in Chrome, tap "No mic? Simulate a day". Family page at /family.html. Automated check: <b>node evaluator/evaluate.mjs --docker</b>.</p>`);

// 13 Sources
slide('Sources', `<ul class="src">
  <li>Lee et al. 2023, dementia prevalence in India, LASI-DAD (8.8 million, 7.4%): https://pmc.ncbi.nlm.nih.gov/articles/PMC10338640/ · https://pubmed.ncbi.nlm.nih.gov/36637034/</li>
  <li>Gross et al. 2024, DSM-5 mild and major neurocognitive disorder (17.6%, 7.2%): https://www.ncbi.nlm.nih.gov/pmc/articles/PMC10849236/</li>
  <li>Dementia caregiving in India, national sample: https://www.ncbi.nlm.nih.gov/pmc/articles/PMC12079535/</li>
  <li>Systematic review, medication management tools for dementia caregivers: https://www.ncbi.nlm.nih.gov/pmc/articles/PMC8483200/</li>
  <li>Alzheimer's Society UK, taking medications with dementia: https://www.alzheimers.org.uk/cy/node/44531</li>
  <li>Smartphone reminder RCT in MCI and mild dementia (Scullin): https://pubmed.ncbi.nlm.nih.gov/34786698/</li>
  <li>MIT MemPal: https://www.media.mit.edu/projects/mempal/ · MIT Memoro: https://www-prod.media.mit.edu/projects/memoro/overview/</li>
  <li>ASR for adults with cognitive impairment (2026): https://arxiv.org/abs/2602.23436 · Parakeet and Silero models: https://github.com/k2-fsa/sherpa-onnx/releases/tag/asr-models</li>
  <li>False memory in MCI and Alzheimer's: https://pmc.ncbi.nlm.nih.gov/articles/PMC6399077</li>
  <li>ATTILA telecare trial: https://pmc.ncbi.nlm.nih.gov/articles/PMC8099012</li>
  <li>MemoTag: https://solve.mit.edu/solutions/94924 · Plaud NotePin: https://www.notebookcheck.net/Plaud-launches-NotePin-AI-wearable-recorder-for-169.880851.0.html</li>
  <li>Market-research ranges: https://www.verifiedmarketresearch.com/product/dementia-care-products-market/ · https://straitsresearch.com/report/dementia-care-products-market</li>
  <li>India's dementia care gap (ARDSI, DIA): https://theprint.in/ground-reports/dementia-wave-is-hitting-indian-healthcare-unprepared/2783109</li>
  <li>DPDP Act 2023: https://www.indiacode.nic.in/bitstream/123456789/22037/2/a2023-22.pdf · DPDP Rules 2025 (PIB): https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/nov/doc20251117695301.pdf</li>
  <li>Alzheimer's Association, repetition: https://www.alz.org/help-support/caregiving/stages-behaviors/repetition · Chrome on-device speech (MDN): https://developer.mozilla.org/docs/Web/API/SpeechRecognition/processLocally</li>
</ul>`, 'dense');

const css = `
@page { size: 1280px 720px; margin: 0 }
* { box-sizing: border-box; }
body { margin: 0; font-family: "Segoe UI", system-ui, sans-serif; color: #111827; }
.slide { width: 1280px; height: 720px; padding: 44px 64px 56px; page-break-after: always; position: relative; overflow: hidden; background: #fff; }
.slide h2 { font-size: 40px; margin: 0 0 14px; border-left: 10px solid #ea580c; padding-left: 16px; line-height: 1.1; }
.slide.title { background: #0b0f14; color: #fff; display: flex; flex-direction: column; justify-content: center; gap: 14px; }
.logo { font-size: 92px; font-weight: 800; } .logo span { color: #ea580c; }
.tag { font-size: 38px; margin: 0; color: #fdba74; } .sub { font-size: 26px; max-width: 980px; margin: 8px 0; } .meta { font-size: 20px; color: #9ca3af; margin: 0; }
.lead { font-size: 23px; margin: 0 0 10px; color: #374151; }
ul { margin: 6px 0; padding-left: 26px; font-size: 20px; line-height: 1.32; } li { margin: 6px 0; }
.dense ul, .dense li { font-size: 19px; } ul.two { columns: 2; column-gap: 40px; font-size: 19px; } ul.two li { break-inside: avoid; }
ul.src { font-size: 12.5px; line-height: 1.2; } ul.src li { margin: 3px 0; }
table { width: 100%; border-collapse: collapse; font-size: 17px; } th { background: #111827; color: #fff; text-align: left; padding: 8px 10px; }
td { border-bottom: 2px solid #e5e7eb; padding: 7px 10px; vertical-align: top; }
.dense table { font-size: 17px; } .dense td { padding: 7px 10px; }
.note { font-size: 16px; color: #4b5563; background: #fff7ed; border-left: 6px solid #ea580c; padding: 8px 12px; margin: 12px 0 0; }
.cols3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; margin-top: 12px; } .box { background: #fff7ed; border: 2px solid #ea580c; border-radius: 16px; padding: 14px 18px; }
.box h3 { margin: 0 0 8px; font-size: 24px; color: #c2410c; } .box p { margin: 0; font-size: 19px; line-height: 1.35; }
.flow { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin: 4px 0 8px; } .flow span { background: #111827; color: #fff; padding: 8px 12px; border-radius: 10px; font-size: 16px; } .flow b { color: #ea580c; font-size: 22px; }
.arch { display: flex; flex-direction: column; gap: 4px; }
.layer { display: flex; align-items: center; gap: 14px; border: 2px solid #ea580c; border-radius: 12px; padding: 8px 12px; background: #fff7ed; }
.lname { width: 300px; flex: none; font-weight: 800; font-size: 18px; color: #c2410c; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; }
.chips span { background: #111827; color: #fff; border-radius: 8px; padding: 4px 9px; font-size: 15px; }
.down { text-align: center; color: #ea580c; font-size: 18px; line-height: 1; }
.shots { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; }
.shots figure, .podimgs figure { margin: 0; }
.shots img { width: 100%; height: 400px; object-fit: cover; object-position: top; border: 2px solid #e5e7eb; border-radius: 14px; }
.shots figcaption { font-size: 14px; margin-top: 6px; line-height: 1.3; }
.pod { display: grid; grid-template-columns: 520px 1fr; gap: 22px; }
.podimgs { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.podimgs img { width: 100%; height: 190px; object-fit: cover; border-radius: 12px; border: 2px solid #e5e7eb; background: #f8f8f8; }
.podimgs figcaption { font-size: 13px; text-align: center; color: #4b5563; }
.podtext ul { margin-top: 0; }
.sub3 { font-size: 20px; margin: 10px 0 2px; }
.foot { position: absolute; bottom: 16px; left: 64px; right: 64px; font-size: 13px; color: #9ca3af; }
`;
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Echo Yaad pitch deck</title><style>${css}</style></head><body>${slides.join('\n')}</body></html>`;
writeFileSync(join(ROOT, 'deck/deck.html'), html);

const chromes = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];
const chrome = chromes.find((p) => existsSync(p));
if (!chrome) { console.log('deck.html written. Open it in Chrome and Print to PDF (no margins, background graphics on).'); process.exit(0); }
const out = join(ROOT, 'deck/Echo-Yaad-pitch-deck.pdf');
const r = spawnSync(chrome, ['--headless=new', '--disable-gpu', '--no-pdf-header-footer', `--print-to-pdf=${out}`, pathToFileURL(join(ROOT, 'deck/deck.html')).href], { encoding: 'utf8' });
console.log(existsSync(out) ? `Wrote ${out} (${slides.length} slides, ${testCount} tests counted)` : 'PDF failed: ' + r.stderr.slice(-300));
