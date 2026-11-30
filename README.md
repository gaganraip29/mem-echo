# Echo Yaad — your day, written down

**Echo Yaad** ("yaad" means *memory*) is a **voice memory assistant for people with memory loss, Alzheimer's and dementia**, and the families who care for them. Anyone who forgets things can use it too.

It is **record first**, like the AI pendants (Limitless, Bee, Plaud): turn it on in the morning and Echo writes your day down as notes with a title, a summary, to-dos, people and reminders. On top of that it has a **memory-care layer**: "Did I take my tablet?", an always-visible day and time, a daily routine, an "I'm lost" button, and a family page.

> Built for the Scaler × Wispr Flow "Build for Bharat" hackathon. Theme: **Healthcare access**.
> Positioning: a general memory assistant, **not a medical device**. No diagnosis, treatment or cure claims.

**Live demo (no install):** https://gaganraip29.github.io/mem-echo/ (open in Chrome, tap **"▶ No mic? Simulate a day"** or speak). The live demo is the patient app only, using the browser's speech recogniser; the family dashboard and Echo's own Parakeet speech model need the server below.

## Run it (one command, no keys, no accounts)

```bash
docker compose up --build
```

Builds in about a minute; the app answers in about 4 seconds. Open **http://localhost:8080** in **Google Chrome**, tap **"Tap to start Echo"**.

**Speech:** after start, the server fetches its speech model in the background (Parakeet-TDT 110M + Silero VAD v6.2, ~100 MB, about 80 seconds, once; kept in the data volume). Until then, or with no internet, or with under 1 GB of memory, the browser's recogniser is used automatically. Optional settings in `docker-compose.yml`: `ASR_MODEL=best` (Parakeet 0.6B v2, more accurate, ~460 MB, needs 2.5 GB RAM) or `ASR_AUTO_DOWNLOAD=0` (browser only). No API keys anywhere.
Family page: **http://localhost:8080/family.html** (enter the 6-digit code shown in the app's Family screen, PIN `1234`).

Without Docker (Node 18+): `node tools/serve.mjs` then `npm test`.

No microphone? Tap **"▶ No mic? Simulate a day"**, or use **Type instead**. See **[TESTING.md](TESTING.md)** for a full test script.

## The problem

About **8.8 million Indians over 60 live with dementia** (LASI-DAD), and many more have milder memory problems. Families carry the care. Nobody writes things down in the moment, and taking a tablet twice or not at all, repeating the same question, or not knowing the day are daily problems. **Echo writes it down, answers kindly, and keeps the family informed.**

## Features

### Record first
- **Listens all day.** Tap **Start listening** (or press the Echo Pod button). Echo splits the day into separate notes by itself when talking pauses (45 s, adjustable). Each note has a **title, summary, people, to-dos and reminders**.
- **"Echo, …" commands while listening:** "Echo, remind me to call Meena at 8", "Echo, what do I need to do?", "Echo, stop listening". These are handled, not written into notes.
- **Say it once.** Hold the mic: "I need to pay the electricity bill tomorrow at 11 am" becomes a note, a to-do and a reminder. "Cancel" undoes it.
- **Your day:** daily summary and timeline. "Summarize my day", "Aaj kya hua?", "What happened yesterday?".

### Ask when you forget
- **Precise answers.** "Tell me Ramesh number" reads out only the number, not everything known about Ramesh. Names match even if misheard by a letter ("rameshh"). If a name is known but the number is not, it says so.
- **Where I kept it.** "Spectacles are in the drawer" is read back for a yes, then "Where are my glasses?" plays your own recording.
- **"What do I need to do?"**, **"Who is Meena?"**, **"What did Priya say?"**.
- **"Who are you?" / "Which AI model are you?"** is answered honestly (including how speech is processed) and never saved as a note.

### Memory care
- **Did I take it?** Answers from a log: "Done at 9:10 am", "Not due yet", or **"I have no record that this was done. Please do not take another one yet. Check your pill box, or call Priya."** It never says "you did not take it", because it only knows what it was told. The person telling Echo ("I took my BP tablet"), a reminder's Done, a routine tick or the pod button confirms it. **Words overheard during all-day listening are only a hint** (anyone in the room may have said them), so they never silence a reminder.
- **Activity log: "Did I eat lunch?"** Say "I had lunch", "I had my bath", "I called Meena" or "maine khana kha liya", and Echo writes down the time. Later "Did I eat lunch?" / "Kya maine khana khaya?" / "Did I lock the door?" is answered from that log, from ticked routine steps and finished to-dos, or honestly with "I have no record of that today". Saying "I paid the electricity bill" also ticks that to-do.
- **Orientation.** A big card shows the day, date, time of day and home address. "What day is it?", "Where am I?", "Who lives with me?".
- **Calm repeated questions.** Following dementia-care guidance, Echo answers a repeated question **as if it were the first time** and never says "you already asked". When "What day is it?" or "Where am I?" keeps coming back (often a sign of worry), it adds calm reassurance. The count goes only to the family digest.
- **Routine.** Morning and evening routines with a spoken prompt at the set time and big tick boxes ("What is my routine?").
- **"I'm lost" button** (also by voice: "I am lost", "help me", "main kho gaya", "mujhe ghar jana hai"): a calm screen that speaks and shows the home address, alerts family (if the family link is on), can send the location, and offers a one-touch call. A lost **thing** ("mera chashma kho gaya", "I lost my keys") starts a search instead.
- **After a question, the mic opens by itself** so nobody has to find the button. Reminders ring like a call and repeat if missed.

