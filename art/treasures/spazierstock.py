"""
Spazierstock (walking stick) of Duke Karl II. August for Karlsberg Quest (TASK-004): an original
model after the room-book text of Munich Schatzkammer no. 1130 (art/treasures/README.md has the
sources; the shape of the knob and its ornament are FIKTION). Own work, CC0-1.0. Built from code so
it can be rebuilt and reviewed; the saved .blend can be edited by hand.

  blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P art/treasures/spazierstock.py -- \
    --blend art/treasures/spazierstock.blend --glb <tmp>/spazierstock.raw.glb [--render <dir>]

Blender space: metres, +Z up along the stick (the glTF export turns it into +Y up), the shaft axis at
x = y = 0, the origin in the middle of the knob (where the hand rests). The hole runs along x.
One mesh, one material, one texture set (base colour + metallic / roughness, 1024 px).
"""
import argparse
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector

TEX = 1024
LENGTH = 0.902  # Schatzkammer no. 1130: L 90.2 cm

# ---- layout (metres, z up; the origin is the middle of the knob with its collar) ----
Z_APEX = 0.0261
Z_TIP = Z_APEX - LENGTH
SHAFT_TOP, SHAFT_BOT = -0.0300, -0.8400  # the shaft runs into the collar and the ferrule
R_TOP, R_BOT = 0.00725, 0.00550  # about 1.45 cm across under the knob, 1.1 cm at the tip
Z_EYE = -0.0750  # the drilled hole below the knob, with an eyelet on each side (FIKTION)

# the knob, turned: (z, r) from the collar to the shoulder, then the dome to the apex (FIKTION;
# about 6 cm high with the collar and 2.9 cm across, after no. 1129's 6 cm × 3 cm knob)
KNOB_SIDE = [(-0.0245, 0.0086), (-0.0232, 0.0094), (-0.0205, 0.0106), (-0.0165, 0.0120), (-0.0115, 0.0132),
             (-0.0055, 0.0141), (0.0010, 0.0146), (0.0075, 0.0146), (0.0130, 0.0142), (0.0170, 0.0136)]
KNOB_DOME = [(0.0170, 0.0136), (0.0198, 0.0127), (0.0222, 0.0110), (0.0240, 0.0086), (0.0252, 0.0057), (0.0259, 0.0027)]
COLLAR = [(-0.0318, 0.0070), (-0.0318, 0.0077), (-0.0313, 0.0083), (-0.0300, 0.0086), (-0.0266, 0.0086),
          (-0.0258, 0.0092), (-0.0250, 0.0094), (-0.0242, 0.0092), (-0.0236, 0.0086)]
FERRULE = [(Z_TIP, 0.0030), (Z_TIP + 0.0004, 0.0047), (Z_TIP + 0.0020, 0.0055), (Z_TIP + 0.0052, 0.0059),
           (-0.8392, 0.0062), (-0.8378, 0.0060), (-0.8372, 0.0054)]
SHAFT_Z = [SHAFT_BOT, -0.76, -0.66, -0.56, -0.46, -0.36, -0.26, -0.17, -0.11, Z_EYE - 0.010, Z_EYE + 0.010, -0.050, SHAFT_TOP]
KNOB_SIDES, COLLAR_SIDES, SHAFT_SIDES, FERRULE_SIDES, EYE_SIDES = 28, 24, 14, 16, 10

# ---- texture atlas (UV 0..1, y up) ----
KNOB_BOX = (0.0, 0.42, 1.0, 0.995)  # the knob's side, unrolled: x round it, y from the collar up
TOP_BOX = (0.0, 0.0, 0.40, 0.40)  # the dome, projected from above
SHAFT_BOX = (0.42, 0.012, 0.99, 0.22)  # x along the shaft (top → tip), y round it; off the atlas edge
GOLD_BOX = (0.42, 0.24, 0.62, 0.40)
BRASS_BOX = (0.64, 0.24, 0.80, 0.40)
DARK_BOX = (0.82, 0.24, 0.998, 0.40)
TOP_R = KNOB_DOME[0][1]  # the shoulder: the edge of the projected dome
# The game lights metal mostly through its hemisphere ambient (image-based light at 0.45,
# src/render/standard.ts), so fully metallic gold reads dark there (art/weapons: 0.70 to 0.75).
METAL_GOLD, METAL_BRASS = 0.75, 0.72


