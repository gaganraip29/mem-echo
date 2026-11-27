// =====================================================================
//  Echo Pod  -  modular wearable recorder enclosure (parametric)
//  OpenSCAD 2021.01+.   Units: mm.
//
//  Frames
//   * Pod frame: X = length (X=0 is the USB-C end), Y = width (centred),
//     Z = height (Z=0 is the BACK face that mounts on attachments,
//     mic ports are on the TOP face at Z = H).
//   * Interface frame (attachments): origin at the OPEN end of the pod's
//     back slot, x<0 runs into the pod. Mounted pose = translate([L,0,0]).
//
//  Select what to build with  -D part="..."  (see the list at the bottom).
// =====================================================================

part = "assembly_proto";
$fn  = 48;
eps  = 0.01;

// ---------------- Printer / tolerances (Bambu, 0.4 mm nozzle, PETG) ----
nozzle     = 0.4;
fit_side   = 0.25;  // dovetail clearance per side, horizontal
fit_top    = 0.20;  // tongue top to slot ceiling
fit_press  = 0.15;  // lid plug, pockets
snap_bump  = 0.30;  // lid snap bump height

// ---------------- Common mount interface (same on every pod) ------------
slot_len     = 26.0;   // slot length from the open end (closed end = stop)
slot_mouth   = 9.0;    // width at the back face
slot_depth   = 1.2;
slot_land    = 0.4;    // vertical land at the mouth (no knife edge)
slot_lip     = slot_depth - slot_land;   // 0.8 undercut per side (45 deg)
slot_base    = slot_mouth + 2*slot_lip;  // 10.6 at the ceiling
slot_chamfer = 0.6;    // lead-in at the open end
skin_over_slot = 0.8;  // pod floor above the slot ceiling
pocket_x0 = 3.4;       // latch pocket, measured from the open end
pocket_x1 = 7.2;
pocket_w  = 5.8;
tongue_gap_end = 0.15; // tongue tip to slot closed end

arm_w      = 5.0;      // latch arm (cut out of the tongue + plate)
arm_slit   = 0.6;
arm_root   = 20.0;     // root distance from the open end
arm_tab    = 6.0;      // thumb tab sticks out this far past the pod
arm_bottom = -0.6;     // arm underside (arm is 1.6 mm thick)
bump_x0    = 3.6;      // vertical catch face (from open end)
bump_x1    = 6.8;      // ramp start
bump_ramp  = 1.6;
bump_h     = 0.85;     // above the tongue top
relief_root = 0.25;    // gap under the arm at the root ...
relief_tab  = 2.90;    // ... and at the tab (also acts as over-travel stop)

plate_t    = 3.4;      // attachment base plate thickness
plate_w    = 20.0;
plate_r    = 3.0;
plate_front = slot_len + 1.0;    // plate runs from x=-27 ...
plate_back  = arm_tab + 0.8;     // ... to x=+6.8

// ---------------- Prototype pod (XIAO + APL601040) ----------------------
wall    = 1.6;
floor_t = slot_depth + skin_over_slot;   // 2.0
top_t   = 1.6;
skirt   = 1.0;           // lid side wall below its inner top surface
in_l = 43.0;  in_w = 29.6;  in_h = 10.0;
P_L = in_l + 2*wall;            // 46.2
P_W = in_w + 2*wall;            // 32.8
P_H = floor_t + in_h + top_t;   // 13.6
P_rc = 4.0;  P_rb = 1.2;  P_rt = 2.0;   // plan corner, bottom edge, top edge radii
plug_h = 2.0;  plug_t = 1.0;
P_in_top = floor_t + in_h;      // 12.0 (lid underside)
P_zs     = P_in_top - skirt;    // 11.0 (body / lid split)

// XIAO nRF52840 (measure yours!)
xiao_l = 21.0; xiao_w = 17.8; xiao_pcb = 1.0; xiao_parts_h = 2.5;
xiao_stand = 1.0;        // gap under the XIAO for the BAT wires
usb_w = 8.94; usb_h = 3.2; usb_d = 7.35; usb_over = 0.6;
xiao_x0 = wall + usb_over + 0.1;
xiao_y0 = in_w/2 - 0.8 - xiao_w;
xiao_z0 = floor_t + xiao_stand;
usb_cy  = xiao_y0 + xiao_w/2;
usb_cz  = xiao_z0 + xiao_pcb + usb_h/2;
usb_hole_w = 9.6;  usb_hole_h = 3.9;
usb_recess_w = 12.6; usb_recess_h = 7.0; usb_recess_d = 0.8;
led_dx = 3.0;  led_dy = 6.6;     // RGB LED from the XIAO's USB edge / centre
led_x = xiao_x0 + led_dx;  led_y = usb_cy + led_dy;
led_hole = 1.9;  led_tube_od = 3.6;  // 1.75 mm clear filament light pipe

