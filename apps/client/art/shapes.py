"""Building blocks shared by world.py and village.py: walls, rooms, doors and the like."""

import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from piece import *  # noqa: E402, F403
import piece as shared  # noqa: E402

MUD = srgb("#cfa877")
MUD_DARK = srgb("#b98f60")
LIME = srgb("#e6d6b8")
REED = srgb("#c2a35e")
REED_DARK = srgb("#957640")
GOAT = srgb("#3a2d25")
GOAT_STRIPE = srgb("#8d7558")
ROCK = srgb("#a08a70")
HOLE = srgb("#120c08")
ROPE = srgb("#a98d5e")


class Build(Piece):
    """A Piece whose parts can be turned, sized for AO that reaches across a building."""

    matrix = Matrix()

    def absorb(self, surface, source, color, smooth=False):
        # Long faces need points along them for shading baked into corners to look right.
        for _ in range(3):
            long = [e for e in source.edges if e.calc_length() > self.fine]
            if not long:
                break
            bmesh.ops.subdivide_edges(source, edges=long, cuts=1, use_grid_fill=True)
        for v in source.verts:
            # Hand-built things are never quite straight.
            v.co += noise.noise_vector(v.co * 0.45 + self.shift) * self.wonky
            v.co = self.matrix @ v.co
        super().absorb(surface, source, color, smooth)

    def __init__(self, name, fine=1.6, wonky=0.04):
        super().__init__(name)
        self.fine, self.wonky = fine, wonky
        self.shift = Vector((len(name) * 3.7, ord(name[0]) * 0.31, 0))

    def at(self, x=0.0, y=0.0, z=0.0, turn=0.0, tilt=0.0):
        self.matrix = Matrix.Translation((x, y, z)) @ Matrix.Rotation(turn, 4, "Z") @ Matrix.Rotation(tilt, 4, "X")
        return self

    def rod(self, surface, a, b, r, color, sides=7, end=None):
        a, b = Vector(a), Vector(b)
        bm = bmesh.new()
        q = (b - a).to_track_quat("Z", "Y").to_matrix().to_4x4()
        rings = []
        for p, rr in ((a, r), (b, r if end is None else end)):
            m = Matrix.Translation(p) @ q
            rings.append([bm.verts.new(m @ Vector((math.cos(i / sides * math.tau) * rr, math.sin(i / sides * math.tau) * rr, 0))) for i in range(sides)])
        for i in range(sides):
            k = (i + 1) % sides
            bm.faces.new((rings[0][i], rings[0][k], rings[1][k], rings[1][i]))
        bm.faces.new(rings[1])
        bm.faces.new(list(reversed(rings[0])))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        self.absorb(surface, bm, color, smooth=sides > 5)

    def sheet(self, surface, rows, color, smooth=True, thick=0.0):
        """A surface through a grid of points."""
        bm = bmesh.new()
        vs = [[bm.verts.new(p) for p in row] for row in rows]
        for a, b in zip(vs, vs[1:]):
            for i in range(len(a) - 1):
                bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
        if thick:
            bmesh.ops.solidify(bm, geom=list(bm.faces), thickness=thick)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        self.absorb(surface, bm, color, smooth)

    def rock(self, surface, centre, size, color, seed, detail=2, rough=0.3):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=detail, radius=1)
        s = Vector((seed * 9.1, seed * 3.3, seed))
        for v in bm.verts:
            n = v.co.normalized()
            # Flattened in places, as if split along planes.
            k = 1 + noise.noise(n * 1.3 + s) * rough * 1.6 + noise.noise(n * 3.1 + s) * rough * 0.6
            for j in range(4):
                cut = noise.noise_vector(s + Vector((j * 5.3, 0, 0))).normalized()
                k = min(k, 0.82 / max(0.2, n.dot(cut)))
            v.co = Vector((n.x * k * size[0], n.y * k * size[1], n.z * k * size[2])) + Vector(centre)
        self.absorb(surface, bm, color, smooth=detail > 1)

    def done(self, reach=1.4, occlusion=0.75, rays=28, ground=True):
        self.finish(occlusion=occlusion, reach=reach, rays=rays, ground=ground)


def wall(p, surface, color, x0, x1, thick, height, holes=(), top=None):
    """A wall along X, its front at y=-thick/2, with openings (centre, width, sill, head, arched)."""
    t = thick / 2
    cuts = sorted({x0, x1, *(c - w / 2 for c, w, *_ in holes), *(c + w / 2 for c, w, *_ in holes)})
    for a, b in zip(cuts, cuts[1:]):
        hole = next((h for h in holes if h[0] - h[1] / 2 <= (a + b) / 2 <= h[0] + h[1] / 2), None)
        if not hole:
            p.box(surface, (a, -t, 0), (b, t, height), color, bevel=0)
            continue
        c, w, sill, head, arched = hole
        if sill > 0:
            p.box(surface, (a, -t, 0), (b, t, sill), color, bevel=0)
        if not arched:
            p.box(surface, (a, -t, head), (b, t, height), color, bevel=0)
            continue
        pts = [(c + x, z) for x, z in arch_points(w, head - w * 0.62, head, 8)]
        for (xa, za), (xb, zb) in zip(pts, pts[1:]):
            bm = bmesh.new()
            f = [bm.verts.new(v) for v in ((xa, -t, za), (xb, -t, zb), (xb, -t, height), (xa, -t, height))]
            k = [bm.verts.new(v) for v in ((xa, t, za), (xb, t, zb), (xb, t, height), (xa, t, height))]
            bm.faces.new(f)
            bm.faces.new(list(reversed(k)))
            bm.faces.new((f[1], f[0], k[0], k[1]))
            bm.faces.new((f[3], f[2], k[2], k[3]))
            p.absorb(surface, bm, color)


