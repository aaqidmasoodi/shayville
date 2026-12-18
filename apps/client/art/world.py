"""Builds public/models/world.glb: structures, trees and rocks for generated worlds.

Same naming as kit.py: `<piece>__<surface>`, with `<piece>_far` for the version seen from
a distance. Blender is Z-up and a piece's front faces -Y, which becomes +Z in the game.
Footprints are listed in src/worldgen/pieces.ts; keep the two in step.
"""

import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shapes import *  # noqa: E402, F403
import piece as shared  # noqa: E402
from village import VILLAGE  # noqa: E402


def house():
    p = Build("house")
    room(p, -3.6, -2.6, 2.6, 2.6, 0, 3.1)
    beams(p, -3.2, 2.2, -2.55, 2.85, 9)
    doorway(p, -0.9, -2.62)
    slit(p, 1.3, -2.54, 1.9)
    slit(p, -3.56, 0.6, 1.9, facing=-math.pi / 2)
    stairs(p, 2.45, 2.3, -2.0, 3.1)
    # Reed shade over part of the roof, where people sleep in summer.
    for x, y in ((-3.0, 0.2), (0.2, 0.2), (-3.0, 2.0), (0.2, 2.0)):
        p.rod("wood", (x, y, 3.0), (x, y, 5.0), 0.05, WOOD)
    p.sheet("reed", [[(-3.4 + i * 0.8, -0.1 + j * 0.6, 5.0 + 0.05 * math.sin(i * 2.1 + j)) for i in range(6)] for j in range(5)], REED, thick=0.05)
    p.done()


def tall_house():
    p = Build("tallHouse")
    room(p, -4.2, -3.2, 4.2, 3.2, 0, 3.3, parapet=0.5)
    room(p, -4.1, -0.4, 1.2, 3.1, 3.35, 2.9, color=LIME)
    beams(p, -3.8, 3.8, -3.12, 3.05, 12)
    beams(p, -3.8, 0.9, -0.32, 6.0, 8)
    doorway(p, 0.6, -3.22, w=1.2, h=2.2)
    doorway(p, -0.4, -0.45, z=3.36, h=1.85, w=0.85)
    for x in (-2.7, 2.8):
        slit(p, x, -3.13, 1.9)
    slit(p, -2.8, -0.31, 4.6, 0.7, 0.8)
    slit(p, 4.15, 0.5, 1.9, facing=math.pi / 2)
    stairs(p, 4.05, 2.8, -2.2, 3.3)
    # Awning over the door.
    p.sheet("cloth", [[(-0.6 + i * 0.48, -3.1 - j * 0.5, 2.95 - j * 0.14 - 0.06 * math.sin(i / 5 * math.pi)) for i in range(6)] for j in range(4)], srgb("#a8452e"), thick=0.02)
    for x in (-0.55, 1.75):
        p.rod("wood", (x, -4.55, -0.2), (x, -4.55, 2.55), 0.04, WOOD)
    p.done()


def hut():
    """Beehive-domed house of the dry country."""
    p = Build("hut")
    room(p, -2.1, -2.1, 2.1, 2.1, 0, 1.9, parapet=0.02)
    p.lathe("plaster", [(1.95, 1.8), (1.88, 2.3), (1.62, 3.0), (1.22, 3.65), (0.72, 4.15), (0.25, 4.4), (0.0, 4.44)], (0, 0, 0), MUD, segments=22, wobble=0.012)
    for i in range(10):
        a = i / 10 * math.tau
        p.rod("wood", (math.cos(a) * 1.3, math.sin(a) * 1.3, 3.3), (math.cos(a) * 1.72, math.sin(a) * 1.72, 3.25), 0.045, WOOD, 6)
    doorway(p, 0, -2.07, w=0.85, h=1.65)
    slit(p, 2.07, 0, 1.15, 0.35, 0.4, facing=math.pi / 2)
    p.done()


def stone_house():
    p = Build("stoneHouse", wonky=0.07)
    room(p, -3.0, -2.4, 3.0, 2.4, 0, 2.9, color=ROCK, surface="stone", parapet=0.25)
    rng = random.Random(4)
    # Rough facing stones, each its own shape.
    for side in range(4):
        along, depth = ((6.0, 2.4), (4.8, 3.0))[side % 2]
        for row in range(6):
            x = -along / 2 + 0.2 + 0.25 * (row % 2)
            while x < along / 2 - 0.5:
                w = rng.uniform(0.45, 0.9)
                mid = x + w / 2
                z = 0.08 + row * 0.46
                clear = side == 0 and (abs(mid) < 1.25 and z < 2.4)
                if not clear:
                    p.at(turn=side * math.pi / 2)
                    k = rng.uniform(0.78, 1.15)
                    p.box("stone", (x, -depth - 0.06 + z * 0.03, z), (min(x + w - 0.05, along / 2), -depth + 0.25, z + 0.41), tuple(c * k for c in ROCK), bevel=0.05, jitter=0.03)
                x += w
    p.at()
    beams(p, -2.6, 2.6, -2.4, 2.75, 7)
    doorway(p, 0, -2.5, w=1.0, h=1.9)
    p.done()


def tent():
    """Black goat-hair tent: low, long, pulled out with ropes."""
    p = Build("tent", fine=3, wonky=0.02)
    xs = [-4.2, -3.1, -2.0, -0.95, 0.0, 0.95, 2.0, 3.1, 4.2]
    ys = [-2.7, -2.0, -1.0, 0.0, 1.0, 2.0, 2.7]
    poles = [(-2.0, 0), (2.0, 0), (0, 0), (-3.1, -2.0), (0, -2.0), (3.1, -2.0), (-3.1, 2.0), (3.1, 2.0), (0, 2.0)]

    def height(x, y):
        base = 2.15 - 0.14 * abs(y) ** 1.5 - 0.035 * abs(x) ** 1.7
        near = min(math.hypot(x - a, y - b) for a, b in poles)
        return base + 0.22 * math.exp(-near * 1.6) - 0.1

    for j in range(len(ys) - 1):
        color = GOAT_STRIPE if j == 2 else GOAT
        p.sheet("cloth", [[(x + (xs[i + 1] - x) * k / 2, y, height(x + (xs[i + 1] - x) * k / 2, y)) for i, x in enumerate(xs[:-1]) for k in (0, 1)] + [(xs[-1], y, height(xs[-1], y))] for y in (ys[j], (ys[j] + ys[j + 1]) / 2, ys[j + 1])], color)
    # Back and sides hang to the ground; the front is open.
    back = [[(x, 2.7 + 0.25 * k, height(x, 2.7) * (1 - k) - 0.05 * k) for x in xs] for k in (0, 0.5, 1)]
    p.sheet("cloth", back, GOAT)
    for s in (-1, 1):
        p.sheet("cloth", [[(s * (4.2 + 0.2 * k), y, height(4.2, y) * (1 - k) - 0.05 * k) for y in ys] for k in (0, 0.5, 1)], GOAT if s < 0 else GOAT_STRIPE)
    for x, y in poles:
        p.rod("wood", (x, y, -0.2), (x, y, height(x, y) - 0.02), 0.045, WOOD)
    for x, y in poles[3:] + [(-4.1, 0), (4.1, 0)]:
        out = Vector((x, y, 0)).normalized()
        a = Vector((x, y, height(x, y)))
        b = Vector((x, y, 0)) + out * 2.0
        p.rod("rope", a, b, 0.014, ROPE, 5)
        p.rod("wood", b + Vector((0, 0, -0.2)), b + Vector((0, 0, 0.2)), 0.03, WOOD, 5)
    # Rugs and cushions inside.
    p.box("cloth", (-3.2, -1.6, 0.0), (-0.3, 1.8, 0.04), srgb("#8c2f2a"), bevel=0)
    p.box("cloth", (0.1, -1.3, 0.0), (3.1, 1.8, 0.05), srgb("#2c5a63"), bevel=0)
    for i in range(4):
        p.box("cloth", (-3.0 + i * 1.5, 1.75, 0.03), (-2.0 + i * 1.5, 2.15, 0.42), srgb(("#c9872b", "#8c2f2a", "#e0c690", "#2c5a63")[i]), bevel=0.09)
    p.done(reach=1.8)


