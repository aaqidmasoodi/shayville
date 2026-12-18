"""Builds public/models/kit.glb: the courtyard's modular architecture. See art/README.md.

Every mesh is named `<piece>__<surface>`. The game picks a world-projected scanned
material per surface, so pieces carry no UVs; vertex colour holds tint x baked occlusion.
Sizes match src/world/layout.ts. Blender is Z-up; the exporter converts.
"""

import math
import os
import sys

import bmesh
from mathutils import Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from piece import *  # noqa: E402, F403


def arch_bay(name, width, height, thick, opening, spring, apex, frieze):
    p = Piece(name)
    w, t = width / 2, thick / 2
    inner = arch_points(opening, spring, apex)
    # Core wall: two piers and the masonry over the arch, in strips so shading stays clean.
    for side in (-1, 1):
        x0, x1 = sorted((side * opening / 2, side * w))
        p.box("brick", (x0, -t, 0), (x1, t, spring), SAND, bevel=0)
    for (xa, za), (xb, zb) in zip(inner, inner[1:]):
        bm = bmesh.new()
        quad = [bm.verts.new(c) for c in ((xa, -t, za), (xb, -t, zb), (xb, -t, height), (xa, -t, height))]
        bm.faces.new(quad)
        back = [bm.verts.new(c) for c in ((xa, t, za), (xa, t, height), (xb, t, height), (xb, t, zb))]
        bm.faces.new(back)
        bm.faces.new([bm.verts.new(c) for c in ((xa, -t, za), (xa, t, za), (xb, t, zb), (xb, -t, zb))])
        p.absorb("brick", bm, SAND)
    for side in (-1, 1):
        x0, x1 = sorted((side * opening / 2, side * w))
        p.box("brick", (x0, -t, spring), (x1, t, height), SAND, bevel=0)

    for face in (-1, 1):
        is_front = face < 0

        def slab(a, b):
            """Depth range measured outward from this face of the wall."""
            return tuple(sorted((face * (t + a), face * (t + b))))

        # Voussoirs: individually cut stones round the arch, standing proud of the wall.
        depth = 0.30 * min(1.4, opening / 2.5)
        count = 19 if opening < 3 else 27
        fine_in = arch_points(opening - 0.05, spring, apex - 0.04, 60)
        fine_out = offset_arch(opening, spring, apex, depth, 60)
        for i in range(count):
            a, b = i / count * 120, (i + 1) / count * 120
            ks = [a + 0.9, (a + b) / 2, b - 0.9]

            def along(line, k):
                j = min(119, int(k))
                f = k - j
                return (line[j][0] * (1 - f) + line[j + 1][0] * f, line[j][1] * (1 - f) + line[j + 1][1] * f)

            stone = [along(fine_in, k) for k in ks] + [along(fine_out, k) for k in reversed(ks)]
            y0, y1 = slab(-0.1, 0.055 if i % 2 else 0.075)
            tone = OCHRE if i % 2 else PALE
            shade = 0.9 + 0.2 * noise.noise(Vector((i * 3.1, face, width)))
            p.prism("plaster", stone, y0, y1, tuple(c * shade for c in tone), bevel=0.012 if is_front else 0, buried=-face)
        if not is_front:
            continue  # The side facing the walkway stays plain brick and stone.
        # A thin moulding outside the voussoirs.
        line_in = offset_arch(opening, spring, apex, depth + 0.025, 20)
        line_out = offset_arch(opening, spring, apex, depth + 0.085, 20)
        y0, y1 = slab(-0.05, 0.10)
        for (a, b), (c, d) in zip(zip(line_in, line_in[1:]), zip(line_out, line_out[1:])):
            p.prism("plaster", [a, b, d, c], y0, y1, PALE, buried=-face)
        # Raised rectangular frame (alfiz) around the arch.
        edge = w - 0.10
        top = height - frieze - 0.14
        for side in (-1, 1):
            x0, x1 = sorted((side * edge, side * (edge - 0.07)))
            p.box("plaster", (x0, slab(-0.05, 0.05)[0], spring + 0.1), (x1, slab(-0.05, 0.05)[1], top), PALE)
        p.box("plaster", (-edge, slab(-0.05, 0.05)[0], top), (edge, slab(-0.05, 0.05)[1], top + 0.07), PALE)
        # Carved stars in the spandrels, ringed by a roundel.
        sx = w - 0.42 * (width / 3.5)
        sz = top - 0.36 * (width / 3.5)
        for side in (-1, 1):
            r = 0.2 * (width / 3.5) ** 0.8
            ring = [(side * sx + math.sin(i / 24 * math.tau) * r * 1.28, sz + math.cos(i / 24 * math.tau) * r * 1.28) for i in range(24)]
            p.prism("plaster", ring, *slab(-0.05, 0.03), OCHRE, bevel=0.01, buried=-face)
            p.prism("plaster", star(side * sx, sz, r), *slab(-0.05, 0.06), PALE, bevel=0.012, buried=-face)
            p.prism("plaster", star(side * sx, sz, r * 0.5), *slab(-0.05, 0.085), TEAL, buried=-face)
        # Frieze of interlocking lozenges under the cornice.
        z0 = height - frieze
        p.box("plaster", (-w, slab(-0.05, 0.035)[0], z0), (w, slab(-0.05, 0.035)[1], height), OCHRE, bevel=0)
        n = max(6, round(width / 0.29))
        for i in range(n):
            cx = -w + (i + 0.5) * width / n
            h, s = frieze * 0.40, width / n * 0.46
            cz = z0 + frieze / 2
            p.prism("plaster", [(cx, cz + h), (cx + s, cz), (cx, cz - h), (cx - s, cz)], *slab(0.02, 0.07), PALE, bevel=0.014, buried=-face)
            p.prism("plaster", [(cx, cz + h * 0.45), (cx + s * 0.45, cz), (cx, cz - h * 0.45), (cx - s * 0.45, cz)], *slab(0.02, 0.088), TEAL if i % 2 else OCHRE, buried=-face)
    # Engaged columns carrying the arch, with moulded bases and bell capitals.
    r = 0.115 * min(1.5, opening / 2.5)
    for side in (-1, 1):
        for face in (-1, 1):
            c = (side * (opening / 2 + r * 0.55), face * (t + r * 0.35), 0)
            s = spring
            p.lathe("marble", [
                (0.0, 0.0), (r * 1.75, 0.0), (r * 1.75, 0.10), (r * 1.35, 0.14), (r * 1.5, 0.19), (r * 1.15, 0.25),
                (r, 0.30), (r * 1.04, s * 0.5), (r * 0.94, s - 0.46), (r * 1.2, s - 0.44), (r * 1.2, s - 0.40),
                (r * 0.98, s - 0.37), (r * 1.1, s - 0.25), (r * 1.55, s - 0.12), (r * 1.7, s - 0.09), (r * 1.7, s), (0.0, s),
            ], c, PALE, segments=16)
    # Stone plinth at the foot of each pier.
    for side in (-1, 1):
        x0, x1 = sorted((side * (opening / 2 + 0.03), side * w))
        p.box("stone", (x0, -t - 0.045, 0), (x1, t + 0.045, 0.34), STONE, bevel=0.02)
    p.finish()