def ramp(x, a, b):
    return min(1.0, max(0.0, (x - a) / (b - a)))


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def shaft_r(z):
    return R_TOP + (R_BOT - R_TOP) * ramp(SHAFT_TOP - z, 0.0, SHAFT_TOP - SHAFT_BOT)


def arc(profile):
    """Cumulative arc length (m) along a (z, r) profile."""
    out = [0.0]
    for (z0, r0), (z1, r1) in zip(profile, profile[1:]):
        out.append(out[-1] + math.hypot(z1 - z0, r1 - r0))
    return out


SIDE_ARC = arc(KNOB_SIDE)
SIDE_LEN = SIDE_ARC[-1]


# ---- noise ----
def _hash(ix, iy, period):
    ix = np.mod(ix, period)
    h = np.sin(ix * 127.1 + iy * 311.7) * 43758.5453
    return h - np.floor(h)


def vnoise(x, y, period=1.0e6):
    """Smooth value noise in 0..1, periodic in x with `period` cells."""
    x = np.asarray(x, dtype=np.float64)
    y = np.asarray(y, dtype=np.float64)
    ix, iy = np.floor(x), np.floor(y)
    fx, fy = x - ix, y - iy
    ux, uy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    a, b = _hash(ix, iy, period), _hash(ix + 1, iy, period)
    c, d = _hash(ix, iy + 1, period), _hash(ix + 1, iy + 1, period)
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy


# ---- mesh building ----
class Builder:
    def __init__(self):
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new('UVMap')
        self.part = self.bm.faces.layers.int.new('part')
        self.parts = []

    def vert(self, co):
        return self.bm.verts.new(co)

    def face(self, verts, uvs):
        f = self.bm.faces.new(verts)
        for loop, uv in zip(f.loops, uvs):
            loop[self.uv].uv = uv
        return f

    def label(self, name, outward):
        """Tag the faces made since the last label as one part, and turn each face so that its
        normal agrees with outward(face centre): the material is single-sided."""
        self.parts.append(name)
        n = len(self.parts)
        for f in self.bm.faces:
            if f[self.part] == 0:
                f[self.part] = n
                f.normal_update()
                if f.normal.dot(outward(f.calc_center_median())) < 0:
                    f.normal_flip()

    def project(self, names, box, fn):
        """UVs of the named parts from fn(co) → (0..1, 0..1) inside an atlas box."""
        ids = {i + 1 for i, n in enumerate(self.parts) if n in names}
        x0, y0, x1, y1 = box
        for f in self.bm.faces:
            if f[self.part] in ids:
                for loop in f.loops:
                    s, t = (min(1.0, max(0.0, c)) for c in fn(loop.vert.co))  # 0..1, so the pack step can quantize UVs
                    loop[self.uv].uv = (x0 + (x1 - x0) * s, y0 + (y1 - y0) * t)

    def counts(self):
        out = {}
        for f in self.bm.faces:
            name = self.parts[f[self.part] - 1]
            out[name] = out.get(name, 0) + len(f.verts) - 2
        return out


NOUV = (0.5, 0.5)


def sweep(b, rings, uvf=None):
    """Quads between consecutive closed rings of the same size. uvf(i, j, k) gives the UVs of the
    corners (i, j), (i, k), (i + 1, k), (i + 1, j), with k = j + 1 wrapping to 0."""
    vs = [[b.vert(p) for p in ring] for ring in rings]
    n = len(rings[0])
    for i in range(len(rings) - 1):
        for j in range(n):
            k = (j + 1) % n
            b.face([vs[i][j], vs[i][k], vs[i + 1][k], vs[i + 1][j]], uvf(i, j, k) if uvf else [NOUV] * 4)
    return vs


def fan(b, ring, tip):
    t = b.vert(tip)
    n = len(ring)
    for j in range(n):
        b.face([ring[j], ring[(j + 1) % n], t], [NOUV] * 3)


def ring_z(z, r, sides):
    return [Vector((r * math.cos(q), r * math.sin(q), z)) for q in (2 * math.pi * k / sides for k in range(sides))]


def around(zc):
    """Outward for a part turned round the z axis: away from the axis point at height zc."""
    return lambda c: Vector((c.x, c.y, c.z - zc))