def reed_house():
    """Marsh house: arches of bundled reeds under a woven skin, as in Sumer and still today."""
    p = Build("reedHouse", fine=3, wonky=0.02)

    def arch(r, steps=16):
        return [(-math.cos(i / steps * math.pi) * 2.2 * r, (math.sin(i / steps * math.pi) ** 0.78) * 3.0 * r) for i in range(steps + 1)]

    skin = arch(1.0)
    length = [-4.5 + i * 0.9 for i in range(11)]
    p.sheet("reed", [[(x, y, z - 0.05) for x, z in skin] for y in length], REED, thick=0.06)
    for i in range(6):
        y = -4.5 + i * 1.8
        ring = arch(1.04)
        for (a, b), (c, d) in zip(ring, ring[1:]):
            p.rod("reed", (a, y, b - 0.05), (c, y, d - 0.05), 0.15, REED_DARK if i % 2 else REED, 7)
    for s in (-1, 1):
        y = 4.42 * s
        inner = arch(0.97)
        p.sheet("reed", [[(x * k, y, z * k) for x, z in inner] for k in (0.02, 0.5, 1)], REED_DARK)
        for x in (-1.45, -0.85, 0.85, 1.45):
            p.rod("reed", (x, y + s * 0.12, -0.3), (x, y + s * 0.12, 3.5 - abs(x) * 0.5), 0.17, REED, 8, end=0.09)
        for z in (0.5, 1.1, 1.7, 2.3):
            p.rod("reed", (-1.5, y + s * 0.2, z), (1.5, y + s * 0.2, z), 0.035, REED_DARK, 5)
    p.box("cloth", (-0.6, -4.72, 0.0), (0.6, -4.5, 1.75), HOLE, bevel=0)
    p.sheet("cloth", [[(-0.62 + 0.2 * i, -4.76 - 0.03 * (i % 2), z) for i in range(4)] for z in (1.8, 0.9, 0.05)], srgb("#8a4a2c"), thick=0.02)
    p.done()


def well():
    p = Build("well", wonky=0.01)
    p.lathe("brick", [(1.0, -0.4), (1.0, 0.72), (1.08, 0.74), (1.08, 0.86), (0.7, 0.86), (0.7, 0.2)], (0, 0, 0), SAND, segments=22, smooth=False)
    p.lathe("wood", [(0.71, 0.22), (0.0, 0.22)], (0, 0, 0), HOLE, segments=22)
    for s in (-1, 1):
        p.rod("wood", (s * 1.2, 0, -0.3), (s * 1.05, 0, 2.5), 0.09, WOOD, 8, end=0.07)
    p.rod("wood", (-1.3, 0, 2.45), (1.3, 0, 2.45), 0.07, DARK_WOOD, 8)
    p.rod("wood", (-0.12, 0, 2.1), (0.12, 0, 2.1), 0.2, WOOD, 12)
    p.rod("rope", (0, -0.2, 2.1), (0, -0.2, 1.05), 0.018, ROPE, 5)
    p.lathe("wood", [(0.0, 0.0), (0.13, 0.0), (0.18, 0.3), (0.16, 0.3), (0.12, 0.05)], (0, -0.2, 0.78), WOOD, segments=12)
    p.box("stone", (-0.5, -1.75, -0.2), (0.5, -1.2, 0.35), STONE, bevel=0.05)
    p.box("wood", (-0.4, -1.67, 0.3), (0.4, -1.28, 0.36), srgb("#2c4a4a"), bevel=0)
    p.done()