arch_bay("arcade", 3.5, 5.0, 0.6, 2.5, 2.5, 4.1, 0.34)
arch_bay("portal", 7.0, 9.2, 0.9, 4.4, 4.0, 7.0, 0.62)


def cornice():
    """One bay of cornice: dentils under a moulded shelf. Origin at the wall face, facing -Y."""
    p = Piece("cornice")
    w = 1.75
    p.box("plaster", (-w, -0.16, 0.0), (w, 0.1, 0.07), PALE, bevel=0.01)
    for i in range(16):
        x = -w + (i + 0.5) * 3.5 / 16
        p.box("plaster", (x - 0.055, -0.27, 0.07), (x + 0.055, 0.1, 0.20), OCHRE, bevel=0.012)
    p.box("plaster", (-w, -0.33, 0.20), (w, 0.1, 0.28), PALE, bevel=0.014)
    p.box("plaster", (-w, -0.38, 0.28), (w, 0.1, 0.34), PALE, bevel=0.014)
    p.finish()


def merlon():
    """Stepped battlement, as on the walls of Samarra."""
    p = Piece("merlon")
    steps = [(0.36, 0.0), (0.36, 0.22), (0.25, 0.22), (0.25, 0.42), (0.14, 0.42), (0.14, 0.6)]
    p.prism("brick", [(x, z) for x, z in steps] + [(-x, z) for x, z in reversed(steps)], -0.11, 0.11, SAND, bevel=0.018)
    p.finish()