def build_knob(b):
    x0, y0, x1, y1 = KNOB_BOX
    n = KNOB_SIDES

    def uvf(i, j, k):
        t0, t1 = SIDE_ARC[i] / SIDE_LEN, SIDE_ARC[i + 1] / SIDE_LEN
        return [(x0 + (x1 - x0) * a, y0 + (y1 - y0) * t) for a, t in ((j / n, t0), ((j + 1) / n, t0), ((j + 1) / n, t1), (j / n, t1))]

    sweep(b, [ring_z(z, r, n) for z, r in KNOB_SIDE], uvf)
    b.label('knob', around(-0.004))
    vs = sweep(b, [ring_z(z, r, n) for z, r in KNOB_DOME])
    fan(b, vs[-1], Vector((0.0, 0.0, Z_APEX)))
    b.label('dome', around(-0.004))


def build_collar(b):
    sweep(b, [ring_z(z, r, COLLAR_SIDES) for z, r in COLLAR])
    b.label('collar', around(-0.0277))


def build_shaft(b):
    x0, y0, x1, y1 = SHAFT_BOX
    n = SHAFT_SIDES
    rings = [ring_z(z, shaft_r(z), n) for z in SHAFT_Z]

    def s_of(z):
        return (SHAFT_TOP - z) / (SHAFT_TOP - SHAFT_BOT)

    def uvf(i, j, k):
        s0, s1 = s_of(SHAFT_Z[i]), s_of(SHAFT_Z[i + 1])
        return [(x0 + (x1 - x0) * s, y0 + (y1 - y0) * a) for s, a in ((s0, j / n), (s0, (j + 1) / n), (s1, (j + 1) / n), (s1, j / n))]

    sweep(b, rings, uvf)
    b.label('shaft', around((SHAFT_TOP + SHAFT_BOT) / 2))


def build_ferrule(b):
    vs = sweep(b, [ring_z(z, r, FERRULE_SIDES) for z, r in FERRULE])
    fan(b, vs[0], Vector((0.0, 0.0, Z_TIP)))
    b.label('ferrule', around(-0.855))


# the eyelet: (ρ in the shaft's surface, lift off it), from the rim to the crown, the lip and down the hole
EYE_RIM = [(0.0031, -0.00012), (0.0027, 0.00055), (0.0019, 0.00035)]
EYE_WALL = [(0.0019, 0.00035), (0.0017, -0.0012)]
EYE_FLOOR = -0.0015


def eye_point(side, rho, phi, lift):
    """A point of the eyelet on the +x (side 1) or -x (side -1) face of the shaft, lying on its surface."""
    y, z = rho * math.cos(phi), Z_EYE + rho * math.sin(phi)
    r = shaft_r(z)
    return Vector((side * (math.sqrt(r * r - y * y) + lift), y, z))


def build_eyelets(b):
    phis = [2 * math.pi * k / EYE_SIDES for k in range(EYE_SIDES)]
    for side in (1, -1):
        sweep(b, [[eye_point(side, rho, p, lift) for p in phis] for rho, lift in EYE_RIM])
        b.label('eyelet', lambda c, s=side: Vector((s, 0.0, 0.0)))
        vs = sweep(b, [[eye_point(side, rho, p, lift) for p in phis] for rho, lift in EYE_WALL])
        b.label('eyelet', lambda c: Vector((0.0, -c.y, Z_EYE - c.z)))  # the wall faces the hole's axis
        fan(b, vs[-1], Vector((side * (shaft_r(Z_EYE) + EYE_FLOOR), 0.0, Z_EYE)))
        b.label('hole', lambda c, s=side: Vector((s, 0.0, 0.0)))


# ---- texture set ----
def tortoiseshell(x, y, period=1.0e6):
    """Mottled tortoiseshell in noise cells of about 3.4 mm (x periodic with `period` cells). The
    domain is warped by more noise, so the blotches flow instead of following the noise grid."""
    wx = vnoise(x + 31, y + 17, period) - 0.5
    wy = vnoise(x + 7, y + 53, period) - 0.5
    x, y = x + 1.25 * wx, y + 1.25 * wy
    blot = 0.55 * vnoise(x, y, period) + 0.30 * vnoise(x * 2 + 9, y * 2 + 4, period * 2) + 0.15 * vnoise(x * 4 + 3, y * 4 + 8, period * 4)
    t = smoothstep(0.34, 0.68, blot)
    dark, amber, honey = np.array([0.15, 0.065, 0.03]), np.array([0.58, 0.30, 0.10]), np.array([0.80, 0.53, 0.22])
    col = dark + (amber - dark) * smoothstep(0.15, 0.75, t)[..., None]
    return col + (honey - col) * smoothstep(0.8, 1.0, t)[..., None] * 0.7


