// Echo Pod Mini: curved diamond enclosure, 20 x 15 x 9 mm, empty inside.
// One button hole (top centre) and one LED hole (near the front tip).
// Accessories hold the pod in a snap-in cradle: pendant, wrist strap, pocket/shirt clip.
//
// Render one part:  openscad -D 'part="body"' -o body.stl echo_pod_mini.scad
// parts: body, lid, pendant, strap, clip, pod (assembled), all (layout)
// Units: mm. Print: PETG/PLA, 0.4 mm nozzle, 0.12 mm layers for the small parts.

part = "all";
$fn = 64;

// ---- pod ----
L = 20;          // tip to tip (X)
W = 15;          // side to side (Y)
H = 9;           // total height incl. lid (Z), stays under 10 mm
R = 2.6;         // corner rounding of the diamond in plan
TOP_INSET = 1.6; // how much the top face is smaller than the base: gives the curved, gem-like side
WALL = 1.2;      // side walls
ROOF = 1.0;      // top thickness
LID = 1.2;       // back lid thickness
LIP = 1.0;       // lid lip that sits inside the shell
FIT = 0.15;      // clearance for push fits
BUTTON_D = 3.6;  // button hole
LED_D = 1.4;     // LED hole
LED_X = 5.2;     // LED hole distance from centre toward the front tip

// diamond (rhombus) outline with rounded corners, offset by d
// Curved diamond: a superellipse |x/a|^N + |y/b|^N = 1. N = 1 is a sharp rhombus, N = 2 an ellipse;
// N = 1.5 gives a diamond with softly curved sides and gently rounded tips, exactly L x W.
N = 1.5;
TIP = 0.9;  // small extra rounding at the four tips so they are not sharp to the touch
function se(t, a, b) = [a * sign(cos(t)) * pow(abs(cos(t)), 2 / N), b * sign(sin(t)) * pow(abs(sin(t)), 2 / N)];
module diamond2d(d = 0) {
  offset(r = TIP) offset(delta = -TIP)
    offset(delta = d) polygon([for (t = [0 : 3 : 357]) se(t, L / 2, W / 2)]);
}

// solid curved diamond: wide base, smaller domed top
module pod_solid(d = 0, h = H) {
  hull() {
    linear_extrude(0.01) diamond2d(d);
    translate([0, 0, h * 0.55]) linear_extrude(0.01) diamond2d(d - TOP_INSET * 0.35);
    translate([0, 0, h - 0.01]) linear_extrude(0.01) diamond2d(d - TOP_INSET);
  }
}

module body() {
  difference() {
    translate([0, 0, LID]) pod_solid_part();
    // hollow inside (empty), open at the back for the lid
    translate([0, 0, LID - 0.01]) intersection() {
      pod_solid(-WALL);
      cylinder(h = H - LID - ROOF + 0.01, r = 50, $fn = 8);
    }
    // button hole, top centre
    translate([0, 0, H - ROOF - 1]) cylinder(h = 3, d = BUTTON_D);
    // LED hole near the front tip
    translate([LED_X, 0, H - ROOF - 1]) cylinder(h = 3, d = LED_D);
  }
}
// the body is the solid above the lid
module pod_solid_part() {
  translate([0, 0, -LID]) intersection() {
    pod_solid();
    translate([-50, -50, LID]) cube([100, 100, H]);
  }
}

module lid() {
  // plate the shape of the pod's base, with a lip that pushes into the body
  linear_extrude(LID) diamond2d(0);
  translate([0, 0, LID - 0.01]) difference() {
    linear_extrude(LIP) diamond2d(-WALL - FIT);
    translate([0, 0, -0.1]) linear_extrude(LIP + 0.2) diamond2d(-WALL - FIT - 0.9);
  }
}

module pod() { color("#1f2937") body(); color("#ea580c") lid(); }