def window():
    """Arched window: plaster surround, sill and a pierced geometric screen. Opening sits at y=0."""
    p = Piece("window")
    o_in, o_out = arch_points(0.9, 0.95, 1.5, 10), offset_arch(0.9, 0.95, 1.5, 0.13, 10)
    o_in = [(-0.45, 0)] + o_in + [(0.45, 0)]
    o_out = [(-0.58, 0)] + o_out + [(0.58, 0)]
    for (a, b), (c, d) in zip(zip(o_in, o_in[1:]), zip(o_out, o_out[1:])):
        p.prism("plaster", [a, b, d, c], -0.10, 0.04, PALE, bevel=0.01)
    p.box("plaster", (-0.68, -0.2, -0.12), (0.68, 0.04, 0.0), PALE, bevel=0.02)
    for x in (-0.5, 0.5):
        p.box("plaster", (x - 0.07, -0.15, -0.28), (x + 0.07, 0.04, -0.12), OCHRE, bevel=0.02)

    def top(x):
        pts = arch_points(0.9, 0.95, 1.5, 10)
        for (xa, za), (xb, zb) in zip(pts, pts[1:]):
            if xa <= x <= xb:
                return za + (zb - za) * (x - xa) / max(1e-6, xb - xa)
        return 0.95

    for i in range(5):
        x = -0.36 + i * 0.18
        p.box("wood", (x - 0.014, -0.045, 0.0), (x + 0.014, -0.015, top(x)), WOOD, bevel=0)
    for j in range(8):
        z = 0.09 + j * 0.18
        half = 0.45 if z < 0.95 else max(0.0, next((x for x in (k / 100 for k in range(45, 0, -1)) if top(x) > z), 0))
        if half > 0.05:
            p.box("wood", (-half, -0.055, z - 0.014), (half, -0.025, z + 0.014), WOOD, bevel=0)
    for i in range(4):
        for j in range(7):
            x, z = -0.27 + i * 0.18, 0.18 + j * 0.18
            if z + 0.05 < top(x):
                p.prism("wood", [(x, z + 0.05), (x + 0.05, z), (x, z - 0.05), (x - 0.05, z)], -0.06, -0.02, DARK_WOOD, buried=1)
    p.finish(rays=24)


def stall():
    """Market stall carpentry; cloth and goods are added by the game. Front faces -Y."""
    p = Piece("stall")
    w = 1.4
    for x in (-w - 0.1, w + 0.1):
        for y, h in ((0.75, 2.72), (-1.0, 2.38)):
            p.box("wood", (x - 0.05, y - 0.05, 0), (x + 0.05, y + 0.05, h), DARK_WOOD, bevel=0.014, jitter=0.012)
            p.box("rope", (x - 0.066, y - 0.066, h - 0.28), (x + 0.066, y + 0.066, h - 0.17), srgb("#c4a66c"), bevel=0.02)
        p.box("wood", (x - 0.03, -0.96, 2.20), (x + 0.03, 0.72, 2.27), WOOD, bevel=0.01, jitter=0.012)
    for y, z in ((0.75, 2.54), (-1.0, 2.24)):
        p.box("wood", (-w - 0.3, y - 0.035, z), (w + 0.3, y + 0.035, z + 0.07), WOOD, bevel=0.012, jitter=0.02)
    # Counter: plank front, legs, and a worn plank top.
    for i in range(12):
        x = -w + 0.03 + i * 2 * (w - 0.03) / 12
        p.box("wood", (x + 0.006, -0.47 - 0.008 * (i % 3), 0.1 + 0.01 * (i % 2)), (x + 0.226, -0.43, 0.83), WOOD if i % 3 else DARK_WOOD, bevel=0.008, jitter=0.006)
    for x in (-w + 0.02, w - 0.02):
        for j in range(4):
            z = 0.12 + j * 0.18
            p.box("wood", (x - 0.02, -0.42, z), (x + 0.02, 0.46, z + 0.165), WOOD, bevel=0.008, jitter=0.006)
        for y in (-0.43, 0.43):
            p.box("wood", (x - 0.045, y - 0.045, 0), (x + 0.045, y + 0.045, 0.88), DARK_WOOD, bevel=0.012)
    for j in range(5):
        y = -0.56 + j * 0.226
        p.box("wood", (-w - 0.08 + 0.015 * (j % 2), y, 0.9), (w + 0.07 - 0.02 * (j % 3), y + 0.216, 0.965), WOOD, bevel=0.012, jitter=0.008)
    p.box("wood", (-w, -0.44, 0.83), (w, 0.44, 0.9), DARK_WOOD, bevel=0.01)
    p.finish()