def pearl(x, y):
    n1, n2 = vnoise(x * 0.9, y * 0.9), vnoise(x * 2.3 + 3.0, y * 2.3 + 1.0)
    base = np.array([0.86, 0.85, 0.80])
    pink, green, blue = np.array([0.95, 0.84, 0.86]), np.array([0.82, 0.92, 0.86]), np.array([0.82, 0.86, 0.95])
    col = base + (pink - base) * smoothstep(0.55, 0.9, n1)[..., None] * 0.6
    col = col + (green - col) * smoothstep(0.6, 0.95, n2)[..., None] * 0.5
    return col + (blue - col) * smoothstep(0.65, 0.95, 1 - n1)[..., None] * 0.4


def dot(dx, dy, r):
    return smoothstep(r + 0.12, r - 0.12, np.hypot(dx, dy))


def ellipse(dx, dy, ax, ay):
    return np.hypot(dx / ax, dy / ay)


def polygon(px, py, pts):
    """Inside a closed polygon (even-odd rule)."""
    out = np.zeros(px.shape, dtype=bool)
    for (x1, y1), (x2, y2) in zip(pts, pts[1:] + pts[:1]):
        crosses = (y1 > py) != (y2 > py)
        out ^= crosses & (px < (x2 - x1) * (py - y1) / (y2 - y1 + 1e-12) + x1)
    return out


def segment(px, py, a, b):
    """Distance to the segment a–b."""
    (ax_, ay_), (bx, by) = a, b
    vx, vy = bx - ax_, by - ay_
    t = np.clip(((px - ax_) * vx + (py - ay_) * vy) / (vx * vx + vy * vy), 0, 1)
    return np.hypot(px - ax_ - t * vx, py - ay_ - t * vy)


# the bust in profile facing +x, mm round the medallion's centre (FIKTION): a mother-of-pearl face,
# neck and jabot; a gold wig with side curls and the tied-back queue and bow of the time; gold drapery
FACE = [(-0.9, -1.9), (-0.8, -0.6), (-1.0, 0.4), (-1.6, 1.2), (-1.8, 2.4), (-1.4, 3.6), (-0.6, 4.3), (0.4, 4.4),
        (1.2, 4.0), (1.55, 3.3), (1.6, 2.8), (1.5, 2.55), (2.05, 1.95), (1.6, 1.85), (1.7, 1.55), (1.55, 1.38),
        (1.68, 1.15), (1.45, 0.85), (1.55, 0.5), (1.1, 0.15), (0.8, -0.3), (0.9, -1.9)]
WIG = [(-1.9, 1.0), (-2.1, 2.4), (-1.6, 3.9), (-0.7, 4.6), (0.4, 4.7), (1.3, 4.2), (1.45, 3.6), (0.6, 3.5),
       (0.1, 3.0), (-0.2, 2.2), (-0.4, 1.2), (-1.0, 0.8)]
DRAPERY = [(-3.6, -6.4), (-3.4, -3.2), (-2.2, -1.9), (-0.9, -1.6), (0.9, -1.6), (2.2, -2.2), (3.4, -3.6), (3.6, -6.4)]
JABOT = [(0.2, -1.7), (1.1, -1.7), (1.3, -2.6), (0.6, -3.3), (0.1, -2.5)]
FOLDS = [((-2.6, -2.4), (-0.4, -5.6)), ((-1.4, -2.0), (0.6, -4.2)), ((1.6, -2.4), (2.6, -4.8))]
BUST_SCALE = 1.1


