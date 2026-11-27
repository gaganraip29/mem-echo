# Echo Pod: 3D design (modular)

*Designed 2026-11-26. Nothing has been printed or measured yet. Every number below comes from the CAD model and the mesh checks, so check the caliper list in section 7 before printing.*

## Your choices

| Choice | Picked |
|---|---|
| Shape | **Rounded tile.** Flat top and back, 4 mm plan corners, 2 mm rounded top edge. |
| Mount | **Slide rail with snap latch.** One dovetail slot on the pod's back. Every attachment has the matching tongue. |
| Colour | **Matte black body, orange button cap.** Attachments in any colour. Grey in the renders, so they show up. |
| Printer | **Bambu Lab, 0.4 mm nozzle, PETG** |

## 1. What's here

| Path | What |
|---|---|
| `echo_pod.scad` | **Parametric source** (OpenSCAD). All dimensions are named variables at the top. Pick the output with `-D part="..."`. |
| `build.py` | Exports every STL, rotates printable parts to print orientation, runs the fit checks and renders the PNGs. |
| `stl/*.stl` | **Print-ready STLs**, already rotated for printing (table in section 5) |
| `stl/posed/*.stl` | The same parts in the assembled position, plus each internal component as a block, for the fit checks |
| `renders/*.png` | Renders (OpenSCAD preview) |
| `fit_report.json`, `check_log.txt` | Fit-check results (section 6) |
| `concepts/` | The three shape concepts you chose from |
| `tools/venv` | Python with trimesh/manifold3d for the checks. OpenSCAD 2021.01 is already installed at `C:\Program Files\OpenSCAD`. |

To rebuild everything after changing a dimension (about 1 minute):

```powershell
cd "G:\PROJECTS\my ai\hardware\3d"; .\tools\venv\Scripts\python build.py all
```

## 2. The design

### Prototype pod: 46.2 × 32.8 × 13.6 mm, about 20 g with parts

| | |
|---|---|
| Shell | Body ~5.9 g + lid ~3.9 g + cap 0.1 g of PETG |
| Walls | 1.6 mm sides and top. The floor is 2.0 mm, because the mount slot is cut into it. |
| Top face | 2 mic ports (Ø1.0 mm holes in Ø5 mm mesh recesses, 17.7 mm apart) and the LED light pipe |
| +Y long side | Orange button (Ø5 mm stem, 0.3 mm proud). You press it by pinching the pod's edges. That works in every attachment and is hard to press by accident in a pocket. |
| USB-C end (X = 0) | USB-C opening, with a 12.6 × 7 mm recess 0.8 mm deep so the cable's plug body reaches the socket |
| Other end | Slide-switch lever in a finger recess. The lever stays inside the outline, so it doesn't snag. |
| Back | The mount slot. Without an attachment the back is flat, so the pod slips into a pocket. |

**Inside layout (prototype).** Coordinates: X runs from the USB end, Y = 0 is the centreline, Z runs up from the back.

| Part | Where | How it's held |
|---|---|---|
| XIAO nRF52840 | USB end, +Y side. PCB at Z 3.0–4.0 on four 1 mm stand-offs (room for the BAT wires underneath). USB-C sits at the end wall. | End-stop rib, the USB port and foam tape |
| APL601040 LiPo (6×10×40) | Lying flat along the −Y wall, Z 2–8 | Kapton wrap and foam tape |
| INMP441 A / B | Under the lid at X 11.8 and X 29.5, Y 3.3. Port faces up through the lid. | Locating ring in the lid, 0.8 mm foam gasket ring, a dot of glue |
| 6 mm tactile switch | +Y wall at X 37, actuator facing out | Printed backer block behind it |
| Slide switch | End wall, on a 1.2 mm pedestal | Glue (CA) |
| 10 mm vibration motor | Floor at X 29.6, under mic B | Printed locating ring and its own adhesive |
| LED | 1.75 mm clear filament light pipe in a tube that drops from the lid toward the XIAO's RGB LED | Push fit |

![layout](renders/layout_proto.png)
![exploded](renders/exploded_proto.png)

### The common mount: slide rail with a positive snap latch

- **Slot in the pod back:**
  - 26 mm long, open at the switch end, closed at its inner end (the end stop)
  - a 45° dovetail: 9.0 mm mouth, 10.6 mm wide at the ceiling, 1.2 mm deep, with a 0.4 mm vertical land at the mouth so there's no knife edge