def door():
    """Studded double door in a carved frame, for a 2.4 x 2.95 opening. Faces -Y."""
    p = Piece("doorway")
    for side in (-1, 1):
        x0, x1 = sorted((side * 1.2, side * 1.5))
        p.box("wood", (x0, -0.13, 0), (x1, 0, 2.95), WOOD, bevel=0.02)
        x0, x1 = sorted((side * 1.27, side * 1.43))
        for j in range(9):
            z = 0.22 + j * 0.31
            p.prism("wood", [(side * 1.35 + dx * 0.065, z + dz * 0.12) for dx, dz in ((0, 1), (1, 0), (0, -1), (-1, 0))], -0.155, -0.12, DARK_WOOD, bevel=0.008)
    p.box("wood", (-1.62, -0.17, 2.95), (1.62, 0, 3.25), WOOD, bevel=0.025)
    for i in range(11):
        x = -1.45 + i * 0.29
        p.prism("wood", star(x, 3.1, 0.1), -0.195, -0.16, DARK_WOOD, bevel=0.008)
    p.finish()
    # A closed leaf, for doors you can't enter.
    q = Piece("door")
    for i in range(8):
        x = -0.8 + i * 0.2
        q.box("wood", (x + 0.004, -0.06, 0.0), (x + 0.196, 0, 2.6), WOOD if i % 2 else DARK_WOOD, bevel=0.01, jitter=0.004)
    for z in (0.35, 1.3, 2.25):
        q.box("metal", (-0.78, -0.085, z - 0.05), (0.78, -0.05, z + 0.05), srgb("#5a4632"), bevel=0.01)
        for i in range(9):
            q.lathe("metal", [(0.0, 0.028), (0.02, 0.02), (0.028, 0.0)], (-0.7 + i * 0.175, -0.085, z), srgb("#a67c3d"), segments=8)
    q.finish()


def fountain():
    p = Piece("fountain")
    R = 2.1

    def octagon(profile, color, surface="marble"):
        bm = bmesh.new()
        rings = [[bm.verts.new((math.cos((i + 0.5) * math.pi / 4) * r, math.sin((i + 0.5) * math.pi / 4) * r, z)) for i in range(8)] for r, z in profile]
        for a, b in zip(rings, rings[1:]):
            for i in range(8):
                k = (i + 1) % 8
                bm.faces.new((a[i], a[k], b[k], b[i]))
        p.absorb(surface, bm, color)

    octagon([(R, 0), (R, 0.09), (R - 0.07, 0.12), (R - 0.07, 0.40), (R, 0.44), (R + 0.02, 0.50), (R, 0.55), (R - 0.3, 0.56), (R - 0.33, 0.52), (R - 0.33, 0.06), (0.4, 0.05)], STONE)
    # Glazed tile panels round the outside.
    apothem = (R - 0.07) * math.cos(math.pi / 8)
    for s in range(8):
        turn = Matrix.Rotation((s + 1) * math.pi / 4, 4, "Z")
        for i in range(5):
            x = -0.6 + i * 0.3
            bm = bmesh.new()
            pts = star(x, 0.26, 0.115, 0.74)
            face = bm.faces.new([bm.verts.new((px, -apothem - 0.018, pz)) for px, pz in pts])
            ext = bmesh.ops.extrude_face_region(bm, geom=[face])["geom"]
            bmesh.ops.translate(bm, verts=[g for g in ext if isinstance(g, bmesh.types.BMVert)], vec=(0, 0.05, 0))
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            bmesh.ops.transform(bm, matrix=turn, verts=bm.verts)
            p.absorb("stone", bm, TEAL if i % 2 else srgb("#c98f3a"))
    p.lathe("marble", [
        (0.0, 0.05), (0.42, 0.05), (0.42, 0.16), (0.30, 0.22), (0.33, 0.30), (0.20, 0.42), (0.15, 0.62), (0.21, 0.70), (0.21, 0.76), (0.14, 0.82), (0.15, 0.94),
        (0.30, 1.0), (0.58, 1.10), (0.74, 1.22), (0.76, 1.27), (0.70, 1.28), (0.55, 1.18), (0.16, 1.12), (0.10, 1.16), (0.09, 1.36), (0.13, 1.42), (0.07, 1.5), (0.0, 1.52),
    ], (0, 0, 0), STONE, segments=32)
    p.finish()