def bust(dx, dy):
    x, y = dx / BUST_SCALE, dy / BUST_SCALE + 0.3
    curls = (ellipse(x + 0.35, y - 2.0, 0.45, 0.4) < 1) | (ellipse(x + 0.45, y - 1.3, 0.42, 0.36) < 1)
    queue = ellipse(x + 1.85, y - 0.2, 0.35, 1.0) < 1
    bow = (ellipse(x + 2.3, y - 1.2, 0.45, 0.25) < 1) | (ellipse(x + 1.4, y - 1.2, 0.45, 0.25) < 1)
    fold = np.zeros(x.shape, dtype=bool)
    for a, b in FOLDS:
        fold |= segment(x, y, a, b) < 0.11
    jabot = polygon(x, y, JABOT)
    drapery = polygon(x, y, DRAPERY) & ~jabot & ~fold
    gold = polygon(x, y, WIG) | curls | queue | bow | drapery
    face = (polygon(x, y, FACE) | jabot) & ~gold
    return face.astype(np.float64), gold.astype(np.float64)


def paint():
    """Base colour (sRGB) and metallic / roughness (linear: G roughness, B metallic) for the atlas."""
    n = TEX
    X, Y = np.meshgrid((np.arange(n) + 0.5) / n, (np.arange(n) + 0.5) / n)
    gold = np.array([0.93, 0.73, 0.36])
    col = np.empty((n, n, 3))
    col[:] = np.array([0.10, 0.085, 0.075])
    rough = np.full((n, n), 0.5)
    metal = np.zeros((n, n))

    def inlay(mask_gilt, mask_pearl, px, py, period=1.0e6):
        """Lay gold and mother-of-pearl over what is there (masks 0..1; px, py noise cells of about 1 mm)."""
        nonlocal col, rough, metal
        pc = pearl(px, py)
        col = col * (1 - mask_pearl[..., None]) + pc * mask_pearl[..., None]
        rough = rough * (1 - mask_pearl) + 0.16 * mask_pearl
        metal = metal * (1 - mask_pearl)
        gn = vnoise(px, py, period)
        gc = gold * (0.92 + 0.10 * gn)[..., None]
        col = col * (1 - mask_gilt[..., None]) + gc * mask_gilt[..., None]
        rough = rough * (1 - mask_gilt) + (0.28 + 0.06 * gn) * mask_gilt
        metal = metal * (1 - mask_gilt) + METAL_GOLD * mask_gilt

    # the knob's side: a round it (0..1), s up from the collar (mm), its circumference there
    x0, y0, x1, y1 = KNOB_BOX
    side = (Y >= y0 - 0.01)
    a = np.clip((X - x0) / (x1 - x0), 0, 1)
    t = np.clip((Y - y0) / (y1 - y0), 0, 1)
    s = t * SIDE_LEN * 1000
    r = np.interp(t, np.array(SIDE_ARC) / SIDE_LEN, [p[1] for p in KNOB_SIDE]) * 1000
    circ = 2 * math.pi * r
    cells = 26  # tortoiseshell blotches about 3.5 mm, periodic round the knob
    tort = tortoiseshell(a * cells, s / 3.4, cells)
    tn = vnoise(a * 60, s / 1.5, 60)
    col[side] = tort[side]
    rough[side] = (0.20 + 0.05 * tn)[side]
    metal[side] = 0.0

    def wrap(da):
        return (da + 0.5) % 1.0 - 0.5

    gilt = np.zeros((n, n))
    pmask = np.zeros((n, n))
    gilt = np.maximum(gilt, ((s > 2.0) & (s < 3.0)).astype(float))  # band over the collar
    gilt = np.maximum(gilt, (s > SIDE_LEN * 1000 - 0.8).astype(float))  # band at the shoulder (the dome's edge)
    for m in range(24):  # a row of piqué dots over the band
        gilt = np.maximum(gilt, dot(wrap(a - (m + 0.5) / 24) * circ, s - 5.0, 0.42))
    for m in range(32):  # and one under the shoulder
        gilt = np.maximum(gilt, dot(wrap(a - m / 32) * circ, s - (SIDE_LEN * 1000 - 3.6), 0.38))
    # four oval medallions with a bust each (they face each other in pairs), lozenges of dots between
    sc, ax, ay, rim = 24.0, 4.6, 6.8, 0.7
    for k in range(4):
        dx = wrap(a - (k + 0.5) / 4) * circ
        if k % 2:
            dx = -dx
        dy = s - sc
        e = ellipse(dx, dy, ax, ay)
        inner = smoothstep(1.0, 0.97, e)
        ring = smoothstep(1.0 + rim / ay + 0.02, 1.0 + rim / ay - 0.02, e) * (1 - inner)
        ground = inner[..., None]
        col = col * (1 - ground) + (col * 0.55) * ground  # a darker, plain ground inside
        pb, gb = np.zeros((n, n)), np.zeros((n, n))
        sel = (np.abs(dx) < ax) & (np.abs(dy) < ay) & side
        pb[sel], gb[sel] = bust(dx[sel], dy[sel])
        pmask = np.maximum(pmask, pb * inner)
        gilt = np.maximum(gilt, np.maximum(ring, gb * inner))
        for (ox, oy) in ((0, 8.4), (-1.1, 7.9), (1.1, 7.9)):  # three dots over each medallion
            gilt = np.maximum(gilt, dot(dx - ox, dy - oy, 0.45))
        lx = wrap(a - k / 4) * circ
        for gx in (-3, -1.5, 0, 1.5, 3):
            for gy in (-6, -4.5, -3, -1.5, 0, 1.5, 3, 4.5, 6):
                if abs(gx) + abs(gy) <= 3.0 or (gx == 0 and abs(gy) <= 6):
                    gilt = np.maximum(gilt, dot(lx - gx, s - sc - gy, 0.4))
        # the festoon: a gold strip hanging between rosettes over the lozenges
        gilt = np.maximum(gilt, dot(lx, s - 36.2, 0.85))
    fy = 36.2 - 2.6 * np.abs(np.sin(4 * math.pi * a))
    gilt = np.maximum(gilt, smoothstep(0.55, 0.3, np.abs(s - fy)) * (s < 37.5))
    gilt = gilt * side
    pmask = pmask * side
    inlay(gilt, pmask, a * 80, s, 80)

    # the dome from above: a gold rosette, a ring of dots and the gold band at its edge
    x0, y0, x1, y1 = TOP_BOX
    top = (X < x1 + 0.01) & (Y < y1 + 0.01)
    tx = ((X - x0) / (x1 - x0) * 2 - 1) * TOP_R * 1000
    ty = ((Y - y0) / (y1 - y0) * 2 - 1) * TOP_R * 1000
    rad = np.hypot(tx, ty)
    col[top] = tortoiseshell(tx / 3.4 + 40, ty / 3.4)[top]
    rough[top] = 0.20
    metal[top] = 0.0
    tg = smoothstep(TOP_R * 1000 - 0.55, TOP_R * 1000 - 0.4, rad)
    tg = np.maximum(tg, dot(tx, ty, 1.6))
    for m in range(24):
        q = 2 * math.pi * m / 24
        tg = np.maximum(tg, dot(tx - 10.0 * math.cos(q), ty - 10.0 * math.sin(q), 0.42))
    for m in range(8):
        q = 2 * math.pi * (m + 0.5) / 8
        u_ = tx * math.cos(q) + ty * math.sin(q) - 5.0
        v_ = -tx * math.sin(q) + ty * math.cos(q)
        e = ellipse(u_, v_, 2.6, 1.15)
        tg = np.maximum(tg, smoothstep(1.06, 0.98, e) * smoothstep(0.52, 0.62, e))
        tg = np.maximum(tg, dot(tx - 8.3 * math.cos(q), ty - 8.3 * math.sin(q), 0.35))
    inlay(tg * top, np.zeros((n, n)), tx, ty)

    # the baleen shaft: near-black, fine fibres along it, a few brown streaks
    x0, y0, x1, y1 = SHAFT_BOX
    sh = (X >= x0 - 0.01) & (Y < y1 + 0.01)
    sl = np.clip((X - x0) / (x1 - x0), 0, 1)
    sa = np.clip((Y - y0) / (y1 - y0), 0, 1)
    fib = 0.55 * vnoise(sa * 90, sl * 6, 90) + 0.45 * vnoise(sa * 230 + 7, sl * 2, 230)
    streak = smoothstep(0.66, 0.86, vnoise(sa * 14, sl * 3, 14))
    base, light = np.array([0.075, 0.064, 0.056]), np.array([0.22, 0.16, 0.11])
    bc = base * (0.85 + 0.35 * fib)[..., None]
    bc = bc + (light - bc) * (0.65 * streak)[..., None]
    col[sh] = bc[sh]
    rough[sh] = (0.30 + 0.10 * fib)[sh]
    metal[sh] = 0.0

    # the plain swatches: gold (collar, eyelets), brass (ferrule), the dark of the hole
    for box, c, ro, me in ((GOLD_BOX, gold, 0.30, METAL_GOLD), (BRASS_BOX, np.array([0.78, 0.60, 0.31]), 0.42, METAL_BRASS),
                           (DARK_BOX, np.array([0.03, 0.025, 0.02]), 0.9, 0.0)):
        bx0, by0, bx1, by1 = box
        m = (X >= bx0 - 0.008) & (X <= bx1 + 0.008) & (Y >= by0 - 0.008) & (Y <= by1 + 0.008)
        gn = vnoise(X * 30, Y * 30)
        col[m] = (c * (0.94 + 0.08 * gn)[..., None])[m]
        rough[m] = (ro + 0.06 * gn)[m]
        metal[m] = me

    orm = np.stack([np.ones((n, n)), rough, metal], axis=-1)
    return np.clip(col, 0, 1), np.clip(orm, 0, 1)


