# Echo Pod hardware

Echo Pod is the optional clip-on microphone with one button and one LED. With the pod, the person
does not have to keep the phone in hand or switched on in front of them: it streams audio to the phone
over Bluetooth LE, and the phone (or the Echo server) does all the speech recognition.

**Status (honest):** enclosure designs, print files, a parts list and **ESP32 firmware**
([`firmware/`](../firmware/README.md)) exist. The firmware's audio packets are tested on a PC against the
app's decoder. **No pod has been printed, assembled or flashed yet.** The app side is built and tested:
`src/pod.js` implements the Bluetooth protocol below.

## Print files (ready for Bambu Studio / any slicer)

PETG or PLA, 0.4 mm nozzle, 0.12 mm layers for the small parts, 3 walls.

| Part | File | On the bed | Supports |
|---|---|---|---|
| **Echo Pod Mini body** (20 × 15 × 9 mm shell) | `3d/mini/print/echo_pod_mini_body.stl` | Flat top face down (already rotated) | None |
| Mini lid | `3d/mini/print/echo_pod_mini_lid.stl` | Flat side down | None |
| Pendant | `3d/mini/print/echo_pod_mini_pendant.stl` | Floor down | None |
| Wrist strap holder | `3d/mini/print/echo_pod_mini_strap.stl` | Rim down (already flipped) | **Build plate only** (fills the pod pocket) |
| Clip | `3d/mini/print/echo_pod_mini_clip.stl` | Rim down (already flipped) | **Build plate only**. Then snap off the thin break-off tab near the leaf's free end with pliers to free the spring |
| **Prototype pod (fits the electronics)** | `3d/stl/proto_body.stl`, `proto_lid.stl`, `proto_cap.stl` | Already oriented | See `3d/README.md` |
| Prototype accessories | `3d/stl/clip.stl`, `pendant.stl`, `watch20.stl`, `band_proto.stl` … | Already oriented | See `3d/README.md` |

**Which pod to print:** the **Mini** is the target look (empty shell; electronics need a custom board).
To build a working pod now with an ESP32, print the **prototype** case: it is made for a 21 × 17.5 mm
XIAO board, an INMP441 microphone and a 150 mAh cell, and the Seeed XIAO ESP32-S3 has that footprint.

## 1. Echo Pod Mini (production-size concept): `3d/echo_pod_mini.scad`

| | |
|---|---|
| Shape | Curved diamond (superellipse, n = 1.5): pointed tips, softly curved sides, domed top |
| Size | **20.0 × 15.0 × 9.0 mm** (checked on the exported mesh) |
| Inside | Empty shell: 1.2 mm walls, 1.0 mm roof, push-fit back lid with a 1.0 mm lip |
| Openings | One **button hole** (Ø3.6 mm, top centre), one **LED hole** (Ø1.4 mm, near the front tip) |
| Files | `3d/mini/stl/mini_body.stl`, `mini_lid.stl` |

Accessories (all snap the pod into a cradle that hugs its curved sides; a 0.75 mm lip clicks over the
tapered side, and a finger notch lets you push the pod out):

| Accessory | File | How it is worn |
|---|---|---|
| **Pendant** | `3d/mini/stl/mini_pendant.stl` | Bail with a Ø2.4 mm hole for a cord or chain |
| **Wrist strap** | `3d/mini/stl/mini_strap.stl` | Keeper underneath for an 18–22 mm watch strap or band (up to 2.6 mm thick) |
| **Clip** | `3d/mini/stl/mini_clip.stl` | Spring leaf on the back with a grip bump, for a shirt placket or pocket edge |

Renders: `3d/mini/renders/` (pod, layout, pod in each accessory).

Note: at 20 × 15 × 9 mm the current prototype parts (XIAO nRF52840 board 21 × 17.5 mm, 40 mm battery)
do not fit. This size needs a small custom board and a ~40 mAh cell. That is why the prototype below
is larger.

Rebuild (OpenSCAD 2021.01+):

```bash
openscad -D 'part="body"' -o body.stl hardware/3d/echo_pod_mini.scad   # body, lid, pendant, strap, clip, pod, all
```

Print: PETG or PLA, 0.4 mm nozzle, 0.12 mm layers; lid lip and cradle lips may need 0.1 mm tuning on your printer.

## 2. Prototype pod (fits the parts we have): `3d/echo_pod.scad`

46.2 × 32.8 × 13.6 mm, rounded tile, slide-rail mount, for a Seeed XIAO nRF52840, two INMP441 mics,
a 150 mAh LiPo, button, slide switch and LED light pipe. Print-ready STLs in `3d/stl/`, design notes
and fit checks in `3d/README.md`, parts list, wiring and power budget in `echo_pod_components.md`.

## 3. Bluetooth protocol (implemented in the app, `src/pod.js`)

| Characteristic | UUID | Data |
|---|---|---|
| Service | `e5c0a000-6f2b-4a8c-9d4e-0c1a2b3c4d5e` | |
| AUDIO (notify) | `e5c0a001-…` | `[seq u16 LE][codec: 0 = PCM16 16 kHz, 1 = IMA-ADPCM][payload]` |
| CONTROL (write) | `e5c0a002-…` | `0x01` start, `0x02` stop, `0x03` bookmark |
| STATUS (notify) | `e5c0a003-…` | `[battery %][flags: bit0 button held, bit1 charging]` |

Button: short press = start/stop listening, hold = tell or ask, press while a reminder rings = done.