def palm():
    p = Piece("palm")
    height = 5.3

    def axis(t):
        return Vector((0.16 * math.sin(t * 2.2), 0.1 * t * t, height * t))

    # Trunk built from overlapping rows of old leaf bases.
    rows, around = 44, 9
    p.lathe("bark", [(0.21 - 0.05 * i / 12 + (0.07 if i == 0 else 0), height * i / 12) for i in range(13)], (0.06, 0.03, 0), tuple(c * 0.6 for c in BARK), segments=12)
    for j in range(rows):
        t = j / rows
        c = axis(t)
        r = 0.225 - 0.055 * t + 0.07 * math.exp(-t * 16)
        for i in range(around):
            a = (i + 0.5 * (j % 2)) / around * math.tau + j * 0.07
            out = Vector((math.cos(a), math.sin(a), 0))
            side = Vector((-out.y, out.x, 0))
            h = height / rows
            k = 0.9 + 0.2 * noise.noise(Vector((i * 2.3, j * 1.7, 0)))
            bw = math.pi * r / around * 1.12
            bm = bmesh.new()
            pts = [
                c + out * (r - 0.03) - side * bw - Vector((0, 0, h * 0.5)), c + out * (r - 0.03) + side * bw - Vector((0, 0, h * 0.5)),
                c + out * (r + 0.012) + side * bw * 0.85 + Vector((0, 0, h * 0.6 * k)), c + out * (r + 0.065 * k) + Vector((0, 0, h * 1.15 * k)), c + out * (r + 0.012) - side * bw * 0.85 + Vector((0, 0, h * 0.6 * k)),
            ]
            mid = c + out * (r + 0.05 * k) + Vector((0, 0, h * 0.35))
            vs = [bm.verts.new(q) for q in pts]
            m = bm.verts.new(mid)
            for q in range(5):
                bm.faces.new((vs[q], vs[(q + 1) % 5], m))
            p.absorb("bark", bm, tuple(x * k * (0.8 + 0.35 * t) for x in BARK))
    crown = axis(1.0)
    # Feather fronds: an arched rib with paired leaflets, oldest hanging lowest.
    fronds = 30
    for f in range(fronds):
        age = f / fronds
        a = f * 2.39996
        out = Vector((math.cos(a), math.sin(a), 0))
        side = Vector((-out.y, out.x, 0))
        length = 2.7 + 0.5 * noise.noise(Vector((f * 1.9, 0, 0)))
        lift = 1.25 - 1.75 * age
        rib = []
        for i in range(15):
            s = i / 14
            droop = (0.75 + 0.75 * age) * s * s * length * 0.62
            rib.append(crown + out * (0.1 + s * length * (0.62 + 0.3 * math.sin(age * 2.6))) + Vector((0, 0, lift * s * length * 0.5 - droop + 0.05)))
        tone = 0.75 + 0.5 * (1 - age)
        green = tuple(c * tone for c in LEAF) if age < 0.88 else srgb("#a08a4a")
        bm = bmesh.new()
        for i in range(14):
            q = [rib[i] + side * d * (0.028 * (1 - i / 15)) for d in (-1, 1)] + [rib[i + 1] + side * d * (0.028 * (1 - (i + 1) / 15)) for d in (1, -1)]
            bm.faces.new([bm.verts.new(v) for v in q])
        p.absorb("leaf", bm, tuple(c * 1.15 for c in green))
        bm = bmesh.new()
        for i in range(30):
            s = 0.1 + 0.88 * i / 29
            k = s * 14
            j = min(13, int(k))
            at = rib[j].lerp(rib[j + 1], k - j)
            along = (rib[j + 1] - rib[j]).normalized()
            size = 0.52 * math.sin(math.pi * min(1, 0.18 + s * 0.8)) ** 0.7
            for d in (-1, 1):
                tip = at + (side * d * 0.82 + along * 0.55 + Vector((0, 0, -0.22 - 0.25 * age))).normalized() * size
                bend = at.lerp(tip, 0.5) + Vector((0, 0, 0.045))
                wide = along * 0.024
                v = [bm.verts.new(q) for q in (at - wide, at + wide, bend + wide * 1.1, bend - wide * 1.1, tip)]
                bm.faces.new((v[0], v[1], v[2], v[3]))
                bm.faces.new((v[3], v[2], v[4]))
        p.absorb("leaf", bm, green)
    # Hanging clusters of dates.
    for c in range(5):
        a = c * 1.31 + 0.4
        root = crown + Vector((math.cos(a) * 0.3, math.sin(a) * 0.3, -0.12))
        for i in range(34):
            o = noise.noise_vector(Vector((c * 5.1, i * 1.37, 2.2)))
            at = root + Vector((o.x * 0.2, o.y * 0.2, -0.28 - 0.3 * abs(o.z) - 0.01 * i))
            p.lathe("bark", [(0.0, -0.032), (0.02, -0.014), (0.02, 0.014), (0.0, 0.032)], at, srgb("#a4561f"), segments=5)
    p.finish(occlusion=0.6, reach=0.8, rays=24)