def make_image(name, rgb, colorspace):
    img = bpy.data.images.new(name, TEX, TEX, alpha=False)
    img.colorspace_settings.name = colorspace
    px = np.ones((TEX, TEX, 4), dtype=np.float32)
    px[..., :3] = rgb
    img.pixels.foreach_set(px.ravel())
    img.file_format = 'PNG'
    img.pack()
    return img


def make_material():
    col, orm = paint()
    col_img = make_image('spazierstock_col', col, 'sRGB')
    orm_img = make_image('spazierstock_orm', orm, 'Non-Color')
    mat = bpy.data.materials.new('spazierstock')
    mat.use_backface_culling = True  # glTF single-sided
    try:
        mat.use_nodes = True
    except AttributeError:
        pass
    nt = mat.node_tree
    bsdf = next((nd for nd in nt.nodes if nd.type == 'BSDF_PRINCIPLED'), None) or nt.nodes.new('ShaderNodeBsdfPrincipled')
    out = next((nd for nd in nt.nodes if nd.type == 'OUTPUT_MATERIAL'), None) or nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    tc = nt.nodes.new('ShaderNodeTexImage')
    tc.image = col_img
    tm = nt.nodes.new('ShaderNodeTexImage')
    tm.image = orm_img
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(tc.outputs['Color'], bsdf.inputs['Base Color'])
    nt.links.new(tm.outputs['Color'], sep.inputs['Color'])
    nt.links.new(sep.outputs['Green'], bsdf.inputs['Roughness'])
    nt.links.new(sep.outputs['Blue'], bsdf.inputs['Metallic'])
    tc.location, tm.location, sep.location = (-600, 300), (-600, -50), (-300, -50)
    return mat


