"""Shared by kit.py and world.py: collects geometry per surface, bakes occlusion, exports."""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree

OUT = sys.argv[sys.argv.index("--") + 1]
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
scene = bpy.context.scene


def srgb(h):
    c = [int(h[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


SAND = srgb("#e2c293")
PALE = srgb("#ecd9b4")
OCHRE = srgb("#cf9a5c")
WOOD = srgb("#7a4f2f")
DARK_WOOD = srgb("#5c3a22")
TEAL = srgb("#2f7f80")
STONE = srgb("#d8c4a2")
LEAF = srgb("#6d8a34")
BARK = srgb("#94704a")
CLAY = srgb("#b56a40")


class Piece:
    """Collects geometry per surface, then bakes occlusion and exports one mesh for each."""

    def __init__(self, name):
        self.name = name
        self.surfaces = {}

    def bm(self, surface):
        if surface not in self.surfaces:
            bm = bmesh.new()
            bm.loops.layers.float_color.new("Color")
            self.surfaces[surface] = bm
        return self.surfaces[surface]

    def absorb(self, surface, source, color, smooth=False):
        """Move a temporary bmesh into this piece, tinted."""
        target = self.bm(surface)
        layer = target.loops.layers.float_color["Color"]
        source.normal_update()
        remap = {v: target.verts.new(v.co) for v in source.verts}
        for f in source.faces:
            try:
                n = target.faces.new([remap[v] for v in f.verts])
            except ValueError:
                continue
            n.smooth = smooth
            for loop in n.loops:
                loop[layer] = (*color, 1)
        source.free()

    def box(self, surface, lo, hi, color, bevel=0.012, jitter=0.0):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        size = [h - l for l, h in zip(lo, hi)]
        for v in bm.verts:
            v.co = Vector([l + (c + 0.5) * s for l, c, s in zip(lo, v.co, size)])
        if bevel:
            w = min(bevel, min(size) * 0.4)
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=w, segments=1, affect="EDGES", profile=0.5)
        if jitter:
            seed = Vector(lo) * 7.3
            for v in bm.verts:
                v.co += noise.noise_vector(v.co * 5 + seed) * jitter
        self.absorb(surface, bm, color)

    def prism(self, surface, outline, y0, y1, color, bevel=0.0, smooth=False, buried=0):
        """Extrude an (x, z) outline along Y. `buried` (+1/-1): that end is inside a wall, so drop it."""
        bm = bmesh.new()
        front = bm.faces.new([bm.verts.new((x, y0, z)) for x, z in outline])
        made = bmesh.ops.extrude_face_region(bm, geom=[front])["geom"]
        bmesh.ops.translate(bm, verts=[g for g in made if isinstance(g, bmesh.types.BMVert)], vec=(0, y1 - y0, 0))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if buried:
            bm.normal_update()
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.y * buried > 0.9], context="FACES_ONLY")
        if bevel:
            # Only edges you can see: not the corners running back into the wall.
            rim = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > 0.6
                   and (not buried or any(abs(f.normal.y) > 0.9 for f in e.link_faces))]
            bmesh.ops.bevel(bm, geom=rim, offset=bevel, segments=1, affect="EDGES", profile=0.5)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
        self.absorb(surface, bm, color, smooth)

    def lathe(self, surface, profile, centre, color, segments=20, wobble=0.0, smooth=True):
        bm = bmesh.new()
        rings = []
        for r, z in profile:
            rings.append([
                bm.verts.new((
                    centre[0] + math.cos(i / segments * math.tau) * r * (1 + wobble * math.sin(i * 2.4 + z * 9)),
                    centre[1] + math.sin(i / segments * math.tau) * r * (1 + wobble * math.sin(i * 1.7 + z * 7)),
                    centre[2] + z,
                )) for i in range(segments)
            ])
        for a, b in zip(rings, rings[1:]):
            for i in range(segments):
                k = (i + 1) % segments
                bm.faces.new((a[i], a[k], b[k], b[i]))
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        self.absorb(surface, bm, color, smooth)

    def finish(self, occlusion=0.75, reach=0.55, rays=40, ground=False):
        meshes = {}
        verts, polys = [], []
        for surface, bm in self.surfaces.items():
            base = len(verts)
            bm.verts.index_update()
            verts += [v.co.copy() for v in bm.verts]
            polys += [[base + v.index for v in f.verts] for f in bm.faces]
        if ground:  # Standing on the earth darkens the foot of a wall.
            base = len(verts)
            verts += [Vector(v) for v in ((-99, -99, 0), (99, -99, 0), (99, 99, 0), (-99, 99, 0))]
            polys.append([base, base + 1, base + 2, base + 3])
        tree = BVHTree.FromPolygons(verts, polys)
        golden = math.pi * (3 - math.sqrt(5))
        sphere = []
        for i in range(rays):
            z = 1 - 2 * (i + 0.5) / rays
            r = math.sqrt(1 - z * z)
            sphere.append(Vector((math.cos(i * golden) * r, math.sin(i * golden) * r, z)))
        for surface, bm in self.surfaces.items():
            layer = bm.loops.layers.float_color["Color"]
            bm.normal_update()
            cache = {}
            for f in bm.faces:
                for loop in f.loops:
                    n = loop.vert.normal if f.smooth else f.normal
                    key = (loop.vert.index, round(n.x, 1), round(n.y, 1), round(n.z, 1))
                    if key not in cache:
                        # Start slightly inside the face so corners sample fairly.
                        o = loop.vert.co.lerp(f.calc_center_median(), 0.04) + n * 0.004
                        blocked = total = 0.0
                        for d in sphere:
                            c = d.dot(n)
                            if c <= 0.05:
                                continue
                            total += c
                            hit = tree.ray_cast(o, d, reach)
                            if hit[0] is not None:
                                blocked += c * (1 - 0.5 * hit[3] / reach)
                        cache[key] = 1 - occlusion * blocked / max(total, 1e-6)
                    k = cache[key]
                    c = loop[layer]
                    loop[layer] = (c[0] * k, c[1] * k**1.12, c[2] * k**1.25, 1)  # Occlusion runs warm.
            me = bpy.data.meshes.new(f"{self.name}__{surface}")
            bm.to_mesh(me)
            bm.free()
            me.color_attributes.render_color_index = 0
            o = bpy.data.objects.new(me.name, me)
            scene.collection.objects.link(o)
            m = bpy.data.materials.get(surface) or bpy.data.materials.new(surface)
            me.materials.append(m)
            meshes[surface] = o
        print("KIT", self.name, {s: sum(len(p.vertices) - 2 for p in o.data.polygons) for s, o in meshes.items()})


def arch_points(opening, spring, apex, steps=14):
    """Pointed arch from the left springing point over to the right one."""
    half, rise = opening / 2, apex - spring
    radius = (half * half + rise * rise) / (2 * half)
    sweep = math.asin(min(1.0, rise / radius))
    left = [(-half + radius - radius * math.cos(i / steps * sweep), spring + radius * math.sin(i / steps * sweep)) for i in range(steps + 1)]
    return left + [(-x, z) for x, z in reversed(left[:-1])]


def offset_arch(opening, spring, apex, by, steps=14):
    return arch_points(opening + 2 * by, spring, apex + by * 1.25, steps)


def star(cx, cz, r, inner=0.72):
    return [(cx + math.sin(i * math.pi / 8) * r * (1 if i % 2 == 0 else inner), cz + math.cos(i * math.pi / 8) * r * (1 if i % 2 == 0 else inner)) for i in range(16)]



def export_all():
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=OUT, export_format="GLB", use_selection=True, export_animations=False, export_texcoords=False,
        export_vertex_color="NAME", export_vertex_color_name="Color", export_all_vertex_colors=False,
    )
    print("DONE", os.path.getsize(OUT))