def jar():
    """Big water jar (hubb) with rope-like bands and lug handles."""
    p = Piece("jar")
    p.lathe("clay", [
        (0.0, 0.0), (0.12, 0.0), (0.14, 0.02), (0.20, 0.14), (0.265, 0.30), (0.285, 0.40), (0.297, 0.415), (0.285, 0.43), (0.27, 0.52), (0.277, 0.535), (0.262, 0.55),
        (0.19, 0.66), (0.125, 0.73), (0.11, 0.78), (0.115, 0.82), (0.155, 0.86), (0.165, 0.875), (0.15, 0.885), (0.11, 0.85), (0.095, 0.78), (0.0, 0.70),
    ], (0, 0, 0), CLAY, segments=32, wobble=0.004)
    for side in (-1, 1):
        bm = bmesh.new()
        rings = []
        for i in range(11):
            s = i / 10
            c = Vector((side * (0.125 + 0.135 * math.sin(s * math.pi) + 0.1 * (1 - s)), 0, 0.80 - 0.2 * (1 - s)))
            u = Vector((side, 0, 0.0))
            rings.append([bm.verts.new(c + u * math.cos(k / 8 * math.tau) * 0.02 + Vector((0, 1, 0)) * math.sin(k / 8 * math.tau) * 0.028) for k in range(8)])
        for a, b in zip(rings, rings[1:]):
            for k in range(8):
                bm.faces.new((a[k], a[(k + 1) % 8], b[(k + 1) % 8], b[k]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        p.absorb("clay", bm, CLAY, smooth=True)
    p.finish()


def sack():
    p = Piece("sack")
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=28, v_segments=18, radius=1)
    for v in bm.verts:
        c = v.co.copy()
        flat = max(-0.62, c.z)
        n = noise.noise(c * 2.1) * 0.08 + noise.noise(c * 6) * 0.025
        pinch = 1 - 0.55 * max(0.0, c.x - 0.75) * 4
        v.co = Vector((c.x * 0.42, c.y * 0.28 * pinch * (1 + n), (flat + 0.62) * 0.21 * (1 + n) * (0.75 + 0.25 * pinch)))
    p.absorb("cloth", bm, srgb("#c9ab78"), smooth=True)
    p.finish()


for build in (cornice, merlon, window, stall, door, fountain, palm, jar, sack):
    build()

export_all()