// Battery APL601040 (6 x 10 x 40)
bat_l = 40; bat_w = 10; bat_t = 6;
bat_x0 = wall + 1.2;  bat_y0 = -in_w/2 + 0.5;

// INMP441 boards (round), port at the board centre
mic_d = 14.0;  mic_stack = 3.1;  gasket_t = 0.8;
mic_A = [11.8, 3.3];  mic_B = [29.5, 3.3];
mic_port_d = 1.0;  mesh_d = 5.0;  mesh_t = 0.4;
mic_ring_t = 0.8;  mic_ring_h = 1.2;

// 6 mm tactile switch on the +Y side wall, orange cap
btn_x = 37.0;  btn_z = 5.3;
btn_body = 6.0;  btn_body_d = 3.5;  btn_total = 5.0;  btn_act_d = 3.5;
cap_stem_d = 5.0;  cap_hole_d = 5.4;  cap_flange = [7.6, 6.2];
cap_flange_t = 0.8;  cap_proud = 0.3;

// SPDT slide switch (SS12D00 class) on the +X end wall
sw_l = 8.6; sw_d = 3.6; sw_h = 3.5; sw_lever = 4.0; sw_lever_w = 1.5;
sw_travel = 2.0;
sw_y0 = 0.0;  sw_z0 = 3.2;
sw_x1 = P_L - 0.4 - sw_lever;      // body front face

// 10 mm coin vibration motor (optional)
vib_d = 10.0; vib_t = 2.7;  vib_c = [29.6, 1.6];

// ---------------- Production concept (custom nRF52833 board) -------------
R_wall = 1.2;  R_top = 1.0;  R_floor = floor_t;
R_plug_h = 0.8;  R_plug_t = 0.6;
R_L = 31.0;  R_W = 18.0;
R_cell = [20, 10, 5];       // 501020 ~60 mAh (a 501520 ~85 mAh also fits)
R_pcb  = [26, 10, 0.8];
R_parts_h = 1.0;            // top-side parts incl. top-port PDM mics
R_in_h = 0.2 + R_cell[2] + R_pcb[2] + 1.6;   // USB-C mid-mount (half above PCB) sets this
R_H  = R_floor + R_in_h + R_top;             // 10.8
R_rc = 5.0;  R_rb = 1.0;  R_rt = 1.0;
R_in_top = R_floor + R_in_h;
R_zs = R_floor + 0.2 + R_cell[2] + 0.2;      // split at the PCB underside: lid carries PCB-level parts
R_mic_A = [10.5, 1.5];  R_mic_B = [25.5, 1.5];
R_led = [17.5, -4.0];
R_btn_x = 18.0;
R_tact = [3.5, 2.9, 1.2];   // low-profile side-push

// ---------------- Attachments ------------------------------------------
clip_leaf_t = 2.0;  clip_leaf_w = 12.0;  clip_len = 31.0;  clip_gap0 = 0.8;
mag_d = 10.0;  mag_t = 2.0;     // 10x2 mm N52 discs (not owned yet)
bail_od = 6.0;  bail_id = 3.2;  bail_len = 10.0;
strap_t = 4.0;  strap_clear = 0.8;  strap_floor = 1.4;  strap_wall = 1.6;
band_w = 20.0;  lug_t = 2.2;  lug_h = 3.4;  springbar_d = 1.1;

// =====================================================================
//  Helpers
// =====================================================================
module rrect2(l, w, r) { translate([r, r]) offset(r) square([l-2*r, w-2*r]); }
module rrectc(l, w, r) { translate([-l/2, -w/2]) rrect2(l, w, r); }

// Rounded tile: plan corners rc, bottom edge round rb, top edge round rt
module rtile(l, w, h, rc, rb, rt) {
  hull() for (sx=[-1,1], sy=[-1,1])
    translate([l/2 + sx*(l/2-rc), sy*(w/2-rc), 0])
      rotate_extrude() hull() {
        translate([rc-rb, rb]) circle(rb, $fn=24);
        translate([rc-rt, h-rt]) circle(rt, $fn=24);
        square([eps, h]);
      }
}