- **Latch:** a pocket 3.4–7.2 mm in from the open end.
- **Tongue on every attachment:** the same dovetail, 0.25 mm clearance per side (≈0.18 mm measured square to the flank) and 0.2 mm above.
- **Latch arm:** a 5 × 1.6 mm arm, cut free from the tongue, carries a 0.85 mm catch bump. The bump has a ramp on the leading side and a vertical face on the trailing side. The arm continues 6 mm past the pod as a ridged **thumb tab**.

**Putting it on and taking it off:**
- **On:** start the slot over the tongue tip and slide the pod toward the tab until it clicks.
- **Off:** press the tab down about 2.3 mm and slide the pod toward its USB end.
- The slot is the same on the prototype and the production pod, measured from the slot's open end. So **every attachment fits both pods.**

![slide-on](renders/mount_slide_back.png)

**Why the slide rail (and not twist-lock or magnets):**
- The dovetail can't be pulled straight off.
- The latch stops it sliding off.
- Releasing needs two deliberate actions at once (press, then slide).
- It prints in PETG with no supports and needs nothing bought.

**Retention force.** Estimates from `build.py`; verify with a luggage scale:

| Load | Estimate | Limited by |
|---|---|---|
| Pull straight off the back | **~900 N** | Shear at the roots of the 1.2 mm dovetail lips over 26 mm (15 MPa, the strength between layers) |
| Slide off with the latch engaged | **~280 N** if the catch face prints square. **~20 N (2 kg)** if it prints with ~10° of draft (the arm gets cammed down). | Catch bump shear / arm stiffness |
| Thumb press to release | **~2.1 N**, about 2.3 mm of travel | Arm bending (strain 1.15%, well under PETG's ~2.5–4% yield). An over-travel window under the tab protects it. |
| Pod weight | ~0.2 N | — |

**Risk of accidental release: low.**
- Release needs the tab pressed **and** the pod slid toward its USB end at the same time.
- A snag on a sleeve or seatbelt does one or the other, rarely both.
- On the **clip**, gravity pulls the pod toward the release direction, so the latch carries the pod's weight (0.2 N against ≥20 N).
- On the **pendant**, gravity also pulls toward the release direction (the USB end hangs down), and the latch holds it the same way.

The weak point is the print quality of the catch face. **Test the slot coupon first** (section 5): if the pod pulls off the latch with less than ~1 kg on a luggage scale, increase `bump_h` by 0.1 mm or print the attachment slower.

### Attachments: all use the same tongue and latch

| STL | What | Notes |
|---|---|---|
| `clip.stl` | Shirt or pocket clip | 2 mm PETG leaf clip, ~31 mm long, slightly preloaded, flared lip, grip ridges. The pod hangs USB end down. |
| `magclip.stl` + `magbacker.stl` | Collar **magnet** clip, holds through fabric | Needs 4× 10×2 mm N52 discs, **which you don't own yet**. Not bought. |
| `pendant.stl` | Pendant / necklace | Ø3.2 mm bail for a cord or thin chain. It sits above the thumb tab, so the pod hangs with mics facing out. |
| `watch18/20/22.stl` | Mount for **your existing watch strap** | 4 mm tall tunnel. Thread the strap's free end through it (no tools). Pick the one that matches your strap width. |
| `band_proto.stl`, `band_prod.stl` | **Own band** | Watch-style lugs for any **20 mm** quick-release strap or NATO strap. Spring-bar holes are Ø1.1 mm. |
| `slot_coupon.stl` | Slot test piece | Prints in about 15 minutes. Test the slide fit and click with any attachment before printing the pod. |

![clip](renders/in_clip.png) ![pendant](renders/in_pendant.png)
![watch strap](renders/in_watch_strap.png) ![band](renders/in_band.png)

**Mic ports stay clear in every attachment:**
- Ports are on the **top** face, and every attachment mounts on the **back**, so the ports always face away from the body.
- Fit check: a 77° cone above each port, 15 mm tall, hits **0 mm³** of every attachment, on both pods.
- In a pocket nothing can guarantee clear ports. Expect muffled audio there (as in risk 1 of the components file).

### Production concept: 31 × 18 × 10.6 mm, shell ≈2.1 g in MJF PA12

![production](renders/pod_production.png) ![production layout](renders/layout_production.png)

**Stack, bottom to top:**
1. 2.0 mm floor, which holds the same mount slot
2. 501020 cell (5 × 10 × 20 mm, ~60 mAh)
3. 0.8 mm PCB, 26 × 10 mm, resting on the cell
4. Top-side parts (≤1.0 mm)
5. 1.0 mm top

**Other layout points:**
- The USB-C mid-mount socket sits at the end where there's no cell. It decides the inside height.
- The side-push switch (≤1.2 mm tall) is on the PCB edge, so the button is on the side, like the prototype.

**Two changes from the components file** (decide when you lay out the PCB):
1. **The size grows from 25 × 12 × 9 to 31 × 18 × 10.6 mm.** About 1.2 mm of height comes from the universal mount slot. Most of the extra width is the 10.6 mm slot plus walls. In return, the production pod fits every prototype attachment.
   - The 18 mm width leaves room for a **501520 cell (~85 mAh) at no extra size**, about +40% recording time.
2. **Parts on the top side of the PCB, with top-port PDM mics.** This saves ~1 mm compared with bottom-port mics on the underside. The ports go straight up through the top (Ø0.8 mm). If you keep bottom-port mics, add ~1 mm of height.

## 3. Fit-check results

The full output is in `check_log.txt` and `fit_report.json`.

| Check | Result |
|---|---|
| All 15 STLs watertight | ✅ |
| Wall thickness, 1st percentile (inward rays, sharp edges excluded) | Body 0.80 mm, lid 0.80 mm, attachments 0.71–0.82 mm. The median is the design wall (1.6 / 1.2 / 3.4 mm). The only spots under 0.8 mm are the 45° dovetail lips near their tips (0.25–0.5 mm). That's expected for a dovetail; the lip root is 1.2 mm. |
| Prototype components vs shell | **0 mm³ interference** for all 10 parts. Seated parts touch their stand-offs; free clearances are USB 0.10 mm and mics 0.20 mm. |
| Component vs component | No overlaps |
| Lid vs body | 0 mm³ when closed. The 0.3 mm snap bumps sit in 0.35 mm grooves. |
| Production components vs shell | 0 mm³. Tightest clearance is cell and USB at 0.07 mm. Fine for a concept; re-check against real part drawings. |
| Pod ↔ each attachment (10 combinations) | **0 mm³ interference.** Tongue-in-slot gap 0.14–0.15 mm. Mic-port and USB-plug keep-out zones: 0 mm³ hit. |

**What the checks don't cover:**
- Real part sizes. They're datasheet or typical values; see section 7.
- Wiring volume.
- Print shrink.
- Whether the snap and latch feel right. Print the coupon.

## 4. Print settings (Bambu Studio, 0.4 mm nozzle, PETG)

| Setting | Value |
|---|---|
| Filament profile | Bambu PETG HF / Generic PETG. Black for the pod, orange for the cap. |
| Layer height | **0.16 mm** for the pod and cap; 0.2 mm is fine for attachments |
| Walls | 4 loops (fills the 1.6 mm walls solid). Top/bottom 5 layers. |
| Infill | 30% gyroid (only the thick attachment plates actually get infill) |
| Supports | **None.** All overhangs are ≤45°; the slot ceiling (10.6 mm) and the strap tunnel roof (≤22.8 mm) are bridges. |
| Plate | **Textured PEI.** The lid prints top-face-down, so the top gets the textured matte finish. Use glue stick on smooth PEI with PETG. |
| Seam | Aligned, back |
| Brim | 3 mm on the parts printed on their side (clip, pendant, band). They stand 20–25 mm tall. |
| Cooling / speed | Profile default. Slow outer walls to ~60 mm/s on the coupon and attachments so the catch face prints crisp. |

## 5. Print order and orientation

The STLs in `stl/` are already rotated for printing.

1. **`slot_coupon.stl` + `pendant.stl`.** Check the tongue slides in smoothly and clicks, and the tab releases it.
   - Too tight: raise `fit_side` to 0.30.
   - Wobbly: lower it to 0.20.
   - Then rebuild.
2. `proto_body.stl`: back face on the plate. Dry-fit the XIAO and a USB-C cable before printing the lid.
3. `proto_lid.stl`: top face down on the textured plate.
4. `proto_cap.stl` in orange: flange down.
5. The attachments you want:
   - clip, pendant and band print on their side
   - watch mounts and the magnet clip print flat

## 6. Assembly order (prototype)

1. Glue a disc of acoustic mesh into each **Ø5 mm recess on the lid's top** with a thin ring of CA, keeping glue off the centre.
2. Cut two foam gasket rings from 0.8 mm foam tape: 13.6 mm outside, 3 mm hole. Stick one to the port face of each INMP441, then press each board into its lid ring with the port over the lid hole. Tack it with hot glue at the ring edge.
3. Cut ~8.5 mm of **clear 1.75 mm filament**. Push it into the lid's LED hole, flush with the top, and sand it lightly.
   - Black PETG won't pass light.
   - If you have no clear filament, leave the hole open or fill it with clear hot glue.
4. Put the orange cap into the button hole **from the inside** (the flange stays inside). Seat the tactile switch against the backer block with its actuator on the cap, and fix it with CA.
5. Glue the slide switch onto its pedestal with the lever in the end-wall slot. Check it moves both ways.
6. (Optional) Stick the vibration motor in its ring.
7. Wrap the battery in Kapton and stick it along the −Y wall with foam tape. **The battery switch stays OFF.**
8. Wire everything per section 1e of `echo_pod_components.md`. Keep the I2S wires under 5–6 cm and route them along the walls.
9. Put the XIAO on its stand-offs with USB-C in the port, and fix it with thin foam tape. Plug a cable in once to confirm it seats.
10. Fold the mic wires, line the lid up with the pry notch on the −Y side, and press until all 4 snaps click. To open, put a fingernail in the notch.
11. Slide onto any attachment: tongue into the slot from the switch end until it clicks. **To release:** press the ridged tab and slide the pod toward its USB end.

## 7. Measure with calipers before printing

Edit the variable in `echo_pod.scad`, then run `build.py all`.

| Measure | Variable(s) | Assumed |
|---|---|---|
| XIAO PCB length × width × thickness | `xiao_l`, `xiao_w`, `xiao_pcb` | 21 × 17.8 × 1.0 |
| USB-C height above the PCB; how far it sticks out past the PCB edge | `usb_h`, `usb_over` | 3.2, 0.6 |
| Tallest XIAO part (shield can) above the PCB | `xiao_parts_h` | 2.5 |
| **XIAO RGB LED position**: from the USB-end edge, and sideways from the board centreline toward the +Y side | `led_dx`, `led_dy` | 3.0, 6.6. **Least certain; check first.** |
| INMP441 board diameter | `mic_d` | 14.0 |
| INMP441 thickness from port face to the back of the solder joints/wires | `mic_stack` | 3.1 |
| Whether the INMP441 sound hole is at the board centre | (move `mic_A`/`mic_B` if not) | centred |
| Battery incl. tape + protection board, and where the wires exit | `bat_l`, `bat_w`, `bat_t` | 40 × 10 × 6 |
| Tactile switch: body height and total height including the round top | `btn_body_d`, `btn_total` | 3.5, 5.0 |
| Slide switch: body L × D × H, lever length, lever travel | `sw_l`, `sw_d`, `sw_h`, `sw_lever`, `sw_travel` | 8.6 × 3.6 × 3.5, 4.0, 2.0 |
| Vibration motor diameter × thickness | `vib_d`, `vib_t` | 10 × 2.7 |
| Your watch-strap width and thickness | pick `watch18/20/22`; `strap_t` | tunnel 4.0 high |
| USB-C cable plug body (width × height) | `usb_recess_w/h` | 12.6 × 7.0 |

## 8. Open items

- **Not printed or tested yet.** After the first prints, expect to tune `fit_side`, `fit_press`, `snap_bump` and `bump_h`.
- **Shape trade-off.** The plan corners went from 6 mm to 4 mm so the rectangular XIAO and battery fit with 1.6 mm walls. The production pod, with smaller parts, keeps 5 mm corners.
- **Magnet clip.** It needs magnets you don't have. Everything else uses only what you own, plus the mesh and foam tape already in the components list.
- **Production design.** It's a concept: the real PCB layout and part drawings will move things. The interface (slot) dimensions must not change, or older attachments stop fitting.