### Family link
Open `/family.html` on your own phone and enter the code from the app's Family screen:
- **Daily digest:** conversation topics, to-dos, each reminder's status (done / no record / missed / heard but not confirmed), what was done today, routine progress, repeated questions, lost alerts with a map link. **Never transcripts or recordings**; quick-note text and numbers are hidden. Sharing can be switched off.
- **Add reminders remotely** (text, time, daily or once), optionally **recorded in your own voice**, which plays when the reminder rings.
- **Voice messages:** record a short message ("Ma, I'll call at 7"); it plays on the phone and you see when it was heard. "Play my messages" replays them.
- Only the phone can create a family code on the server; unknown codes get "not found" and guessing is rate-limited.

### Echo Pod (optional hardware, best way to use Echo)
Worn as a pendant, on a wrist strap or clipped to a pocket, so the phone can stay in a pocket or bag. Enclosure designs (20 × 15 × 9 mm curved diamond, plus pendant, strap and clip), the larger prototype case and the parts list are in **[hardware/](hardware/README.md)**, with print-ready files. **ESP32 firmware** is in **[firmware/](firmware/README.md)** (DevKit or XIAO ESP32-S3 + INMP441); its audio packets are tested against the app's decoder. Nothing is printed or flashed yet.

**Scan for Echo Pod** pairs the clip-on Bluetooth mic (Chrome). Short press = start or stop listening, hold = tell or ask, press while a reminder rings = Done. The app works fully without it.
Protocol (same as the Android app): service `e5c0a000-6f2b-4a8c-9d4e-0c1a2b3c4d5e`; AUDIO notify `[seq u16][codec 0 = PCM16 16 kHz, 1 = IMA-ADPCM][payload]`; CONTROL write `0x01` start / `0x02` stop / `0x03` bookmark; STATUS notify `[battery %][flags: bit0 button held, bit1 charging]`.

### Languages
English, Hindi, Hinglish and **Kannada (ಕನ್ನಡ)**, for voice and screen. Tap the language chip to switch (English → हिंदी → ಕನ್ನಡ). Kannada replies are spoken where the device has a Kannada voice (Chrome on Android); otherwise they are shown on screen.

## Automated testing and the evaluator

```bash
npm test                                   # 116 tests (understanding, notes, pod audio, lookups, care logic, family API)
                                           # + 11 speech tests after `npm install` and `node tools/get-models.mjs`
node evaluator/evaluate.mjs                # screening-style evaluation, local server
node evaluator/evaluate.mjs --docker       # builds and tests the real container (docker on PATH)
node evaluator/evaluate.mjs --docker-wsl   # same, with Docker inside WSL Ubuntu on Windows
```

The evaluator imitates a first-pass screening pipeline: it starts the app with no keys, checks the page and API, scans for secrets, counts original code, runs the test suite and **54 voice scenarios** (English, Hinglish, Hindi, corrections, noise, ambiguity, safety, care), reads the **pitch deck PDF**, and **cross-checks every claim in the deck against the code** (`evaluator/claims.json` lists what is built and what is only planned). It writes `evaluator/REPORT.md`. An optional `--judge` flag adds an LLM review if you set `ANTHROPIC_API_KEY`; it is off by default and not needed.
It checks that the project meets *our* criteria. It cannot test a real microphone or a real pod, and it is not a measure of benefit to patients.

Pitch deck: `deck/Echo-Yaad-pitch-deck.pdf`, rebuilt from the same claims file with `node deck/build-deck.mjs`. Its screenshots come from the real app via demo links (`/#shot=voice`, `/#shot=note`, `/#shot=ring`, `/#shot=family`; run `node deck/screens.mjs`). Demo links use in-memory demo data and never touch stored data.

**How it was built:** requirements, prompts and much of this README were dictated with **Wispr Flow** and turned into code with an AI coding assistant (Claude Code).

## When things go wrong

- **Not heard or low confidence:** "Sorry, I didn't catch that", and it asks again. It never guesses. After two failures the raw clip is kept as "unclear" for family.
- **Misheard names or places:** fuzzy matching ("rameshh", "drawyer").
- **Cancel, "not correct", "galat hai":** removes the last note or drops a read-back. Never saved as a note.
- **Noise and coughs:** a captured stretch under 4 words is dropped. A sound-level bar says "speak a little louder" or "it's noisy".
- **Own voice is the record:** item and quick-note answers play the original recording, so a wrong transcript cannot mislead.
- **Summaries are labelled** "made automatically, please check".
- **No microphone / no network / no server:** typing works; the app runs without the server (only the family link pauses).

