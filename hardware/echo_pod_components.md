# Echo Pod: Components List (BOM), Wiring and Numbers

*Drafted 2026-11-26. Prices are approximate (₹, $1 ≈ ₹89) from late-2025/2026 listings. Check the seller's page before buying. Nothing has been ordered.*

## Decisions this list is built on

| Topic | Decision |
|---|---|
| What the pod does | BLE microphone only. It streams audio to the Echo Notes app, and the phone does all speech-to-text and summaries. |
| Where it goes | Clips onto the user's own watch strap (a silicone keeper loop fits 18–22 mm straps) |
| Mics | 2 matched PDM MEMS mics |
| Size (production) | **8–9 mm thick, for about two working days of recording** (user's choice) |
| Charging | **USB-C port on the pod** (user's choice). A waterproof receptacle is used. |
| Controls | **1 button + 1 LED.** Press = start/stop, double-press = bookmark. LED: red while recording, green when charged. |
| Firmware | nRF Connect SDK (Zephyr). The same code runs on the XIAO prototype and the custom board. |
| Language/processing | English only. All processing is offline on the phone. |

**Consequence of the USB-C choice:** a USB-C socket is 8.94 mm wide and about 7 mm deep. To keep strong walls around it and still fit a ~60 mAh cell, the production pod grows from 22×11 mm to **about 25 × 12 × 9 mm**. If you must keep 22×11 mm, the cell drops to ~45 mAh, giving ~11–13 h of recording instead of ~13–20 h.

---

## 1. Prototype (build now, by hand)

### 1a. What you already have (from your photos)

| Item | Use in Echo Pod? | Why |
|---|---|---|
| **3× INMP441 I2S MEMS mic boards** (round, 6 pins) | **Yes. These are the 2 pod mics, plus 1 spare.** | They are digital I2S mics with good speech quality and work at 16 kHz. Two share one I2S bus: L/R pin to GND on one, to 3V3 on the other. This saves buying 2 PDM breakouts (₹1,380). **Not for production:** TDK has discontinued the INMP441, so production uses PDM mics. |
| 2× "sound sensor" boards (electret + LM393 + blue pot, pins AO/DO/GND/VCC) | No | They are built to detect a clap or a loud noise. The analog output is noisy and unfiltered, so it's not usable for speech recording. |
| Loose electret capsule | No | It would need its own preamp, and it's worse than the INMP441. |
| ESP32 DevKit (WROOM-32) | **Bench tool only** | It's not used in the pod (no ESP32 there). Use it on the desk to read the INA219 current sensor and print the pod's current draw. It replaces the spare XIAO I had suggested for that job. |
| ESP32-CAM + its programmer | No | — |
| FT232RL USB-serial adapter | Optional | The XIAO already logs over its own USB, so it's not needed. |
| 2 mini speakers (phone earpiece type) + amplifier | No | The pod never plays sound. |
| 10 mm coin vibration motor | **Optional** | It can buzz once on record start/stop as a discreet confirmation under a sleeve. It needs a small transistor driver (wiring in 1e). It's not in the production BOM yet; decide after wearing the prototype. |
| 6 mm round-top tactile switch | **Yes, as the record button** | — |
| Slide switch (SPDT) | **Yes, as the battery on/off switch** | Cuts the battery for storage. Switch it ON to charge. |
| LiPo **APL601040, 150 mAh** (6×10×40 mm, with wires) | **Yes, the pod battery** | It's a long, thin strip that suits a strap. It probably has a protection board under the yellow tape at the tab end. Check before use. |
| LiPo 5010xx, 150 mAh (bare tabs, paper wrap) | Spare only | No protection board is visible. Don't wear it unless you add a DW01A protection board. |
| LiPo **482728P, 500 mAh** (with protection board) | **Bench battery** | Too big to wear, but good for long test runs and current measurement at the desk. |
| Soldering station, multimeter, 3D printer | **Yes** | So the tools budget is ₹0. Print the enclosure yourself in PETG. |

### 1b. What still needs buying

| # | Part | Qty | Approx ₹ | Where (India) | Notes |
|---|---|---|---|---|---|
| 1 | **Seeed XIAO nRF52840 (plain, non-Sense)** | 1 | 1,062 | **Evelta, ordered 2026-11-26** | Main board: BLE, USB-C, LiPo charger, RGB LED. The INMP441s replace the Sense's onboard mic. |
| 3 | INA219 current-sensor module | 1 | 180 | Robu.in | Read it with your ESP32 DevKit to measure real battery current. |
| 4 | NPN transistor (BC547/2N2222) + 1N4148 diode + 1 kΩ resistor | 1 set | 30 | Robu.in / local shop | Only needed if you add the vibration motor |
| 5 | 30 AWG silicone or Kynar wire, 3–4 colours | 1 set | 150 | Robu.in, Amazon.in | |
| 6 | Kapton tape, heat-shrink assortment, double-sided foam tape | 1 each | 330 | Robu.in, Amazon.in | For insulation and for soft-mounting the mics |
| 7 | Acoustic mesh / thin speaker grille cloth | 1 | 100 | Amazon.in | Covers the mic holes |
| 8 | PETG filament (if you're out) | — | 0–700 | Robu.in, Amazon.in | |
| 9 | Silicone watch-strap keeper loops, 20/22 mm (pack) **or** a hook-and-loop strap | 1 | 150–250 | Amazon.in | Mounts the pod on the strap |
| | **Total to buy** | | **≈ ₹2,000** (XIAO already ordered; ≈ ₹950 of small parts left) | | |

### 1c. Budget check (₹10,000 total)

| | ₹ |
|---|---|
| Prototype purchases | ~2,000 |
| **Left over** | **~8,000**, enough for the first custom-PCB round (5–10 assembled nRF52833 boards from JLCPCB, ₹6–10k landed) once the prototype proves the audio |

### 1d. Prototype block diagram

```
                ┌──────────────── Echo Pod prototype (~44 × 20 × 14 mm, ~18–20 g) ────────────────┐
                │                                                                                 │
 INMP441 A ─────┤ SCK ◄── D0 ─┐                                                                   │
 L/R→GND (left) │ WS  ◄── D1 ─┤   XIAO nRF52840 Sense                                             │
                │ SD  ──► D2 ─┤   nRF52840: I2S (2 mics) → mix → IMA-ADPCM → BLE notify  ))) 2M PHY ─┼──► Phone: Echo Notes
 INMP441 B ─────┤ SCK ◄── D0 ─┤   onboard PDM mic (production-type, for A/B comparison)            │      (PodManager.kt)
 L/R→3V3 (right)│ WS  ◄── D1 ─┤   onboard RGB LED (rec / adv / charged)                            │
                │ SD  ──► D2 ─┘   onboard BQ25101 charger ◄── USB-C 5 V                            │
 Record button ─┤ D3 ↔ GND (internal pull-up, also wakes the pod)                                 │
 Vibe motor ────┤ D4 → 1 kΩ → NPN → motor (optional)                                              │
 LiPo 150 mAh ──┤ slide switch → BAT+ ; BAT− (pads underside)                                      │
                └─────────────────────────────────────────────────────────────────────────────────┘
 Bench only: INA219 in series with the battery → ESP32 DevKit (I2C) → serial log of current
```

### 1e. Prototype wiring

| From | To (XIAO) | Notes |
|---|---|---|
| INMP441 A `VDD` / `GND` | `3V3` / `GND` | |
| INMP441 A `L/R` | `GND` | Left channel |
| INMP441 B `VDD` / `GND` | `3V3` / `GND` | |
| INMP441 B `L/R` | `3V3` | Right channel |
| A `SCK` + B `SCK` | `D0` | Bit clock, 1.024 MHz (16 kHz × 64) |
| A `WS` + B `WS` | `D1` | Word select, 16 kHz |
| A `SD` + B `SD` | `D2` | Shared data line. Each mic drives it only during its own half-frame. |
| Wiring tip | — | Keep the I2S wires under 5–6 cm and run a GND wire beside them. |
| Tactile button | `D3` ↔ `GND` | Use the internal pull-up. It doubles as the wake-from-sleep pin. |
| Vibration motor (optional) | `D4` → 1 kΩ → NPN base | NPN emitter → GND. Motor between `BAT+` (after the switch) and the collector. 1N4148 across the motor, stripe toward `BAT+`. Draws ~60–80 mA, so use short buzzes only. |
| LiPo red | slide switch → `BAT+` pad (underside) | **Never** connect the battery to the `5V` pin. Switch ON to charge. |
| LiPo black | `BAT−` pad | |
| — | Onboard LED | Active-low RGB. Red = recording, blue blink = waiting for phone, green = charged. |
| — | Battery level | Onboard divider on P0.31 (AIN7), enabled by P0.14. Follow the Seeed wiki warning and **keep P0.14 LOW**. |
| — | Charge current | Selected by P0.13: 50 mA or 100 mA (see Seeed wiki). Either is fine for the 150 mAh cell. Use 50 mA to be gentle. |

**One thing to verify on day 2:** the nRF52840's I2S peripheral sends 24-bit slots, while the INMP441 datasheet assumes 32-bit slots. Common nRF52840 + INMP441 examples work this way, but **check the first recording**. If it sounds wrong, run day-one tests on the onboard PDM mic plus one INMP441 while we adjust the firmware.

**Mic mounting:**
- Put both INMP441s on the *top* face, mic hole facing up and away from the wrist, 15–20 mm apart.
- Give each its own ~1 mm hole in the shell, covered with mesh.
- Mount each board on foam tape so knocks on the shell don't reach the mic.
- Put the cell at the bottom (strap side) and the XIAO on top at one end, with its USB-C reachable from the end face.

### 1f. Firmware outline (matches `PodManager.kt`)

- **GATT:** service `e5c0a000-6f2b-4a8c-9d4e-0c1a2b3c4d5e`
  - Audio `…a001` (notify): `[seq u16 LE][codec u8][payload]`
  - Control `…a002` (write): `0x01` start, `0x02` stop, `0x03` bookmark
  - Status `…a003` (read/notify): `[battery %][flags]`
  - Also expose the standard Battery Service.
- **Audio:** 16 kHz PDM, 2 channels, mixed to mono on the pod, then IMA-ADPCM (codec `1`).
  - Each notify carries 240 bytes = 480 samples = 30 ms, so the pod sends 33.3 packets/s, about 65 kbps on air.
  - The app asks for an MTU of 247, so 243 bytes fit in each notify.
- **Encoder state:** the app's decoder keeps state across packets and resets only when `seq` jumps. So the firmware must:
  - reset its encoder (predictor = 0, index = 0) on every `0x01` start;
  - when it has to drop audio, skip a `seq` number and reset the encoder at the same time.
- **Link settings:** 2M PHY, data length 251, connection interval 15–30 ms. Keep a ~10 s ring buffer for short dropouts (phone in a back pocket).
- **Suggested Status flags:** bit0 charging, bit1 streaming, bit2 low battery, bit3 mic fault.
- **Codec `0` (PCM16):** debug only. At 256 kbps it is marginal on some phones and costs more power.

---

## 2. Production version (custom PCB, ~25 × 12 × 9 mm strap pod)

### 2a. Architecture

```
            USB-C (waterproof, 16-pin) ── 5.1k CC pull-downs ── ESD/TVS
                     │ VBUS                     │ D+/D− (firmware update over USB)
                     ▼                          ▼
   LiPo ~60 mAh ◄── TP4054 charger (~50 mA)    nRF52833 (QFN40, 5×5 mm)
   (with PCM)  ─────── VBAT ─────────────────► VDDH ── REG0 DC-DC → 3.0 V rail
                                                │        (no external regulator needed)
   2× PDM MEMS mics ◄── CLK / DATA (L/R) ───────┤
   (bottom-port, holes through PCB to top face) │
   Button ─── GPIO (wake) ──────────────────────┤
   Bi-colour LED ─── GPIO ──────────────────────┤
   32 MHz + 32.768 kHz crystals ────────────────┤
   π-match ── 2.4 GHz chip antenna (board edge, keep-out) ─┘
```

**Why nRF52833:**
- It is the same family as the XIAO's nRF52840, so the firmware ports with almost no changes.
- Its **VDDH pin takes the LiPo directly** (up to 5.5 V), so no LDO is needed. That saves cost and power.
- Its built-in USB allows firmware updates over the USB-C port.
- Battery % is measured internally (VDDH/5), so no divider is needed.
- It costs about $1 less than the nRF52840.

**Watch item:** Nordic's newer nRF54L series has lower radio current and should get cheaper in volume. Re-check it before the PCB layout is frozen.

**Board stack (top to bottom):**
1. Shell top, with mic holes, button cap and LED window
2. Gasket
3. PCB, 0.8 mm, top side bare
4. All components on the **underside** (single-sided assembly is cheapest). The bottom-port mics' sound holes go through the PCB to the top.
5. ~5 mm cell
6. Shell bottom, with the strap keeper underneath

On paper: 0.8 + 0.8 + 1.0 + 0.2 + 5.0 + 0.7 ≈ 8.5 mm. **Confirm in CAD.**

### 2b. Per-unit cost

| # | Part (example part no.) | Qty | ₹ @ 100 units | ₹ @ 1,000 units | Source |
|---|---|---|---|---|---|
| 1 | SoC **nRF52833-QDAA** (LCSC C2895249) | 1 | 285 | 245 | LCSC (~$3.20 @30+, ~$2.76 @1k) |
| 2 | 32 MHz crystal (2016) + 32.768 kHz crystal | 2 | 20 | 12 | LCSC |
| 3 | DC-DC inductors (REG0/REG1) | 3 | 10 | 6 | LCSC |
| 4 | Passives, 0402 (~20 caps/resistors) | ~20 | 12 | 6 | LCSC / JLC basic parts |
| 5 | 2.4 GHz chip antenna + 3-part π-match | 4 | 30 | 18 | LCSC |
| 6 | **2× PDM MEMS mic**, e.g. MEMSensing MSM261D3526H1CPM (the XIAO Sense's mic). Upgrade: TDK T5838 (lower power, ~+₹150) | 2 | 70 | 50 | LCSC |
| 7 | Charger TP4054 (SOT-23-5) + R_PROG for ~50 mA. Quality alternative: MCP73831 (~+₹30) | 1 | 5 | 3 | LCSC |
| 8 | **USB-C 16-pin waterproof mid-mount receptacle** (with O-ring) | 1 | 45 | 30 | LCSC / AliExpress |
| 9 | 2× 5.1 kΩ CC pull-downs (needed so C-to-C chargers give 5 V) + USB ESD array | 3 | 12 | 6 | LCSC |
| 10 | Side-push SMD tact switch | 1 | 4 | 2 | LCSC |
| 11 | Bi-colour 0603 LED (red/green) + 2 resistors | 3 | 4 | 2 | LCSC |
| 12 | **LiPo 3.7 V ~60 mAh**, ~5×10×20 mm (501020 class), with PCM, **BIS-registered**, bought in India | 1 | 110 | 75 | Indian cell distributor. JLCPCB won't ship cells, and BIS is required. |
| 13 | PCB: 4-layer, 0.8 mm, ENIG, ~23×10 mm, panelised | 1 | 25 | 8 | JLCPCB / PCBWay |
| 14 | SMT assembly, single-sided (setup + stencil + extended-part fees + joints) | 1 | 55 | 22 | JLCPCB |
| 15 | Enclosure: 2-part shell, MJF PA12 nylon (dyed black), button cap, LED window | 1 | 100 | 65 | JLC3DP / Indian MJF service |
| 16 | Acoustic membrane vents (adhesive ePTFE dots) | 2 | 12 | 6 | AliExpress |
| 17 | Gasket / foam / adhesive | 1 | 6 | 3 | — |
| 18 | Silicone strap keeper loop (fits 18–22 mm straps) | 1 | 12 | 6 | AliExpress / Amazon.in |
| | **Parts + PCBA subtotal** | | **₹817** | **₹565** | |
| 19 | Shipping + customs duty + IGST on imported items (~30–35%; IGST is recoverable if you're GST-registered) | | 245 | 145 | |
| 20 | Flash firmware + test + close the shell (your own time, pogo-pin jig) | | 25 | 15 | |
| 21 | Packaging: box + card with QR code to the app (USB-C cable not included) | | 30 | 18 | |
| | **Landed cost per unit** | | **≈ ₹1,100** | **≈ ₹740** | |

**One-time costs, not included above:**
- Pogo-pin programming/test jig: ₹2–3k
- 1–2 test PCB rounds of 5–10 boards: ₹6–10k each, landed
- Certification and registrations, roughly ₹0.5–2 lakh in total (see Risks)
- Injection-mould tooling: ₹1.5–3 lakh. This is only worth it beyond ~3–5k units. Below that, MJF printing is cheaper per unit.

**What this means for the ₹700–2,000 retail target:**
- **At 1,000 units, ₹1,799–1,999 retail is workable.** At ₹1,999 retail you net about ₹400–550 per unit after:
  - 18% GST;
  - ~20% marketplace fees;
  - ₹740 landed cost;
  - about ₹150 of one-time certification costs spread over the run.
- ₹1,499 is tight.
- **₹700 is not reachable with this design.** It would need a Chinese audio-BLE SoC (Telink, Realtek or Bluetrum class), one mic, and 5k+ volume. Revisit that only after this design has proven demand.
- At 100 units (~₹1,100 landed), treat the run as a paid beta at ₹1,999. It won't make a profit.

---

## 3. Key numbers

### Battery life while streaming

Usable capacity is taken as ~85% of the rated mAh.

| Build | Estimated average current | Cell | Recording time |
|---|---|---|---|
| Prototype (XIAO, Zephyr, 2× INMP441) | 6–9 mA (the XIAO has extra parts and each INMP441 draws ~1.4 mA) | 150 mAh (APL601040) | **~14–21 h** |
| Production 25×12×9 mm (nRF52833, DC-DC on) | 2.5–4 mA | ~60 mAh | **~13–20 h**, about two working days |
| Production squeezed into 22×11×9 mm | 2.5–4 mA | ~45 mAh | ~10–15 h |
| Original 22×11×6 mm idea (for comparison) | 2.5–4 mA | ~25 mAh | ~5–8 h |

**Where the production ~3 mA goes:**

| Item | Current |
|---|---|
| 2 mics | ~1.0 mA |
| CPU doing ADPCM encoding, plus PDM/EasyDMA | ~0.6 mA |
| 32 MHz crystal oscillator | ~0.25 mA |
| Radio: 33 packets/s on 2M PHY at 0 dBm | ~0.5–0.8 mA |
| Leakage | ~0.1 mA |

**Measure the prototype with the INA219 and replace these estimates.**

Other numbers:
- Standby (connected, not streaming): ~20–50 µA, so the pod lasts weeks on standby.
- Charge time at ~50 mA: ~1.5 h for production, ~3.5 h for the 150 mAh prototype cell.

### BLE bandwidth

| Mode | Audio rate | On air with headers | Verdict |
|---|---|---|---|
| IMA-ADPCM mono (codec 1) | 64 kbps | ~65 kbps, 33 packets/s | **Easy.** Fits even on 1M PHY with long connection intervals. |
| IMA-ADPCM stereo (a future codec 2, for phone-side beamforming) | 128 kbps | ~130 kbps | Fits. It would need a small app change. |
| PCM16 mono (codec 0) | 256 kbps | ~260 kbps | Marginal on some Android phones and uses more power. Debug only. |

### Size and weight

| | Size | Weight |
|---|---|---|
| Prototype | ~44 × 20 × 14 mm, a strip along the strap (sized by the 40 mm cell) | ~18–20 g |
| Production | ~25 × 12 × 9 mm | ~4.5–5 g in total: cell ~2 g, PCBA ~0.7 g, shell ~1 g, silicone loop ~0.8 g. A watch is 30–50 g. |

---

## 4. Risks

1. **Wrist noise is the biggest audio risk; bandwidth is not a concern.**
   - The main problems:
     - sleeve fabric rubbing on the pod;
     - the strap knocking against desks and keyboards (this travels through the shell);
     - air movement from hand gestures;
     - a sleeve covering the pod, which muffles consonants (–3 to –10 dB above ~2 kHz).
   - Mitigations:
     - mic ports on the top face, behind a mesh or ePTFE membrane;
     - soft-mounted mics;
     - an 80–100 Hz high-pass filter;
     - picking the quieter mic every 30 ms frame instead of a plain average.
   - The mics are only ~15–20 mm apart, so two mics mostly help against rub and wind noise. They give little directional gain.
   - **Test early:** record the same script with the phone mic and the pod in four conditions (bare wrist, under a sleeve, while typing, walking). Run the recordings through the existing `eval/` WER benchmark.
2. **Distance:** the wearer's mouth is ~40–60 cm from the wrist, and a conversation partner is ~1 m away. That is farther than a phone on the table. The Parakeet/Silero setup already handles noise, but measure it.
3. **BLE dropouts:**
   - Your body can block the 2.4 GHz signal, for example with the phone in a back pocket on the opposite side.
   - Mitigations: a ~10 s on-pod buffer, auto-reconnect, and the app's existing fallback to the phone mic.
   - Some phones stretch the connection interval when the screen is off. Even at 30–50 ms, 1–2 packets per interval are enough.
4. **Antenna on the wrist:** the body detunes a chip antenna. Copy the antenna-vendor's reference layout and get the π-match tuned once at a lab or makerspace with a VNA. If RF trouble eats too much time, a pre-certified module is the fallback (~+₹300/unit and a wider board).
5. **USB-C on a wearable:** sweat corrodes contacts, and plug forces crack thin walls. Use a waterproof receptacle with an O-ring, ≥1.5 mm walls around the port (this is why the pod is 12 mm wide), and conformal coating on the PCB. Aim for IPX4 (sweat and splashes).
6. **Battery safety:** a LiPo sits against the skin. Use only cells with protection (PCM), charge at ≤1C (~50 mA), and buy BIS-registered cells from an Indian distributor. Air shipping of cells from China is restricted anyway.
7. **Certification and legal (India).** Needed before *selling* even 100 units. Not needed for your own prototypes.
   - **WPC ETA:** a 2.4 GHz Bluetooth product qualifies for self-declaration on the Saral Sanchar portal. The fee is ₹10,000 per model, plus an RF test report from an NABL/TEC-accredited lab (typically tens of thousands of ₹; get quotes).
   - **BIS CRS:** Li-ion cells and batteries (IS 16046) must be BIS-registered; buy registered cells. Whether the finished pod itself falls under CRS as a wearable is unclear. **Confirm with a certification consultant.**
   - **EPR registration** as a producer under the E-Waste Rules 2022 and Battery Waste Management Rules 2022. You also need Legal Metrology labels on the packaging.
   - **Recording consent (DPDP):** the recording LED and an in-app reminder help. Get proper legal advice before launch.
   - **Budget:** together these are roughly ₹0.5–2 lakh one-time, well beyond the ₹10k budget. Plan for pre-orders or funding **after** the prototype proves the audio quality.
8. **Cost target:** see section 2b. ₹700 retail isn't reachable with a Nordic SoC and two mics; ₹1,799–1,999 is.
9. **Two app-side protocol details** (no firmware workaround):
   - `PodManager` doesn't reset `lastSeq` or the ADPCM decoder when a new connection or stream starts. It currently relies on a `seq` gap to trigger the reset.
   - The protocol is mono-only. Phone-side beamforming would need a stereo codec value.

---

## 5. Next steps

1. ~~Send the tool photos~~ Done. You already own the mics (INMP441), battery, switches and tools.
2. **You order the remaining prototype parts** (section 1b, ~₹2,700–3,800). Nothing has been bought.
3. **Firmware v0:** XIAO Sense onboard mic → ADPCM → GATT exactly as above. Check that Echo Notes connects, records and transcribes. While waiting for the XIAO to arrive, check that your 150 mAh cells have protection boards.
4. **Firmware v1:** add the 2× INMP441 on I2S, the button, the LED and (optionally) the vibration buzz. A/B the INMP441s against the onboard PDM mic. Measure current with the INA219. Run the four-condition recording test through `eval/`.
5. **Enclosure v1:** design it, print it, wear it for a week. Decide the mic-port placement and how the strap loop holds.
6. **Custom PCB v1 (nRF52833) in KiCad:** order 5–10 assembled boards from JLCPCB, about ₹6–10k landed. This is the next budget step after the prototype.
7. **Before any sale:** get a certification consultant's quote (WPC ETA, BIS question, EPR) and line up a BIS-registered cell supplier.

---

### Sources (price and regulatory snapshots)
- XIAO nRF52840 India prices: [cheapestinindia (Robu ₹1,721)](https://www.cheapestinindia.com/price-history/seeed-studio-xiao-nrf52840-sense-tinymltensorflow-lite-imu-microphone-bluetooth50--66afbdc2715636a7410f9fde), [plain XIAO (Robu ₹1,118)](https://www.cheapestinindia.com/price-history/seeed-studio-xiao-ble-nrf52840--66afbdc2715636a7410f9fda), [Robocraze](https://robocraze.com/products/seeed-studio-xiao-nrf52840-sense-plus-bluetooth-development-board), [Thinkrobotics](https://thinkrobotics.com/ar/products/seeed-studio-xiao-nrf52840-sense)
- nRF52833: [LCSC C2895249 datasheet listing](https://www.lcsc.com/datasheet/lcsc_datasheet_2205271816_Nordic-Semicon-nRF52833-QDAA-R_C2895249.pdf)
- WPC ETA: [DoT e-services: ETA](https://eservices.dot.gov.in/equipment-type-approval-eta), [DoT self-declaration notice](https://dot.gov.in/sites/default/files/ETA%20through%20Self%20declaration%20for%20Certain%20Categories%20of%20Wires%20Equipment%20dt%2026-02-2019_0.pdf?download=1), [ETA FAQ](https://flash.bsnl.co.in/circular/licenses_issued/ETA_FAQ.pdf)
