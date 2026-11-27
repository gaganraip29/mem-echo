"""Echo Pod build: export STLs from echo_pod.scad, orient printable parts,
run mesh fit checks, and render PNGs.

Usage (from hardware/3d):  tools/venv/Scripts/python build.py [stl|check|render|all]
"""
import json, math, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np
import trimesh

HERE = os.path.dirname(os.path.abspath(__file__))
SCAD = os.path.join(HERE, "echo_pod.scad")
OPENSCAD = os.environ.get("OPENSCAD", r"C:\Program Files\OpenSCAD\openscad.com")
STL = os.path.join(HERE, "stl")
POSED = os.path.join(STL, "posed")
REN = os.path.join(HERE, "renders")

# printable part -> rotation to print orientation (axis, degrees)
PRINT = {
    "proto_body": None,
    "proto_lid": ("x", 180),          # top face on the textured plate
    "proto_cap": ("x", 90),           # flange flat on the bed
    "slot_coupon": None,
    "prod_body": None,
    "prod_lid": ("x", 180),
    "clip": ("x", 90),                # on its side: leaf layers run along its length
    "magclip": None,
    "magbacker": None,
    "pendant": ("x", 90),
    "watch18": None, "watch20": None, "watch22": None,
    "band_proto": ("x", 90),
    "band_prod": ("x", 90),
}
PROTO_COMPS = ["xiao", "usb", "battery", "micA", "micB", "gasketA", "gasketB",
               "button", "switch", "motor", "lightpipe"]
PROD_COMPS = ["cell", "pcb", "parts", "usbc", "mics", "tact"]
POSED_ATT = ["posed_proto_clip", "posed_proto_magclip", "posed_proto_pendant",
             "posed_proto_watch20", "posed_proto_watch22", "posed_proto_band",
             "posed_prod_clip", "posed_prod_pendant", "posed_prod_watch20", "posed_prod_band"]


def scad(part, out, extra=()):
    cmd = [OPENSCAD, "-o", out, "-D", f'part="{part}"', *extra, SCAD]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0 or not os.path.exists(out):
        raise RuntimeError(f"{part}: {r.stderr[-800:]}")
    return out


def export_all():
    os.makedirs(POSED, exist_ok=True)
    jobs = [(p, os.path.join(POSED, p + ".stl")) for p in PRINT]
    jobs += [("comp_" + c, os.path.join(POSED, "comp_" + c + ".stl")) for c in PROTO_COMPS]
    jobs += [("pcomp_" + c, os.path.join(POSED, "pcomp_" + c + ".stl")) for c in PROD_COMPS]
    jobs += [(p, os.path.join(POSED, p + ".stl")) for p in POSED_ATT]
    with ThreadPoolExecutor(max_workers=os.cpu_count() or 4) as ex:
        for out in ex.map(lambda j: scad(j[0], j[1], ["--render"]), jobs):
            print("  exported", os.path.relpath(out, HERE))
    # oriented, print-ready copies
    for p, rot in PRINT.items():
        m = trimesh.load(os.path.join(POSED, p + ".stl"))
        if rot:
            ax = {"x": [1, 0, 0], "y": [0, 1, 0]}[rot[0]]
            m.apply_transform(trimesh.transformations.rotation_matrix(math.radians(rot[1]), ax))
        m.apply_translation(-m.bounds[0] + [0, 0, 0])
        m.export(os.path.join(STL, p + ".stl"))
        print("  print-ready", p, "bbox", np.round(m.extents, 2).tolist())


# ---------------------------------------------------------------------------
# Fit checks
# ---------------------------------------------------------------------------
def load(name):
    return trimesh.load(os.path.join(POSED, name + ".stl"), force="mesh")


def inter_vol(a, b):
    try:
        i = trimesh.boolean.intersection([a, b], engine="manifold")
        return float(i.volume) if i is not None and len(i.faces) else 0.0
    except Exception as e:  # noqa
        return float("nan")


