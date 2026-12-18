"""Builds public/models/props.glb from Poly Haven scans (CC0). See art/README.md.

Scans are far denser than a browser needs: cut the triangles, shrink the textures, and
put everything in one file, one mesh per prop, standing on the origin.
"""

import os
import sys

import bpy
from mathutils import Vector

SOURCE, OUT = sys.argv[sys.argv.index("--") + 1 :][:2]
# name: (triangle budget, texture size, scale)
PROPS = {
    "brass_pot_01": (2200, 512, 1.0),
    "brass_pot_02": (1800, 512, 1.0),
    "brass_vase_01": (2000, 512, 1.0),
    "brass_vase_03": (2400, 512, 1.0),
    "brass_goblets": (2400, 512, 1.0),
    "brass_diya_lantern": (3500, 512, 1.0),
    "planter_pot_clay": (1200, 512, 1.0),
    "food_pomegranate_01": (320, 256, 1.0),
    "food_apple_01": (220, 256, 1.0),
    "wicker_basket_01": (3500, 512, 1.0),
    "wicker_basket_02": (3500, 512, 1.0),
    "wooden_bowl_01": (900, 512, 1.0),
}
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)

for name, (budget, size, scale) in PROPS.items():
    before = set(bpy.data.objects)
    images = set(bpy.data.images)
    bpy.ops.import_scene.gltf(filepath=os.path.join(SOURCE, name, name + ".gltf"))
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    if len(meshes) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for e in [e for e in bpy.data.objects if e not in before and e != o]:
        bpy.data.objects.remove(e)
    count = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if count > budget:
        m = o.modifiers.new("lod", "DECIMATE")
        m.ratio = budget / count
        bpy.ops.object.modifier_apply(modifier=m.name)
    xs, ys, zs = zip(*[v.co for v in o.data.vertices])
    centre = Vector(((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, min(zs)))
    for v in o.data.vertices:
        v.co = (v.co - centre) * scale
    o.name = o.data.name = name
    for image in [i for i in bpy.data.images if i not in images and i.size[0] > size]:
        image.scale(size, size)
        image.pack()
    print("PROP", name, count, "->", sum(len(p.vertices) - 2 for p in o.data.polygons), "size", [round(d, 2) for d in o.dimensions], [m.name for m in o.data.materials])

os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_animations=False, export_image_format="WEBP", export_image_quality=82)
print("DONE", os.path.getsize(OUT))