// ---- accessories: a snap-in cradle that hugs the pod's sides ----
C_WALL = 1.4;    // cradle wall
C_FLOOR = 1.2;   // cradle floor under the pod
C_H = 5.2;       // cradle wall height (holds the lower part of the pod; the top and button stay free)
SNAP = 0.75;     // snap lip: pod can rise only ~0.4 mm once clicked in (it tapers upward), needs ~0.6 mm flex to insert

module cradle() {
  difference() {
    union() {
      linear_extrude(C_FLOOR + C_H) diamond2d(C_WALL + FIT);
    }
    // pocket for the pod
    translate([0, 0, C_FLOOR]) linear_extrude(C_H + 1) diamond2d(FIT);
    // finger notch at one side so the pod can be pushed out
    translate([0, -W / 2 - 3, C_FLOOR + C_H - 2.2]) rotate([-90, 0, 0]) cylinder(h = 6, d = 5);
  }
  // snap lip: a thin rim at the top that the pod's curved side clicks under
  translate([0, 0, C_FLOOR + C_H - 0.8]) difference() {
    linear_extrude(0.8) diamond2d(FIT + 0.1);
    translate([0, 0, -0.1]) linear_extrude(1) diamond2d(FIT - SNAP);
  }
}

// Pendant: cradle with a bail at the back tip for a cord or chain (hole 2.4 mm)
module pendant() {
  cradle();
  translate([-L / 2 - C_WALL - 1.9, 0, (C_FLOOR + C_H) / 2]) rotate([90, 0, 0])
    difference() {
      cylinder(h = 3, d = 6.4, center = true);
      cylinder(h = 4, d = 2.4, center = true);
    }
}

// Wrist strap: cradle with a keeper underneath; an 18-22 mm watch strap or band slides through
STRAP_W = 22.6;  // fits straps up to 22 mm
STRAP_T = 2.8;   // strap thickness up to 2.6 mm
module strap() {
  translate([0, 0, STRAP_T + 1.2]) cradle();
  difference() {
    translate([-5, -STRAP_W / 2 - 1.4, 0]) cube([10, STRAP_W + 2.8, STRAP_T + 1.2 + 0.01]);
    translate([-6, -STRAP_W / 2, 1.2]) cube([12, STRAP_W, STRAP_T]);
  }
}

// Clip: cradle with a spring leaf on the back for a pocket edge or shirt placket
module clip() {
  translate([0, 0, 2.6]) cradle();
  // root at the front tip, leaf runs back under the cradle with a 1.0 mm gap
  translate([L / 2 - 3, -3, 0]) cube([4, 6, 2.6 + 0.01]);
  hull() {
    translate([L / 2 - 3, -3, 0]) cube([4, 6, 1.4]);
    translate([-L / 2 - 4, -2.5, 0.3]) cube([2, 5, 1.1]);
  }
  // grip bump at the free end
  translate([-L / 2 - 3, 0, 1.4]) rotate([90, 0, 0]) cylinder(h = 5, d = 1.6, center = true);
  // Break-off tab: a 0.4 mm wall joining the leaf to the cradle near the free end, so the leaf prints
  // as a bridge (printed upside down). Snap it off with pliers after printing to free the spring.
  translate([-L / 2 - 1.1, -2.2, 1.39]) cube([0.4, 4.4, 2.6 - 1.39 + 0.01]);
}

if (part == "body") body();
else if (part == "lid") lid();
else if (part == "pendant") pendant();
else if (part == "strap") strap();
else if (part == "clip") clip();
else if (part == "pod") pod();
else if (part == "in_pendant") { color("#9ca3af") pendant(); translate([0, 0, C_FLOOR]) pod(); }
else if (part == "in_strap") { color("#9ca3af") strap(); translate([0, 0, STRAP_T + 1.2 + C_FLOOR]) pod(); }
else if (part == "in_clip") { color("#9ca3af") clip(); translate([0, 0, 2.6 + C_FLOOR]) pod(); }
else { // layout of everything
  pod();
  translate([0, 26, 0]) color("#9ca3af") pendant();
  translate([30, 0, 0]) color("#9ca3af") strap();
  translate([30, 34, 0]) color("#9ca3af") clip();
}