// ---------- interface geometry (interface frame) ----------
module dovetail2d(m, b, d) {
  polygon([[-m/2,-1],[m/2,-1],[m/2,slot_land],[b/2,d],[-b/2,d],[-m/2,slot_land]]);
}
module slot_cut() {
  // the slot, cut out of a pod (in the interface frame)
  translate([-slot_len, 0, 0]) rotate([90,0,90])
    linear_extrude(slot_len + 1) dovetail2d(slot_mouth, slot_base, slot_depth);
  // lead-in chamfer at the open end
  hull() {
    translate([-eps, -slot_mouth/2 - slot_chamfer, -1]) cube([1, slot_mouth + 2*slot_chamfer, 1 + eps]);
    translate([-slot_chamfer, -slot_mouth/2, -1]) cube([eps, slot_mouth, 1]);
  }
  // latch pocket (through the skin into the cavity)
  translate([-pocket_x1, -pocket_w/2, slot_depth - eps])
    cube([pocket_x1 - pocket_x0, pocket_w, skin_over_slot + 2*eps]);
}

function tongue_top() = slot_depth - fit_top;   // 1.0
module tongue() {
  m = slot_mouth - 2*fit_side;
  t = tongue_top();
  f = 0.25;                       // small vertical flat instead of a knife edge
  wt = m + 2*(t - f - slot_land);
  L = slot_len - tongue_gap_end;
  difference() {
    translate([-L, 0, 0]) rotate([90,0,90]) linear_extrude(L)
      polygon([[-m/2,-eps],[m/2,-eps],[m/2,slot_land],[wt/2,t-f],[wt/2,t],
               [-wt/2,t],[-wt/2,t-f],[-m/2,slot_land]]);
    // tip lead-in
    translate([-L, 0, t]) rotate([0,45,0]) cube([1.2, 20, 1.2], center=true);
  }
}
module arm_channel() {          // removed from tongue + plate around the arm
  rz = function_relief_bottom(arm_tab + 0.8);
  hull() {
    translate([-arm_root, -arm_w/2 - arm_slit, arm_bottom - relief_root]) cube([eps, arm_w + 2*arm_slit, 3]);
    translate([arm_tab + 0.8, -arm_w/2 - arm_slit, rz]) cube([eps, arm_w + 2*arm_slit, 4]);
  }
  // open window under the thumb tab (no paper-thin skin left)
  translate([-1, -arm_w/2 - arm_slit, -plate_t - 1]) cube([arm_tab + 1.8, arm_w + 2*arm_slit, plate_t + 1 + arm_bottom]);
}
function function_relief_bottom(x) =
  arm_bottom - (relief_root + (relief_tab - relief_root) * (x + arm_root) / (arm_root + arm_tab));
module latch_arm() {
  t = tongue_top();
  translate([-arm_root - eps, -arm_w/2, arm_bottom]) cube([arm_root + arm_tab, arm_w, t - arm_bottom]);
  // catch bump: ramp faces the tongue tip, vertical face toward the tab
  translate([0, (arm_w - 0.6)/2, 0]) rotate([90,0,0]) linear_extrude(arm_w - 0.6)
    polygon([[-bump_x1, t - eps], [-bump_x1 + bump_ramp, t + bump_h],
             [-bump_x0, t + bump_h], [-bump_x0, t - eps]]);
  // grip ridges on the thumb tab
  for (x = [1.6, 3.2, 4.8]) translate([x, 0, t]) rotate([90,0,0])
    cylinder(r=0.45, h=arm_w, center=true, $fn=16);
}
// Generic plate with tongue + latch. ext_front/back extend the plate.
module base_plate(w=plate_w, front=plate_front, back=plate_back, t=plate_t) {
  difference() {
    union() {
      translate([-front, -w/2, -t]) linear_extrude(t) rrect2(front + back, w, plate_r);
      tongue();
    }
    arm_channel();
  }
  latch_arm();
}

