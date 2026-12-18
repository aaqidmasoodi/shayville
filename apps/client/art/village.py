"""The parts of a lived-in village: yard walls and gates in three-metre lengths, houses that
join into rows, and the things people leave about. Called by world.py.
"""

import math
import random

import bmesh
from mathutils import Matrix, Vector
from shapes import *  # noqa: F403

TERRACOTTA = srgb("#b5683f")
SOOT = srgb("#2b211b")
INDIGO = srgb("#2c4a78")
MADDER = srgb("#9c3a2a")
SAFFRON = srgb("#d69a35")
CREAM = srgb("#e8dcc0")
OLIVE = srgb("#6f7a3c")
DYES = (MADDER, INDIGO, SAFFRON, CREAM, TEAL)
WALL = 3.0


def shade(c, k):
    return tuple(min(1.0, x * k) for x in c)


# ---- walls -------------------------------------------------------------------------------


def mud_wall(p, height, thick, x0=-WALL / 2, x1=WALL / 2, wave=0.05, color=MUD):
    """Hand-packed wall with a rounded top. The waves die away at both ends so lengths join."""
    n = max(2, round((x1 - x0) / 0.25))
    rows = []
    for i in range(n + 1):
        x = x0 + (x1 - x0) * i / n
        a = (x + WALL / 2) / WALL * math.tau
        h = height + wave * math.sin(a) - wave * 0.6 * math.sin(2 * a)
        t = thick / 2
        lump = 0.02 * math.sin(a)
        rows.append([
            (x, -t * 1.25, -0.6), (x, -t * 1.2, 0.0), (x, -t * 1.02 - lump, 0.35), (x, -t * 0.92 + lump, h * 0.6), (x, -t * 0.86, h - 0.14),
            (x, -t * 0.6, h - 0.03), (x, 0, h), (x, t * 0.6, h - 0.03), (x, t * 0.86, h - 0.14), (x, t * 0.92 + lump, h * 0.6), (x, t * 1.02 - lump, 0.35), (x, t * 1.2, 0.0), (x, t * 1.25, -0.6),
        ])
    p.sheet("plaster", rows, color)
    for row in (rows[0], rows[-1]):
        bm = bmesh.new()
        bm.faces.new([bm.verts.new(v) for v in row])
        p.absorb("plaster", bm, color)


def bare_patch(p, x, z, w, h, side, seed, t=0.17):
    """Where the plaster has fallen, the courses show."""
    rng = random.Random(seed)
    for r in range(int(h / 0.09)):
        half = w / 2 * math.sqrt(max(0.05, 1 - ((r + 0.5) * 0.09 / h * 2 - 1) ** 2))
        n = max(1, round(half * 2 / 0.24))
        for i in range(n):
            a = x - half + (i + (r % 2) * 0.5) * 0.24
            p.box("brick", (a + 0.008, min(0, side * t), z + r * 0.09), (a + 0.232, max(0, side * t), z + r * 0.09 + 0.08), shade(OCHRE, rng.uniform(0.8, 1.1)), bevel=0)


def walls():
    for name in ("yardWall", "yardWallWorn", "yardWallRug", "yardWallVine"):
        p = Build(name, wonky=0, fine=1.2)
        mud_wall(p, 2.15, 0.36)
        if name == "yardWallWorn":
            bare_patch(p, -0.5, 0.3, 1.1, 0.75, -1, 3, 0.2)
            bare_patch(p, 0.7, 1.15, 0.7, 0.55, 1, 5, 0.185)
        if name == "yardWallRug":
            # A carpet thrown over the wall to air.
            for x, w, c, d in ((-0.45, 1.15, MADDER, SAFFRON), (0.75, 0.75, INDIGO, CREAM)):
                for band in range(9):
                    k = [(-0.27, 1.12), (-0.25, 1.5), (-0.225, 1.9), (-0.2, 2.12), (0, 2.21), (0.2, 2.12), (0.225, 1.9), (0.25, 1.5), (0.27, 1.25), (0.275, 1.1)]
                    (y0, z0), (y1, z1) = k[band], k[band + 1]
                    tone = d if band in (1, 7) else c if band % 3 else shade(c, 0.7)
                    p.sheet("cloth", [[(x - w / 2 + w * i / 6, y0 + 0.012 * math.sin(i * 2.0), z0) for i in range(7)], [(x - w / 2 + w * i / 6, y1 + 0.012 * math.sin(i * 2.0), z1) for i in range(7)]], tone)
                for i in range(9):
                    fx = x - w / 2 + (i + 0.5) * w / 9
                    p.rod("cloth", (fx, -0.275, 1.13), (fx, -0.28, 1.03), 0.008, CREAM, 3)
        if name == "yardWallVine":
            rng = random.Random(12)
            p.rod("bark", (0.3, -0.24, -0.1), (0.2, -0.24, 1.2), 0.035, BARK, 6, end=0.025)
            for i in range(6):
                a = 0.2 + i * 0.5
                p.rod("bark", (0.2, -0.24, 1.2), (0.2 + math.cos(a) * 1.1, -0.2, 1.3 + math.sin(a) * 0.85), 0.02, BARK, 5, end=0.008)
            for i in range(170):
                x = 0.1 + rng.gauss(0, 0.6)
                z = 1.85 + rng.gauss(0, 0.3)
                if abs(x) > 1.42:
                    continue
                y = rng.uniform(-0.34, -0.22) if z < 2.15 else rng.uniform(-0.3, 0.28)
                leaf(p, (x, y, min(z, 2.42)), rng, 0.13, mix(srgb("#46592a"), srgb("#93a052"), rng.random()))
        p.done(reach=0.9)

    p = Build("partyWall", wonky=0, fine=1.2)
    mud_wall(p, 1.85, 0.3, wave=0.07, color=shade(MUD, 0.96))
    p.done(reach=0.9)

    p = Build("yardGate", wonky=0, fine=1.2)
    mud_wall(p, 2.15, 0.36, -1.5, -0.72)
    mud_wall(p, 2.15, 0.36, 0.72, 1.5)
    for s in (-1, 1):
        p.box("plaster", (s * 0.78 - 0.2, -0.27, -0.5), (s * 0.78 + 0.2, 0.27, 2.45), LIME, bevel=0.05)
    p.prism("plaster", [(-0.98, 2.45), (0.98, 2.45), (0.98, 2.62), (0.7, 2.74), (0.25, 2.92), (0, 2.98), (-0.25, 2.92), (-0.7, 2.74), (-0.98, 2.62)], -0.28, 0.28, LIME, bevel=0.03)
    p.box("wood", (-0.62, -0.2, 2.2), (0.62, 0.2, 2.44), DARK_WOOD)
    # One leaf stands open, so you can walk in.
    for x, turn in ((-0.57, 0.0), (0.57, 1.9)):
        keep = p.matrix
        p.matrix = keep @ Matrix.Translation((x, 0.02, 0)) @ Matrix.Rotation(turn if x < 0 else -turn, 4, "Z")
        s = 1 if x < 0 else -1
        for i in range(3):
            a, b = sorted((s * (i * 0.185 + 0.004), s * ((i + 1) * 0.185 - 0.004)))
            p.box("wood", (a, -0.03, 0.06), (b, 0.03, 2.16), srgb("#4d7a78"), bevel=0.008)
        for z in (0.4, 1.7):
            a, b = sorted((0.0, s * 0.55))
            p.box("wood", (a, -0.055, z), (b, -0.03, z + 0.11), DARK_WOOD)
        p.matrix = keep
    p.box("stone", (-0.6, -0.35, -0.3), (0.6, 0.35, 0.05), ROCK, bevel=0.03)
    p.done(reach=1.1)


