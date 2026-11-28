"""
Hirschfänger (hunting hanger) for Karlsberg Quest (TASK-003): an original model in the spirit of a
German court hanger of about 1760 to 1780 (art/weapons/README.md has the sources). Own work,
CC0-1.0. Built from code so it can be rebuilt and reviewed; the saved .blend can be edited by hand.

  blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P art/weapons/hirschfaenger.py -- \
    --blend art/weapons/hirschfaenger.blend --glb <tmp>/hirschfaenger.raw.glb [--render <dir>]

Sword space (u, v, w): u along the blade to the tip, v toward the spine (the edge is -v), w across
the flats (+w is the outer side, with the shell). In Blender x = w, y = -u, z = v, so the glTF export
(+Y up) has the blade along +Z and the spine along +Y. Metres; the origin is the middle of the grip.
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

# ---- layout (metres, sword space) ----
BLADE_U0 = 0.060  # blade root, inside the guard block
BLADE_LEN = 0.550
GRIP_FRONT = 0.050  # the grip runs from the ferrule back into the pommel cap
GRIP_BACK = -0.052
GUARD_U = (0.052, 0.066)
GUARD_V = 0.0165
GUARD_W = 0.0088

# ---- texture atlas (UV 0..1, y up) ----
BLADE_POS_Y = 0.50  # outer flat: y 0.50..0.75 (edge → spine)
BLADE_NEG_Y = 0.75  # inner flat: y 0.75..1.00
STEEL_Y = 0.44  # spine and edge strips
ANTLER_BOX = (0.0, 0.0, 0.5, 0.38)
GOLD_BOX = (0.56, 0.01, 0.99, 0.37)
DECOR_S, DECOR_X = 0.42, 0.70  # the decorated upper blade gets more texels
GOLD_PARTS = ('guard', 'quillons', 'shell', 'ferrule', 'cap', 'studs')
# The game lights metal mostly through its hemisphere ambient (image-based light at 0.45,
# src/render/standard.ts), so fully metallic steel reads dark there. Like the avatar's brass
# (metalness 0.75, roughness 0.38), steel and gilt stay a little below 1.
METAL_STEEL, METAL_GILT = 0.70, 0.75


def sx(s):
    """Blade length 0..1 → atlas x."""
    x = s / DECOR_S * DECOR_X if s <= DECOR_S else DECOR_X + (s - DECOR_S) / (1 - DECOR_S) * (1 - DECOR_X)
    return 0.002 + 0.993 * x


def P(u, v, w):
    return Vector((w, -u, v))


def ramp(x, a, b):
    return min(1.0, max(0.0, (x - a) / (b - a)))


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


# ---- noise (shared by the grip's shape and its texture) ----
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


def antler(a, g):
    """Antler relief 0..1 round the grip (a 0..1) and along it (g 0..1): long grooves and pearls."""
    a = np.asarray(a, dtype=np.float64)
    g = np.asarray(g, dtype=np.float64)
    return 0.6 * vnoise(a * 9, g * 2.2, 9) + 0.4 * vnoise(a * 22 + 3, g * 9 + 7, 22)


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

    def label(self, name):
        """Tag the faces made since the last label as one part."""
        self.parts.append(name)
        n = len(self.parts)
        for f in self.bm.faces:
            if f[self.part] == 0:
                f[self.part] = n

    def gold_uvs(self):
        """The gilt parts sample the gold swatch (a plain projection: the swatch is nearly even)."""
        ids = {i + 1 for i, n in enumerate(self.parts) if n in GOLD_PARTS}
        x0, y0, x1, y1 = GOLD_BOX
        for f in self.bm.faces:
            if f[self.part] in ids:
                for loop in f.loops:
                    c = loop.vert.co
                    u, v, w = -c.y, c.z, c.x
                    loop[self.uv].uv = (x0 + (x1 - x0) * ramp(u + 0.6 * w, -0.09, 0.10), y0 + (y1 - y0) * ramp(v + 0.4 * w, -0.05, 0.05))

    def counts(self):
        return {n: sum(len(f.verts) - 2 for f in self.bm.faces if f[self.part] == i + 1) for i, n in enumerate(self.parts)}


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


def fan(b, ring, tip, uvf=None):
    t = b.vert(tip)
    n = len(ring)
    for j in range(n):
        k = (j + 1) % n
        b.face([ring[j], ring[k], t], uvf(j, k) if uvf else [NOUV] * 3)
    return t


def cap(b, ring, uv=NOUV):
    b.face(list(ring), [uv] * len(ring))


# ---- blade: single edge, slight curve, fuller, clipped point ----
BH = [0.0, 0.2, 0.6, 0.66, 0.8, 0.86, 1.0]  # across a flat, edge (0) → spine (1)
BS = [0, 0.025, 0.06, 0.12, 0.2, 0.3, 0.4, 0.5, 0.6, 0.68, 0.74, 0.79, 0.84, 0.88, 0.92, 0.95, 0.975, 0.99]
EDGE = 0.0007  # thickness at the edge
NB = len(BH)
POINT_H = 0.40  # the point sits 40 % up from the edge


def blade_frame(s):
    """Edge and spine height (v), flat and back thickness, fuller depth at blade length s (0..1)."""
    width = 0.030 - 0.007 * s
    centre = 0.016 * s * s  # the slight curve: the tip rises toward the spine side
    edge, spine = centre - width / 2, centre + width / 2
    flat = 0.0062 - 0.0026 * s
    back = flat
    if s > 0.80:  # clipped point: the back drops to the point, the edge rises late
        t = (s - 0.80) / 0.20
        point = 0.016 - 0.023 / 2 + POINT_H * 0.023
        spine += (point - spine) * t ** 1.15
        edge += (point - edge) * t ** 2.2
        flat *= 1 - 0.85 * t * t
        back = flat + (EDGE - flat) * min(1.0, t / 0.35)
    fuller = 0.0011 * ramp(s, 0.05, 0.08) * (1 - ramp(s, 0.58, 0.64))
    return edge, spine, flat, back, fuller


def thickness(h, flat, back):
    if h <= 0.2:
        return EDGE + (0.75 * flat - EDGE) * h / 0.2
    return 0.75 * flat + (back - 0.75 * flat) * (h - 0.2) / 0.8


def blade_ring(s):
    edge, spine, flat, back, fuller = blade_frame(s)
    u = BLADE_U0 + BLADE_LEN * s
    side = []
    for h in BH:
        v = edge + h * (spine - edge)
        w = thickness(h, flat, back) / 2 - (fuller if 0.62 < h < 0.84 else 0.0)
        side.append((v, w))
    return [P(u, v, w) for v, w in side] + [P(u, v, -w) for v, w in reversed(side)]


def blade_kind(j):
    """Strip of ring face j: outer flat, spine, inner flat, edge."""
    if j < NB - 1:
        return '+'
    if j == NB - 1:
        return 'spine'
    if j < 2 * NB - 1:
        return '-'
    return 'edge'


def blade_corner(m, s, kind, h=None):
    x = sx(s)
    if kind == 'spine':
        return (x, STEEL_Y + (-0.01 if m == NB - 1 else 0.01))
    if kind == 'edge':
        return (x, STEEL_Y - 0.03 + (0.005 if m == 0 else -0.005))
    if h is None:
        h = BH[m] if m < NB else BH[2 * NB - 1 - m]
    return (x, (BLADE_POS_Y if kind == '+' else BLADE_NEG_Y) + 0.25 * min(h, 0.999))


def build_blade(b):
    rings = [blade_ring(s) for s in BS]

    def uvf(i, j, k):
        kind = blade_kind(j)
        s0, s1 = BS[i], BS[i + 1]
        return [blade_corner(j, s0, kind), blade_corner(k, s0, kind), blade_corner(k, s1, kind), blade_corner(j, s1, kind)]

    vs = sweep(b, rings, uvf)
    cap(b, vs[0], (0.5, STEEL_Y))
    edge, spine, _, _, _ = blade_frame(1.0)
    s_last = BS[-1]

    def tip_uv(j, k):
        kind = blade_kind(j)
        return [blade_corner(j, s_last, kind), blade_corner(k, s_last, kind), blade_corner(j, 1.0, kind, h=POINT_H)]

    fan(b, vs[-1], P(BLADE_U0 + BLADE_LEN, edge, 0.0), tip_uv)
    b.label('blade')


# ---- hilt ----
def build_guard(b):
    (u0, u1), vh, wh = GUARD_U, GUARD_V, GUARD_W
    vs = [b.vert(P(u, v, w)) for u in (u0, u1) for v in (-vh, vh) for w in (-wh, wh)]

    def ix(iu, iv, iw):
        return vs[iu * 4 + iv * 2 + iw]

    quads = [
        (ix(0, 0, 0), ix(0, 1, 0), ix(0, 1, 1), ix(0, 0, 1)),
        (ix(1, 0, 0), ix(1, 0, 1), ix(1, 1, 1), ix(1, 1, 0)),
        (ix(0, 0, 0), ix(0, 0, 1), ix(1, 0, 1), ix(1, 0, 0)),
        (ix(0, 1, 0), ix(1, 1, 0), ix(1, 1, 1), ix(0, 1, 1)),
        (ix(0, 0, 0), ix(1, 0, 0), ix(1, 1, 0), ix(0, 1, 0)),
        (ix(0, 0, 1), ix(0, 1, 1), ix(1, 1, 1), ix(1, 0, 1)),
    ]
    for q in quads:
        b.face(list(q), [NOUV] * 4)
    edges = list({e for v in vs for e in v.link_edges})
    bmesh.ops.bevel(b.bm, geom=vs + edges, offset=0.0016, segments=1, profile=0.5, affect='EDGES')
    b.label('guard')


def bezier(p, t):
    a = 1 - t
    return tuple(a * a * a * p[0][i] + 3 * a * a * t * p[1][i] + 3 * a * t * t * p[2][i] + t * t * t * p[3][i] for i in range(2))


def ring_round(centre, tangent, radius_n, radius_w, sides):
    """A ring in sword space round `centre` (u, v, w), normal to an in-plane `tangent` (u, v)."""
    tu, tv = tangent
    nu, nv = -tv, tu
    cu, cv, cw = centre
    out = []
    for k in range(sides):
        q = 2 * math.pi * k / sides
        out.append(P(cu + radius_n * math.cos(q) * nu, cv + radius_n * math.cos(q) * nv, cw + radius_w * math.sin(q)))
    return out


def quillon(b, pts, r0, r1):
    """A tapering round bar along a cubic Bezier in the blade plane, ending in an acorn."""
    n, sides = 10, 8
    cs = [bezier(pts, i / (n - 1)) for i in range(n)]

    def tangent(i):
        a, c = cs[max(i - 1, 0)], cs[min(i + 1, n - 1)]
        tu, tv = c[0] - a[0], c[1] - a[1]
        length = math.hypot(tu, tv)
        return tu / length, tv / length

    rings = []
    for i, (u, v) in enumerate(cs):
        r = r0 + (r1 - r0) * i / (n - 1)
        rings.append(ring_round((u, v, 0.0), tangent(i), r, r, sides))
    vs = sweep(b, rings)
    cap(b, vs[0])
    # the acorn: an egg along the bar's end, narrow toward the bar
    tu, tv = tangent(n - 1)
    eu, ev = cs[-1]
    ra, rr = 0.0060, 0.0050
    cu, cv = eu + tu * 0.0045, ev + tv * 0.0045
    lats = [-62, -28, 8, 42, 70]
    knob = []
    for beta in lats:
        bb = math.radians(beta)
        rad = rr * math.cos(bb) * (0.78 if beta < 0 else 1.0)
        off = ra * math.sin(bb)
        knob.append(ring_round((cu + tu * off, cv + tv * off, 0.0), (tu, tv), rad, rad, sides))
    kv = sweep(b, knob)
    fan(b, kv[0], P(cu - tu * ra * 0.92, cv - tv * ra * 0.92, 0.0))
    fan(b, kv[-1], P(cu + tu * ra, cv + tv * ra, 0.0))


def build_quillons(b):
    # S-shaped: the edge-side bar bends toward the tip, the spine-side bar toward the grip
    quillon(b, ((0.059, -0.013), (0.0605, -0.027), (0.066, -0.037), (0.075, -0.040)), 0.0045, 0.0030)
    quillon(b, ((0.059, 0.013), (0.058, 0.024), (0.053, 0.032), (0.045, 0.034)), 0.0045, 0.0030)
    b.label('quillons')


def build_shell(b):
    """A small scallop shell on the outer side, turned toward the blade (DHM: shell and quillons small)."""
    hu, hv, hw = 0.0630, 0.0, 0.0045
    alpha = math.radians(28)
    du = (math.cos(alpha), math.sin(alpha))  # (u, w): outward toward the tip
    nn = (-math.sin(alpha), math.cos(alpha))  # (u, w): the plate's outer normal
    r0, nr, nphi, phi_max = 0.003, 5, 15, math.radians(80)

    def pt(i, j, lift):
        rf = i / (nr - 1)
        phi = -phi_max + 2 * phi_max * j / (nphi - 1)
        big = 0.030 * (0.93 + 0.07 * math.cos(9 * phi)) * (0.86 + 0.14 * math.cos(phi))
        rho = r0 + (big - r0) * rf
        dome = 0.0032 * math.sin(math.pi * 0.9 * rf) + 0.0008 * math.cos(9 * phi) * rf + lift
        a = rho * math.cos(phi)
        return P(hu + a * du[0] + dome * nn[0], hv + 0.9 * rho * math.sin(phi), hw + a * du[1] + dome * nn[1])

    top = [[b.vert(pt(i, j, 0.0)) for j in range(nphi)] for i in range(nr)]
    bot = [[b.vert(pt(i, j, -0.0012)) for j in range(nphi)] for i in range(nr)]
    q = [NOUV] * 4
    for i in range(nr - 1):
        for j in range(nphi - 1):
            b.face([top[i][j], top[i][j + 1], top[i + 1][j + 1], top[i + 1][j]], q)
            b.face([bot[i][j], bot[i + 1][j], bot[i + 1][j + 1], bot[i][j + 1]], q)
    for j in range(nphi - 1):
        for i in (0, nr - 1):
            b.face([top[i][j], bot[i][j], bot[i][j + 1], top[i][j + 1]], q)
    for i in range(nr - 1):
        for j in (0, nphi - 1):
            b.face([top[i][j], top[i + 1][j], bot[i + 1][j], bot[i][j]], q)
    b.label('shell')


GRIP_RINGS, GRIP_SIDES = 14, 12


def grip_axis(u):
    """g (0 at the ferrule, 1 at the cap) and the axis height: the grip bends a little toward the edge."""
    g = (GRIP_FRONT - u) / (GRIP_FRONT - GRIP_BACK)
    return g, -0.010 * g * g


def grip_radii(g):
    g = min(max(g, 0.0), 1.0)
    return 0.0125 + 0.0012 * g, 0.0090 + 0.0008 * g


def relief(a, g):
    return 1 + 0.10 * (float(antler(a, g)) - 0.5)


def build_grip(b):
    rings = []
    for i in range(GRIP_RINGS):
        g = i / (GRIP_RINGS - 1)
        u = GRIP_FRONT + (GRIP_BACK - GRIP_FRONT) * g
        _, c = grip_axis(u)
        rv, rw = grip_radii(g)
        ring = []
        for k in range(GRIP_SIDES):
            a = k / GRIP_SIDES
            q = 2 * math.pi * a
            m = relief(a, g)
            ring.append(P(u, c + rv * m * math.cos(q), rw * m * math.sin(q)))
        rings.append(ring)
    x0, y0, x1, y1 = ANTLER_BOX

    def uvf(i, j, k):
        a0, a1 = j / GRIP_SIDES, (j + 1) / GRIP_SIDES
        g0, g1 = i / (GRIP_RINGS - 1), (i + 1) / (GRIP_RINGS - 1)
        return [(x0 + (x1 - x0) * a, y0 + (y1 - y0) * g) for a, g in ((a0, g0), (a1, g0), (a1, g1), (a0, g1))]

    vs = sweep(b, rings, uvf)
    cap(b, vs[0], (0.25, 0.19))
    cap(b, vs[-1], (0.25, 0.19))
    b.label('grip')


def lathe(b, profile, sides=12, tip=None):
    """Round the grip axis: profile [(u, scale)], scale × the grip radii there (no relief)."""
    rings = []
    for u, sc in profile:
        g, c = grip_axis(u)
        rv, rw = grip_radii(g)
        rings.append([P(u, c + rv * sc * math.cos(q), rw * sc * math.sin(q)) for q in (2 * math.pi * k / sides for k in range(sides))])
    vs = sweep(b, rings)
    if tip is not None:
        _, c = grip_axis(tip)
        fan(b, vs[-1], P(tip, c, 0.0))


def build_ferrule(b):
    lathe(b, [(0.0385, 0.90), (0.0400, 1.06), (0.0415, 1.12), (0.0500, 1.12), (0.0515, 1.10), (0.0530, 0.95)])
    b.label('ferrule')


def build_cap(b):
    lathe(b, [(-0.0455, 0.90), (-0.0470, 1.06), (-0.0490, 1.12), (-0.0530, 1.13), (-0.0570, 1.10), (-0.0620, 1.00),
              (-0.0665, 0.82), (-0.0695, 0.56), (-0.0710, 0.40), (-0.0722, 0.44), (-0.0745, 0.36)], tip=-0.0765)
    b.label('cap')


def build_studs(b):
    for u in (-0.030, -0.002, 0.026):
        for side in (1, -1):
            g, c = grip_axis(u)
            _, rw = grip_radii(g)
            w0 = side * rw * relief(0.25 if side > 0 else 0.75, g)
            rim, mid = [], []
            for k in range(6):
                q = 2 * math.pi * k / 6
                rim.append(P(u + 0.0027 * math.cos(q), c + 0.0027 * math.sin(q), w0 - side * 0.0008))
                mid.append(P(u + 0.0017 * math.cos(q), c + 0.0017 * math.sin(q), w0 + side * 0.0009))
            vs = sweep(b, [rim, mid])
            fan(b, vs[1], P(u, c, w0 + side * 0.0015))
    b.label('studs')


# ---- texture set ----
def paint():
    """Base colour (sRGB) and metallic / roughness (linear: G roughness, B metallic) for the atlas."""
    n = TEX
    X, Y = np.meshgrid((np.arange(n) + 0.5) / n, (np.arange(n) + 0.5) / n)
    steel = np.array([0.74, 0.76, 0.78])
    blue = np.array([0.15, 0.23, 0.46])  # blued steel of the etched field
    gold = np.array([0.93, 0.73, 0.36])
    col = np.empty((n, n, 3))
    col[:] = steel * (0.97 + 0.05 * vnoise(X * 40, Y * 400))[..., None]
    rough = np.full((n, n), 0.30)
    metal = np.full((n, n), METAL_STEEL)

    # the blade's flats
    flats = Y >= BLADE_POS_Y
    h = np.where(Y >= BLADE_NEG_Y, (Y - BLADE_NEG_Y) / 0.25, (Y - BLADE_POS_Y) / 0.25)
    xs = np.clip((X - 0.002) / 0.993, 0, 1)
    s = np.where(xs <= DECOR_X, xs / DECOR_X * DECOR_S, DECOR_S + (xs - DECOR_X) / (1 - DECOR_X) * (1 - DECOR_S))
    brushed = 0.5 * vnoise(s * 40, h * 3) + 0.5 * vnoise(s * 4, h * 90)
    shade = 0.96 + 0.06 * brushed
    edge = smoothstep(0.22, 0.17, h)
    fuller = smoothstep(0.58, 0.62, h) * smoothstep(0.88, 0.84, h)
    bcol = steel * (shade * (1 + 0.07 * edge - 0.07 * fuller))[..., None]
    brough = 0.30 - 0.09 * edge + 0.05 * fuller + 0.04 * (brushed - 0.5)

    # the etched field on the upper blade (FIKTION): blued, a gilt vine with leaves and berries
    width = (0.030 - 0.007 * s) * 1000
    h0, h1 = 0.16, 0.56
    xm = (s - 0.05) * BLADE_LEN * 1000
    ym = (h - h0) * width
    fh = (h1 - h0) * width
    flen = (0.40 - 0.05) * BLADE_LEN * 1000
    infield = (xm >= 0) & (xm <= flen) & (h >= h0) & (h <= h1)
    period, amp = 26.0, 0.27 * fh
    yc = 0.5 * fh + amp * np.sin(2 * np.pi * xm / period)
    slope = amp * 2 * np.pi / period * np.cos(2 * np.pi * xm / period)
    gilt = smoothstep(0.75, 0.45, np.abs(ym - yc) / np.sqrt(1 + slope ** 2))
    for k in range(int(flen / (period / 2)) + 1):
        xk = period / 4 + k * period / 2
        sign = 1.0 if k % 2 == 0 else -1.0
        # a leaf hanging inward from each crest, a berry before it
        lx, ly = xk + 3.6, 0.5 * fh + sign * (amp - 0.30 * fh)
        rot = math.radians(-28 * sign)
        ex = (xm - lx) * math.cos(rot) + (ym - ly) * math.sin(rot)
        ey = -(xm - lx) * math.sin(rot) + (ym - ly) * math.cos(rot)
        gilt = np.maximum(gilt, smoothstep(1.08, 0.92, np.sqrt((ex / 3.2) ** 2 + (ey / 1.15) ** 2)))
        bx, by = xk - 4.2, 0.5 * fh + sign * (amp - 0.15 * fh)
        gilt = np.maximum(gilt, smoothstep(0.85, 0.6, np.hypot(xm - bx, ym - by)))
    border = np.minimum(np.abs(ym - 0.6), np.abs(ym - (fh - 0.6)))
    ends = np.minimum(np.abs(xm - 0.8), np.abs(xm - (flen - 0.8)))
    gilt = np.maximum(gilt, smoothstep(0.45, 0.25, border))
    gilt = np.maximum(gilt, smoothstep(0.65, 0.4, ends))
    gilt = gilt * infield
    bcol = np.where(infield[..., None], blue * shade[..., None], bcol)
    brough = np.where(infield, 0.34, brough)
    bcol = bcol * (1 - gilt[..., None]) + gold * gilt[..., None]
    brough = brough * (1 - gilt) + 0.36 * gilt
    col[flats] = bcol[flats]
    rough[flats] = brough[flats]
    metal[flats] = (METAL_STEEL * (1 - gilt) + METAL_GILT * gilt)[flats]

    # antler: the same relief as the grip's shape, plus fine streaks along it
    x0, y0, x1, y1 = ANTLER_BOX
    an = (X < x1) & (Y < y1)
    a, g = X / x1, Y / y1
    rel = antler(a, g)
    fine = 0.5 * vnoise(a * 70, g * 6, 70) + 0.5 * vnoise(a * 160, g * 40, 160)
    tone = np.clip(0.05 + 1.5 * (rel - 0.35) + 0.35 * (fine - 0.5), 0, 1)
    dark, light = np.array([0.23, 0.14, 0.08]), np.array([0.84, 0.74, 0.56])
    acol = dark + (light - dark) * smoothstep(0.0, 1.0, tone)[..., None]
    col[an] = acol[an]
    rough[an] = (0.82 - 0.25 * tone)[an]
    metal[an] = 0.0

    # gilt brass
    gx0, gy0, gx1, gy1 = GOLD_BOX
    gd = (X >= gx0 - 0.01) & (Y < gy1 + 0.01)
    gn = vnoise(X * 30, Y * 30)
    col[gd] = (gold * (0.94 + 0.09 * gn)[..., None])[gd]
    rough[gd] = (0.33 + 0.08 * gn)[gd]
    metal[gd] = METAL_GILT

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
    col_img = make_image('hirschfaenger_col', col, 'sRGB')
    orm_img = make_image('hirschfaenger_orm', orm, 'Non-Color')
    mat = bpy.data.materials.new('hirschfaenger')
    mat.use_backface_culling = True  # the mesh is closed: glTF single-sided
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
    build_blade(b)
    build_guard(b)
    build_quillons(b)
    build_shell(b)
    build_grip(b)
    build_ferrule(b)
    build_cap(b)
    build_studs(b)
    b.gold_uvs()
    counts = b.counts()
    bmesh.ops.recalc_face_normals(b.bm, faces=b.bm.faces[:])
    b.bm.faces.layers.int.remove(b.part)
    me = bpy.data.meshes.new('Hirschfaenger')
    b.bm.to_mesh(me)
    b.bm.free()
    for p in me.polygons:
        p.use_smooth = True
    me.set_sharp_from_angle(angle=math.radians(38))
    me.materials.append(make_material())
    obj = bpy.data.objects.new('Hirschfaenger', me)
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


def render(obj, out_dir):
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
    scene.render.resolution_x, scene.render.resolution_y = 1600, 900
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
    centre = (0.0, -0.265, 0.0)
    views = {
        'side': dict(loc=(1.2, -0.265, 0.0), ortho=0.76),
        'three-quarter': dict(loc=(0.95, 0.45, 0.62), ortho=None),
    }
    for name, view in views.items():
        cam.location = view['loc']
        look_at(cam, centre)
        if view['ortho']:
            cam.data.type = 'ORTHO'
            cam.data.ortho_scale = view['ortho']
        else:
            cam.data.type = 'PERSP'
            cam.data.lens = 70
        # absolute: Blender resolves a relative render path against the drive root, not the cwd
        scene.render.filepath = os.path.join(os.path.abspath(out_dir), f'hirschfaenger-{name}.png')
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
        render(obj, args.render)


main()