def build():
    b = Builder()
    build_knob(b)
    build_collar(b)
    build_shaft(b)
    build_ferrule(b)
    build_eyelets(b)

    def from_above(c):
        return 0.5 + 0.5 * c.x / TOP_R, 0.5 + 0.5 * c.y / TOP_R

    def swatch(c):
        return 0.5 + 0.45 * math.sin(7 * c.z + 40 * c.x), 0.5 + 0.45 * math.cos(9 * c.z + 40 * c.y)

    b.project({'dome'}, TOP_BOX, from_above)
    b.project({'collar', 'eyelet'}, GOLD_BOX, swatch)
    b.project({'ferrule'}, BRASS_BOX, swatch)
    b.project({'hole'}, DARK_BOX, swatch)
    counts = b.counts()
    b.bm.faces.layers.int.remove(b.part)
    me = bpy.data.meshes.new('Spazierstock')
    b.bm.to_mesh(me)
    b.bm.free()
    for p in me.polygons:
        p.use_smooth = True
    me.set_sharp_from_angle(angle=math.radians(40))
    me.materials.append(make_material())
    obj = bpy.data.objects.new('Spazierstock', me)
    bpy.context.scene.collection.objects.link(obj)
    return obj, counts


def export_glb(obj, path):
    for o in bpy.context.scene.objects:
        o.select_set(o == obj)
    bpy.context.view_layer.objects.active = obj
    want = dict(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=True,
                export_texcoords=True, export_normals=True, export_tangents=False, export_materials='EXPORT',
                export_image_format='WEBP', export_image_quality=90, export_animations=False, export_skins=False,
                export_morph=False, export_cameras=False, export_lights=False, export_extras=False,
                export_attributes=False, export_vertex_color='NONE')
    known = bpy.ops.export_scene.gltf.get_rna_type().properties.keys()
    bpy.ops.export_scene.gltf(**{k: v for k, v in want.items() if k in known})