def leaf(p, at, rng, size, color):
    """One pointed leaf at any angle."""
    at = Vector(at)
    along = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-0.6, 0.8))).normalized() * size
    side = along.cross(Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1)))).normalized() * size * 0.3
    bm = bmesh.new()
    bm.faces.new([bm.verts.new(v) for v in (at, at + along * 0.5 + side, at + along, at + along * 0.5 - side)])
    p.absorb("leaf", bm, color)


def mix(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


# ---- houses ------------------------------------------------------------------------------


def arch_door(p, x, y, facing=0.0, w=1.0, color=srgb("#4d7a78")):
    """A door set in a pointed brick arch."""
    keep = p.matrix
    p.matrix = keep @ Matrix.Translation((x, y, 0)) @ Matrix.Rotation(facing, 4, "Z")
    outer, inner = offset_arch(w, 1.7, 2.35, 0.2, 8), arch_points(w, 1.7, 2.35, 8)
    for (a, b), (c, d) in zip(zip(inner, inner[1:]), zip(outer, outer[1:])):
        p.prism("brick", [a, b, d, c], -0.14, 0.15, SAND)
    for s in (-1, 1):
        p.box("brick", (s * (w / 2 + 0.1) - 0.1, -0.14, -0.3), (s * (w / 2 + 0.1) + 0.1, 0.15, 1.7), SAND, bevel=0.015)
    p.prism("wood", [(-w / 2, 1.7)] + inner[1:-1] + [(w / 2, 1.7)], -0.03, 0.1, DARK_WOOD)
    n = 6
    for i in range(n):
        a = -w / 2 + i * w / n
        p.box("wood", (a + 0.005, -0.05, 0.05), (a + w / n - 0.005, 0.1, 1.68), color, bevel=0.008)
    for z in (0.35, 1.3):
        p.box("wood", (-w / 2 + 0.02, -0.085, z), (w / 2 - 0.02, -0.05, z + 0.1), shade(color, 0.7))
    for i in range(10):
        p.box("metal", (-w / 2 + 0.08 + (i % 5) * (w - 0.2) / 4, -0.1, 0.38 + (i // 5) * 0.95), (-w / 2 + 0.12 + (i % 5) * (w - 0.2) / 4, -0.085, 0.42 + (i // 5) * 0.95), srgb("#6b5a3a"), bevel=0)
    p.box("stone", (-w / 2 - 0.2, -0.5, -0.3), (w / 2 + 0.2, 0.1, 0.06), ROCK, bevel=0.04)
    p.matrix = keep


def shutters(p, x, y, z, facing=0.0, color=srgb("#4d7a78")):
    slit(p, x, y, z, 0.55, 0.75, facing)
    keep = p.matrix
    p.matrix = keep @ Matrix.Translation((x, y, z)) @ Matrix.Rotation(facing, 4, "Z")
    for s in (-1, 1):
        a, b = sorted((s * 0.36, s * 0.66))
        p.box("wood", (a, -0.07, 0.0), (b, -0.03, 0.75), color, bevel=0.008)
        for k in (0.12, 0.55):
            p.box("wood", (a + 0.02, -0.09, k), (b - 0.02, -0.07, k + 0.07), shade(color, 0.7), bevel=0)
    p.matrix = keep


def spout(p, x, y, z, facing=0.0):
    keep = p.matrix
    p.matrix = keep @ Matrix.Translation((x, y, z)) @ Matrix.Rotation(facing, 4, "Z")
    p.box("wood", (-0.07, -0.5, 0), (0.07, 0.2, 0.04), WOOD, bevel=0)
    for s in (-1, 1):
        p.box("wood", (s * 0.07 - 0.015, -0.5, 0.0), (s * 0.07 + 0.015, 0.2, 0.1), WOOD, bevel=0)
    p.matrix = keep


def plinth(p, x0, y0, x1, y1, seed):
    """A course of field stones where rain would eat the mud."""
    rng = random.Random(seed)
    for along, fixed, is_x in ((x1 - x0, y0, True), (x1 - x0, y1, True)):
        a = 0.0
        while a < along - 0.15:
            w = rng.uniform(0.22, 0.4)
            p.rock("stone", (x0 + a + w / 2, fixed, 0.12), (w * 0.56, 0.09, rng.uniform(0.15, 0.21)), shade(ROCK, rng.uniform(0.85, 1.1)), rng.random() * 50, detail=1, rough=0.2)
            a += w


def small_jar(p, x, y, z, r, color=TERRACOTTA, smooth=True):
    p.lathe("clay", [(0, 0), (r * 0.5, 0), (r * 0.95, r * 0.8), (r, r * 1.3), (r * 0.7, r * 2.0), (r * 0.42, r * 2.25), (r * 0.5, r * 2.5), (r * 0.36, r * 2.5), (r * 0.3, r * 2.2), (0, r * 2.1)], (x, y, z), color, segments=12, smooth=smooth)


def roof_life(p, seed, x0, x1, y0, y1, z):
    """Bedding, jars and drying things: in summer people live on the roof."""
    rng = random.Random(seed)
    for i in range(3):
        small_jar(p, x1 - 0.65 - i * 0.42, y1 - 0.65, z, rng.uniform(0.13, 0.19))
    p.box("cloth", (x0 + 0.6, y0 + 0.7, z), (x0 + 1.5, y0 + 2.5, z + 0.09), rng.choice(DYES), bevel=0.03)
    p.box("cloth", (x0 + 0.7, y0 + 2.1, z + 0.09), (x0 + 1.4, y0 + 2.45, z + 0.2), CREAM, bevel=0.04)


def row_house():
    p = Build("rowHouse", wonky=0.03)
    room(p, -3.04, -2.95, 3.04, 2.95, 0, 3.1, color=MUD, parapet=0.5)
    plinth(p, -2.95, -2.98, 2.95, 2.98, 4)
    arch_door(p, -1.3, -2.97)
    for x in (0.4, 1.95):
        shutters(p, x, -2.89, 1.45)
    beams(p, -2.8, 2.8, -2.86, 2.85, 11)
    doorway(p, 1.2, 2.97, facing=math.pi)
    shutters(p, -1.2, 2.89, 1.45, math.pi)
    spout(p, 2.5, -2.85, 3.2)
    spout(p, -2.3, 2.85, 3.2, math.pi)
    bare_patch(p, 2.55, 0.4, 0.7, 0.8, -1, 9, 3.0)
    roof_life(p, 2, -2.6, 2.6, -2.5, 2.5, 3.1)
    p.done()


def lattice_bay(p, w, y0, y1, z0, z1):
    """Shanasheel: the timber bay of Baghdad, where you can look out unseen."""
    p.box("wood", (-w / 2 - 0.08, y1, z0 - 0.14), (w / 2 + 0.08, y0, z0), DARK_WOOD)
    p.box("wood", (-w / 2 - 0.16, y1 - 0.12, z1), (w / 2 + 0.16, y0, z1 + 0.12), DARK_WOOD)
    p.box("glow", (-w / 2 + 0.07, y1 + 0.09, z0), (w / 2 - 0.07, y0, z1), HOLE, bevel=0)
    for s in (-1, 1):
        for k in range(2):
            p.rod("wood", (s * w * 0.36, y0 + 0.05, z0 - 0.75), (s * w * 0.36, y1 + 0.15, z0 - 0.12), 0.05, DARK_WOOD, 6)
    panels = 4
    for i in range(panels + 1):
        x = -w / 2 + i * w / panels
        p.box("wood", (x - 0.045, y1 - 0.01, z0), (x + 0.045, y1 + 0.08, z1), WOOD)
    mid = z0 + (z1 - z0) * 0.42
    for z in (z0, mid, z1 - 0.08):
        p.box("wood", (-w / 2, y1 - 0.005, z), (w / 2, y1 + 0.075, z + 0.08), WOOD)
    # Carved boards below, lattice above.
    for i in range(panels):
        x = -w / 2 + (i + 0.5) * w / panels
        p.box("wood", (x - w / panels / 2 + 0.05, y1 + 0.02, z0 + 0.08), (x + w / panels / 2 - 0.05, y1 + 0.06, mid), srgb("#8a5a34"), bevel=0)
        p.prism("wood", star(x, (z0 + mid) / 2 + 0.03, 0.17), y1 + 0.0, y1 + 0.03, WOOD)
        span = w / panels - 0.1
        for k in range(5):
            a = x - span / 2 + (k + 0.5) * span / 5
            p.box("wood", (a - 0.011, y1 + 0.025, mid), (a + 0.011, y1 + 0.05, z1), WOOD, bevel=0)
        for k in range(9):
            z = mid + 0.1 + k * (z1 - mid - 0.14) / 9
            p.box("wood", (x - span / 2, y1 + 0.02, z - 0.01), (x + span / 2, y1 + 0.045, z + 0.01), WOOD, bevel=0)
    for s in (-1, 1):
        x = s * (w / 2 - 0.04)
        p.box("wood", (x - 0.04, y1, z0), (x + 0.04, y0, mid), srgb("#8a5a34"), bevel=0)
        for k in range(5):
            y = y1 + 0.1 + k * (y0 - y1 - 0.1) / 5
            p.box("wood", (x - 0.02, y - 0.012, mid), (x + 0.02, y + 0.012, z1), WOOD, bevel=0)


def row_tall():
    p = Build("rowTall", wonky=0.03)
    room(p, -3.04, -2.95, 3.04, 2.95, 0, 3.15, color=MUD, parapet=0.1)
    room(p, -3.0, -2.9, 3.0, 0.9, 3.2, 2.85, color=LIME, parapet=0.5)
    plinth(p, -2.95, -2.98, 2.95, 2.98, 7)
    arch_door(p, 1.5, -2.97, w=1.15, color=srgb("#7a4a2c"))
    shutters(p, -2.0, -2.89, 1.45)
    keep = p.matrix
    p.matrix = keep @ Matrix.Translation((-1.0, 0, 0))
    lattice_bay(p, 2.5, -2.75, -3.75, 3.75, 5.75)
    p.matrix = keep
    shutters(p, 1.9, -2.83, 4.4)
    beams(p, -2.7, 2.7, -2.75, 6.05, 11)
    # A balustrade of brick round the roof terrace behind.
    for i in range(17):
        x = -2.9 + i * 0.36
        p.box("brick", (x - 0.08, 2.6, 3.2), (x + 0.08, 2.8, 3.95), SAND, bevel=0.012)
    p.box("brick", (-3.0, 2.56, 3.95), (3.0, 2.84, 4.08), SAND, bevel=0.02)
    for s in (-1, 1):
        for i in range(5):
            y = 1.05 + i * 0.36
            p.box("brick", (s * 2.86 - 0.1, y - 0.08, 3.2), (s * 2.86 + 0.1, y + 0.08, 3.95), SAND, bevel=0.012)
        p.box("brick", (s * 2.86 - 0.14, 0.9, 3.95), (s * 2.86 + 0.14, 2.6, 4.08), SAND, bevel=0.02)
    doorway(p, 0.3, 0.83, z=3.2, h=1.9, w=0.9, facing=math.pi)
    doorway(p, -1.2, 2.97, facing=math.pi)
    shutters(p, 1.2, 2.89, 1.45, math.pi)
    for i in range(3):
        small_jar(p, -2.3 + i * 0.5, 2.2, 3.2, 0.2 - i * 0.03)
    roof_life(p, 5, -2.8, 2.6, -2.7, 0.6, 6.05)
    p.done()


def row_dome():
    """A domed room with a wind catcher, for the hot months."""
    p = Build("rowDome", wonky=0.03)
    room(p, -3.04, -2.95, 3.04, 2.95, 0, 2.9, color=LIME, parapet=0.35)
    plinth(p, -2.95, -2.98, 2.95, 2.98, 11)
    p.lathe("plaster", [(2.15, 2.85), (2.15, 3.15), (2.05, 3.5), (1.8, 4.0), (1.4, 4.45), (0.85, 4.8), (0.3, 4.97), (0.0, 5.0)], (-0.7, 0, 0), MUD, segments=28, wobble=0.006)
    p.lathe("brick", [(2.22, 2.86), (2.26, 3.0), (2.22, 3.14)], (-0.7, 0, 0), SAND, segments=28)
    # Tower open to the north-west, bringing the breeze down indoors.
    p.box("plaster", (1.75, 0.9, 2.8), (2.75, 1.9, 5.0), MUD, bevel=0.05)
    p.box("plaster", (1.68, 0.83, 6.0), (2.82, 1.97, 6.2), MUD, bevel=0.05)
    p.box("glow", (1.83, 0.98, 5.0), (2.67, 1.82, 6.0), shade(HOLE, 0.5), bevel=0)
    for i in range(4):
        for x, y in ((1.75 + i * 0.3, 0.9), (1.75 + i * 0.3, 1.8)):
            p.box("plaster", (x, y, 4.95), (x + 0.1, y + 0.1, 6.05), LIME, bevel=0.015)
        if i in (1, 2):
            for x in (1.75, 2.65):
                p.box("plaster", (x, 0.9 + i * 0.3, 4.95), (x + 0.1, 1.0 + i * 0.3, 6.05), LIME, bevel=0.015)
    for x, y in ((1.75, -1.0), (1.75, 1.95)):
        pass
    arch_door(p, 1.2, -2.97)
    for x in (-0.5, -2.0):
        shutters(p, x, -2.89, 1.35)
    doorway(p, -1.0, 2.97, facing=math.pi)
    spout(p, 2.5, -2.85, 3.0)
    p.done()


# ---- yards -------------------------------------------------------------------------------


def tannur():
    """Clay bread oven, with a board of flat loaves."""
    p = Build("tannur", wonky=0.01)
    p.lathe("plaster", [(0.72, -0.1), (0.7, 0.12), (0.56, 0.42), (0.46, 0.72), (0.4, 0.82), (0.31, 0.83), (0.29, 0.72), (0.36, 0.4), (0.38, 0.2), (0.0, 0.2)], (0, 0, 0), shade(TERRACOTTA, 0.95), segments=24, wobble=0.012)
    p.lathe("plaster", [(0.41, 0.78), (0.43, 0.83), (0.36, 0.86), (0.3, 0.84)], (0, 0, 0), SOOT, segments=24)
    p.prism("plaster", [(-0.13, 0.02)] + arch_points(0.26, 0.12, 0.28, 5) + [(0.13, 0.02)], -0.74, -0.6, SOOT)
    p.box("wood", (0.85, -0.35, 0.42), (1.75, 0.35, 0.47), WOOD)
    for x, y in ((0.92, -0.28), (1.68, -0.28), (0.92, 0.28), (1.68, 0.28)):
        p.rod("wood", (x, y, -0.1), (x, y, 0.43), 0.03, DARK_WOOD, 6)
    rng = random.Random(4)
    for i in range(7):
        x, y, z = 1.08 + (i % 3) * 0.26, -0.15 + (i // 3) * 0.22, 0.47 + (0.03 if i > 5 else 0)
        p.lathe("clay", [(0.0, 0.0), (0.14, 0.0), (0.15, 0.02), (0.11, 0.035), (0.0, 0.028)], (x, y, z), mix(srgb("#d9a860"), srgb("#a8692f"), rng.random() * 0.6), segments=12, wobble=0.03)
    for i in range(6):
        p.rod("bark", (-0.85 - 0.05 * (i % 3), -0.35 + i * 0.07, 0.04 + 0.05 * (i % 2)), (-1.25, 0.3 + i * 0.03, 0.05 + 0.05 * (i % 2)), 0.025, BARK, 5)
    p.done(reach=0.8)


def wash_line():
    """Dyed and washed cloths drying on a cord."""
    p = Build("washLine", wonky=0)
    for x in (-1.6, 1.6):
        p.rod("wood", (x, 0, -0.3), (x * 1.02, 0, 2.0), 0.045, WOOD, 7, end=0.035)
        p.rod("wood", (x * 1.02, -0.12, 1.98), (x * 1.02, 0.12, 1.94), 0.025, WOOD, 5)

    def sag(x):
        return 1.95 - 0.16 * (1 - (x / 1.6) ** 2)

    for i in range(12):
        a, b = -1.62 + i * 0.27, -1.62 + (i + 1) * 0.27
        p.rod("rope", (a, 0, sag(a)), (b, 0, sag(b)), 0.012, ROPE, 4)
    for x, w, drop, c in ((-1.12, 0.66, 1.15, INDIGO), (-0.4, 0.55, 0.85, CREAM), (0.3, 0.6, 1.25, MADDER), (1.05, 0.62, 0.95, SAFFRON)):
        rows = []
        for k in range(8):
            v = k / 7
            front = k < 5
            fall = drop * (1 - k / 5) if front else drop * 0.6 * (k - 5) / 2
            y = -0.03 - 0.02 * (1 - k / 5) if front else 0.03
            rows.append([(x - w / 2 + w * i / 8, y + 0.035 * math.sin(i * 1.5 + x * 4) * min(1, fall * 1.6), sag(x) + (0.015 if k == 5 else 0) - fall - 0.02 * math.sin(i * 0.9)) for i in range(9)])
        p.sheet("cloth", rows, c)
        p.sheet("cloth", [[(q[0], q[1] - 0.004, q[2] + dz) for q in rows[0]] for dz in (0.06, 0.1)], shade(c, 0.6))
    p.done(reach=0.7)


def loom():
    """Upright loom with a carpet half made."""
    p = Build("loom", wonky=0)
    for x in (-0.95, 0.95):
        p.rod("wood", (x, 0, -0.1), (x, 0.06, 1.95), 0.06, WOOD, 8)
        p.rod("wood", (x, -0.45, 0.0), (x, 0.45, 0.02), 0.05, DARK_WOOD, 7)
    for z, r in ((0.28, 0.06), (1.85, 0.055)):
        p.rod("wood", (-1.05, 0.0, z), (1.05, 0.0, z), r, DARK_WOOD, 8)
    for i in range(42):
        x = -0.8 + i * 1.6 / 41
        p.box("rope", (x - 0.004, -0.004, 1.0), (x + 0.004, 0.004, 1.84), CREAM, bevel=0)
    bands = (MADDER, MADDER, INDIGO, MADDER, SAFFRON, MADDER, MADDER, INDIGO, CREAM, MADDER, MADDER, INDIGO)
    for k, c in enumerate(bands):
        z = 0.33 + k * 0.06
        p.box("cloth", (-0.82, -0.014, z), (0.82, 0.014, z + 0.061), c, bevel=0)
    for i in range(6):
        for s, c in ((0.1, SAFFRON), (0.055, INDIGO)):
            cx = -0.65 + i * 0.26
            p.prism("cloth", [(cx - s, 0.72), (cx, 0.72 - s), (cx + s, 0.72), (cx, 0.72 + s)], -0.018 - (0.004 if s < 0.1 else 0), 0.018, c)
    p.box("wood", (-0.7, -0.95, 0.3), (0.7, -0.65, 0.36), WOOD)
    for x in (-0.6, 0.6):
        p.box("wood", (x - 0.04, -0.92, -0.05), (x + 0.04, -0.68, 0.3), DARK_WOOD)
    for i, c in enumerate((MADDER, INDIGO, SAFFRON, CREAM, TEAL)):
        p.rock("cloth", (0.35 + (i % 3) * 0.2, -1.2 + (i // 3) * 0.17, 0.08), (0.1, 0.1, 0.09), c, i, detail=2, rough=0.05)
    p.done(reach=0.8)


def dovecote():
    """Pigeon tower: eggs, meat, messages, and manure for the melons."""
    p = Build("dovecote", wonky=0.02)
    p.lathe("plaster", [(0.98, -0.4), (0.95, 0.4), (0.82, 2.6), (0.88, 2.68), (0.88, 2.8), (0.72, 2.84), (0.62, 3.3), (0.35, 3.6), (0.0, 3.7)], (0, 0, 0), LIME, segments=24, wobble=0.008)
    for row in range(4):
        for i in range(10):
            a = (i + 0.5 * (row % 2)) / 10 * math.tau
            r = 0.9 - 0.06 * row
            z = 1.05 + row * 0.42
            c, s = math.cos(a), math.sin(a)
            keep = p.matrix
            p.matrix = keep @ Matrix.Translation((c * r, s * r, z)) @ Matrix.Rotation(a + math.pi / 2, 4, "Z")
            p.prism("dark", [(-0.075, 0)] + arch_points(0.15, 0.08, 0.17, 4) + [(0.075, 0)], -0.02, 0.1, HOLE)
            p.rod("wood", (0, 0.05, -0.04), (0, -0.17, -0.04), 0.013, WOOD, 5)
            p.matrix = keep
    for i in range(7):  # Doves at rest.
        a = i * 2.4
        r, z = (0.93, 2.82) if i < 4 else (1.02, 1.05 + (i - 4) * 0.42)
        c, s = math.cos(a), math.sin(a)
        white = shade(CREAM, 1.05)
        p.rock("clay", (c * r * 0.9, s * r * 0.9, z + 0.07), (0.1, 0.06, 0.06), white, 1, detail=2, rough=0.03)
        p.rock("clay", (c * r * 0.9 + 0.08, s * r * 0.9, z + 0.14), (0.035, 0.032, 0.035), white, 2, detail=1, rough=0.02)
    p.done(reach=0.9)


def trough():
    p = Build("trough", wonky=0.02)
    for lo, hi in (((-0.9, -0.35, -0.2), (0.9, -0.22, 0.5)), ((-0.9, 0.22, -0.2), (0.9, 0.35, 0.5)), ((-0.9, -0.25, -0.2), (-0.76, 0.25, 0.49)), ((0.76, -0.25, -0.2), (0.9, 0.25, 0.49))):
        p.box("stone", lo, hi, ROCK, bevel=0.035)
    p.box("pool", (-0.78, -0.24, 0.0), (0.78, 0.24, 0.38), TEAL, bevel=0)
    p.done(reach=0.6)


def quern():
    """Hand mill and sieve."""
    p = Build("quern", wonky=0)
    p.lathe("stone", [(0.36, -0.05), (0.36, 0.14), (0.33, 0.16), (0.0, 0.16)], (0, 0, 0), ROCK, segments=18)
    p.lathe("stone", [(0.29, 0.17), (0.29, 0.27), (0.25, 0.31), (0.07, 0.29), (0.06, 0.24), (0.0, 0.24)], (0, 0, 0), shade(ROCK, 1.1), segments=18)
    p.rod("wood", (0.2, 0, 0.28), (0.2, 0, 0.5), 0.022, WOOD, 7)
    p.lathe("reed", [(0.0, 0.02), (0.24, 0.02), (0.27, 0.1), (0.25, 0.1), (0.22, 0.035), (0.0, 0.035)], (0.62, 0.1, 0), REED, segments=18)
    p.lathe("cloth", [(0.2, 0.04), (0.12, 0.09), (0.0, 0.12)], (0.62, 0.1, 0), CREAM, segments=14)
    p.done(reach=0.5)


def mud_bench():
    p = Build("mudBench", wonky=0.012)
    p.box("plaster", (-0.6, -0.22, -0.3), (0.6, 0.22, 0.44), MUD, bevel=0.07)
    p.done(reach=0.6)


def baskets():
    """Dates, pomegranates and flour in woven baskets."""
    p = Build("baskets", wonky=0)
    rng = random.Random(2)
    for x, y, r, kind in ((-0.35, 0, 0.27, "date"), (0.28, 0.1, 0.24, "fruit"), (0.0, -0.4, 0.2, "flour")):
        p.lathe("reed", [(r * 0.7, 0.0), (r, 0.16), (r * 1.02, 0.28), (r * 0.94, 0.28), (r * 0.9, 0.17), (0, 0.16)], (x, y, 0), REED, segments=18)
        for z in (0.09, 0.2):
            p.lathe("reed", [(r * (0.83 if z < 0.1 else 1.0), z - 0.015), (r * (0.9 if z < 0.1 else 1.05), z), (r * (0.85 if z < 0.1 else 1.01), z + 0.015)], (x, y, 0), REED_DARK, segments=18)
        if kind == "flour":
            p.lathe("cloth", [(r * 0.9, 0.2), (r * 0.5, 0.3), (0, 0.33)], (x, y, 0), CREAM, segments=14)
            continue
        for i in range(24 if kind == "date" else 11):
            a, q = i * 2.4, r * 0.78 * math.sqrt((i + 0.5) / (24 if kind == "date" else 11))
            s = 0.045 if kind == "date" else 0.075
            c = srgb("#5b2c16") if kind == "date" else mix(srgb("#b23a26"), srgb("#cf7a3a"), rng.random())
            p.rock("clay", (x + math.cos(a) * q, y + math.sin(a) * q, 0.25 + 0.08 * (1 - q / r)), (s * (1.4 if kind == "date" else 1), s, s), c, i, detail=1, rough=0.05)
    p.done(reach=0.4)


def dye_vats():
    p = Build("dyeVats", wonky=0.012)
    for x, c in ((-1.05, INDIGO), (0.0, MADDER), (1.05, SAFFRON)):
        p.lathe("stone", [(0.52, -0.2), (0.54, 0.3), (0.5, 0.56), (0.4, 0.57), (0.39, 0.42), (0.0, 0.42)], (x, 0, 0), LIME, segments=22, wobble=0.012)
        p.lathe("pool", [(0.39, 0.46), (0.0, 0.46)], (x, 0, 0), c, segments=20)
        p.lathe("cloth", [(0.385, 0.463), (0.0, 0.464)], (x, 0, 0), shade(c, 0.55), segments=20)
        p.lathe("stone", [(0.505, 0.5), (0.515, 0.36), (0.52, 0.34)], (x + 0.0, 0, 0), c, segments=22)
        p.rod("wood", (x + 0.1, 0.1, 0.3), (x + 0.42, 0.3, 1.15), 0.02, WOOD, 6)
    for x in (-1.3, 1.3):
        p.rod("wood", (x, 0.85, -0.3), (x, 0.85, 1.7), 0.045, WOOD, 7)
    p.rod("wood", (-1.45, 0.85, 1.66), (1.45, 0.85, 1.66), 0.035, DARK_WOOD, 7)
    for i, c in enumerate((INDIGO, MADDER, SAFFRON, TEAL, MADDER, INDIGO)):
        x = -1.08 + i * 0.43
        for s in (-1, 1):
            p.sheet("cloth", [[(x - 0.17 + 0.085 * j, 0.85 + s * (0.04 + 0.012 * math.sin(j * 2 + i)), 1.69 - v * (1.15 + 0.12 * (i % 3))) for j in range(5)] for v in (0, 0.25, 0.5, 0.75, 1)], c)
    p.done(reach=0.8)


def canopy():
    """Reed shade over a rug: where the afternoon is spent."""
    p = Build("canopy", wonky=0)
    for x in (-1.7, 1.7):
        for y in (-1.3, 1.3):
            p.rod("wood", (x, y, -0.3), (x * 0.98, y * 0.98, 2.4), 0.055, WOOD, 8, end=0.045)
    for y in (-1.3, 1.3):
        p.rod("wood", (-1.95, y, 2.42), (1.95, y, 2.42), 0.045, DARK_WOOD, 7)
    for i in range(9):
        p.rod("wood", (-1.8 + i * 0.45, -1.6, 2.49), (-1.8 + i * 0.45, 1.6, 2.49), 0.028, WOOD, 6)
    p.sheet("reed", [[(-2.0 + i * 0.5, -1.65 + j * 0.55, 2.54 + 0.03 * math.sin(i * 1.9 + j * 1.3)) for i in range(9)] for j in range(7)], REED, thick=0.05)
    p.box("cloth", (-1.3, -0.95, 0.0), (1.3, 0.95, 0.035), MADDER, bevel=0.008)
    for k, c in ((0.1, SAFFRON), (0.22, INDIGO)):
        for lo, hi in (((-1.3 + k, -0.95 + k), (1.3 - k, -0.89 + k)), ((-1.3 + k, 0.89 - k), (1.3 - k, 0.95 - k)), ((-1.3 + k, -0.89 + k), (-1.24 + k, 0.89 - k)), ((1.24 - k, -0.89 + k), (1.3 - k, 0.89 - k))):
            p.box("cloth", (*lo, 0.03), (*hi, 0.042), c, bevel=0)
    for i in range(3):
        x = -0.7 + i * 0.7
        p.prism("cloth", [(x - 0.17, 0), (x, -0.0), (x + 0.17, 0), (x, 0.0)] if False else [(x - 0.15, 0.036), (x + 0.15, 0.036), (x + 0.15, 0.046), (x - 0.15, 0.046)], -0.15, 0.15, (SAFFRON, CREAM, SAFFRON)[i])
    for x, c in ((-1.0, INDIGO), (-0.35, SAFFRON), (0.35, TEAL), (1.0, MADDER)):
        p.box("cloth", (x - 0.27, 0.62, 0.04), (x + 0.27, 0.9, 0.3), c, bevel=0.09)
    p.lathe("metal", [(0.0, 0.16), (0.3, 0.16), (0.33, 0.19), (0.3, 0.18), (0.0, 0.17)], (0, 0, 0), srgb("#a8743a"), segments=24)
    p.lathe("wood", [(0.16, 0.035), (0.1, 0.1), (0.2, 0.16)], (0, 0, 0), DARK_WOOD, segments=12)
    small_jar(p, 0.08, 0.06, 0.18, 0.07, srgb("#a8743a"))
    for i in range(3):
        a = i * 2.1 + 2.5
        p.lathe("clay", [(0.0, 0.0), (0.025, 0.0), (0.045, 0.045), (0.036, 0.045), (0.0, 0.015)], (math.cos(a) * 0.19, math.sin(a) * 0.19, 0.18), TEAL, segments=10)
    p.done(reach=0.9)


def garden_bed():
    """Raised kitchen bed: onions, greens and something climbing."""
    p = Build("gardenBed", wonky=0.012)
    soil = srgb("#5f4630")
    for lo, hi in (((-1.5, -0.6, -0.2), (1.5, -0.46, 0.16)), ((-1.5, 0.46, -0.2), (1.5, 0.6, 0.16)), ((-1.5, -0.5, -0.2), (-1.36, 0.5, 0.155)), ((1.36, -0.5, -0.2), (1.5, 0.5, 0.155))):
        p.box("plaster", lo, hi, MUD_DARK, bevel=0.04)
    p.sheet("plaster", [[(-1.4 + i * 0.35, -0.5 + j * 0.2, 0.1 + 0.02 * math.sin(i * 2.1 + j)) for i in range(9)] for j in range(6)], soil)
    rng = random.Random(6)
    for row, (y, kind) in enumerate(((-0.3, "onion"), (0.0, "green"), (0.3, "onion"))):
        for i in range(13 if kind == "onion" else 8):
            x = -1.25 + i * (2.5 / (12 if kind == "onion" else 7))
            n, s = (5, 0.3) if kind == "onion" else (9, 0.2)
            for k in range(n):
                a = k * 2.4 + i
                out = Vector((math.cos(a), math.sin(a), 0))
                side = Vector((-out.y, out.x, 0)) * (0.011 if kind == "onion" else 0.055)
                rise = rng.uniform(0.7, 1.0) * s
                foot = Vector((x, y, 0.1))
                lean = 0.25 if kind == "onion" else 0.75
                mid = foot + Vector((0, 0, rise * 0.6)) + out * rise * lean * 0.5
                tip = foot + Vector((0, 0, rise if kind == "onion" else rise * 0.8)) + out * rise * lean
                c = mix(srgb("#4f6a2c"), srgb("#9db35a"), rng.random())
                for quad in ((foot - side * 0.5, foot + side * 0.5, mid + side, mid - side), (mid - side, mid + side, tip + side * 0.2, tip - side * 0.2)):
                    bm = bmesh.new()
                    bm.faces.new([bm.verts.new(v) for v in quad])
                    p.absorb("leaf", bm, c)
    p.done(reach=0.4, occlusion=0.6)


def pot_rack():
    """Pots fresh from the wheel, drying on planks."""
    p = Build("potRack", wonky=0)
    for x in (-0.95, 0.95):
        for y in (-0.25, 0.25):
            p.rod("wood", (x, y, -0.15), (x, y, 1.35), 0.035, WOOD, 6)
    rng = random.Random(8)
    for z in (0.3, 0.8, 1.28):
        p.box("wood", (-1.1, -0.32, z), (1.1, 0.32, z + 0.04), WOOD)
        for i in range(7):
            small_jar(p, -0.88 + i * 0.29, rng.uniform(-0.12, 0.12), z + 0.04, rng.uniform(0.085, 0.13), mix(TERRACOTTA, srgb("#d9b48a"), rng.random()))
    p.done(reach=0.5)


def water_stand():
    """Big porous jars that keep water cool, in a timber stand."""
    p = Build("waterStand", wonky=0)
    for x in (-0.85, 0, 0.85):
        for y in (-0.28, 0.28):
            p.rod("wood", (x, y, -0.1), (x, y, 0.62), 0.04, DARK_WOOD, 6)
    for y in (-0.28, 0.28):
        p.rod("wood", (-0.95, y, 0.55), (0.95, y, 0.55), 0.04, WOOD, 6)
    for x in (-0.43, 0.43):
        p.lathe("clay", [(0.0, 0.12), (0.08, 0.14), (0.26, 0.5), (0.31, 0.8), (0.26, 1.02), (0.17, 1.1), (0.2, 1.17), (0.14, 1.17), (0.12, 1.08), (0.0, 1.05)], (x, 0, 0), srgb("#cda77c"), segments=18)
        p.lathe("wood", [(0.19, 1.18), (0.19, 1.21), (0.0, 1.22)], (x, 0, 0), WOOD, segments=14)
    p.lathe("clay", [(0.0, 1.22), (0.05, 1.22), (0.075, 1.29), (0.06, 1.29), (0.0, 1.24)], (0.43, 0, 0), TEAL, segments=10)
    p.done(reach=0.5)


def potted():
    p = Build("pottedPlant", wonky=0)
    rng = random.Random(3)
    p.lathe("clay", [(0.0, 0.0), (0.15, 0.0), (0.22, 0.3), (0.25, 0.32), (0.24, 0.37), (0.2, 0.36), (0.19, 0.3), (0.0, 0.29)], (0, 0, 0), TERRACOTTA, segments=16)
    for i in range(110):
        d = Vector((rng.gauss(0, 1), rng.gauss(0, 1), abs(rng.gauss(0, 1)))).normalized() * rng.uniform(0.1, 0.27)
        leaf(p, Vector((0, 0, 0.42)) + d, rng, 0.085, mix(srgb("#3f5b2a"), srgb("#86a04c"), rng.random()))
    p.done(reach=0.4, occlusion=0.5)


# ---- market ------------------------------------------------------------------------------


def stand(p, colors):
    """A trader's table under a striped awning."""
    for x in (-1.4, 1.4):
        p.rod("wood", (x, -0.75, -0.3), (x, -0.75, 2.15), 0.045, WOOD, 7)
        p.rod("wood", (x, 0.75, -0.3), (x, 0.75, 2.5), 0.045, WOOD, 7)
    stripes = 12
    for i in range(stripes):
        x0, x1 = -1.55 + i * 3.1 / stripes, -1.55 + (i + 1) * 3.1 / stripes
        rows = []
        for j in range(7):
            v = j / 6
            rows.append([(x, 0.85 - 1.85 * v, 2.53 - 0.42 * v - 0.09 * math.sin(v * math.pi) - 0.02 * math.cos(x * 4)) for x in (x0, x1)])
        rows.append([(x0, -1.02, 1.98), (x1, -1.02, 1.98)])
        p.sheet("cloth", rows, colors[i % 2])
        p.sheet("cloth", [[(x0, -1.02, 1.98), (x1, -1.02, 1.98)], [((x0 + x1) / 2 - 0.02, -1.025, 1.86), ((x0 + x1) / 2 + 0.02, -1.025, 1.86)]], colors[i % 2])
    p.box("wood", (-1.3, -0.5, 0.78), (1.3, 0.4, 0.84), WOOD)
    for x in (-1.2, 1.2):
        for y in (-0.42, 0.32):
            p.box("wood", (x - 0.04, y - 0.04, -0.2), (x + 0.04, y + 0.04, 0.78), DARK_WOOD)
    p.sheet("cloth", [[(-1.32 + 0.22 * i, -0.515 - 0.012 * math.sin(i * 1.7), z) for i in range(13)] for z in (0.85, 0.6, 0.35, 0.12)], colors[0])


def stalls():
    p = Build("spiceStall", wonky=0)
    stand(p, (srgb("#a8452e"), CREAM))
    spices = ("#c8741f", "#8d2f1c", "#d9a520", "#6b4423", "#b8a04a", "#3f2a1c", "#a84a2a", "#7d7a35")
    for i, c in enumerate(spices):
        x, y = -1.05 + (i % 4) * 0.7, -0.25 + (i // 4) * 0.42
        p.lathe("wood", [(0.15, 0.84), (0.24, 0.94), (0.22, 0.94), (0.15, 0.87), (0, 0.87)], (x, y, 0), DARK_WOOD, segments=16)
        p.lathe("cloth", [(0.215, 0.92), (0.12, 1.06), (0.04, 1.15), (0.0, 1.17)], (x, y, 0), srgb(c), segments=16)
    for i in range(5):
        p.rock("cloth", (-1.0 + i * 0.5, 0.15, 0.16), (0.2, 0.18, 0.24), shade(srgb("#c9ad7c"), 0.9 + 0.05 * (i % 3)), i, detail=2, rough=0.12)
    p.done(reach=0.8)

    p = Build("fruitStall", wonky=0)
    stand(p, (OLIVE, CREAM))
    rng = random.Random(7)
    for i in range(9):
        p.rock("clay", (-1.05 + (i % 5) * 0.25 + (0.12 if i > 4 else 0), -0.2 + (i // 5) * 0.02, 0.97 + (i // 5) * 0.19), (0.135, 0.125, 0.125), mix(srgb("#b7b04a"), srgb("#7f8f3a"), rng.random()), i, detail=2, rough=0.03)
    for i in range(34):
        x, y = 0.35 + (i % 7) * 0.125 + 0.06 * ((i // 7) % 2), -0.32 + ((i // 7) % 4) * 0.12
        p.rock("clay", (x, y, 0.89 + 0.07 * (i // 28)), (0.058, 0.058, 0.056), mix(srgb("#b0301f"), srgb("#d98a35"), rng.random()), i, detail=1, rough=0.04)
    for i in range(16):
        p.rock("clay", (-1.0 + (i % 8) * 0.11, 0.16 + (i // 8) * 0.12, 0.89), (0.05, 0.05, 0.055), mix(srgb("#4b2a4d"), srgb("#6f8a3a"), rng.random()), i, detail=1, rough=0.04)
    for s in (-0.7, 0.75):
        p.lathe("reed", [(0.2, 0.0), (0.28, 0.2), (0.28, 0.32), (0.25, 0.32), (0.22, 0.1), (0, 0.1)], (s, -0.72, 0), REED, segments=16)
        for i in range(12):
            a, q = i * 2.4, 0.2 * math.sqrt((i + 0.5) / 12)
            p.rock("clay", (s + math.cos(a) * q, -0.72 + math.sin(a) * q, 0.31), (0.06, 0.06, 0.06), srgb("#d9a03a") if s > 0 else srgb("#8f9a3a"), i, detail=1, rough=0.04)
    p.done(reach=0.8)

    p = Build("clothStall", wonky=0)
    stand(p, (INDIGO, SAFFRON))
    for i in range(8):
        c = DYES[i % 5]
        x = -1.05 + i * 0.3
        p.rod("cloth", (x, -0.4, 0.93 + 0.0), (x, 0.32, 0.93), 0.085, c, 12)
        if i < 7:
            p.rod("cloth", (x + 0.15, -0.36, 1.08), (x + 0.15, 0.3, 1.08), 0.08, DYES[(i + 2) % 5], 12)
    for i in range(5):
        x = -1.1 + i * 0.55
        p.sheet("cloth", [[(x - 0.2 + 0.08 * j, 0.8 + 0.03 * math.sin(j * 1.9 + i), z) for j in range(6)] for z in (2.4, 1.9, 1.4, 0.95)], DYES[(i + 1) % 5])
    p.done(reach=0.8)

    p = Build("copperStall", wonky=0)
    stand(p, (TEAL, CREAM))
    copper, brass = srgb("#a85f33"), srgb("#b98d3e")
    for i in range(6):
        x, y, c = -1.0 + i * 0.4, -0.2 + 0.25 * (i % 2), (copper, brass)[i % 2]
        if i % 3 == 0:
            small_jar(p, x, y, 0.84, 0.13, c)
            continue
        p.lathe("metal", [(0.0, 0.84), (0.1, 0.84), (0.17, 0.95), (0.18, 1.02), (0.165, 1.02), (0.09, 0.87), (0.0, 0.87)], (x, y, 0), c, segments=18)
    for i in range(5):
        x = -1.05 + i * 0.52
        p.rod("rope", (x, -0.72, 2.12), (x, -0.72, 1.75), 0.008, ROPE, 4)
        p.at(x, -0.72, 1.6, 0.4 * (i % 3), math.pi / 2)
        p.lathe("metal", [(0.0, 0.05), (0.1, 0.04), (0.17, 0.0), (0.175, 0.008), (0.1, 0.055), (0.0, 0.065)], (0, 0, 0), (brass, copper)[i % 2], segments=20)
        p.at()
    p.done(reach=0.8)


VILLAGE = (
    walls, row_house, row_tall, row_dome, tannur, wash_line, loom, dovecote, trough, quern, mud_bench, baskets, dye_vats,
    canopy, garden_bed, pot_rack, water_stand, potted, stalls,
)