def min_dist(a, b, n=4000):
    """Approximate min surface distance a->b (0 if they touch/intersect)."""
    pts = np.vstack([a.vertices, a.sample(n)])
    _, d, _ = trimesh.proximity.closest_point(b, pts)
    pts2 = np.vstack([b.vertices, b.sample(n)])
    _, d2, _ = trimesh.proximity.closest_point(a, pts2)
    return float(min(d.min(), d2.min()))


def wall_thickness(m, n=8000, edge_keep_out=0.5):
    """Wall thickness by inward ray casting from sampled surface points.
    Points closer than edge_keep_out to a sharp edge (dihedral > 25 deg) are
    skipped, because a ray from an edge measures the fillet, not the wall."""
    from scipy.spatial import cKDTree
    pts, fi = trimesh.sample.sample_surface_even(m, n)
    nrm = m.face_normals[fi]
    sharp = m.face_adjacency_edges[m.face_adjacency_angles > math.radians(25)]
    a, b = m.vertices[sharp[:, 0]], m.vertices[sharp[:, 1]]
    seg = []
    for t in np.linspace(0, 1, 12):
        seg.append(a + (b - a) * t)
    tree = cKDTree(np.vstack(seg))
    dist, _ = tree.query(pts)
    keep = dist > edge_keep_out
    pts, nrm = pts[keep], nrm[keep]
    origins = pts - nrm * 1e-3
    loc, ray_idx, _ = m.ray.intersects_location(origins, -nrm, multiple_hits=False)
    th = np.full(len(pts), np.nan)
    th[ray_idx] = np.linalg.norm(loc - origins[ray_idx], axis=1)
    ok = np.isfinite(th)
    return th[ok], pts[ok]


def wall_thickness_pts(m, n=6000):
    pts, fi = trimesh.sample.sample_surface_even(m, n)
    nrm = m.face_normals[fi]
    origins = pts - nrm * 1e-3
    loc, ray_idx, _ = m.ray.intersects_location(origins, -nrm, multiple_hits=False)
    th = np.full(len(pts), np.inf)
    th[ray_idx] = np.linalg.norm(loc - origins[ray_idx], axis=1)
    return th, pts