// =====================================================================
//  Generic pod shell
// =====================================================================
module shell_body(L, W, H, rc, rb, rt, wl, fl, zs, ph=plug_h) {
  difference() {
    intersection() {
      rtile(L, W, H, rc, rb, rt);
      translate([-1, -W, -1]) cube([L + 2, 2*W, zs + 1]);
    }
    translate([wl, -(W/2 - wl), fl]) linear_extrude(H) rrect2(L - 2*wl, W - 2*wl, rc - wl);
    translate([L, 0, 0]) slot_cut();
    // snap grooves for the lid plug
    for (x = [L*0.3, L*0.7], s = [-1, 1])
      hull() for (dx = [-3, 3]) translate([x + dx, s*(W/2 - wl - 0.25), zs - min(1.2, ph/2)]) sphere(r=0.6, $fn=16);
    // pry notch
    translate([L/2 - 3, -W/2 - 1, zs - 0.8]) cube([6, wl + 0.4, 1]);
  }
}
module shell_lid(L, W, H, rc, rb, rt, wl, top, zs, ph=plug_h, pt=plug_t) {
  intop = H - top;
  difference() {
    intersection() {
      rtile(L, W, H, rc, rb, rt);
      translate([-1, -W, zs]) cube([L + 2, 2*W, H]);
    }
    translate([wl, -(W/2 - wl), zs - 1]) linear_extrude(intop - zs + 1) rrect2(L - 2*wl, W - 2*wl, rc - wl);
  }
  // plug ring that locates the lid inside the body
  translate([wl, -(W/2 - wl), zs - ph]) linear_extrude(intop - zs + ph)
    difference() {
      translate([fit_press, fit_press]) rrect2(L - 2*wl - 2*fit_press, W - 2*wl - 2*fit_press, rc - wl - fit_press);
      translate([fit_press + pt, fit_press + pt])
        rrect2(L - 2*wl - 2*(fit_press + pt), W - 2*wl - 2*(fit_press + pt), rc - wl - fit_press - pt);
    }
  // above the split the ring merges with the skirt (no hidden slit)
  translate([wl, -(W/2 - wl), zs]) linear_extrude(intop - zs + 0.05)
    difference() {
      translate([-0.05, -0.05]) rrect2(L - 2*wl + 0.1, W - 2*wl + 0.1, rc - wl + 0.05);
      translate([fit_press + pt, fit_press + pt])
        rrect2(L - 2*wl - 2*(fit_press + pt), W - 2*wl - 2*(fit_press + pt), rc - wl - fit_press - pt);
    }
  for (x = [L*0.3, L*0.7], s = [-1, 1])
    hull() for (dx = [-2.5, 2.5])
      translate([x + dx, s*(W/2 - wl - fit_press - 0.6 + snap_bump), zs - min(1.2, ph/2)]) sphere(r=0.6, $fn=16);
}

