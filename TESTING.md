# Echo Yaad — test script

Open http://localhost:8080 in Google Chrome. Allow the microphone. Tap "Tap to start Echo".
Tip: every spoken line below can also be typed under "Type instead".

## 0. Automated (no browser)
    npm test        # expect: 70 tests pass (understanding, note engine, pod audio)

## 1. Simulate a day (no mic)
Tap "No mic? Simulate a day" and wait ~1 minute.
Expect: 2 conversation notes in the Timeline, each with title, summary, to-dos; one has a reminder; "Your day" card counts go up.

## 2. Listen all day
Tap "Start listening". Say, with pauses between sentences:
  "Doctor said my knee is better. I must walk twenty minutes every morning. Take the calcium tablet after lunch."
Stay silent 45 s.
Expect: a note "Doctor visit" with 2 to-dos. Red listening card with Pause / Stop works. Tap Stop: "Stopped listening. I made N notes."

## 3. Echo commands while listening
While listening say: "Echo, remind me to call Meena at 8 pm", then "Echo, what do I need to do?"
Expect: Echo answers aloud; neither line appears inside a note. "Echo, stop listening" stops capture.

## 4. Your day
Say (hold mic): "Summarize my day", "What happened yesterday?", "Aaj kya hua?"
Expect: spoken count of notes, to-dos, people.

## 5. Tell it anything
Hold mic and say each:
  a) "I need to pay the electricity bill tomorrow at 11 am"   -> note + to-do + reminder tomorrow 11:00
  b) "Remind me to drink water in 1 minute"                   -> rings in 1 min with YOUR voice; say "Done"
  c) "Kal subah 8 baje doodh lana hai"                        -> to-do "Doodh lana" + reminder tomorrow 8:00
  d) "Mujhe shaam 7 baje Meena ko phone karna yaad dilana"    -> reminder 19:00
  e) Right after any: say "Cancel"                            -> note removed

## 6. Ask
  "What do I need to do?"        -> reads open to-dos
  "What did Priya say?"          -> reads matching sentences from notes
  "Who is Meena?"                -> photo card
  "I kept my spectacles in the top drawer" -> "yes" -> then "Where are my glasses?" -> plays your recording

## 7. Reminder ringing
Create a 1-minute reminder (5b). Expect full-screen call UI. Ignore it: rings again after ~5 min (Settings), then shows red "missed" in family log.

## 8. Error handling
  - Mumble / stay silent on Tell: "Sorry, I didn't catch that".
  - Cough or 2-word sound while listening: no note created.
  - Talk while Echo speaks: Echo stops and listens.
  - Switch language with the language chip: replies in Hindi; tap again for Kannada (try typing "ನಾನು ಮಾತ್ರೆ ತಗೊಂಡೆನಾ?", "did I take my tablet?").

## 9. Family screen (PIN 1234)
Check: notes, reminders, people, where things are kept, activity log; change "split seconds"; "Reset demo data".

## 10. Echo Pod (Chrome + Bluetooth only)
Without a pod: tap "Scan for Echo Pod" -> picker shows no device; app keeps working.
Console check without hardware (F12 -> Console), fake a button press via the module:
    const m = await import('/src/pod.js'); // decoder only
With a pod: Scan -> connected, battery shown. Short press = start/stop listening (chime). Hold = tell/ask. Press while ringing = Done.

## 11. Docker
    wsl -d Ubuntu -u root -- service docker start
    docker compose up --build      # http://localhost:8080 (stop the node server first)

---
## 12. Memory-care features (added)
Hold the mic or type each line.

| Say | Expect |
|---|---|
| "Did I take my tablet?" (before telling Echo) | "I have no record that this was done… do not take another one yet… or call Priya", with a Call button. Never "you did not take it". |
| "I took my BP tablet" | "Thank you. I noted that this is done." |
| "I took my BP tablet" again | "That is already noted as done at … Please do not take another one." |
| "What day is it?" / "Where am I?" | Day, date, time of day / "You are safe at home. Your address is …" |
| "What is my routine?" | "Morning routine. Next: …"; tick the big boxes on the home screen. |
| Ask "what time is it?" three times | Same kind answer each time (never "you already asked"); the 3rd adds "You are safe…". Family digest shows "Asked several times". |
| "I had lunch" then "Did I eat lunch?" / "Kya maine khana khaya?" | "Noted…" then "Yes. At … you told me: I had lunch." "Did I eat breakfast?" -> "I have no record of that today…" |
| "I brushed my teeth" | "Noted… I also ticked off: Brush your teeth." |
| "mera chashma kho gaya" | A search for the glasses, NOT the lost screen. |
| "what time is the doctor coming" | Not the clock: a notes answer, or "I don't have anything about…" |
| "I am lost" (or the red button) | Calm screen, spoken address, "Priya has been told…". Family page shows the alert. |
| "Tell me Ramesh number" | Only the number sentence. "rameshh number" works too. |
| "which AI model are you" | An honest answer; not saved as a note. |
| "spectacles are in the drawyer" -> then say "not correct cancel" | Read-back, mic opens by itself, cancel drops it. Nothing saved. |

## 13. Family link
1. Family screen (PIN 1234) -> "Family link": note the 6-digit code.
2. Open http://localhost:8080/family.html in another tab, enter the code.
3. Within 20 s you see the digest. Add a reminder there (optionally record it in your voice); it appears on the phone within ~20 s and a message says who added it.
4. Record a voice message there; within ~20 s it plays on the phone, shows as a green card, and the family page shows "Heard".
5. A code the phone never used shows "Code not found".

## 14. Automated evaluator
    npm test
    node evaluator/evaluate.mjs                 # report in evaluator/REPORT.md
    node evaluator/evaluate.mjs --docker-wsl    # builds the real container (Windows + WSL Docker)

## 15. Speech model (Parakeet + Silero VAD)
    node tools/get-models.mjs          # optional locally; the server also fetches it by itself
    node tests/speech.test.mjs         # 11 spoken clips -> word error rate + intents
Expect (Standard): about 3% average word error, 11/11 intents. With `node tools/get-models.mjs best`: about 0.7%.
In the app: Family screen -> "Speech recognition" shows which engine is in use. Ask "Which AI model are you?": the answer names the model.
Docker: `curl localhost:8080/api/asr` shows `"ready":false,"reason":"downloading…"` for about 80 s on first start, then the model name.