def check():
    rep = {}
    print("\n== Mesh sanity ==")
    for p in PRINT:
        m = load(p)
        rep[p] = dict(watertight=bool(m.is_watertight), volume_mm3=round(float(m.volume), 1),
                      mass_g_petg=round(float(m.volume) * 1.27e-3, 2),
                      bbox=np.round(m.extents, 2).tolist())
        print(f"  {p:12s} watertight={m.is_watertight} vol={m.volume:8.1f} mm3 "
              f"~{m.volume*1.27e-3:5.2f} g PETG  bbox={np.round(m.extents,2).tolist()}")

    print("\n== Wall thickness (inward rays, sharp edges excluded; 1st percentile / median) ==")
    for p in ["proto_body", "proto_lid", "prod_body", "prod_lid", "clip", "pendant", "watch20", "band_proto"]:
        th, _pts = wall_thickness(load(p))
        p1, med = np.percentile(th, 1), np.median(th)
        rep[p]["wall_p1_mm"] = round(float(p1), 2)
        rep[p]["wall_median_mm"] = round(float(med), 2)
        print(f"  {p:12s} p1={p1:.2f}  median={med:.2f}  (n={len(th)})")
        th2, pts = th, _pts
        thin = pts[th2 < 0.75]
        if len(thin):
            cells = {}
            for q, t in zip(np.round(thin / 3) * 3, th2[th2 < 0.75]):
                k = tuple(q.tolist()); cells[k] = min(cells.get(k, 9), t)
            spots = sorted(cells.items(), key=lambda kv: kv[1])[:6]
            print("      thinnest spots (x,y,z ~3mm grid: mm):", ", ".join(f"{k}:{v:.2f}" for k, v in spots))

    print("\n== Component fit (prototype) ==")
    body, lid, cap = load("proto_body"), load("proto_lid"), load("proto_cap")
    comps = {c: load("comp_" + c) for c in PROTO_COMPS}
    shell = trimesh.boolean.union([body, lid, cap], engine="manifold")
    rep["proto_components"] = {}
    for c, m in comps.items():
        if c == "lightpipe":
            continue   # deliberately passes through the lid
        iv = inter_vol(m, shell)
        d = min_dist(m, shell)
        rep["proto_components"][c] = dict(interference_mm3=round(iv, 3), clearance_mm=round(d, 2))
        print(f"  {c:9s} interference={iv:7.3f} mm3   min clearance to shell={d:5.2f} mm")
    names = [c for c in comps if c not in ("lightpipe",)]
    print("  -- component vs component --")
    rep["proto_comp_pairs"] = {}
    for i, a in enumerate(names):
        for b in names[i + 1:]:
            if {a, b} in ({"micA", "gasketA"}, {"micB", "gasketB"}, {"usb", "xiao"}):
                continue
            iv = inter_vol(comps[a], comps[b])
            if iv > 1e-3:
                print(f"  !! {a} x {b} overlap {iv:.3f} mm3")
            rep["proto_comp_pairs"][f"{a}|{b}"] = round(iv, 3)
    print("  component pairs with overlap:", [k for k, v in rep["proto_comp_pairs"].items() if v > 1e-3] or "none")
    iv = inter_vol(body, lid)
    print(f"  body x lid interference = {iv:.3f} mm3 (0 = snap bumps sit fully inside their grooves when closed)")
    rep["proto_body_lid_interference_mm3"] = round(iv, 3)

    print("\n== Component fit (production concept) ==")
    pbody, plid = load("prod_body"), load("prod_lid")
    pshell = trimesh.boolean.union([pbody, plid], engine="manifold")
    rep["prod_components"] = {}
    for c in PROD_COMPS:
        m = load("pcomp_" + c)
        iv, d = inter_vol(m, pshell), min_dist(m, pshell)
        rep["prod_components"][c] = dict(interference_mm3=round(iv, 3), clearance_mm=round(d, 2))
        print(f"  {c:6s} interference={iv:7.3f} mm3   min clearance={d:5.2f} mm")

    print("\n== Pod <-> attachment ==")
    rep["attachments"] = {}
    for a in POSED_ATT:
        att = load(a)
        pod = shell if "_proto_" in a else pshell
        iv = inter_vol(att, pod)
        L = 46.2 if "_proto_" in a else 31.0
        # clearance of the parts that sit INSIDE the slot (tongue, arm, bump):
        # points above the contact plane z=0 and under the pod footprint
        pts = np.vstack([att.vertices, att.sample(20000)])
        sel = pts[(pts[:, 2] > 0.05) & (pts[:, 0] < L - 0.05)]
        _, dd, _ = trimesh.proximity.closest_point(pod, sel)
        d = float(dd.min())
        # mic-port keep-out: cylinder 6 mm dia straight out of each port, 15 mm tall
        H = pod.bounds[1][2]
        if "_proto_" in a:
            ports = [(11.8, 3.3), (29.5, 3.3)]
        else:
            ports = [(10.5, 1.5), (25.5, 1.5)]
        port_hit = 0.0
        for (x, y) in ports:
            cone = trimesh.creation.cone(radius=12, height=15)   # ~77 deg full angle
            cone.apply_translation([x, y, H - 0.5])
            port_hit += inter_vol(att, cone)
        # USB plug keep-out: 12.4 x 6.8 mm, 25 mm out of the USB end
        usb = trimesh.creation.box(extents=[25, 12.4, 6.8])
        cz = 5.6 if "_proto_" in a else None
        if cz is None:
            cz = float(load("pcomp_usbc").bounds.mean(axis=0)[2])
        cy = 5.3 if "_proto_" in a else 0.0
        usb.apply_translation([-12.5, cy, cz])
        usb_hit = inter_vol(att, usb)
        rep["attachments"][a] = dict(interference_mm3=round(iv, 3), tongue_slot_gap_mm=round(d, 3),
                                     mic_keepout_hit_mm3=round(port_hit, 3), usb_keepout_hit_mm3=round(usb_hit, 3))
        print(f"  {a:22s} interference={iv:7.3f} mm3  tongue-in-slot gap={d:5.3f}  mic keep-out hit={port_hit:.3f}  USB keep-out hit={usb_hit:.3f}")

    # Latch geometry (analytic, from the SCAD parameters)
    E = 2100.0  # PETG MPa
    w, t = 5.0, 1.6                   # arm width / thickness (arm_bottom -0.6 .. tongue top 1.0)
    L_b = 20.0 - (3.6 + 6.8) / 2      # root to bump centre
    L_tab = 20.0 + 4.0                # root to thumb pad
    y_b = 0.85 + 0.2                  # bump height - top gap -> deflection to free
    I = w * t ** 3 / 12
    F_b = 3 * E * I * y_b / L_b ** 3
    strain = 1.5 * t * y_b / L_b ** 2
    F_tab = F_b * L_b / L_tab
    y_tab = y_b * (L_tab ** 2 * (3 * L_tab - L_tab)) / (L_b ** 2 * (3 * L_tab - L_b))
    shear = (5.0 - 0.6) * 3.2 * 20.0  # bump base area x ~20 MPa layer-safe shear
    # if the printed catch face ends up with ~10 deg of draft, the arm can be cammed down:
    cam10 = F_b / math.tan(math.radians(10))
    dovetail = 2 * 26.0 * 1.2 * 15.0  # two lip roots x 26 mm x 1.2 mm x 15 MPa (inter-layer)
    rep["latch"] = dict(release_press_N=round(F_tab, 1), tab_travel_mm=round(y_tab, 2),
                        arm_strain_pct=round(100 * strain, 2), bump_shear_N=round(shear),
                        slide_off_if_10deg_draft_N=round(cam10), dovetail_pull_off_N=round(dovetail))
    print(f"\n== Latch == thumb-press to release ~{F_tab:.1f} N, tab travel ~{y_tab:.2f} mm, "
          f"arm strain {100*strain:.2f}% (PETG yield ~2.5-4%), positive hold limited by bump shear ~{shear:.0f} N; "
          f"slide-off if catch face prints with 10 deg draft ~{cam10:.0f} N; dovetail pull-off ~{dovetail:.0f} N")
    with open(os.path.join(HERE, "fit_report.json"), "w") as f:
        json.dump(rep, f, indent=1)
    print("\nwrote fit_report.json")