// =====================================================================
//  PROTOTYPE pod
// =====================================================================
module proto_body() {
  difference() {
    union() {
      shell_body(P_L, P_W, P_H, P_rc, P_rb, P_rt, wall, floor_t, P_zs);
      // XIAO stand-offs
      for (x = [xiao_x0 + 1.2, xiao_x0 + xiao_l - 1.2], y = [xiao_y0 + 1.2, xiao_y0 + xiao_w - 1.2])
        translate([x - 1, y - 1, floor_t - eps]) cube([2, 2, xiao_stand + eps]);
      // XIAO end stop
      translate([xiao_x0 + xiao_l + 0.2, xiao_y0 + 3, floor_t - eps]) cube([0.8, xiao_w - 6, xiao_stand + xiao_pcb + 0.5]);
      // button backer
      translate([btn_x - 3, 7.6, floor_t - eps]) cube([4, 1.4, 5]);
      // slide-switch pedestal
      translate([sw_x1 - sw_d, sw_y0, floor_t - eps]) cube([sw_d, sw_l, sw_z0 - floor_t + eps]);
      // vibration motor locating ring
      translate([vib_c[0], vib_c[1], floor_t - eps]) difference() {
        cylinder(d=vib_d + 1.6, h=0.8 + eps); translate([0,0,-1]) cylinder(d=vib_d + 0.4, h=3); }
    }
    // USB-C port + plug recess
    translate([-1, usb_cy, usb_cz]) rotate([0,90,0]) linear_extrude(wall + 2)
      rotate(90) rrectc(usb_hole_w, usb_hole_h, 1.6);
    translate([-1, usb_cy, usb_cz]) rotate([0,90,0]) linear_extrude(1 + usb_recess_d)
      rotate(90) rrectc(usb_recess_w, usb_recess_h, 3.2);
    // button hole + shallow ring recess
    translate([btn_x, P_W/2 + 1, btn_z]) rotate([90,0,0]) cylinder(d=cap_hole_d, h=wall + 2);
    translate([btn_x, P_W/2 + 1, btn_z]) rotate([90,0,0]) cylinder(d=cap_hole_d + 1.6, h=1 + 0.4);
    // slide-switch lever slot + finger recess
    lv_y = sw_y0 + sw_l/2;  lv_z = sw_z0 + sw_h/2;
    translate([P_L - wall - 1, lv_y - (sw_travel/2 + sw_lever_w/2 + 0.35), lv_z - 1.1])
      cube([wall + 2, sw_travel + sw_lever_w + 0.7, 2.2]);
    translate([P_L - 1.0, lv_y, lv_z]) rotate([0,90,0]) linear_extrude(2)
      rotate(90) rrectc(7.2, 4.4, 2.0);
  }
}
module proto_lid() {
  difference() {
    union() {
      shell_lid(P_L, P_W, P_H, P_rc, P_rb, P_rt, wall, top_t, P_zs);
      // mic locating rings
      for (m = [mic_A, mic_B]) translate([m[0], m[1], P_in_top - mic_ring_h]) difference() {
        cylinder(d=mic_d + 0.4 + 2*mic_ring_t, h=mic_ring_h + eps);
        translate([0,0,-1]) cylinder(d=mic_d + 0.4, h=mic_ring_h + 2);
      }
      // LED light-pipe tube
      translate([led_x, led_y, xiao_z0 + xiao_pcb + 1.4]) cylinder(d=led_tube_od, h=P_in_top - (xiao_z0 + xiao_pcb + 1.4) + eps);
    }
    for (m = [mic_A, mic_B]) {
      translate([m[0], m[1], P_in_top - 1]) cylinder(d=mic_port_d, h=top_t + 2, $fn=24);
      translate([m[0], m[1], P_H - mesh_t]) cylinder(d=mesh_d, h=1);
    }
    translate([led_x, led_y, 0]) cylinder(d=led_hole, h=P_H + 1, $fn=24);
  }
}
module proto_cap() {   // orange button cap (pod frame, installed pose)
  y_in = P_W/2 - wall;
  translate([btn_x, 0, btn_z]) {
    translate([0, y_in, 0]) rotate([-90,0,0]) cylinder(d=cap_stem_d, h=wall + cap_proud - 0.2);
    translate([0, y_in + wall + cap_proud - 0.2, 0]) rotate([-90,0,0])
      scale([1,1,0.4]) sphere(d=cap_stem_d - 0.2);   // slight dome
    translate([-cap_flange[0]/2, y_in - cap_flange_t, -cap_flange[1]/2]) cube([cap_flange[0], cap_flange_t, cap_flange[1]]);
  }
}
// ---- prototype components (for layout + fit checks) ----
module comp(name) {
  if (name == "xiao") color([0.1,0.35,0.6]) {
    translate([xiao_x0, xiao_y0, xiao_z0]) cube([xiao_l, xiao_w, xiao_pcb]);
    translate([xiao_x0 + 9, xiao_y0 + 2, xiao_z0 + xiao_pcb]) cube([10, xiao_w - 4, xiao_parts_h]);
  }
  if (name == "usb") color([0.75,0.75,0.78])
    translate([xiao_x0 - usb_over, usb_cy - usb_w/2, xiao_z0 + xiao_pcb]) cube([usb_d, usb_w, usb_h]);
  if (name == "battery") color([0.85,0.7,0.2])
    translate([bat_x0, bat_y0, floor_t]) cube([bat_l, bat_w, bat_t]);
  if (name == "micA" || name == "micB") color([0.15,0.5,0.25]) {
    m = name == "micA" ? mic_A : mic_B;
    translate([m[0], m[1], P_in_top - gasket_t - mic_stack]) cylinder(d=mic_d, h=mic_stack);
  }
  if (name == "gasketA" || name == "gasketB") color([0.3,0.3,0.3]) {
    m = name == "gasketA" ? mic_A : mic_B;
    translate([m[0], m[1], P_in_top - gasket_t]) difference() {
      cylinder(d=mic_d - 0.4, h=gasket_t); translate([0,0,-1]) cylinder(d=3, h=3); }
  }
  if (name == "button") color([0.2,0.2,0.2]) {
    yb = P_W/2 - wall - cap_flange_t - btn_total;
    translate([btn_x - btn_body/2, yb, btn_z - btn_body/2]) cube([btn_body, btn_body_d, btn_body]);
    translate([btn_x, yb + btn_body_d, btn_z]) rotate([-90,0,0]) cylinder(d=btn_act_d, h=btn_total - btn_body_d);
  }
  if (name == "switch") color([0.6,0.6,0.62]) {
    translate([sw_x1 - sw_d, sw_y0, sw_z0]) cube([sw_d, sw_l, sw_h]);
    translate([sw_x1 - eps, sw_y0 + sw_l/2 - sw_lever_w/2 + sw_travel/2, sw_z0 + sw_h/2 - sw_lever_w/2])
      cube([sw_lever, sw_lever_w, sw_lever_w]);
  }
  if (name == "motor") color([0.7,0.7,0.7])
    translate([vib_c[0], vib_c[1], floor_t]) cylinder(d=vib_d, h=vib_t);
  if (name == "lightpipe") color([1,1,0.8,0.7])
    translate([led_x, led_y, xiao_z0 + xiao_pcb + 0.8]) cylinder(d=1.75, h=P_H - (xiao_z0 + xiao_pcb + 0.8));
}
proto_comps = ["xiao","usb","battery","micA","micB","gasketA","gasketB","button","switch","motor","lightpipe"];