def room(p, x0, y0, x1, y1, z0, height, color=MUD, parapet=0.45, surface="plaster"):
    """A mud-brick room: walls lean in a little, edges worn round, roof sunk behind a parapet."""
    bm = bmesh.new()
    lean = 0.10
    top = z0 + height
    foot = z0 - (0.6 if z0 == 0 else 0.05)
    rings = []
    for inset, z in ((0, foot), (0.02, z0 + 0.3), (lean, top + parapet), (lean + 0.3, top + parapet), (lean + 0.34, top)):
        rings.append([bm.verts.new((x, y, z)) for x, y in ((x0 + inset, y0 + inset), (x1 - inset, y0 + inset), (x1 - inset, y1 - inset), (x0 + inset, y1 - inset))])
    for a, b in zip(rings, rings[1:]):
        for i in range(4):
            k = (i + 1) % 4
            bm.faces.new((a[i], a[k], b[k], b[i]))
    bm.faces.new(rings[-1])
    edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > 0.5 and min(v.co.z for v in e.verts) > top - 0.01 or abs(e.verts[0].co.z - e.verts[1].co.z) > 1]
    bmesh.ops.bevel(bm, geom=edges, offset=0.11, segments=2, affect="EDGES", profile=0.5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    p.absorb(surface, bm, color)


def beams(p, x0, x1, y, z, n):
    """Palm-trunk roof beams poking through the wall."""
    for i in range(n):
        x = x0 + (i + 0.5) * (x1 - x0) / n
        p.rod("wood", (x, y + 0.2, z), (x, y - 0.32 - 0.05 * (i % 3), z - 0.02), 0.065, WOOD, 7)


def doorway(p, x, y, z=0.0, w=1.0, h=2.0, facing=0.0):
    """Planked door in a heavy frame, standing proud of the wall so nothing is coplanar."""
    keep = p.matrix
    p.matrix = keep @ Matrix.Translation((x, y, z)) @ Matrix.Rotation(facing, 4, "Z")
    for s in (-1, 1):
        p.box("wood", (s * (w / 2 + 0.07) - 0.07, -0.10, 0), (s * (w / 2 + 0.07) + 0.07, 0.25, h), DARK_WOOD)
    p.box("wood", (-w / 2 - 0.24, -0.13, h), (w / 2 + 0.24, 0.25, h + 0.16), DARK_WOOD)
    p.box("stone", (-w / 2 - 0.2, -0.45, -0.1), (w / 2 + 0.2, 0.2, 0.09), MUD_DARK, bevel=0.03)
    n = 5
    for i in range(n):
        a = -w / 2 + i * w / n
        p.box("wood", (a + 0.006, -0.03, 0.1), (a + w / n - 0.006, 0.2, h - 0.01), WOOD, bevel=0.008)
    for zz in (0.45, h - 0.4):
        p.box("wood", (-w / 2 + 0.03, -0.065, zz), (w / 2 - 0.03, 0.0, zz + 0.12), DARK_WOOD)
    p.matrix = keep


def slit(p, x, y, z, w=0.5, h=0.6, facing=0.0):
    """Small high window: dark opening, timber lintel, wooden bars."""
    keep = p.matrix
    p.matrix = keep @ Matrix.Translation((x, y, z)) @ Matrix.Rotation(facing, 4, "Z")
    p.box("glow", (-w / 2, -0.025, 0), (w / 2, 0.15, h), HOLE, bevel=0)
    p.box("wood", (-w / 2 - 0.12, -0.07, h), (w / 2 + 0.12, 0.15, h + 0.1), WOOD)
    p.box("plaster", (-w / 2 - 0.08, -0.08, -0.08), (w / 2 + 0.08, 0.15, 0), LIME)
    for i in range(3):
        a = -w / 2 + (i + 1) * w / 4
        p.box("wood", (a - 0.02, -0.05, 0), (a + 0.02, 0.1, h), WOOD, bevel=0)
    p.matrix = keep


def merlons(p, x0, x1, y, z, surface="brick", color=SAND, gap=0.9):
    n = max(1, int((x1 - x0) / gap))
    for i in range(n):
        x = x0 + (i + 0.5) * (x1 - x0) / n
        steps = [(0.3, -0.1), (0.3, 0.25), (0.2, 0.25), (0.2, 0.45), (0.1, 0.45), (0.1, 0.62)]
        p.prism(surface, [(x + a, z + b) for a, b in steps] + [(x - a, z + b) for a, b in reversed(steps)], y - 0.13, y + 0.13, color, bevel=0.015)


def stairs(p, x, y0, y1, height, w=0.9):
    n = round(height / 0.26)
    for i in range(n):
        a = y0 + (y1 - y0) * i / n
        p.box("plaster", (x, min(a, y1), -0.5), (x + w, max(a, y1), height * (i + 1) / n), MUD, bevel=0.03)