def tower():
    p = Build("tower")
    for z0, z1, r0, r1 in ((-0.8, 5.2, 2.5, 2.2), (5.2, 8.0, 2.16, 2.05)):
        bm = bmesh.new()
        a = [bm.verts.new((x * r0, y * r0, z0)) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        b = [bm.verts.new((x * r1, y * r1, z1)) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        for i in range(4):
            k = (i + 1) % 4
            bm.faces.new((a[i], a[k], b[k], b[i]))
        bm.faces.new(b)
        bmesh.ops.bevel(bm, geom=[e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) > 1], offset=0.12, segments=2, affect="EDGES", profile=0.5)
        p.absorb("brick", bm, SAND)
    p.box("brick", (-2.32, -2.32, 5.1), (2.32, 2.32, 5.35), OCHRE, bevel=0.04)
    p.box("brick", (-2.35, -2.35, 7.85), (2.35, 2.35, 8.15), OCHRE, bevel=0.04)
    for side in range(4):
        p.at(turn=side * math.pi / 2)
        merlons(p, -2.3, 2.3, -2.18, 8.15)
        slit(p, 0, -2.16, 6.2, 0.3, 0.9)
        if side:
            slit(p, 0, -2.3, 3.0, 0.22, 0.8)
    p.at()
    doorway(p, 0, -2.42, w=1.0, h=1.95)
    p.done(reach=2)


def curtain():
    """Six metres of fortified wall, front -Y."""
    p = Build("curtain", wonky=0.0)
    for i in range(6):
        p.box("brick", (-3 + i, -0.55, -0.8), (-2 + i, 0.55, 4.2), SAND, bevel=0)
    p.box("brick", (-3, -0.66, -0.8), (3, 0.66, 0.5), OCHRE, bevel=0)
    p.box("brick", (-3, -0.62, 4.0), (3, 0.62, 4.28), OCHRE, bevel=0)
    merlons(p, -3, 3, -0.45, 4.28, gap=1.0)
    for x in (-1.5, 1.5):
        p.prism("brick", [(x - 0.85, 0.8)] + [(x + a, b) for a, b in arch_points(1.7, 2.6, 3.4, 8)] + [(x + 0.85, 0.8)], -0.61, -0.5, tuple(c * 0.82 for c in SAND), buried=1)
    p.done()


def gate():
    p = Build("gate", wonky=0.0)
    wall(p, "brick", SAND, -3.0, 3.0, 2.2, 6.2, holes=((0, 2.9, 0, 4.3, True),))
    for s in (-1, 1):
        p.box("brick", (s * 2.35 - 0.65, -1.35, -0.8), (s * 2.35 + 0.65, 1.35, 6.5), SAND, bevel=0.05)
    p.box("brick", (-3.04, -1.22, 5.6), (3.04, 1.22, 5.9), OCHRE, bevel=0)
    merlons(p, -2.9, 2.9, -0.95, 6.5 - 0.3)
    outer, inner = offset_arch(2.9, 2.5, 4.3, 0.42, 10), arch_points(2.96, 2.5, 4.33, 10)
    for i, ((a, b), (c, d)) in enumerate(zip(zip(inner, inner[1:]), zip(outer, outer[1:]))):
        p.prism("plaster", [a, b, d, c], -1.2, -1.0, OCHRE if i % 2 else PALE, bevel=0.01, buried=1)
    # The leaves stand open against the passage walls.
    for s in (-1, 1):
        for i in range(5):
            p.box("wood", (s * 1.36 - 0.06, -0.9 + i * 0.28, 0.05), (s * 1.36 + 0.06, -0.64 + i * 0.28, 2.9), WOOD)
        for z in (0.5, 1.5, 2.5):
            p.box("wood", (s * 1.28 - 0.05, -0.9, z), (s * 1.28 + 0.05, 0.5, z + 0.16), DARK_WOOD)
    p.done(reach=2)


def gallery():
    """Six metres of rooms behind an arcade, for the inside of a caravanserai."""
    p = Build("gallery", wonky=0.0)
    holes = tuple((x, 1.45, 0, 2.75, True) for x in (-2, 0, 2))
    p.at(y=-1.6)
    wall(p, "plaster", LIME, -3, 3, 0.4, 3.4, holes=holes)
    p.at()
    p.box("plaster", (-3, 1.5, -0.6), (3, 1.9, 3.4), MUD, bevel=0)
    p.box("plaster", (-3, -1.85, 3.36), (3, 1.9, 3.75), LIME, bevel=0)
    for x in (-2, 0, 2):
        doorway(p, x, 1.45, w=0.85, h=1.8)
    p.box("stone", (-3, -1.9, -0.5), (3, 1.6, 0.12), STONE, bevel=0)
    p.done(reach=2)


def mosque():
    """A plain early congregational mosque: arcaded hall on a walled court. Faces away from the qibla."""
    p = Build("mosque", wonky=0.02)
    w = 8.0
    # Prayer hall: an open arcade to the court, a flat roof, and the mihrab bowing out behind.
    p.at(y=1.0)
    wall(p, "plaster", LIME, -w, w, 0.5, 4.6, holes=tuple((x, 2.2, 0, 3.7, True) for x in (-6, -3, 0, 3, 6)))
    p.at(y=4.6)
    wall(p, "plaster", LIME, -w + 0.3, w - 0.3, 0.45, 4.5, holes=tuple((x, 2.3, 0, 3.7, True) for x in (-6, -3, 0, 3, 6)))
    p.at(y=8.2)
    wall(p, "brick", SAND, -w, w, 0.6, 4.6)
    for s in (-1, 1):
        p.at(x=s * (w - 0.3), y=4.6, turn=math.pi / 2)
        wall(p, "brick", SAND, -3.8, 3.8, 0.6, 4.6)
    p.at()
    p.box("plaster", (-w, 0.8, 4.5), (w, 8.5, 4.95), LIME, bevel=0)
    p.lathe("brick", [(1.15, -0.5), (1.15, 3.4), (0.0, 3.9)], (0, 8.5, 0), SAND, segments=18, smooth=False)
    p.prism("plaster", [(-0.75, 0.0)] + arch_points(1.5, 1.9, 2.8, 8) + [(0.75, 0.0)], 7.82, 7.95, srgb("#2f7f80"), buried=1)
    merlons(p, -w, w, 0.95, 4.95, "plaster", LIME, gap=1.1)
    # Court walls and doorway.
    for s in (-1, 1):
        p.at(x=s * (w - 0.25), y=-3.6, turn=math.pi / 2)
        wall(p, "brick", SAND, -4.8, 4.4, 0.5, 2.6)
    p.at(y=-8.2)
    wall(p, "brick", SAND, -w, w, 0.5, 2.6, holes=((0, 2.0, 0, 2.3, False),))
    p.at()
    for s in (-1, 1):
        p.box("plaster", (s * 1.35 - 0.35, -8.65, -0.5), (s * 1.35 + 0.35, -7.8, 3.2), LIME, bevel=0.03)
    p.box("plaster", (-1.75, -8.7, 2.95), (1.75, -7.75, 3.45), LIME, bevel=0.03)
    p.box("stone", (-w + 0.3, -8.0, -0.5), (w - 0.3, 8.0, 0.1), STONE, bevel=0)
    p.box("cloth", (-w + 0.8, 1.4, 0.08), (w - 0.8, 7.8, 0.14), srgb("#8c2f2a"), bevel=0)
    # Basin for wudu in the middle of the court.
    p.lathe("stone", [(1.3, 0.0), (1.3, 0.55), (1.05, 0.55), (1.05, 0.3)], (0, -3.6, 0), STONE, segments=8, smooth=False)
    p.lathe("wood", [(1.06, 0.42), (0.0, 0.42)], (0, -3.6, 0), srgb("#2c5a5c"), segments=8)
    p.done(reach=2.4)


def kiln():
    p = Build("kiln", wonky=0.05)
    p.lathe("brick", [(2.3, -0.5), (2.2, 1.2), (1.95, 2.2), (1.5, 3.0), (0.95, 3.5), (0.6, 3.7), (0.6, 4.2), (0.42, 4.2), (0.42, 3.6), (0.0, 3.5)], (0, 0, 0), OCHRE, segments=22, smooth=False)
    p.prism("brick", [(-0.8, -0.3)] + arch_points(1.6, 1.0, 1.75, 6) + [(0.8, -0.3)], -2.6, -1.6, SAND, bevel=0.03)
    p.prism("wood", [(-0.5, -0.05)] + arch_points(1.0, 0.85, 1.4, 6) + [(0.5, -0.05)], -2.64, -2.5, HOLE)
    rng = random.Random(3)
    for n, (bx, by) in enumerate(((3.6, -1.2), (3.9, 0.9), (-3.7, -0.6))):
        for z in range(6 - n):
            for i in range(4):
                for j in range(2):
                    x, y = bx + i * 0.27, by + j * 0.27
                    p.box("brick", (x, y, z * 0.075), (x + 0.25, y + 0.25, z * 0.075 + 0.068), tuple(c * rng.uniform(0.8, 1.1) for c in OCHRE), bevel=0)
    p.done()


def fence():
    """Three metres of thorn-and-branch fencing."""
    p = Build("fence", wonky=0.08)
    rng = random.Random(8)
    for i in range(7):
        x = -1.5 + i * 0.5
        p.rod("wood", (x, rng.uniform(-0.05, 0.05), -0.3), (x + rng.uniform(-0.08, 0.08), rng.uniform(-0.05, 0.05), rng.uniform(1.0, 1.35)), 0.035, WOOD, 5, end=0.02)
    for z in (0.35, 0.7, 1.0):
        p.rod("wood", (-1.55, 0.04, z + rng.uniform(-0.06, 0.06)), (1.55, 0.04, z + rng.uniform(-0.06, 0.06)), 0.028, DARK_WOOD, 5)
    p.done()


def cart():
    p = Build("cart", wonky=0.01)
    for i in range(6):
        p.box("wood", (-0.8 + i * 0.27, -1.3, 0.78), (-0.55 + i * 0.27, 1.3, 0.84), WOOD)
    for s in (-1, 1):
        p.box("wood", (s * 0.8 - 0.04, -1.3, 0.82), (s * 0.8 + 0.04, 1.3, 1.2), DARK_WOOD)
        p.rod("wood", (s * 0.55, -1.2, 0.74), (s * 0.4, -3.4, 0.55), 0.05, WOOD)
        # Solid plank wheels.
        p.rod("wood", (s * 0.98, 0.1, 0.62), (s * 1.08, 0.1, 0.62), 0.62, WOOD, 18)
        p.rod("wood", (s * 0.94, 0.1, 0.62), (s * 1.16, 0.1, 0.62), 0.11, DARK_WOOD, 8)
    p.rod("wood", (-1.0, 0.1, 0.62), (1.0, 0.1, 0.62), 0.06, DARK_WOOD)
    p.done()


def wreck():
    """What the sand has left of a caravan."""
    p = Build("wreck", wonky=0.03)
    p.at(z=-0.35, tilt=0.18)
    for i in range(6):
        if i != 3:
            p.box("wood", (-0.8 + i * 0.27, -1.3 + 0.2 * (i % 2), 0.78), (-0.55 + i * 0.27, 1.3, 0.84), WOOD)
    p.rod("wood", (0.98, 0.1, 0.62), (1.08, 0.1, 0.62), 0.62, WOOD, 18)
    p.rod("wood", (-1.2, 0.1, 0.62), (1.2, 0.1, 0.62), 0.06, DARK_WOOD)
    p.at(x=-1.9, y=0.5, z=0.1, tilt=1.35)
    p.rod("wood", (0, 0, -0.05), (0, 0, 0.05), 0.62, WOOD, 18)
    for x, y, t in ((1.9, -1.2, 0.3), (2.3, 1.1, 1.1), (-1.4, -1.7, 0.7)):
        p.at(x=x, y=y, z=-0.12, turn=t, tilt=0.15)
        p.box("wood", (-0.4, -0.28, 0), (0.4, 0.28, 0.5), WOOD, bevel=0.02)
        for a in (-0.28, 0.2):
            p.box("wood", (a, -0.3, -0.02), (a + 0.08, 0.3, 0.53), DARK_WOOD)
    p.at(tilt=0)
    p.sheet("cloth", [[(0.6 + i * 0.4, -2.6 + j * 0.35, 0.05 + 0.14 * math.sin(i * 1.7 + j * 1.1) ** 2) for i in range(6)] for j in range(5)], srgb("#8f6a3f"), thick=0.015)
    p.done()


def quffa():
    """Round basket boat of the Tigris, tarred black outside."""
    p = Build("quffa", wonky=0.0)
    p.lathe("reed", [(0.0, -0.34), (0.7, -0.33), (1.1, -0.15), (1.28, 0.18), (1.24, 0.5), (1.14, 0.5), (1.16, 0.18), (1.0, -0.08), (0.65, -0.22), (0.0, -0.23)], (0, 0, 0), srgb("#4a3826"), segments=24)
    for i in range(24):
        a, b = i / 24 * math.tau, (i + 1) / 24 * math.tau
        p.rod("reed", (math.cos(a) * 1.19, math.sin(a) * 1.19, 0.51), (math.cos(b) * 1.19, math.sin(b) * 1.19, 0.51), 0.07, REED, 6)
    # A mat of split reeds keeps your feet above the bilge.
    for i in range(11):
        y = -1.0 + i * 0.2
        half = math.sqrt(max(0.02, 1.1 ** 2 - y * y))
        p.box("reed", (-half, y - 0.095, 0.07), (half, y + 0.095, 0.1 + 0.008 * (i % 2)), REED_DARK, bevel=0.01)
    p.rod("wood", (-0.5, -0.9, 0.5), (0.7, 1.5, 0.75), 0.03, WOOD)
    p.done(ground=False)


def skiff():
    """Long marsh boat with raised ends."""
    p = Build("skiff", wonky=0.0)
    n = 16

    def ring(i, inner):
        t = i / n * 2 - 1
        half = 0.62 * (1 - abs(t) ** 2.6) ** 0.6 * (0.9 if inner else 1) + 0.015
        lift = 0.9 * abs(t) ** 4
        low = (-0.28 if not inner else 0.06) + lift * (1 if not inner else 0.8)
        return [(half * a, t * 3.6, low + (0.62 if not inner else 0.28) * abs(a) ** 2.2) for a in (-1, -0.7, -0.35, 0, 0.35, 0.7, 1)]

    p.sheet("wood", [ring(i, False) for i in range(n + 1)], DARK_WOOD)
    p.sheet("wood", [list(reversed(ring(i, True))) for i in range(n + 1)], WOOD)
    for s in (-1, 1):
        for i in range(n):
            a, b = ring(i, False)[0 if s < 0 else 6], ring(i + 1, False)[0 if s < 0 else 6]
            p.rod("wood", a, b, 0.045, WOOD, 5)
    for y in (-1.6, 0, 1.6):
        p.box("wood", (-0.52, y - 0.12, 0.12), (0.52, y + 0.12, 0.17), WOOD)
    p.done(ground=False)


def bridge():
    """Four metres of floating bridge: planks over a moored boat, as Baghdad had."""
    p = Build("bridge", wonky=0.0)
    for i in range(10):
        p.box("wood", (-1.7, -2 + i * 0.4 + 0.02, 0.86), (1.7, -1.62 + i * 0.4, 0.94 + 0.01 * (i % 3)), WOOD, jitter=0.01)
    for x in (-1.3, 0, 1.3):
        p.box("wood", (x - 0.09, -2, 0.66), (x + 0.09, 2, 0.86), DARK_WOOD, bevel=0)
    for s in (-1, 1):
        for y in (-1.9, 0.1):
            p.rod("wood", (s * 1.6, y, 0.8), (s * 1.6, y, 1.75), 0.05, WOOD)
        p.rod("rope", (s * 1.6, -2, 1.68), (s * 1.6, 2, 1.68), 0.025, ROPE, 5)
    p.sheet("wood", [[((-2.9 + 5.8 * i / 12), 0.75 * a * (1 - abs(i / 6 - 1) ** 3) ** 0.5, -0.45 + 1.05 * abs(a) ** 2 + 0.35 * abs(i / 6 - 1) ** 3) for a in (-1, -0.6, 0, 0.6, 1)] for i in range(13)], DARK_WOOD)
    p.done(ground=False)


def jetty():
    """Six metres of landing stage."""
    p = Build("jetty", wonky=0.0)
    for i in range(15):
        p.box("wood", (-1.1, -3 + i * 0.4 + 0.02, 0.56), (1.1, -2.62 + i * 0.4, 0.64 + 0.012 * (i % 2)), WOOD, jitter=0.012)
    for y in (-2.7, 0, 2.7):
        for s in (-1, 1):
            p.rod("wood", (s * 0.95, y, -3.0), (s * 0.95, y, 1.0 if y else 0.6), 0.09, DARK_WOOD, 8)
        p.rod("wood", (-1.05, y, 0.48), (1.05, y, 0.48), 0.07, WOOD)
    p.done(ground=False)


def campfire():
    p = Build("campfire", wonky=0.0)
    for i in range(11):
        a = i / 11 * math.tau
        p.rock("stone", (math.cos(a) * 0.62, math.sin(a) * 0.62, 0.06), (0.15, 0.13, 0.12), ROCK, i + 1, detail=1)
    for i in range(6):
        a = i / 6 * math.tau
        p.rod("bark", (math.cos(a) * 0.5, math.sin(a) * 0.5, 0.06), (math.cos(a) * 0.05, math.sin(a) * 0.05, 0.36), 0.05, srgb("#3a2a20"), 6)
    p.lathe("stone", [(0.5, 0.0), (0.3, 0.05), (0.0, 0.06)], (0, 0, 0), srgb("#37302b"), segments=12)
    p.done()


def mashal():
    """Street fire-basket on a pole, as lit the markets and gates of Baghdad."""
    iron = srgb("#3b332d")
    p = Build("mashal", wonky=0.015)
    p.rod("wood", (0, 0, -0.4), (0, 0, 2.0), 0.055, DARK_WOOD, 8, end=0.042)
    for i in range(4):
        a = i / 4 * math.tau + 0.4
        p.rod("bark", (math.cos(a) * 0.3, math.sin(a) * 0.3, -0.1), (0, 0, 0.42), 0.03, WOOD, 6)
    p.lathe("metal", [(0.05, 1.9), (0.075, 1.94), (0.075, 2.02), (0.05, 2.06)], (0, 0, 0), iron, segments=10)
    for i in range(8):
        a = i / 8 * math.tau
        c, s = math.cos(a), math.sin(a)
        for (r0, z0), (r1, z1) in zip(((0.04, 2.04), (0.13, 2.1), (0.18, 2.24)), ((0.13, 2.1), (0.18, 2.24), (0.21, 2.46))):
            p.rod("metal", (c * r0, s * r0, z0), (c * r1, s * r1, z1), 0.011, iron, 5)
    for r, z in ((0.13, 2.1), (0.18, 2.25), (0.206, 2.42)):
        for i in range(12):
            a, b = i / 12 * math.tau, (i + 1) / 12 * math.tau
            p.rod("metal", (math.cos(a) * r, math.sin(a) * r, z), (math.cos(b) * r, math.sin(b) * r, z), 0.012, iron, 5)
    for i in range(6):
        a = i * 2.4
        p.rock("stone", (math.cos(a) * 0.08, math.sin(a) * 0.08, 2.2 + 0.02 * i), (0.07, 0.06, 0.06), srgb("#2a211c"), i + 1, detail=1)
    p.done()


def brazier():
    """Bronze fire-bowl on three feet."""
    bronze = srgb("#8a5f33")
    p = Build("brazier", wonky=0.0)
    p.lathe("metal", [(0.0, 0.42), (0.16, 0.44), (0.28, 0.52), (0.34, 0.64), (0.37, 0.7), (0.37, 0.73), (0.33, 0.73), (0.3, 0.64), (0.2, 0.58), (0.0, 0.57)], (0, 0, 0), bronze, segments=24)
    p.lathe("metal", [(0.1, 0.36), (0.14, 0.39), (0.1, 0.43)], (0, 0, 0), bronze, segments=16)
    for i in range(3):
        a = i / 3 * math.tau
        c, s = math.cos(a), math.sin(a)
        for (r0, z0), (r1, z1) in zip(((0.1, 0.4), (0.22, 0.3), (0.24, 0.12)), ((0.22, 0.3), (0.24, 0.12), (0.33, 0.0))):
            p.rod("metal", (c * r0, s * r0, z0), (c * r1, s * r1, z1), 0.022, bronze, 7)
    for i in range(12):
        a = i * 2.4
        r = 0.07 * math.sqrt(i)
        p.rock("stone", (math.cos(a) * r, math.sin(a) * r, 0.66), (0.06, 0.055, 0.045), srgb("#2c211b"), i + 1, detail=1)
    p.done()


def woodpile():
    p = Build("woodpile", wonky=0.0)
    rng = random.Random(5)
    for row in range(4):
        for i in range(9 - row):
            x = -1.1 + i * 0.27 + row * 0.135
            p.rod("bark", (x, -0.7 + rng.uniform(-0.08, 0.08), 0.13 + row * 0.23), (x, 0.7 + rng.uniform(-0.08, 0.08), 0.13 + row * 0.23), rng.uniform(0.11, 0.135), srgb("#8a6a4a"), 8)
    p.done()


def haystack():
    p = Build("haystack", wonky=0.12)
    p.lathe("reed", [(1.5, -0.2), (1.7, 0.5), (1.65, 1.2), (1.3, 2.0), (0.75, 2.6), (0.2, 2.95), (0.0, 3.0)], (0, 0, 0), srgb("#d0ae5c"), segments=20, wobble=0.03)
    p.rod("wood", (0, 0, 2.8), (0.05, 0, 3.4), 0.05, WOOD)
    p.done()


def salt():
    p = Build("salt", wonky=0.05)
    p.lathe("stone", [(1.1, -0.1), (0.75, 0.42), (0.4, 0.8), (0.1, 1.02), (0.0, 1.04)], (0, 0, 0), srgb("#f1ece2"), segments=18, wobble=0.02)
    p.done()


def hives():
    """Mud-tube beehives stacked in a rack, the Near Eastern way."""
    p = Build("hives", wonky=0.0)
    for row in range(3):
        for i in range(6 - row % 2):
            x = -1.1 + i * 0.44 + (row % 2) * 0.22
            z = 0.45 + row * 0.4
            p.rod("clay", (x, -0.6, z), (x, 0.6, z), 0.2, MUD, 12)
            p.rod("wood", (x, -0.625, z - 0.05), (x, -0.6, z - 0.05), 0.04, HOLE, 6)
    p.box("wood", (-1.45, -0.5, 0.15), (1.45, 0.5, 0.24), WOOD)
    for x in (-1.35, 1.35):
        for y in (-0.4, 0.4):
            p.rod("wood", (x, y, -0.2), (x, y, 1.7), 0.05, WOOD)
    p.sheet("reed", [[(-1.7 + i * 0.68, -0.9 + j * 0.6, 1.85 - 0.12 * abs(j - 1.5)) for i in range(6)] for j in range(4)], REED)
    p.done()


def columns():
    for name, broken in (("column", False), ("stump", True)):
        p = Build(name, wonky=0.0)
        h = 1.5 if broken else 4.6
        p.box("stone", (-0.5, -0.5, -0.5), (0.5, 0.5, 0.25), STONE, bevel=0.05, jitter=0.02)
        profile = [(0.44, 0.25), (0.44, 0.35), (0.36, 0.42), (0.33, 0.55), (0.3, h)]
        if not broken:
            profile += [(0.36, h + 0.05), (0.34, h + 0.15), (0.5, h + 0.45), (0.52, h + 0.6)]
        p.lathe("marble", profile + [(0.0, profile[-1][1] + (0.12 if broken else 0))], (0, 0, 0), PALE, segments=20, wobble=0.0)
        if broken:
            p.at(x=1.2, y=0.4, z=0.2, turn=0.7, tilt=math.pi / 2 + 0.05)
            p.lathe("marble", [(0.0, -0.9), (0.3, -0.9), (0.3, 0.9), (0.0, 0.95)], (0, 0, 0), PALE, segments=18)
        p.done()


def ruin_wall():
    p = Build("ruinWall", wonky=0.05)
    rng = random.Random(11)
    # Broken down course by course, so the top steps like fallen brickwork.
    tops = [0.5 + 2.9 * abs(noise.noise(Vector((i * 0.17, 2.2, 0)))) ** 0.6 for i in range(25)]
    for i in range(24):
        x = -3 + i * 0.25
        h = round((tops[i] + tops[i + 1]) / 2 / 0.15 + rng.uniform(-1, 1)) * 0.15
        p.box("brick", (x, -0.42, -0.6), (x + 0.25, 0.42, h), SAND, bevel=0)
        if i % 3 == 0:
            p.box("brick", (x + 0.02, -0.3, h - 0.02), (x + 0.23, 0.1, h + 0.13), OCHRE, bevel=0.02, jitter=0.02)
    for i in range(16):
        x, y = rng.uniform(-3, 3), rng.choice((-1, 1)) * rng.uniform(0.6, 1.5)
        s = rng.uniform(0.1, 0.24)
        p.at(x=x, y=y, z=-0.03, turn=rng.uniform(0, 3), tilt=rng.uniform(-0.4, 0.4))
        p.box("brick", (-s, -s * 0.8, 0), (s, s * 0.8, s * 1.1), OCHRE, bevel=0.02, jitter=0.02)
    p.done()


def great_arch():
    """The broken palace hall: one enormous brick vault, like the one still standing at Ctesiphon."""
    p = Build("greatArch", fine=3.2, wonky=0.12)
    half, top, deep = 9.0, 21.0, 12.0
    steps = 18

    def curve(i, grow=0.0):
        t = i / steps * 2 - 1
        return ((half + grow) * math.copysign(abs(t) ** 0.8, t), (top + grow) * (1 - abs(t) ** 2.7))

    for i in range(steps):
        a, b = curve(i), curve(i + 1)
        c, d = curve(i, 1.4), curve(i + 1, 1.4)
        back = deep * (0.62 + 0.38 * noise.noise(Vector((i * 0.4, 1, 0)))) if 5 < i < 13 else deep
        p.prism("brick", [a, b, d, c] if a[1] >= 0 else [a, b, d, c], 0.0, back, SAND, bevel=0)
    # Facade: one wing stands to full height, the other has fallen to a jagged stub.
    rng = random.Random(2)
    for side, height in ((-1, 22.0), (1, 9.0)):
        for i in range(7):
            x0 = side * (half + 0.9 + i * 2.1)
            x1 = side * (half + 0.9 + (i + 1) * 2.1)
            h = height - (i * 0.4 if side < 0 else i * 1.1) + rng.uniform(-1.2, 1.2) * (i > 2 or side > 0)
            h = max(2.0, h)
            lo, hi = min(x0, x1), max(x0, x1)
            p.box("brick", (lo, -1.1, -0.8), (hi, 0.9, h), SAND, bevel=0)
            # Rows of blind arches, the palace's face.
            z = 0.8
            while z + 4.2 < h:
                m = (lo + hi) / 2
                p.prism("brick", [(m - 0.7, z)] + [(m + a, z + b) for a, b in arch_points(1.4, 2.6, 3.3, 6)] + [(m + 0.7, z)], -1.18, -1.0, tuple(c * 0.72 for c in OCHRE), buried=1)
                p.box("brick", (lo + 0.02, -1.36, z + 3.75), (hi - 0.02, -0.9, z + 4.0), OCHRE, bevel=0.04)
                for e in (lo + 0.12, hi - 0.12):
                    p.rod("brick", (e, -1.12, z - 0.3), (e, -1.12, z + 3.75), 0.16, SAND, 8)
                z += 4.4
    for i in range(34):
        x = rng.uniform(4, 24) if i % 3 else rng.uniform(-8, 8)
        s = rng.uniform(0.2, 0.8)
        p.at(x=x, y=rng.uniform(-6, 9), z=-0.1, turn=rng.uniform(0, 3), tilt=rng.uniform(-0.5, 0.5))
        p.box("brick", (-s, -s * 0.7, -0.2), (s, s * 0.7, s * 0.8), OCHRE, bevel=0.06, jitter=0.06)
    p.done(reach=5)


def cave_mouth():
    p = Build("caveMouth", fine=4, wonky=0.0)
    for i, (x, y, z, sx, sy, sz) in enumerate((
        (-3.2, 0.6, 0.8, 2.0, 2.6, 2.6), (3.3, 0.5, 0.7, 2.1, 2.5, 2.4), (0, 1.6, 4.0, 4.4, 2.9, 1.8), (-4.6, 2.4, 1.2, 2.2, 2.6, 3.2),
        (4.8, 2.5, 1.0, 2.2, 2.6, 2.8), (0.3, 4.2, 2.6, 5.2, 2.6, 3.4), (-1.9, -1.3, 0.1, 0.7, 0.6, 0.6), (2.5, -1.6, 0.0, 0.8, 0.7, 0.5),
    )):
        p.rock("rock", (x, y, z), (sx, sy, sz), ROCK, i + 20, detail=3)
    p.prism("wood", [(-1.5, -0.2)] + arch_points(3.0, 1.4, 3.1, 8) + [(1.5, -0.2)], 0.9, 1.2, HOLE)
    p.done(reach=3, occlusion=0.9)


def mine_head():
    p = Build("mineHead", wonky=0.02)
    for i, (x, y, z, s) in enumerate(((-3.0, 1.6, 0.6, 2.0), (3.1, 1.7, 0.5, 2.0), (0, 2.4, 3.2, 2.8), (-1.0, 4.4, 1.6, 3.0), (1.4, 4.2, 1.7, 2.8))):
        p.rock("rock", (x, y, z), (s, s, s * 0.95), ROCK, i + 40, detail=3)
    for y in (-0.9, 0.2):
        for s in (-1, 1):
            p.rod("wood", (s * 1.15, y, -0.3), (s * 0.95, y, 2.3), 0.13, WOOD, 8)
        p.rod("wood", (-1.35, y, 2.35), (1.35, y, 2.35), 0.14, DARK_WOOD, 8)
    for x in (-0.9, -0.45, 0, 0.45, 0.9):
        p.box("wood", (x - 0.2, -1.1, 2.46), (x + 0.2, 0.6, 2.53), WOOD)
    p.box("wood", (-1.0, 0.45, -0.2), (1.0, 0.6, 2.3), HOLE, bevel=0)
    p.done(reach=2, occlusion=0.9)


def rocks():
    for name, size, seed, color in (("boulder", (1.1, 0.9, 0.75), 3, ROCK), ("slab", (1.3, 0.8, 0.4), 7, ROCK), ("lavaRock", (0.9, 1.0, 0.9), 12, srgb("#3d3632"))):
        for far in (False, True):
            p = Build(name + ("_far" if far else ""), fine=9, wonky=0)
            p.rock("rock", (0, 0, size[2] * 0.35), size, color, seed, detail=1 if far else 3)
            p.done()
    for far in (False, True):
        p = Build("spire" + ("_far" if far else ""), fine=9, wonky=0)
        for i, (x, y, r, h) in enumerate(((0, 0, 1.1, 6.5), (0.9, 0.5, 0.8, 4.2), (-0.8, 0.4, 0.7, 3.1))):
            p.rock("rock", (x, y, h * 0.35), (r, r * 0.9, h * 0.65), srgb("#b08a66"), i + 60, detail=1 if far else 3, rough=0.22)
        p.done()


# --- Plants ---------------------------------------------------------------------------------


def export_leaves(name, surface, faces):
    """faces: (points, normal per point, colour per point). Normals follow the crown, so it shades as one soft mass."""
    verts, polys, normals, colors = [], [], [], []
    for pts, ns, cs in faces:
        polys.append(list(range(len(verts), len(verts) + len(pts))))
        verts += [tuple(p) for p in pts]
        normals += [tuple(Vector(n).normalized()) for n in ns]
        colors += [(*c, 1) for c in cs]
    me = bpy.data.meshes.new(f"{name}__{surface}")
    me.from_pydata(verts, [], polys)
    layer = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    for i, c in enumerate(colors):
        layer.data[i].color = c
    me.color_attributes.render_color_index = 0
    me.shade_smooth()
    me.normals_split_custom_set_from_vertices(normals)
    o = bpy.data.objects.new(me.name, me)
    bpy.context.scene.collection.objects.link(o)
    m = bpy.data.materials.get(surface) or bpy.data.materials.new(surface)
    me.materials.append(m)
    print("KIT", name, surface, sum(len(p) - 2 for p in polys))


def mix(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def crown(name, blobs, dark, light, sprays, size, seed, long=1.0, droop=0.0, flat=0.0):
    """Leaf sprays over the skin of some blobs: (centre, radii)."""
    rng = random.Random(seed)
    total = sum(r.x * r.y + r.x * r.z + r.y * r.z for _, r in blobs)
    middle = sum((c for c, _ in blobs), Vector()) / len(blobs)
    low = min(c.z - r.z for c, r in blobs)
    high = max(c.z + r.z for c, r in blobs)
    faces = []
    for c, r in blobs:
        count = round(sprays * (r.x * r.y + r.x * r.z + r.y * r.z) / total)
        for i in range(count):
            z = 1 - 2 * (i + 0.5) / count
            a = i * 2.39996 + rng.random()
            d = Vector((math.cos(a) * math.sqrt(1 - z * z), math.sin(a) * math.sqrt(1 - z * z), z))
            k = rng.uniform(0.72, 1.08)
            at = c + Vector((d.x * r.x, d.y * r.y, d.z * r.z)) * k
            normal = (d * 0.7 + (at - middle).normalized() * 0.6 + Vector((0, 0, 0.25))).normalized()
            up = (at.z - low) / (high - low)
            tone = mix(dark, light, min(1, max(0, 0.15 + 0.6 * up * k + rng.uniform(-0.15, 0.25))))
            # A spray: a few pointed leaves fanned from one spot, lying loosely over the crown.
            side = d.orthogonal().normalized()
            side.rotate(Matrix.Rotation(rng.uniform(0, math.tau), 3, d))
            if flat:
                side = (side * Vector((1, 1, 1 - flat))).normalized()
            across = normal.cross(side).normalized()
            for j in range(4):
                b = (j - 1.5) * 0.62
                along = (side * math.cos(b) + across * math.sin(b) + d * rng.uniform(-0.1, 0.45) - Vector((0, 0, droop))).normalized()
                wide = along.cross(normal).normalized() * size * 0.21
                s = size * rng.uniform(0.75, 1.15) * long
                tip = at + along * s
                mid = at + along * s * 0.5 + normal * size * 0.08
                faces.append(((at, mid + wide, tip, mid - wide), (normal,) * 4, (mix(tone, dark, 0.4), tone, mix(tone, light, 0.35), tone)))
    export_leaves(name, "leaf", faces)


def far_crown(name, blobs, dark, light, seed):
    faces = []
    low = min(c.z - r.z for c, r in blobs)
    high = max(c.z + r.z for c, r in blobs)
    for n, (c, r) in enumerate(blobs):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1)
        for f in bm.faces:
            pts, ns, cs = [], [], []
            for v in f.verts:
                d = v.co.normalized()
                k = 0.96 + 0.3 * noise.noise(d * 2.2 + Vector((seed, n * 3.1, 0)))
                q = c + Vector((d.x * r.x, d.y * r.y, d.z * r.z)) * k
                pts.append(q)
                ns.append(d + Vector((0, 0, 0.25)))
                cs.append(mix(dark, light, min(1, max(0, 0.1 + 0.62 * (q.z - low) / (high - low)))))
            faces.append((pts, ns, cs))
        bm.free()
    export_leaves(name, "leaf", faces)


def trunk(p, path, color, sides=8):
    """path: (point, radius)."""
    bm = bmesh.new()
    rings = []
    for q, r in path:
        rings.append([bm.verts.new(Vector(q) + Vector((math.cos(i / sides * math.tau) * r, math.sin(i / sides * math.tau) * r, 0))) for i in range(sides)])
    for a, b in zip(rings, rings[1:]):
        for i in range(sides):
            k = (i + 1) % sides
            bm.faces.new((a[i], a[k], b[k], b[i]))
    bm.faces.new(rings[-1])
    p.absorb("bark", bm, color, smooth=True)


def tree(name, stems, blobs, dark, light, sprays, size, seed, bark="#7d6248", **kw):
    dark, light = srgb(dark), srgb(light)
    blobs = [(Vector(c), Vector(r)) for c, r in blobs]
    for far in (False, True):
        full = name + ("_far" if far else "")
        p = Build(full, fine=9, wonky=0.05)
        for s in stems[: 1 if far else None]:
            trunk(p, s, srgb(bark), 4 if far else 8)
        p.done()
        if far:
            far_crown(full, blobs, dark, light, seed)
        else:
            crown(full, blobs, dark, light, sprays, size, seed, **kw)


def trees():
    tree(
        "broadleaf",
        [[((0, 0, -0.4), 0.42), ((0.05, 0, 0.5), 0.3), ((0.1, 0.1, 2.2), 0.24), ((0.0, 0.1, 4.6), 0.12)],
         [((0.1, 0.1, 2.0), 0.16), ((1.1, 0.3, 3.4), 0.1), ((1.9, 0.5, 4.4), 0.05)],
         [((0.1, 0.1, 2.3), 0.15), ((-1.0, -0.4, 3.6), 0.1), ((-1.7, -0.6, 4.6), 0.05)]],
        [((0, 0.1, 5.8), (2.0, 2.0, 1.6)), ((1.6, 0.4, 4.7), (1.5, 1.4, 1.1)), ((-1.5, -0.5, 4.8), (1.5, 1.5, 1.2)), ((0.2, -1.4, 4.4), (1.3, 1.2, 1.0)), ((-0.2, 1.6, 4.5), (1.4, 1.2, 1.0))],
        "#39452a", "#8a9459", 1300, 0.32, 1)
    tree(
        "poplar",
        [[((0, 0, -0.4), 0.26), ((0, 0, 1), 0.18), ((0.1, 0, 6), 0.1), ((0.1, 0, 9), 0.04)]],
        [((0, 0, 3.2), (0.8, 0.8, 1.7)), ((0.05, 0, 5.7), (1.0, 1.0, 2.3)), ((0.1, 0, 8.6), (0.65, 0.65, 2.0))],
        "#465231", "#9aa269", 900, 0.28, 2, bark="#a59a86", droop=-0.5)
    tree(
        "cedar",
        [[((0, 0, -0.5), 0.5), ((0, 0, 1.5), 0.36), ((0.1, 0, 5), 0.26), ((0.15, 0.1, 9.2), 0.08)]],
        # Flat spreading shelves, as cedars of the Levant grow.
        [((1.0, 0.4, 3.4), (2.5, 2.1, 0.45)), ((-1.3, -0.5, 4.5), (2.5, 2.2, 0.45)), ((0.7, -0.8, 5.7), (2.3, 2.0, 0.42)), ((-0.5, 0.7, 6.9), (1.9, 1.8, 0.4)), ((0.4, 0, 8.0), (1.4, 1.4, 0.4)), ((0.15, 0.1, 9.1), (0.7, 0.7, 0.5))],
        "#25352a", "#647a58", 1300, 0.33, 3, bark="#6b5140", flat=0.7)
    tree(
        "acacia",
        [[((0, 0, -0.4), 0.26), ((0.2, 0, 1.2), 0.17), ((0.7, 0.2, 2.8), 0.1), ((1.0, 0.3, 3.5), 0.04)],
         [((0.2, 0, 1.2), 0.13), ((-0.6, -0.3, 2.6), 0.08), ((-1.1, -0.5, 3.4), 0.04)]],
        [((0.9, 0.3, 3.7), (2.0, 1.8, 0.5)), ((-1.1, -0.5, 3.6), (1.8, 1.7, 0.45)), ((0, 0, 4.1), (1.5, 1.4, 0.4))],
        "#4a5230", "#96935f", 900, 0.23, 4, bark="#6d5643", flat=0.6)
    tree(
        "shrub",
        [[((0, 0, -0.2), 0.05), ((0.05, 0, 0.4), 0.03)]],
        [((0, 0, 0.5), (0.7, 0.65, 0.48)), ((0.5, 0.25, 0.36), (0.42, 0.42, 0.34)), ((-0.4, -0.3, 0.38), (0.45, 0.4, 0.34))],
        "#4b5035", "#979468", 260, 0.17, 5)
    # Leafless thorn bush and dead tree.
    rng = random.Random(6)
    for far in (False, True):
        p = Build("thorn" + ("_far" if far else ""), fine=9, wonky=0)
        for i in range(5 if far else 16):
            a = i * 2.4
            mid = Vector((math.cos(a) * 0.28, math.sin(a) * 0.28, 0.32 + rng.uniform(0, 0.2)))
            p.rod("bark", (0, 0, -0.1), mid, 0.02, srgb("#9a8465"), 3, end=0.014)
            for j in range(1 if far else 3):
                p.rod("bark", mid, mid + Vector((math.cos(a + j - 1), math.sin(a + j - 1), rng.uniform(0.2, 0.9))) * 0.42, 0.013, srgb("#b09a76"), 3, end=0.004)
        p.done()
        p = Build("deadTree" + ("_far" if far else ""), fine=9, wonky=0.06)
        trunk(p, [((0, 0, -0.4), 0.3), ((0.1, 0, 1.2), 0.2), ((0.35, 0.1, 2.6), 0.13), ((0.2, 0.2, 3.9), 0.04)], srgb("#a08f78"), 4 if far else 8)
        for a, z, l in ((0.4, 1.7, 1.6), (2.6, 2.1, 1.4), (4.4, 2.7, 1.1), (5.6, 1.4, 0.9)):
            p.rod("bark", (0.2, 0.05, z), (0.2 + math.cos(a) * l, math.sin(a) * l, z + l * 0.7), 0.08, srgb("#a08f78"), 4 if far else 6, end=0.015)
        p.done()


def date_palm():
    """Lighter palm for groves; the courtyard keeps the detailed one."""
    for far in (False, True):
        name = "datePalm" + ("_far" if far else "")
        p = Build(name, fine=9, wonky=0)
        n = 3 if far else 12
        path = []
        for i in range(n + 1):
            s = i / n
            path.append(((0.5 * s * s, 0, -0.4 + 7.2 * s), (0.27 - 0.1 * s) + (0.035 if i % 2 and not far else 0)))
        trunk(p, path, BARK, 4 if far else 10)
        p.done()
        top = Vector((0.5, 0, 6.8))
        faces = []
        count = 11 if far else 24
        for f in range(count):
            age = f / count
            a = f * 2.39996
            out = Vector((math.cos(a), math.sin(a), 0))
            side = Vector((-out.y, out.x, 0))
            length = 2.9 + 0.4 * noise.noise(Vector((f * 1.9, 0, 0)))
            lift = 1.2 - 1.7 * age
            steps = 3 if far else 11
            rib = []
            for i in range(steps + 1):
                s = i / steps
                rib.append(top + out * (0.08 + s * length * (0.62 + 0.3 * math.sin(age * 2.6))) + Vector((0, 0, lift * s * length * 0.5 - (0.75 + 0.75 * age) * s * s * length * 0.62)))
            tone = mix(srgb("#4d5c32"), srgb("#929b5c"), 1 - age) if age < 0.86 else srgb("#a68e50")
            up = (out * 0.35 + Vector((0, 0, 1))).normalized()
            for i in range(steps):
                s = (i + 0.5) / steps
                w = 0.5 * math.sin(math.pi * min(1, 0.2 + s * 0.78)) ** 0.7
                w2 = 0.5 * math.sin(math.pi * min(1, 0.2 + (s + 0.5 / steps) * 0.78)) ** 0.7
                for d in (-1, 1):
                    n1 = (up + side * d * 0.45).normalized()
                    if far:
                        sag = Vector((0, 0, -0.16))
                        faces.append(((rib[i], rib[i] + side * d * w + sag, rib[i + 1] + side * d * w2 + sag, rib[i + 1]), (n1,) * 4, (mix(tone, (0, 0, 0), 0.25), tone, tone, mix(tone, (0, 0, 0), 0.2))))
                        continue
                    for h in (0.25, 0.75):
                        at = rib[i].lerp(rib[i + 1], h)
                        along = (rib[i + 1] - rib[i]).normalized()
                        tip = at + (side * d * 0.85 + along * 0.6 + Vector((0, 0, -0.3 - 0.2 * age))).normalized() * w * 1.25
                        faces.append(((at - along * 0.05, at + along * 0.07, tip), (n1,) * 3, (mix(tone, (0, 0, 0), 0.3), mix(tone, (0, 0, 0), 0.15), mix(tone, (1, 1, 0.7), 0.12))))
        export_leaves(name, "leaf", faces)


def small_plants():
    """Grass, reeds, crops and flowers: blades with soft normals, darker at the root."""
    rng = random.Random(9)

    def blades(name, count, spread, height, width, root, tip, lean=0.35, heads=None):
        faces = []
        for i in range(count):
            a = i * 2.39996
            r = spread * math.sqrt((i + 0.5) / count)
            foot = Vector((math.cos(a) * r, math.sin(a) * r, -0.04))
            out = Vector((math.cos(a + rng.uniform(-0.8, 0.8)), math.sin(a + rng.uniform(-0.8, 0.8)), 0))
            h = height * rng.uniform(0.6, 1.1)
            side = Vector((-out.y, out.x, 0)) * width
            mid = foot + Vector((0, 0, h * 0.6)) + out * h * lean * 0.35
            top = foot + Vector((0, 0, h)) + out * h * lean
            up = (Vector((0, 0, 1)) + out * 0.25).normalized()
            m = mix(root, tip, 0.6)
            faces.append(((foot - side, foot + side, mid + side * 0.8, mid - side * 0.8), (up,) * 4, (root, root, m, m)))
            faces.append(((mid - side * 0.8, mid + side * 0.8, top), (up,) * 3, (m, m, tip)))
            if heads and i % heads[2] == 0:
                s = heads[1]
                for q in range(2):
                    d = (out if q else Vector((-out.y, out.x, 0))) * s
                    v = Vector((0, 0, s * heads[3]))
                    faces.append(((top - v, top + d, top + v, top - d), (up,) * 4, (heads[0],) * 4))
        export_leaves(name, "leaf", faces)

    blades("grass", 12, 0.34, 0.42, 0.022, (0.5, 0.5, 0.5), (1.15, 1.12, 0.95))
    blades("flowers", 9, 0.36, 0.4, 0.016, srgb("#55702c"), srgb("#8da24c"), heads=((1.0, 1.0, 1.0), 0.06, 1, 0.5))
    blades("wheat", 20, 0.46, 0.85, 0.01, srgb("#8f7d4c"), srgb("#c2a66c"), lean=0.16, heads=(srgb("#c6a668"), 0.015, 1, 4.2))
    blades("reeds", 26, 0.75, 2.7, 0.026, srgb("#5c6a30"), srgb("#a7ad62"), lean=0.2, heads=(srgb("#8d7048"), 0.06, 3, 3.4))
    blades("reeds_far", 7, 0.7, 2.7, 0.09, srgb("#5c6a30"), srgb("#a7ad62"), lean=0.2)


for build in (
    house, tall_house, hut, stone_house, tent, reed_house, well, tower, curtain, gate, gallery, mosque, kiln, fence, cart, wreck,
    quffa, skiff, bridge, jetty, campfire, mashal, brazier, woodpile, haystack, salt, hives, columns, ruin_wall, great_arch, cave_mouth, mine_head,
    rocks, trees, date_palm, small_plants, *VILLAGE,
):
    build()
shared.export_all()