# ---------------------------------------------------------------------------
# Renders (OpenSCAD preview with colours)
# ---------------------------------------------------------------------------
VIEWS = {
    # name: (part, camera tx,ty,tz,rx,ry,rz,dist)
    "pod_proto": ("assembly_proto", "23,0,5,58,0,38,125"),
    "mount_slide_back": ("scene_slide", "40,0,0,135,0,150,170"),
    "pod_proto_side": ("assembly_proto", "23,0,5,70,0,160,125"),
    "layout_proto": ("layout_proto", "23,0,4,40,0,20,115"),
    "exploded_proto": ("exploded_proto", "30,0,10,62,0,35,190"),
    "pod_production": ("assembly_prod", "15,0,5,58,0,38,85"),
    "layout_production": ("layout_prod", "15,0,4,40,0,20,80"),
    "in_clip": ("scene_clip", "28,0,-3,85,0,345,150"),
    "in_pendant": ("scene_pendant", "28,0,0,70,0,140,170"),
    "in_watch_strap": ("scene_watch", "30,0,-30,70,0,25,230"),
    "in_band": ("scene_band", "26,0,-25,70,0,25,220"),
    "family": ("scene_family", "60,0,0,50,0,30,300"),
    "prod_in_clip": ("scene_prod_clip", "20,0,0,100,0,215,120"),
}


def render_all():
    os.makedirs(REN, exist_ok=True)

    def one(item):
        name, (part, cam) = item
        out = os.path.join(REN, name + ".png")
        scad(part, out, ["--imgsize=1400,1000", f"--camera={cam}", "--colorscheme=Tomorrow",
                         "--projection=p"])
        return out
    with ThreadPoolExecutor(max_workers=os.cpu_count() or 4) as ex:
        for out in ex.map(one, VIEWS.items()):
            print("  rendered", os.path.relpath(out, HERE))


if __name__ == "__main__":
    what = sys.argv[1] if len(sys.argv) > 1 else "all"
    if what in ("stl", "all"):
        export_all()
    if what in ("check", "all"):
        check()
    if what in ("render", "all"):
        render_all()
