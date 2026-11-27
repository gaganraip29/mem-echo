# Echo Yaad — automated evaluation

**Score: 100 / 100** (PASS) · 2026-11-27 21:35

| Section | Check | Points | Detail |
|---|---|---|---|
| Completeness | Required files and the pitch deck PDF exist | 10/10 | missing: none |
| Build and start | Starts with no keys or extra steps (local node server) | 10/10 |  |
| Build and start | App page and family page are served | 5/5 |  |
| No secrets | No keys in the repo and none required to run | 5/5 |  |
| Own code | At least 300 lines of original code | 5/5 | 4403 non-blank, non-comment lines across 17 files |
| Tests | The project test suite passes | 10/10 | 122 tests passed |
| Scenarios | Voice scenarios pass (54 cases) | 25/25 | 54/54 |
| Voice-first coverage | Scenarios cover the cases real users hit | 10/10 | covered: 12/12; missing: none |
| Live API | Family link works against the running app (unknown code refused, reminder delivered once, bad input refused) | 5/5 |  |
| Speech model | Echo's own speech model understands spoken requests end to end (11 clips through the live API) | 10/10 | Parakeet-TDT 0.6B v2 (int8): 0.7% word error, 11/11 intents |
| Pitch deck | Deck is readable text and has every required section | 10/10 | 17 pages, 3231 words; missing: none |
| Deck vs code | Every claim in the deck is backed by the code, and nothing planned is shown as built | 15/15 | 20/20 implemented claims have evidence; not in deck: none; planned shown as built: none; test count in deck 122 vs 122 |

## Failed scenarios
- none

## Honest limits of this evaluator
- It tests the language understanding, note engine, care logic, server, deck, and the speech model on synthetic spoken clips (Windows voices: clean audio, so real-world error rates are higher; see EchoNotes/eval/RESULTS.md for noisy benchmarks). It cannot test a real microphone, Hindi speech or a real Echo Pod.
- Scenario results show the app does what we designed; they are not a measurement of benefit to patients.
