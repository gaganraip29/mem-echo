# Echo Pod firmware (ESP32)

`echo_pod_esp32/echo_pod_esp32.ino` turns an ESP32 and an INMP441 microphone into an Echo Pod: a
Bluetooth LE microphone with one button and one LED that the Echo Yaad app connects to with
**Scan for Echo Pod**.

**Status (honest):** written and its audio path tested on a PC (below). **Not yet flashed onto a
board**, so expect to adjust the loudness (`MIC_SHIFT`) and maybe the LED polarity on the first try.

## What you need

| Part | Notes |
|---|---|
| ESP32 board | **ESP32 DevKit (WROOM-32)** for bench testing, or **Seeed XIAO ESP32-S3** to fit the printable case (same 21 × 17.5 mm footprint as the XIAO the case was designed for). The XIAO ESP32-S3 needs its small stick-on antenna: put it flat inside the lid. |
| INMP441 I2S microphone | You have three. One is enough. |
| Button | 6 mm tactile switch to GND (the DevKit can use its BOOT button) |
| LED | The board's own LED |
| Battery (pod only) | 3.7 V LiPo on the XIAO's battery pads. An ESP32 streaming over BLE draws roughly 100 mA, so a 150 mAh cell lasts about an hour. Fine for demos; all-day wear is the job of the planned low-power nRF52 version. |

## Wiring

INMP441: **VDD → 3V3, GND → GND, L/R → GND**.

| | SCK | WS | SD | Button (other leg to GND) | LED |
|---|---|---|---|---|---|
| ESP32 DevKit | GPIO 26 | GPIO 25 | GPIO 33 | GPIO 0 (BOOT button) | GPIO 2 (on board) |
| XIAO ESP32-S3 | D1 / GPIO 2 | D2 / GPIO 3 | D3 / GPIO 4 | D0 / GPIO 1 | GPIO 21 (on board) |

## Flash it (Arduino IDE)

1. **File → Preferences → Additional boards manager URLs:** `https://espressif.github.io/arduino-esp32/package_esp32_index.json`
2. **Tools → Board → Boards Manager:** install **esp32 by Espressif** (2.x or 3.x). No other libraries are needed.
3. Open `firmware/echo_pod_esp32/echo_pod_esp32.ino`. **Tools → Board:** "ESP32 Dev Module" or "XIAO_ESP32S3".
4. Upload. The Serial Monitor (115200) prints `Echo Pod ready`.
5. Open Echo Yaad in **Chrome** (http://localhost:8080), tap **Scan for Echo Pod**, pick **Echo Pod**.

## What it does

| Pod | Meaning |
|---|---|
| LED short blink every 1.5 s | Waiting for the phone |
| LED rare blip | Connected, not listening |
| LED steady | Listening (streaming audio) |
| Button | Reported to the app as held / released. The app decides: press = start/stop listening, hold = tell or ask, press while a reminder rings = done |

Protocol (same as the web app and the Echo Notes Android app):

| Characteristic | UUID | |
|---|---|---|
| Service | `e5c0a000-6f2b-4a8c-9d4e-0c1a2b3c4d5e` | advertised as "Echo Pod" |
| AUDIO | `e5c0a001-…` notify | `[seq u16 LE][codec 1 = IMA-ADPCM][payload]`, 16 kHz mono, 4:1 compressed (8 kB/s) |
| CONTROL | `e5c0a002-…` write | `0x01` start, `0x02` stop, `0x03` bookmark |
| STATUS | `e5c0a003-…` read/notify | `[battery % or 255 = unknown][bit0 button held, bit1 charging]` |

Packet size follows the Bluetooth MTU the phone negotiates (up to 240 bytes of audio per packet).
If the pod ever has to drop a packet it skips a sequence number and restarts its encoder, which is
exactly when the app restarts its decoder; it also does this on purpose every 64 packets, so audio
can never stay garbled. The firmware reads both microphone slots and uses the louder one, because the
classic ESP32 often swaps the INMP441's left and right.

## Tested on a PC

The audio encoder and packetizer are in `echo_pod_esp32/pod_audio.h`, plain C shared by the firmware
and `test/pack_wav.c`. The test runs the firmware's own code on a spoken clip and the app decodes it:

```bash
gcc -std=c99 -O2 -Wall -o firmware/test/pack_wav firmware/test/pack_wav.c
./firmware/test/pack_wav tests/audio/11-doctor.wav 240 30 firmware/test/packets_240.bin   # packet 30 dropped
./firmware/test/pack_wav tests/audio/11-doctor.wav 20 -1 firmware/test/packets_20.bin     # smallest MTU
node tests/firmware.test.mjs
```

Results: decoded audio 18.7 dB SNR (the same as a textbook IMA-ADPCM encoder; that is what 4-bit
ADPCM gives), the packet after a drop decodes correctly, no audio lost at resync points, and the
decoded audio still goes through the speech model with a correct transcript.

Not covered by these tests: the Bluetooth stack, the I2S microphone driver and the button/LED on real
hardware.