// =====================================================================
//  PRODUCTION concept (MJF PA12 shell, custom board)
// =====================================================================
R_cell_pos = [R_L - R_wall - 1.0 - R_cell[0], -R_cell[1]/2, R_floor + 0.2];
R_pcb_z = R_cell_pos[2] + R_cell[2] + 0.2;
R_pcb_pos = [R_wall + 1.2, -R_pcb[1]/2, R_pcb_z];
R_usb_cz = R_pcb_z + R_pcb[2]/2;
module prod_body() {
  difference() {
    union() {
      shell_body(R_L, R_W, R_H, R_rc, R_rb, R_rt, R_wall, R_floor, R_zs, R_plug_h);
    }
    prod_ports();
  }
}
module prod_ports() {
  translate([-1, 0, R_usb_cz]) rotate([0,90,0]) linear_extrude(R_wall + 2) rotate(90) rrectc(9.4, 3.6, 1.6);
  translate([R_btn_x, R_W/2 + 1, R_pcb_z + R_pcb[2] + R_tact[2]/2]) rotate([90,0,0]) cylinder(d=1.6, h=R_wall + 2);
}
module prod_lid() {
  difference() {
    shell_lid(R_L, R_W, R_H, R_rc, R_rb, R_rt, R_wall, R_top, R_zs, R_plug_h, R_plug_t);
    prod_ports();
    // clear the plug ring around the USB-C receptacle
    translate([R_wall - 0.2, -usb_w/2 - 0.3, R_usb_cz - usb_h/2 - 0.3]) cube([usb_d, usb_w + 0.6, usb_h + 0.6]);
    for (m = [R_mic_A, R_mic_B]) {
      translate([m[0], m[1], 0]) cylinder(d=0.8, h=R_H + 1, $fn=24);
      translate([m[0], m[1], R_H - 0.3]) cylinder(d=4, h=1);
    }
    translate([R_led[0], R_led[1], 0]) cylinder(d=1.2, h=R_H + 1, $fn=24);
  }
}
module prod_comp(name) {
  if (name == "cell") color([0.85,0.7,0.2]) translate(R_cell_pos) cube(R_cell);
  if (name == "pcb") color([0.1,0.4,0.2]) translate(R_pcb_pos) cube(R_pcb);
  if (name == "parts") color([0.15,0.15,0.15]) translate(R_pcb_pos + [9, 1, R_pcb[2]]) cube([R_pcb[0] - 9, R_pcb[1] - 2, R_parts_h]);
  if (name == "usbc") color([0.75,0.75,0.78]) translate([R_wall + 0.1, -usb_w/2, R_usb_cz - usb_h/2]) cube([usb_d, usb_w, usb_h]);
  if (name == "mics") color([0.15,0.5,0.25]) for (m=[R_mic_A, R_mic_B]) translate([m[0]-1.75, m[1]-1.35, R_pcb_z + R_pcb[2]]) cube([3.5, 2.65, 0.98]);
  if (name == "tact") color([0.3,0.3,0.3]) translate([R_btn_x - 1.75, R_pcb[1]/2 - 1.0, R_pcb_z + R_pcb[2]]) cube(R_tact);
}
prod_comps = ["cell","pcb","parts","usbc","mics","tact"];