# ---- preview renders (not saved in the .blend) ----
def look_at(cam, target):
    d = Vector(target) - cam.location
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()


def render(out_dir):
    scene = bpy.context.scene
    for engine in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT', 'CYCLES'):
        try:
            scene.render.engine = engine
            break
        except TypeError:
            continue
    if scene.render.engine == 'CYCLES':
        scene.cycles.samples = 96
    else:
        for attr, val in (('taa_render_samples', 64), ('use_raytracing', True)):
            if hasattr(scene.eevee, attr):
                setattr(scene.eevee, attr, val)
    world = bpy.data.worlds.new('studio')
    scene.world = world
    try:
        world.use_nodes = True
    except AttributeError:
        pass
    nt = world.node_tree
    bg = next(nd for nd in nt.nodes if nd.type == 'BACKGROUND')
    tex = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    ramp_n = nt.nodes.new('ShaderNodeValToRGB')
    el = ramp_n.color_ramp.elements
    el[0].position, el[0].color = 0.42, (0.16, 0.14, 0.12, 1)
    el[1].position, el[1].color = 0.62, (0.62, 0.70, 0.82, 1)
    mid = el.new(0.5)
    mid.color = (0.85, 0.82, 0.74, 1)
    mapr = nt.nodes.new('ShaderNodeMapRange')
    mapr.inputs['From Min'].default_value, mapr.inputs['From Max'].default_value = -1.0, 1.0
    nt.links.new(tex.outputs['Generated'], sep.inputs['Vector'])
    nt.links.new(sep.outputs['Z'], mapr.inputs['Value'])
    nt.links.new(mapr.outputs['Result'], ramp_n.inputs['Fac'])
    nt.links.new(ramp_n.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 1.0
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.0
    sun.rotation_euler = (math.radians(50), math.radians(10), math.radians(30))
    scene.collection.objects.link(sun)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    scene.collection.objects.link(cam)
    scene.camera = cam
    mid_z = (Z_APEX + Z_TIP) / 2
    q = math.radians(35)
    views = {
        'whole': dict(loc=(1.5 * math.cos(q), 1.5 * math.sin(q), mid_z), at=(0, 0, mid_z), ortho=0.98, res=(900, 1600)),
        'upper': dict(loc=(0.8 * math.cos(q), 0.8 * math.sin(q), -0.035), at=(0, 0, -0.035), ortho=0.16, res=(1000, 1400)),
        # facing a medallion (they sit at 45°, 135°, ... round the knob)
        'knob': dict(loc=(0.21 * math.cos(math.pi / 4), 0.21 * math.sin(math.pi / 4), 0.075), at=(0, 0, -0.003), ortho=None, res=(1400, 1400)),
    }
    for name, view in views.items():
        scene.render.resolution_x, scene.render.resolution_y = view['res']
        cam.location = view['loc']
        look_at(cam, view['at'])
        if view['ortho']:
            cam.data.type = 'ORTHO'
            cam.data.ortho_scale = view['ortho']
        else:
            cam.data.type = 'PERSP'
            cam.data.lens = 100
        cam.data.clip_start = 0.01
        # absolute: Blender resolves a relative render path against the drive root, not the cwd
        scene.render.filepath = os.path.join(os.path.abspath(out_dir), f'spazierstock-{name}.png')
        bpy.ops.render.render(write_still=True)
        print('render', scene.render.filepath)


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument('--blend', required=True)
    ap.add_argument('--glb', required=True)
    ap.add_argument('--render')
    args = ap.parse_args(argv)
    # Blender resolves relative paths against the drive root, not the working directory
    args.blend, args.glb = os.path.abspath(args.blend), os.path.abspath(args.glb)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    obj, counts = build()
    tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    print('triangles', tris, counts)
    # the scene and what it uses, without the UI: the workspaces' file browsers keep the current
    # folder (a local path with the user name), which must not go into the repository
    bpy.data.libraries.write(args.blend, {bpy.context.scene}, path_remap='NONE', compress=True)
    export_glb(obj, args.glb)
    print('wrote', args.blend, args.glb)
    if args.render:
        render(args.render)


main()