## How it's built

| File | What it does |
|---|---|
| `src/understand.js` | Intents, time parsing, "Echo, …" commands, fuzzy matching, language detection (English, Hindi, Hinglish, Kannada). |
| `src/notes.js` | Note engine: sentences → to-dos → reminders; title, summary, precise answers. |
| `src/care.js` | Memory-care logic: dose status, repeats, routine, orientation, family digest. |
| `src/app.js` | The app: all-day listening, quick notes, asking, care features, family screen, pod controls. |
| `src/pod.js`, `src/voice.js` | Web Bluetooth pod; speech in and out. |
| `server/server.mjs` | Serves the app and the family link API. No keys. |
| `server/asr.mjs`, `server/models.mjs` | Echo's speech engine (Parakeet + Silero VAD via sherpa-onnx) and the after-start model download. |
| `family.html` | Family page. |
| `evaluator/`, `deck/`, `tests/` | Evaluator, deck generator, tests. |

No framework, no build step: plain HTML, CSS and JavaScript modules, and a dependency-free Node server.

## What it depends on

- **Speech to text (English): our own model**, the same one the Echo Notes Android app picked by benchmark: **NVIDIA Parakeet-TDT** (110M by default, 0.6B v2 optional) with **Silero VAD v6.2**, run by **sherpa-onnx 2.0.3** inside the container (`server/asr.mjs`). Open models from the sherpa-onnx GitHub releases; free, no key, no per-minute cost, and speech never goes to Google. Measured: see the table below and `node tests/speech.test.mjs`.
- **Speech to text (Hindi/Hinglish/Kannada), and fallback:** the browser's Web Speech API (free, no key; in Chrome audio goes to Google). If it stops, typing keeps everything working.
- **No cloud AI API** (such as Gemini): a key the evaluator would not have, rate limits, network latency, and sending health conversations to a third party would all hurt speed, reliability and privacy.
- **Summaries:** rule-based by default; Chrome's on-device Summarizer is used when present. No cloud AI is required.
- **Bluetooth:** Web Bluetooth in Chrome (optional pod; about ₹700 of parts).
- **Server:** one small Node container for the family link. The patient app works without it.
- **Storage:** IndexedDB on the phone; the server keeps only the family code, digest and reminders.

## Speech accuracy (measured)

| Word error rate, laptop CPU | Moonshine base | **Parakeet 110M** (default) | Parakeet 0.6B v2 (`best`) |
|---|---|---|---|
| Clean speech | 3.7% | 2.8% | 1.9% |
| Light café noise | 11.1% | 7.3% | 3.7% |
| Busy café | 30.8% | 21.6% | 11.5% |
| Indian English lectures (NPTEL) | 36.2% | 25.3% | 24.6% |
| Echo test clips through the live app (`tests/audio`, synthetic voices) | — | 3.0% | 0.7% |

The first four rows come from the Echo Notes benchmark (`EchoNotes/eval/RESULTS.md`). Two additions over the Android settings, both measured on the test clips: the family's names as hotwords (Indian names were the main error: "Meena" heard as "Mina") and 0.25 s of padding around each utterance. Parakeet 110M runs about 20× faster than real time on a laptop CPU.

## Privacy and honesty

**Where each piece of data goes** (stored is not the same as processed):

| Data | Stored | Processed | Who can see it |
|---|---|---|---|
| Notes, transcripts, recordings, reminders, where things are | **Only on the phone** (browser storage) | On the phone | The person; family through the PIN on that phone |
| English speech | **Not stored** | Streamed to the Echo server you run (your Docker container), transcribed in memory, then discarded | Nobody |
| Hindi / Hinglish / Kannada speech | Not stored by Echo | The browser's speech service (**Google in Chrome**) | Google, under the browser's terms. The family can switch this off; then Hindi and Kannada users type |
| Family digest | Echo server | Topics, statuses and counts only; never transcripts or audio | Family members who have the code |
| Family voice messages and family reminders | Echo server until the phone picks them up, then on the phone | — | The person |

- Listening is always visible, with Pause and Stop. Sharing with family can be switched off.
- Speech recognition is less accurate for people with dementia (published research), so every important action is read back and your own recording is played.
- Reminders become less effective as dementia progresses; Echo is for early stages and works best with a caregiver in the loop.
- We claim no clinical benefit. A pilot with caregivers and a clinician is planned to measure real effect.

## Limits of this prototype

- The browser listens only while the page is open and the screen is on (kept awake while listening). Reminders ring while the page is open.
- Pod audio words need a recent Chrome that accepts an audio track for recognition; otherwise the pod records and the phone mic hears the words.
- Not built yet: Android app, pod firmware, push/SMS alerts, automatic wandering alerts, pilot study.
- The family code is a simple pairing code for a demo, not a login. Anyone with the code can read the digest, which is why it holds no transcripts.

## License

MIT