// =====================================================================
//  ATTACHMENTS (interface frame)
// =====================================================================
module att_clip() {
  base_plate();
  zb = -plate_t;
  // root block at the tab end, leaf running back toward the USB end
  translate([plate_back - 4, -clip_leaf_w/2, zb - clip_gap0 - clip_leaf_t]) cube([4, clip_leaf_w, clip_gap0 + clip_leaf_t + eps]);
  hull() {
    translate([plate_back - 4, -clip_leaf_w/2, zb - clip_gap0 - clip_leaf_t]) cube([eps, clip_leaf_w, clip_leaf_t]);
    translate([plate_back - 4 - clip_len + 3, -clip_leaf_w/2, zb - 0.15 - clip_leaf_t]) cube([eps, clip_leaf_w, clip_leaf_t]);
  }
  // flared lip for easy entry
  hull() {
    translate([plate_back - 4 - clip_len + 3, -clip_leaf_w/2, zb - 0.15 - clip_leaf_t]) cube([eps, clip_leaf_w, clip_leaf_t]);
    translate([plate_back - 4 - clip_len, -clip_leaf_w/2, zb - 1.8 - clip_leaf_t]) cube([eps, clip_leaf_w, clip_leaf_t]);
  }
  // grip ridges under the plate
  for (x = [-22, -16, -10]) translate([x, 0, zb]) rotate([90,0,0]) cylinder(r=0.4, h=clip_leaf_w - 2, center=true, $fn=12);
}
module att_magclip() {
  difference() {
    base_plate(t=plate_t + 0.6);
    for (x = [-21, -8]) translate([x, 0, -plate_t - 0.6 - eps]) cylinder(d=mag_d + 0.3, h=mag_t + 0.1);
  }
}
module att_magbacker() {
  translate([0, 0, 0]) difference() {
    translate([-29, -8, 0]) linear_extrude(3.0) rrect2(29 + 2, 16, 4);
    for (x = [-21, -8]) translate([x, 0, 3.0 - mag_t - 0.1 + eps]) cylinder(d=mag_d + 0.3, h=mag_t + 0.1);
  }
}
module att_pendant() {
  base_plate(back = plate_back + 2);
  // bail tube behind the plate, above the thumb tab
  translate([plate_back + 2 + bail_od/2 - 1.2, 0, -bail_od/2]) rotate([90,0,0]) difference() {
    union() {
      cylinder(d=bail_od, h=bail_len, center=true);
      translate([-bail_od/2, 0, -bail_len/2]) cube([bail_od/2, bail_od/2, bail_len]);
    }
    cylinder(d=bail_id, h=bail_len + 2, center=true);
  }
}
module att_watch(sw) {
  tw = sw + strap_clear;
  w = max(plate_w, tw + 2*strap_wall);
  zb = -plate_t;
  base_plate(w=w);
  difference() {
    translate([-plate_front, -w/2, zb - strap_t - strap_floor]) linear_extrude(strap_t + strap_floor + eps) rrect2(plate_front + plate_back, w, plate_r);
    translate([-plate_front - 1, -tw/2, zb - strap_t]) cube([plate_front + plate_back + 2, tw, strap_t + 0.05]);
  }
}
module att_band(podL) {
  front = podL - 0.5;
  w = band_w + 0.4 + 2*lug_t;
  base_plate(w=w, front=front);
  for (x = [-front + 3.5, plate_back - 3.0])
    difference() {
      for (s=[-1,1]) translate([x - 2.5, s > 0 ? band_w/2 + 0.2 : -band_w/2 - 0.2 - lug_t, -plate_t - lug_h])
        cube([5, lug_t, lug_h + eps]);
      translate([x, 0, -plate_t - lug_h + 1.5]) rotate([90,0,0]) cylinder(d=springbar_d, h=w + 2, center=true, $fn=16);
    }
}

// =====================================================================
//  Scenes for renders
// =====================================================================
col_body = [0.20, 0.20, 0.22];
col_lid  = [0.24, 0.24, 0.26];
col_cap  = [0.95, 0.45, 0.10];
col_att  = [0.62, 0.64, 0.68];
module proto_closed() {
  color(col_body) proto_body();
  color(col_lid) proto_lid();
  color(col_cap) proto_cap();
}
module prod_closed() {
  color(col_body) prod_body();
  color(col_lid) prod_lid();
  color(col_cap) translate([R_btn_x, R_pcb[1]/2 + 1.9 + 0.1, R_pcb_z + R_pcb[2] + R_tact[2]/2]) rotate([-90,0,0]) cylinder(d=1.4, h=R_W/2 + 0.3 - R_pcb[1]/2 - 2.0);
}
module on_att(L) translate([L, 0, 0]) children();
module strap_piece(sw, len=90) color([0.55,0.35,0.22]) translate([-len/2, -sw/2, 0]) cube([len, sw, 3.0]);
// wrist-loop strap: arc of radius R (centreline) in the XZ plane, angles a0..a1
module strap_arc(c, R, w, t, a0, a1) translate(c) rotate([90,0,0])
  linear_extrude(w, center=true) polygon(concat(
    [for (a=[a0:3:a1]) [ (R+t/2)*cos(a), (R+t/2)*sin(a)]],
    [for (a=[a1:-3:a0]) [ (R-t/2)*cos(a), (R-t/2)*sin(a)]]));

// =====================================================================
//  Part selector
// =====================================================================
// Printable STLs (print orientation is described in README)
if (part == "proto_body") proto_body();
if (part == "proto_lid") proto_lid();
if (part == "proto_cap") proto_cap();
if (part == "slot_coupon")   // 15-minute test of the slide fit + latch before printing a pod
  difference() {
    translate([-slot_len - 3, -9, 0]) linear_extrude(floor_t + 1.0) rrect2(slot_len + 3, 18, 2);
    slot_cut();
  }
if (part == "prod_body") prod_body();
if (part == "prod_lid") prod_lid();
if (part == "clip") att_clip();
if (part == "magclip") att_magclip();
if (part == "magbacker") att_magbacker();
if (part == "pendant") att_pendant();
if (part == "watch18") att_watch(18);
if (part == "watch20") att_watch(20);
if (part == "watch22") att_watch(22);
if (part == "band_proto") att_band(P_L);
if (part == "band_prod") att_band(R_L);
// Posed (installed) parts for fit checks
for (c = proto_comps) if (part == str("comp_", c)) comp(c);
for (c = prod_comps) if (part == str("pcomp_", c)) prod_comp(c);
if (part == "posed_proto_clip") on_att(P_L) att_clip();
if (part == "posed_proto_magclip") on_att(P_L) att_magclip();
if (part == "posed_proto_pendant") on_att(P_L) att_pendant();
if (part == "posed_proto_watch20") on_att(P_L) att_watch(20);
if (part == "posed_proto_watch22") on_att(P_L) att_watch(22);
if (part == "posed_proto_band") on_att(P_L) att_band(P_L);
if (part == "posed_prod_clip") on_att(R_L) att_clip();
if (part == "posed_prod_pendant") on_att(R_L) att_pendant();
if (part == "posed_prod_watch20") on_att(R_L) att_watch(20);
if (part == "posed_prod_band") on_att(R_L) att_band(R_L);

// Render scenes
if (part == "assembly_proto") proto_closed();
if (part == "assembly_prod") prod_closed();
if (part == "layout_proto") {
  color(col_body) proto_body();
  for (c = proto_comps) comp(c);
  color(col_cap) proto_cap();
  %proto_lid();
}
if (part == "layout_prod") {
  color(col_body) prod_body();
  for (c = prod_comps) prod_comp(c);
}
if (part == "exploded_proto") {
  color(col_body) proto_body();
  for (c = proto_comps) translate([0,0, (c=="micA"||c=="micB"||c=="gasketA"||c=="gasketB"||c=="lightpipe") ? 14 : 0]) comp(c);
  color(col_cap) translate([0, 6, 0]) proto_cap();
  color(col_lid) translate([0, 0, 22]) proto_lid();
  color(col_att) translate([P_L, 0, -12]) att_clip();
}
if (part == "back_proto") { proto_closed(); }
if (part == "scene_clip") { proto_closed(); color(col_att) on_att(P_L) att_clip(); }
if (part == "scene_pendant") {
  proto_closed(); color(col_att) on_att(P_L) att_pendant();
  color([0.8,0.8,0.8]) translate([P_L + plate_back + 2 + bail_od/2 - 1.2, 0, -bail_od/2]) rotate([90,0,0]) cylinder(d=2.4, h=60, center=true);
}
if (part == "scene_watch") {
  proto_closed(); color(col_att) on_att(P_L) att_watch(20);
  zc = -plate_t - strap_t/2 - 0.2;
  color([0.55,0.35,0.22]) strap_arc([P_L - 10, 0, zc - 32], 32, 20, 2.6, -265, 85);
  color([0.75,0.75,0.78]) translate([P_L - 10, 0, zc - 64 - 6]) cylinder(d=40, h=10);   // the user's watch

}
if (part == "scene_band") {
  proto_closed(); color(col_att) on_att(P_L) att_band(P_L);
  xa = 0.5 + 3.5;  xb = P_L + plate_back - 3.0;  zb = -plate_t - lug_h + 1.5;
  R = 33;  hx = (xb - xa)/2;  zc = zb - sqrt(R*R - hx*hx);  a = atan2(zb - zc, hx);
  color([0.22,0.22,0.24]) strap_arc([(xa + xb)/2, 0, zc], R, band_w, 2.4, 180 - a, 360 + a);
}
if (part == "scene_family") {
  proto_closed();
  translate([0, 45, 0]) prod_closed();
  color(col_att) translate([P_L, -45, 0]) att_watch(20);
  color(col_att) translate([P_L + 40, -45, 0]) att_pendant();
  color(col_att) translate([P_L + 40, 0, 0]) att_clip();
  color(col_att) translate([P_L + 40, 45, 0]) att_band(R_L);
}
if (part == "scene_slide") {   // pod being slid onto an attachment (seen from below)
  color([0.32,0.32,0.35]) proto_body(); color(col_lid) proto_lid(); color(col_cap) proto_cap();
  color(col_att) translate([P_L + 18, 0, -0.01]) att_pendant();
}
if (part == "scene_prod_clip") { prod_closed(); color(col_att) on_att(R_L) att_clip(); }
