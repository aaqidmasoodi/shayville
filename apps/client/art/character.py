"""Builds public/models/townsperson.glb, or shay.glb with "shay" as the last argument. See art/README.md for how to run it.

Body: MakeHuman via MPFB (CC0). Animation: Quaternius Universal Animation Library (CC0).
Clothes are modelled here on top of the body, so they bend with it.
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector, noise
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from poses import CLIMB, CRAWL, CREEP, PADDLE_FRAMES, ROLL_ROUND, TURN, about, climb, crawl, crawl_round, creep, kneel, lie, paddle, step_round

from bl_ext.user_default.mpfb.services.humanservice import HumanService
from bl_ext.user_default.mpfb.services.locationservice import LocationService

args = sys.argv[sys.argv.index("--") + 1 :]
SHAY = args[-1] == "shay"  # The heroine: an original character, not a portrait of anyone.
if SHAY:
    args.pop()
ANIMATIONS, OUT, PREVIEW = args[0], args[1], (args[2] if len(args) > 2 else None)
CLIPS = {"Idle_Loop": "idle", "Walk_Loop": "walk", "Jog_Fwd_Loop": "run"}
MORE_CLIPS = {}
if SHAY:
    MORE_ANIMATIONS = args[3]
    CLIPS |= {
        "Crouch_Idle_Loop": "crouch", "Jump_Loop": "air", "Jump_Land": "land",
        "Sitting_Idle_Loop": "seat", "Push_Loop": "push", "Swim_Idle_Loop": "tread", "Swim_Fwd_Loop": "swim",
    }
    MORE_CLIPS = {"Walk_Carry_Loop": "carry"}
DATA = LocationService.get_user_data()

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
scene = bpy.context.scene
scene.render.fps = 30


# --- Body -------------------------------------------------------------------
macro = {
    "gender": 1.0, "age": 0.56, "muscle": 0.62, "weight": 0.5, "proportions": 0.8,
    "height": 0.52, "cupsize": 0.5, "firmness": 0.5,
    "race": {"asian": 0.12, "caucasian": 0.68, "african": 0.2},
}
if SHAY:
    macro = {
        "gender": 0.0, "age": 0.5, "muscle": 0.5, "weight": 0.53, "proportions": 0.85,
        "height": 0.5, "cupsize": 0.5, "firmness": 0.6,
        "race": {"asian": 0.22, "caucasian": 0.6, "african": 0.18},
    }
body = HumanService.create_human(macro_detail_dict=macro)
if SHAY:
    from bl_ext.user_default.mpfb.services.targetservice import TargetService

    FACE = {
        "mouth/mouth-lowerlip-volume-incr": 0.45, "mouth/mouth-upperlip-volume-incr": 0.45, "mouth/mouth-angles-up": 0.2,
        "eyes/{}-eye-scale-incr": 0.35, "eyes/{}-eye-corner2-up": 0.25, "cheek/{}-cheek-bones-incr": 0.3,
        "chin/chin-width-decr": 0.35, "hip/hip-scale-horiz-incr": 0.3, "nose/nose-scale-horiz-decr": 0.3, "nose/nose-point-up": 0.2,
    }
    for target, amount in FACE.items():
        for side in ("l", "r") if "{}" in target else ("",):
            path = os.path.join(LocationService.get_mpfb_data("targets"), target.format(side) + ".target.gz")
            TargetService.load_target(body, path, weight=amount, name=os.path.basename(path).split(".")[0])
rig = HumanService.add_builtin_rig(body, "game_engine")


def asset(kind, name):
    return os.path.join(DATA, kind, name, name + ".mhclo")


def add_part(kind, name, asset_type):
    before = set(bpy.data.objects)
    HumanService.add_mhclo_asset(asset(kind, name), body, asset_type=asset_type, subdiv_levels=0)
    return [o for o in bpy.data.objects if o not in before and o.type == "MESH"][0]


eyes = add_part("eyes", "low-poly", "Eyes")
brows = add_part("eyebrows", "eyebrow009" if SHAY else "eyebrow001", "Eyebrows")
lashes = add_part("eyelashes", "eyelashes01", "Eyelashes")


def activate(o):
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


# Freeze the shape keys into plain vertices before cutting the mesh up.
activate(body)
if body.data.shape_keys:
    bpy.ops.object.shape_key_remove(all=True, apply_mix=True)
for m in [m for m in body.modifiers if m.type != "ARMATURE"]:
    body.modifiers.remove(m)
body_matrix = body.matrix_world.copy()


def group_members(obj, name, least=0.5):
    g = obj.vertex_groups.get(name)
    if not g:
        return set()
    return {v.index for v in obj.data.vertices for e in v.groups if e.group == g.index and e.weight >= least}


def extract(name, keep):
    """Copy of the body holding only the faces whose vertices all pass `keep(index, co)`."""
    o = body.copy()
    o.data = body.data.copy()
    o.name = name
    scene.collection.objects.link(o)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.verts.ensure_lookup_table()
    gone = [v for v in bm.verts if not keep(v.index, v.co)]
    bmesh.ops.delete(bm, geom=gone, context="VERTS")
    bm.to_mesh(o.data)
    bm.free()
    o.data.materials.clear()
    return o


skin_verts = group_members(body, "body")
tights = group_members(body, "helper-tights")
skirt_verts = group_members(body, "helper-skirt")


def bone_head(name):
    return rig.matrix_world @ rig.data.bones[name].head_local


def bone_tail(name):
    return rig.matrix_world @ rig.data.bones[name].tail_local


waist = bone_head("spine_01").z + (0.1 if SHAY else 0.035)
neck = bone_head("neck_01")
head = bone_head("head")
wrist = bone_head("hand_l")
ankle = bone_head("foot_l").z
crown = max(body.data.vertices[i].co.z for i in skin_verts)
print("LANDMARKS", waist, neck[:], head[:], wrist[:], ankle, crown)


def weld(o, fn):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    fn(bm)
    bm.normal_update()
    bm.to_mesh(o.data)
    bm.free()


def smooth(bm, times, factor=0.5, keep_border=True):
    vs = [v for v in bm.verts if not (keep_border and v.is_boundary)]
    for _ in range(times):
        bmesh.ops.smooth_vert(bm, verts=vs, factor=factor, use_axis_x=True, use_axis_y=True, use_axis_z=True)


def subdivide(o, levels=1):
    activate(o)
    m = o.modifiers.new("sub", "SUBSURF")
    m.levels = levels
    while o.modifiers[0] != m:
        bpy.ops.object.modifier_move_up(modifier=m.name)
    bpy.ops.object.modifier_apply(modifier=m.name)


def paint(o, fn):
    """Vertex colour per loop, in linear RGB."""
    attr = o.data.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    for v in o.data.vertices:
        r, g, b = fn(v.co, v.normal)
        attr.data[v.index].color = (r, g, b, 1)
    o.data.color_attributes.render_color_index = 0


def srgb(h):
    c = [int(h[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def scaled(c, k):
    return tuple(x * k for x in c)


def material(name, color=(1, 1, 1), roughness=0.85, image=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes = m.node_tree.nodes
    p = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    p.inputs["Base Color"].default_value = (*color, 1)
    p.inputs["Roughness"].default_value = roughness
    if image:
        t = nodes.new("ShaderNodeTexImage")
        t.image = image
        m.node_tree.links.new(t.outputs["Color"], p.inputs["Base Color"])
    else:
        a = nodes.new("ShaderNodeVertexColor")
        a.layer_name = "Color"
        m.node_tree.links.new(a.outputs["Color"], p.inputs["Base Color"])
    return m


# --- Clothes ----------------------------------------------------------------
ROBE = srgb("#2f7480")
TRIM = srgb("#d9a441")
LINEN = srgb("#efe4cc")
LEATHER = srgb("#6b3c20")
HAIR = srgb("#1d120c")
if SHAY:
    ROBE, TRIM, LINEN, LEATHER = srgb("#f1ebdd"), srgb("#d3a24a"), srgb("#e9dfca"), srgb("#a97a3e")
    HAIR = srgb("#17100d")

torso = extract("torso", lambda i, c: i in tights and c.z > waist - (0.13 if SHAY else 0.07) and c.z < neck.z + 0.035)
shoulder = bone_head("upperarm_l")
elbow = bone_head("lowerarm_l")
arm_axis = (wrist - shoulder).normalized()
arm_length = (wrist - shoulder).length


def along_arm(co):
    """0 at the shoulder, 1 at the wrist."""
    p = Vector((abs(co.x), co.y, co.z))
    return (p - shoulder).dot(arm_axis) / arm_length


def by_arm(co, start=0.0, around=0.1):
    """Really on the arm or hand, and not just level with it, as the hips and legs are."""
    p = Vector((abs(co.x), co.y, co.z))
    if along_arm(co) <= start:
        return False
    near = min((p - a - (b - a) * max(0.0, min(1.0, (p - a).dot(b - a) / (b - a).length_squared))).length for a, b in ((shoulder, elbow), (elbow, wrist)))
    return near < around or (p - wrist).length < 0.25 and along_arm(co) > 0.9


def shape_torso(bm):
    # Trim sleeves just short of the wrist.
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if along_arm(v.co) > 0.97 and abs(v.co.x) > 0.2], context="VERTS")
    smooth(bm, 6)
    bm.normal_update()
    for v in bm.verts:
        t = along_arm(v.co)
        is_arm = abs(v.co.x) > shoulder.x and t > 0
        if is_arm:
            # Wide sleeves that open towards the hand and hang slightly.
            width = 0.014 + 0.05 * max(0, t) ** 1.6
            centre = shoulder + arm_axis * t * arm_length
            p = Vector((abs(v.co.x), v.co.y, v.co.z))
            out = (p - centre).normalized()
            p += out * width
            p.z -= 0.035 * max(0, t) ** 2 * (1 if out.z < 0 else 0.2)
            p += out * 0.005 * math.sin(t * 46 + math.atan2(out.y, out.z) * 2)
            v.co = Vector((math.copysign(p.x, v.co.x), p.y, p.z))
        else:
            fold = 0.004 * math.sin(v.co.x * 60 + v.co.z * 14) * max(0, min(1, (shoulder.z - v.co.z) * 5))
            tuck = max(0.0, min(1.0, (waist - 0.02 - v.co.z) / 0.04)) if SHAY else 0.0  # Under the skirt.
            v.co += v.normal * ((0.008 if SHAY else 0.015) + fold) * (1 - tuck)
    smooth(bm, 2, 0.4)


weld(torso, shape_torso)
subdivide(torso)

knee = bone_head("calf_l").z
HEM = ankle + 0.11
skirt = extract("skirt", lambda i, c: i in skirt_verts and c.z > HEM - 0.02 and c.z < waist + 0.07)


def shape_skirt(bm):
    smooth(bm, 5)
    for v in bm.verts:
        t = max(0.0, min(1.0, (waist - v.co.z) / (waist - HEM)))
        a = math.atan2(v.co.x, -v.co.y)
        fold = 0.02 * t**0.8 * (math.sin(a * 9) + 0.4 * math.sin(a * 17 + 1.3))
        r = Vector((v.co.x, v.co.y, 0)).normalized()
        v.co += r * ((0.009 if SHAY else 0.02) + 0.045 * t + fold)


subdivide(skirt)
weld(skirt, shape_skirt)


def blend_skirt_weights(o):
    """Cloth hangs between the legs: share each height's weight smoothly across both."""
    groups = {n: o.vertex_groups.get(n) or o.vertex_groups.new(name=n) for n in ("pelvis", "thigh_l", "thigh_r", "calf_l", "calf_r", "spine_01")}
    for g in o.vertex_groups:
        if g.name not in groups:
            g.remove(range(len(o.data.vertices)))
    half = 0.11
    hip_z = bone_head("thigh_l").z
    for v in o.data.vertices:
        left = 0.5 + 0.5 * max(-1.0, min(1.0, v.co.x / half))
        left = left * left * (3 - 2 * left)
        leg = max(0.0, min(1.0, (hip_z + 0.05 - v.co.z) / 0.3)) * 0.92
        low = max(0.0, min(1.0, (knee + 0.1 - v.co.z) / 0.24)) * (0.88 if SHAY else 0.62)
        w = {
            "pelvis": 1 - leg, "spine_01": 0.0,
            "thigh_l": leg * left * (1 - low), "thigh_r": leg * (1 - left) * (1 - low),
            "calf_l": leg * left * low, "calf_r": leg * (1 - left) * low,
        }
        for n, g in groups.items():
            g.add([v.index], w[n], "REPLACE")


blend_skirt_weights(skirt)


def cut(bm, point, normal, keep=lambda c: True, drop_beyond=False):
    """Slice faces along a plane, so a colour change or hem can follow a clean line."""
    faces = [f for f in bm.faces if keep(f.calc_center_median())]
    geom = list({g for f in faces for g in (f, *f.edges, *f.verts)})
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=point, plane_no=normal, clear_outer=drop_beyond)


BAND, CUFF, SLEEVE_END = (0.2, 0.3), 0.89, 0.955
COLLAR, PLACKET, SLIT = neck.z - 0.012, 0.02, neck.z - 0.2
HEM_CUT, HEM_TRIM = HEM + 0.005, HEM + 0.045
FINE_LINE = (HEM + 0.108, HEM + 0.116)


def on_arm(c):
    return abs(c.x) > shoulder.x and along_arm(c) > 0


NECKLINE = Vector((0, -0.6, 1)).normalized()  # Shay's round neckline dips at the front.
NECK_AT = Vector((0, 0, neck.z + 0.03))


def cut_torso(bm):
    if SHAY:
        cut(bm, NECK_AT, NECKLINE, lambda c: not on_arm(c), drop_beyond=True)
        cut(bm, NECK_AT - NECKLINE * 0.02, NECKLINE, lambda c: not on_arm(c))
    for side in (1, -1):
        axis = Vector((arm_axis.x * side, arm_axis.y, arm_axis.z))
        start = Vector((shoulder.x * side, shoulder.y, shoulder.z))
        for t in (*BAND, CUFF, SLEEVE_END):
            cut(bm, start + axis * t * arm_length, axis, lambda c: on_arm(c) and c.x * side > 0, t == SLEEVE_END)
        cut(bm, Vector((PLACKET * side, 0, 0)), Vector((1, 0, 0)), lambda c: abs(c.x) < 0.08 and c.y < 0)
    for z in () if SHAY else (COLLAR, SLIT):
        cut(bm, Vector((0, 0, z)), Vector((0, 0, 1)), lambda c: not on_arm(c))


def cut_skirt(bm):
    cut(bm, Vector((0, 0, HEM_CUT)), Vector((0, 0, -1)), drop_beyond=True)
    cut(bm, Vector((0, 0, HEM_TRIM)), Vector((0, 0, 1)))
    if SHAY:
        for z in FINE_LINE:
            cut(bm, Vector((0, 0, z)), Vector((0, 0, 1)))


def is_trim(c, on_skirt):
    if on_skirt:
        return c.z < HEM_TRIM or (SHAY and FINE_LINE[0] < c.z < FINE_LINE[1])
    if on_arm(c):
        t = along_arm(c)  # Tiraz: the embroidered arm band worn at the Abbasid court.
        return BAND[0] < t < BAND[1] or t > CUFF
    if SHAY:
        return (c - NECK_AT).dot(NECKLINE) > -0.02
    return c.z > COLLAR or (abs(c.x) < PLACKET and c.y < 0 and c.z > SLIT)


def finish_robe(o, shape, on_skirt):
    weld(o, shape)
    attr = o.data.color_attributes.new("Color", "FLOAT_COLOR", "CORNER")
    for f in o.data.polygons:
        trim = is_trim(f.center, on_skirt)
        for k in f.loop_indices:
            co = o.data.vertices[o.data.loops[k].vertex_index].co
            attr.data[k].color = (*(TRIM if trim else scaled(ROBE, 0.92 + 0.16 * noise.noise(co * 9))), 1)


robe_mat = material("robe")
for o in (torso, skirt):
    o.data.materials.append(robe_mat)


def ring_profile(o_name, centre_z, outer, height, turns, twist, weights, color):
    """A wrapped sash following the robe's actual outline at this height."""
    bm = bmesh.new()
    seg, rows = 72, 14
    grid = []
    for j in range(rows + 1):
        row = []
        v = j / rows
        for i in range(seg):
            a = i / seg * math.tau
            d = Vector((math.sin(a), -math.cos(a), 0))
            r = outer(a)
            wrap = abs(math.sin((v * turns + twist * math.sin(a)) * math.pi))
            bulge = 0.012 + 0.012 * wrap - 0.012 * (2 * v - 1) ** 6
            p = d * (r + bulge)
            row.append(bm.verts.new((p.x, p.y, centre_z + (v - 0.5) * height + 0.008 * math.sin(a))))
        grid.append(row)
    for j in range(rows):
        for i in range(seg):
            k = (i + 1) % seg
            bm.faces.new((grid[j][i], grid[j][k], grid[j + 1][k], grid[j + 1][i]))
    me = bpy.data.meshes.new(o_name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(o_name, me)
    scene.collection.objects.link(o)
    for n, w in weights.items():
        o.vertex_groups.new(name=n).add(range(len(me.vertices)), w, "REPLACE")
    paint(o, color)
    return o


def outline(objects, z0, z1):
    """Largest radius of the given meshes in each direction, between two heights."""
    table = [0.0] * 72
    for o in objects:
        for v in o.data.vertices:
            if z0 < v.co.z < z1 and abs(v.co.x) < 0.24:
                k = int(round(math.atan2(v.co.x, -v.co.y) / math.tau * 72)) % 72
                table[k] = max(table[k], math.hypot(v.co.x, v.co.y))
    known = [k for k in range(72) if table[k] > 0]
    for k in range(72):
        if table[k] == 0:
            table[k] = table[min(known, key=lambda q: min((q - k) % 72, (k - q) % 72))]
    for _ in range(4):
        table = [(table[k - 1] + 2 * table[k] + table[(k + 1) % 72]) / 4 for k in range(72)]
    return lambda a: table[int(round(a / math.tau * 72)) % 72]


around = outline((torso, skirt), waist - 0.06, waist + 0.06)
sash = ring_profile(
    "sash", waist, around, 0.065 if SHAY else 0.12, 2 if SHAY else 3, 0.35, {"spine_01": 0.5, "pelvis": 0.5},
    lambda co, n: mix(srgb("#b5832f" if SHAY else "#b8661f"), srgb("#e3bb62" if SHAY else "#e0a03c"), 0.5 + 0.5 * math.sin((co.z - waist) * 150)),
)
sash.data.materials.append(material("sash"))

# Slippers: an inflated, smoothed copy of each foot.
shoes = extract("shoes", lambda i, c: i in skin_verts and c.z < ankle + 0.0)


def shape_shoe(bm):
    bm.normal_update()
    smooth(bm, 25, 0.5)
    bm.normal_update()
    for v in bm.verts:
        v.co += v.normal * 0.011
        v.co.z = max(v.co.z, 0.001)


weld(shoes, shape_shoe)


def remesh_keeping_weights(o, size, rounds):
    """Fuse the toes into one smooth shape, then copy weights back from the old vertices."""
    tree = KDTree(len(o.data.vertices))
    names = [g.name for g in o.vertex_groups]
    old = []
    for v in o.data.vertices:
        tree.insert(v.co, v.index)
        old.append({names[g.group]: g.weight for g in v.groups})
    tree.balance()
    weld(o, lambda bm: bmesh.ops.holes_fill(bm, edges=bm.edges, sides=0))
    activate(o)
    m = o.modifiers.new("remesh", "REMESH")
    m.mode, m.voxel_size = "VOXEL", size
    while o.modifiers[0] != m:
        bpy.ops.object.modifier_move_up(modifier=m.name)
    bpy.ops.object.modifier_apply(modifier=m.name)
    weld(o, lambda bm: smooth(bm, rounds))
    o.vertex_groups.clear()
    groups = {n: o.vertex_groups.new(name=n) for n in names}
    for v in o.data.vertices:
        for n, w in old[tree.find(v.co)[1]].items():
            groups[n].add([v.index], w, "REPLACE")


remesh_keeping_weights(shoes, 0.009, 12)
paint(shoes, lambda co, n: scaled(LEATHER, 0.45 if co.z < 0.012 else 0.9 + 0.25 * noise.noise(co * 30)))
shoes.data.materials.append(material("leather", roughness=0.6))

# Linen trousers visible under the hem.
trousers = extract("trousers", lambda i, c: i in tights and ankle - 0.03 < c.z < HEM + 0.16 and abs(c.x) < 0.3)


def shape_trousers(bm):
    bm.normal_update()
    for v in bm.verts:
        v.co += v.normal * (0.006 + 0.003 * math.sin(v.co.z * 130))


weld(trousers, shape_trousers)
# A straight cuff, tucked just inside the shoe.
weld(trousers, lambda bm: bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], plane_co=(0, 0, ankle - 0.012), plane_no=(0, 0, -1), clear_outer=True))
paint(trousers, lambda co, n: scaled(LINEN, 0.85))
linen_mat = material("linen")
trousers.data.materials.append(linen_mat)

# --- Head -------------------------------------------------------------------
face_front = min(body.data.vertices[i].co.y for i in skin_verts if body.data.vertices[i].co.z > head.z)
eye_z = sum(v.co.z for v in eyes.data.vertices) / len(eyes.data.vertices)
eye_front = min(v.co.y for v in eyes.data.vertices)
lips = [body.data.vertices[i].co for i in group_members(body, "lips")]
mouth_z = sum(c.z for c in lips) / len(lips)
mouth_half = max(abs(c.x) for c in lips)
mouth_h = max(c.z for c in lips) - min(c.z for c in lips)
skull = [body.data.vertices[i].co for i in skin_verts if body.data.vertices[i].co.z > eye_z + 0.045]
skull_y = (min(c.y for c in skull) + max(c.y for c in skull)) / 2
skull_rx = max(abs(c.x) for c in skull)
skull_ry = (max(c.y for c in skull) - min(c.y for c in skull)) / 2
print("FACE", eye_z, mouth_z, mouth_half, skull_y, skull_rx, skull_ry, face_front)

chin_z = min(c.z for c in (body.data.vertices[i].co for i in skin_verts) if c.y < face_front + 0.045 and c.z > neck.z)


def beard_amount(co):
    """Below 0 on bare skin, rising to 1 in the thick of the beard."""
    dx, dz = co.x / (mouth_half + 0.006), (co.z - mouth_z) / (mouth_h * 0.5 + 0.004)
    # Upper edge runs from the moustache out to the sideburns.
    side = max(0.0, min(1.0, (abs(co.x) - mouth_half - 0.012) / 0.03))
    side = side * side * (3 - 2 * side)
    top = (mouth_z + 0.009 + (eye_z - mouth_z - 0.03) * side**2 - co.z) / 0.012
    low = (co.z - (chin_z - 0.035)) / 0.02
    ring = (math.sqrt(dx * dx + dz * dz) - 1) / 0.35
    back = (skull_y + 0.004 - co.y) / 0.01
    return max(-1.5, min(1.0, top, low, ring, back))


hair_mat = material("hair", roughness=0.7)


def shape_beard(bm):
    bm.normal_update()
    for v in bm.verts:
        # Past its edge the beard dives under the skin, so the hairline is a smooth
        # crossing of two surfaces instead of the mesh's own jagged border.
        amount = beard_amount(v.co)
        k = max(0.0, amount)
        chin = max(0.0, 1 - abs(v.co.x) / 0.05) * max(0.0, min(1.0, (mouth_z - v.co.z) / 0.03))
        strand = noise.noise(Vector((v.co.x * 260, v.co.y * 260, v.co.z * 40)))
        v.co += v.normal * (-0.001 + 0.004 * min(0.0, amount) + k * (0.0065 + 0.010 * chin + 0.0035 * strand))
        v.co.z -= 0.016 * chin * k
        v.co.y -= 0.004 * chin * k


if not SHAY:
    beard = extract("beard", lambda i, c: i in skin_verts and beard_amount(c) > -1.5)
    subdivide(beard, 2)
    weld(beard, shape_beard)
    paint(beard, lambda co, n: scaled(HAIR, 0.75 + 0.9 * abs(noise.noise(Vector((co.x * 300, co.y * 300, co.z * 45))))))
    beard.data.materials.append(hair_mat)

def scalp(c):
    """Where hair grows: a rounded line over the brow, behind the temples, down to the nape."""
    if c.z < eye_z - 0.07 or abs(c.x) > 0.11:
        return False
    back = (c.y - face_front) / (2 * skull_ry)
    line = eye_z + (0.076 if back < 0.3 else 0.03 if back < 0.5 else -0.08)
    return c.z > line


# Close-cropped hair showing under the turban; for Shay, the scalp under her long hair.
hair = extract(
    "hair",
    lambda i, c: i in skin_verts and scalp(c) if SHAY else i in skin_verts and c.y > skull_y - 0.012 and c.z > eye_z - 0.055 and c.z < eye_z + 0.08
    and not (abs(c.x) > skull_rx * 0.9 and c.z < eye_z + 0.02 and c.y < skull_y + 0.035),
)


def shape_hair(bm):
    bm.normal_update()
    for v in bm.verts:
        # Fuller on top, so the parting between her locks has hair under it.
        v.co += v.normal * (0.004 + (0.0065 * max(0.0, min(1.0, (v.co.z - eye_z - 0.08) / 0.02)) if SHAY else 0))


weld(hair, shape_hair)
paint(hair, lambda co, n: scaled(HAIR, 1.0))
hair.data.materials.append(hair_mat)


def turban():
    """One long cloth wound round the head, each turn crossing the last."""
    bm = bmesh.new()
    base = eye_z + 0.052
    turns, per_turn, section = 7, 56, 14
    total = turns * per_turn
    rows = []
    for i in range(total + 1):
        t = i / total
        a = t * turns * math.tau
        turn = t * turns
        height = base + 0.018 + 0.092 * t
        # Bands tip alternately to each side, so they cross in a V over the brow.
        tilt = 0.026 * (1 if int(turn) % 2 else -1) * math.sin(a) * (1 - t * 0.5)
        taper = math.sqrt(max(0.02, 1 - max(0, t - 0.35) ** 2 * 1.9))
        rx, ry = (skull_rx + 0.014) * taper, (skull_ry + 0.012) * taper
        c = Vector((math.sin(a) * rx, skull_y - math.cos(a) * ry, height + tilt))
        out = Vector((math.sin(a), -math.cos(a), 0.0))
        row = []
        ends = min(1.0, t * turns * 3, (1 - t) * turns * 3 + 0.15)
        for k in range(section):
            b = k / section * math.tau
            crease = 1 + 0.1 * math.sin(b * 5 + a * 0.7) + 0.06 * math.sin(b * 3 - a * 1.7)
            w = out * math.cos(b) * 0.021 * crease * ends + Vector((0, 0, 1)) * math.sin(b) * 0.029 * crease * ends
            row.append(bm.verts.new(c + w))
        rows.append(row)
    for i in range(total):
        for k in range(section):
            q = (k + 1) % section
            bm.faces.new((rows[i][k], rows[i + 1][k], rows[i + 1][q], rows[i][q]))
    # Cap the crown.
    top = [[None] * 28 for _ in range(7)]
    for j in range(7):
        e = j / 6 * math.pi / 2
        for i in range(28):
            a = i / 28 * math.tau
            r = math.cos(e)
            ridge = 1 + 0.03 * math.sin(a * 9 + j)
            top[j][i] = bm.verts.new((
                math.sin(a) * (skull_rx - 0.002) * r * ridge,
                skull_y - math.cos(a) * (skull_ry - 0.004) * r * ridge,
                base + 0.06 + 0.066 * math.sin(e),
            ))
    for j in range(6):
        for i in range(28):
            k = (i + 1) % 28
            bm.faces.new((top[j][i], top[j][k], top[j + 1][k], top[j + 1][i]))
    bmesh.ops.remove_doubles(bm, verts=[v for row in top for v in row], dist=0.0005)
    # Loose end down the back.
    strip = []
    for j in range(13):
        t = j / 12
        half = 0.028 + 0.012 * t
        row = []
        for i in range(9):
            u = i / 8 * 2 - 1
            row.append(bm.verts.new((
                0.03 + u * half,
                skull_y + skull_ry + 0.016 + 0.018 * math.sin(t * 2.6) + 0.006 * math.sin(u * 5 + t * 4),
                base + 0.02 - t * 0.27,
            )))
        strip.append(row)
    for j in range(12):
        for i in range(8):
            bm.faces.new((strip[j][i], strip[j][i + 1], strip[j + 1][i + 1], strip[j + 1][i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("turban")
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new("turban", me)
    scene.collection.objects.link(o)
    h = o.vertex_groups.new(name="head")
    s = o.vertex_groups.new(name="spine_03")
    for v in me.vertices:
        loose = max(0.0, min(0.75, (base - 0.03 - v.co.z) / 0.16))
        h.add([v.index], 1 - loose, "REPLACE")
        s.add([v.index], loose, "REPLACE")
    paint(o, lambda co, n: scaled(LINEN, 0.94 + 0.1 * noise.noise(co * 40)))
    o.data.materials.append(linen_mat)
    return o


LOCKS_TO = waist + 0.1


def long_hair():
    """Long dark waves from a middle parting, most down the back and some over each shoulder."""
    dress = BVHTree.FromPolygons([v.co.copy() for v in torso.data.vertices], [tuple(f.vertices) for f in torso.data.polygons])
    top_z = max(c.z for c in skull)
    bm = bmesh.new()
    tone = bm.loops.layers.float_color.new("Color")

    def surface_y(x, z, front):
        hit = dress.ray_cast(Vector((x, -1 if front else 1, z)), Vector((0, 1 if front else -1, 0)))
        return hit[0].y if hit[0] else None

    def lock(side, u, layer, seed):
        """`u`: 0 at the temple, 1 at the back of the head."""
        turn = math.radians(80 + 96 * u)
        is_front = u < 0.2
        lift = 0.011 + layer * 0.009
        centre = Vector((0, skull_y, eye_z + 0.03))
        radii = Vector((skull_rx + lift, skull_ry + lift, top_z - centre.z + lift))
        # From the parting, sweeping over the temple or the back of the head to ear height.
        rise = math.radians(40 + 88 * u)
        root = Vector((-0.012 * side, -math.cos(rise), math.sin(rise))).normalized()
        side_on = Vector((math.sin(turn) * side, -math.cos(turn), -0.04)).normalized()
        path = []
        for i in range(10):
            d = root.slerp(side_on, i / 9)
            path.append(centre + Vector((d.x * radii.x, d.y * radii.y, d.z * radii.z)))
        end = LOCKS_TO + 0.06 * noise.noise(Vector((seed * 3.7, 1, 0))) + (0.05 if is_front else 0.0)
        start = path[-1].copy()
        steps = 18
        wave = u * 9 + layer * 1.6 + side + 0.5 * noise.noise(Vector((seed * 2.3, 0, 7)))
        for i in range(1, steps + 1):
            t = i / steps
            z = start.z + (end - start.z) * t
            spread = (0.105 + 0.02 * layer) if is_front else start.x * side * (1 + 0.28 * t)
            x = side * (start.x * side + (spread - start.x * side) * min(1, t * 2.2))
            body_y = surface_y(x, z, is_front)
            gap = 0.016 + 0.014 * layer
            y = start.y + (0.015 if not is_front else -0.03) * t
            if body_y is not None:
                y = min(y, body_y - gap) if is_front else max(y, body_y + gap)
            swing = 0.018 * min(1, t * 2)
            path.append(Vector((x + swing * math.sin(t * 19 + wave), y + swing * 0.7 * math.cos(t * 19 + wave), z)))
        for _ in range(3):
            path = [path[0]] + [(path[i - 1] + path[i] * 2 + path[i + 1]) / 4 for i in range(1, len(path) - 1)] + [path[-1]]
        rings = []
        n = len(path)
        for i, q in enumerate(path):
            t = i / (n - 1)
            along = (path[min(i + 1, n - 1)] - path[max(i - 1, 0)]).normalized()
            away = Vector((q.x, q.y - skull_y, 0)).normalized()
            across = along.cross(away).normalized()
            away = across.cross(along).normalized()
            wide = 0.0155 * min(1, 0.85 + t * 2.6) * (1 - max(0, t - 0.66) / 0.34 * 0.86)
            rings.append([bm.verts.new(q + across * math.cos(b) * wide + away * math.sin(b) * wide * 0.5 * (1 + 0.25 * math.cos(b * 3))) for b in (k / 8 * math.tau for k in range(8))])
        shade = 0.8 + 0.9 * abs(noise.noise(Vector((seed * 5.1, 0, 3))))
        for i, (a, b) in enumerate(zip(rings, rings[1:])):
            for k in range(8):
                j = (k + 1) % 8
                f = bm.faces.new((a[k], b[k], b[j], a[j]))
                f.smooth = True
                for loop in f.loops:
                    warm = mix(HAIR, srgb("#4a2c1c"), 0.1 + 0.4 * max(0, i / n - 0.4))
                    loop[tone] = (*scaled(warm, shade * (1.15 if k in (1, 2) else 0.85)), 1)
        bm.faces.new(rings[-1])

    count = 0
    for layer, number in ((0, 36), (1, 28)):
        for side in (-1, 1):
            for i in range(number):
                count += 1
                lock(side, (i + 0.5 * layer) / (number - 0.4), layer, count)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("locks")
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new("locks", me)
    scene.collection.objects.link(o)
    groups = {n: o.vertex_groups.new(name=n) for n in ("head", "neck_01", "spine_03", "spine_02")}
    for v in me.vertices:
        # Follows the head above the neck and the back below it.
        k = max(0.0, min(1.0, (head.z + 0.03 - v.co.z) / 0.17))
        low = max(0.0, min(1.0, (neck.z - 0.12 - v.co.z) / 0.2))
        for n, w in (("head", (1 - k) ** 1.2), ("neck_01", 1 - (1 - k) ** 1.2 - k * k), ("spine_03", k * k * (1 - low)), ("spine_02", k * k * low)):
            groups[n].add([v.index], max(0.0, w), "REPLACE")
    o.data.materials.append(hair_mat)
    return o


def necklace():
    """Fine gold chain with a small filigree plate."""
    trees = [BVHTree.FromPolygons([v.co.copy() for v in o.data.vertices], [tuple(f.vertices) for f in o.data.polygons]) for o in (torso, skin)]
    bm = bmesh.new()
    pts = []
    for i in range(41):
        a = (i / 40 * 2 - 1) * 1.35
        x, z = 0.078 * math.sin(a), neck.z - 0.015 - 0.085 * math.cos(a) ** 1.5 if abs(a) < 1.5 else neck.z
        hits = [h[0].y for h in (t.ray_cast(Vector((x, -1, z)), Vector((0, 1, 0))) for t in trees) if h[0]]
        pts.append(Vector((x, min(hits, default=neck.y) - 0.004, z)))
    for q in pts:
        bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.0026, matrix=Matrix.Translation(q))
    mid = pts[20]
    for i in range(7):  # A little openwork plate of leaves.
        x = (i - 3) * 0.0065
        m = Matrix
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1, matrix=m.Translation(mid + Vector((x, -0.002, -0.009 + 0.003 * math.cos(i * 2.1)))) @ m.Rotation(0.5 * (-1) ** i, 4, "Y") @ m.Diagonal((0.0032, 0.0018, 0.0095 - 0.0009 * abs(i - 3), 1)))
    me = bpy.data.meshes.new("necklace")
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new("necklace", me)
    scene.collection.objects.link(o)
    o.vertex_groups.new(name="spine_03").add(range(len(me.vertices)), 1, "REPLACE")
    paint(o, lambda co, n: srgb("#e0ac45"))
    o.data.materials.append(material("gold", roughness=0.35))
    return o


wrap = long_hair() if SHAY else turban()

# Skin that can be seen in any clothes: head, neck and hands, and forearms up a wide sleeve.
# The rest of her body is in pieces of its own, shown as her clothes allow, so that skin never
# pushes through cloth. They meet inside sleeves and shoes and are shaded as one surface.
BARE_ARM = 0.4
skin = extract(
    "skin",
    lambda i, c: i in skin_verts
    and ((c.z > neck.z - (0.085 if SHAY else 0.03) and abs(c.x) < 0.14 and c.z < eye_z + (0.12 if SHAY else 0.085)) or (by_arm(c, BARE_ARM) if SHAY else abs(c.x) > max(shoulder.x, wrist.x - 0.1) and along_arm(c) > 0.86)),
)
skins = os.path.join(DATA, "skins", "young_caucasian_female" if SHAY else "middleage_caucasian_male")
skin_file = next(f for f in sorted(os.listdir(skins)) if "diffuse" in f.lower() and f.lower().endswith((".png", ".jpg")))
skin_image = bpy.data.images.load(os.path.join(skins, skin_file))
skin_image.scale(1024, 1024)
# Warm the skin tone in the texture itself, so the game needs no special case.
WARM = (0.86, 0.72, 0.61) if SHAY else (0.80, 0.68, 0.57)
px = list(skin_image.pixels)
for i in range(0, len(px), 4):
    px[i] *= WARM[0]
    px[i + 1] *= WARM[1]
    px[i + 2] *= WARM[2]
if SHAY:  # A rose tint on the lips, fading out over the ring of faces around them.
    lip = group_members(body, "lips", 0.3)
    uvs = body.data.uv_layers.active.data
    size = 1024
    for f in body.data.polygons:
        if not any(v in lip for v in f.vertices):
            continue
        corner = [(uvs[k].uv.x * size, uvs[k].uv.y * size, float(v in lip)) for k, v in zip(f.loop_indices, f.vertices)]
        for tri in ((corner[0], corner[i], corner[i + 1]) for i in range(1, len(corner) - 1)):
            (x0, y0, w0), (x1, y1, w1), (x2, y2, w2) = tri
            area = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
            if abs(area) < 1e-9:
                continue
            for y in range(int(min(y0, y1, y2)), int(max(y0, y1, y2)) + 1):
                for x in range(int(min(x0, x1, x2)), int(max(x0, x1, x2)) + 1):
                    a = ((y1 - y2) * (x + 0.5 - x2) + (x2 - x1) * (y + 0.5 - y2)) / area
                    b = ((y2 - y0) * (x + 0.5 - x2) + (x0 - x2) * (y + 0.5 - y2)) / area
                    if min(a, b, 1 - a - b) < 0:
                        continue
                    w = 0.75 * (a * w0 + b * w1 + (1 - a - b) * w2)
                    at = (y * size + x) * 4
                    for c, k in enumerate((0.9, 0.77, 0.82)):
                        px[at + c] *= 1 + (k - 1) * w
skin_image.pixels = px
skin_image.pack()
skin_mat = material("skin", roughness=0.6, image=skin_image)
skin.data.materials.append(skin_mat)


SHORT = 0.22  # How far down her arm the undershirt's sleeves come.


def split_off(name, inside):
    """The faces of her body for which `inside(centre)` holds, as a piece of their own."""
    o = extract(name, lambda i, c: i in skin_verts)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not inside(f.calc_center_median())], context="FACES")
    bm.to_mesh(o.data)
    bm.free()
    o.data.materials.append(skin_mat)
    return o


def linen_piece(name, z0, z1, puff):
    """Underclothes of plain linen. Loose: the cloth spans hollows and doesn't cling."""
    o = extract(name, lambda i, c: i in tights and z0 - 0.03 < c.z < z1 + 0.03 and not by_arm(c, 0.34) and abs(c.x) < 0.3)

    def shape(bm):
        smooth(bm, 30 if name == "drawers" else 5)
        bm.normal_update()
        for v in bm.verts:
            loose = max(0.0, min(1.0, (z1 - v.co.z) / (z1 - z0)))
            v.co += v.normal * (0.004 + puff * loose + 0.0022 * puff / 0.01 * math.sin(v.co.z * 95 + v.co.x * 40))

    subdivide(o)
    weld(o, shape)
    ends = [((0, 0, z0), (0, 0, -1)), ((0, 0, z1), (0, 0, 1))]
    if name == "top":
        ends = [ends[0], (NECK_AT - NECKLINE * 0.015, NECKLINE)]
    for at, way in ends:
        weld(o, lambda bm: bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], plane_co=at, plane_no=way, clear_outer=True))
    if name == "top":
        # Short sleeves, cut straight.
        def sleeves(bm):
            for side in (1, -1):
                axis = Vector((arm_axis.x * side, arm_axis.y, arm_axis.z))
                at = Vector((shoulder.x * side, shoulder.y, shoulder.z)) + axis * SHORT * arm_length
                cut(bm, at, axis, lambda c: c.x * side > shoulder.x + 0.012 and c.z > shoulder.z - 0.16, True)

        weld(o, sleeves)
    paint(o, lambda co, n: scaled(LINEN, 0.84 + 0.1 * noise.noise(co * 14)))
    o.data.materials.append(linen_mat)
    return o


if SHAY:
    # Found again by position once the pieces are cut, so their edges can't be seen.
    body.data.update()
    whole = KDTree(len(skin_verts))
    for i in skin_verts:
        whole.insert(body.data.vertices[i].co, i)
    whole.balance()
    whole_normals = [v.normal.copy() for v in body.data.vertices]
    visible = {tuple(round(x, 5) for x in f.center) for f in skin.data.polygons}
    fresh = lambda c: tuple(round(x, 5) for x in c) not in visible
    sole = ankle - 0.006
    shoulders = split_off("shoulders", lambda c: fresh(c) and c.z < eye_z - 0.05 and ((c - NECK_AT).dot(NECKLINE) > -0.05 and not by_arm(c) or by_arm(c, SHORT - 0.05)) and along_arm(c) < 0.9)
    legs = split_off("legs", lambda c: sole < c.z < knee + 0.07 and abs(c.x) < 0.3)
    feet = split_off("feet", lambda c: c.z <= sole)
    bpy.data.objects.remove(trousers)  # Her drawers and bare legs take their place.
    top = linen_piece("top", waist - 0.06, neck.z, 0.006)
    drawers = linen_piece("drawers", knee - 0.035, waist - 0.03, 0.016)
    # The lower half of her shift hangs free to just above the knee, gathered by a cord.
    SHIFT_HEM = knee + 0.1
    shift = extract("shift", lambda i, c: i in skirt_verts and SHIFT_HEM - 0.03 < c.z < waist + 0.07)

    def shape_shift(bm):
        smooth(bm, 5)
        for v in bm.verts:
            t = max(0.0, min(1.0, (waist - v.co.z) / (waist - SHIFT_HEM)))
            a = math.atan2(v.co.x, -v.co.y)
            v.co += Vector((v.co.x, v.co.y, 0)).normalized() * (0.011 + 0.03 * t + 0.011 * t**0.8 * (math.sin(a * 11) + 0.4 * math.sin(a * 19 + 0.7)))

    subdivide(shift)
    weld(shift, shape_shift)
    weld(shift, lambda bm: cut(bm, Vector((0, 0, SHIFT_HEM)), Vector((0, 0, -1)), drop_beyond=True))
    blend_skirt_weights(shift)
    paint(shift, lambda co, n: scaled(LINEN, (0.72 if co.z < SHIFT_HEM + 0.012 else 0.84) + 0.1 * noise.noise(co * 14)))
    shift.data.materials.append(linen_mat)
    girth = outline((top, shift), waist + 0.045, waist + 0.075)
    cord = ring_profile("cord", waist + 0.06, lambda a: girth(a) - 0.011, 0.034, 2, 0.2, {"spine_01": 0.6, "pelvis": 0.4}, lambda co, n: scaled(LINEN, 0.66))
    cord.data.materials.append(linen_mat)


def flat_color(o, name, color, roughness):
    paint(o, lambda co, n: color)
    o.data.materials.clear()
    o.data.materials.append(material(name, roughness=roughness))


def strokes(name, lines, color):
    """Fine hairs: each line is (root, tip, width), lying across the view from the front."""
    bm = bmesh.new()
    for a, b, width in lines:
        across = (b - a).cross(Vector((0, -1, 0))).normalized() * width / 2
        bm.faces.new([bm.verts.new(q) for q in (a - across, a + across, b + across * 0.2, b - across * 0.2)])
    for f in bm.faces:
        f.normal_update()
        if f.normal.y > 0:
            f.normal_flip()
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    o.vertex_groups.new(name="head").add(range(len(me.vertices)), 1, "REPLACE")
    paint(o, lambda co, n: color)
    o.data.materials.append(hair_mat)
    return o


def soft_brows():
    """Arched brows, hair by hair, laid on the skin."""
    face = BVHTree.FromPolygons([v.co.copy() for v in skin.data.vertices], [tuple(f.vertices) for f in skin.data.polygons])

    def on_face(x, z):
        hit = face.ray_cast(Vector((x, -1, z)), Vector((0, 1, 0)))
        return (hit[0] if hit[0] else Vector((x, face_front, z))) + Vector((0, -0.0012, 0))

    lines = []
    for side in (-1, 1):
        for i in range(150):
            t = (i + 0.5) / 150
            x = 0.014 + 0.037 * t
            arch = eye_z + 0.0185 + 0.006 * math.sin(min(1, t / 0.68) * math.pi / 2) - 0.007 * max(0, (t - 0.68) / 0.32) ** 1.4
            thick = 0.0062 * (1 - 0.75 * t**1.6) * min(1, 0.6 + t * 3)
            z = arch + (((i * 0.618) % 1) - 0.5) * thick
            lean = 0.0042 * (1 - min(1, t * 1.6))
            lines.append((on_face(x * side, z), on_face((x + 0.005) * side, z + lean - 0.0012 * t), 0.0008))
    return strokes("brows", lines, srgb("#1c120d"))


def upper_lashes():
    """Hairs along the upper lid, following the stock lash strip from lid to tip."""
    lines = []
    for side in (-1, 1):
        strip = [v.co for v in lashes.data.vertices if v.co.x * side > 0 and v.co.z > eye_z + 0.001]
        lo, hi = min(c.x * side for c in strip), max(c.x * side for c in strip)
        for i in range(46):
            x = lo + (hi - lo) * (i + 0.5) / 46
            near = sorted(strip, key=lambda c: abs(c.x * side - x))[:6]
            root, tip = max(near, key=lambda c: c.y), min(near, key=lambda c: c.y)
            shift = Vector((x * side - root.x, 0, 0))
            lines.append((root + shift, root + shift + (tip - root) * 0.7, 0.0009))
    return strokes("lashes", lines, srgb("#0c0807"))


if SHAY:
    bpy.data.objects.remove(brows)
    brows, fringe = soft_brows(), upper_lashes()
else:
    flat_color(brows, "hair2", HAIR, 0.8)
    brows.data.materials[0] = hair_mat
bpy.data.objects.remove(lashes)


def eye_color(co, _n):
    # Iris and pupil from distance to each eye's forward pole.
    side = [v.co for v in eyes.data.vertices if (v.co.x > 0) == (co.x > 0)]
    cx = sum(c.x for c in side) / len(side)
    r = math.hypot(co.x - cx, co.z - eye_z)
    if co.y > eye_front + 0.012:
        return srgb("#d8cfc4")
    return srgb("#0a0605") if r < 0.0028 else srgb("#3f2413") if r < 0.0062 else srgb("#e2dad0")


subdivide(eyes, 2)
paint(eyes, eye_color)
eyes.data.materials.clear()
eyes.data.materials.append(material("eyes", roughness=0.15))

def tree_of(*objects):
    verts, faces = [], []
    for o in objects:
        k = len(verts)
        verts += [v.co.copy() for v in o.data.vertices]
        faces += [tuple(k + i for i in f.vertices) for f in o.data.polygons]
    return BVHTree.FromPolygons(verts, faces)


def make(name, bm, color, mat, follow=None, bone=None):
    """Finish a small piece; it moves with one bone, or with the nearest point of `follow`."""
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    if bone:
        o.vertex_groups.new(name=bone).add(range(len(me.vertices)), 1, "REPLACE")
    else:
        near = KDTree(len(follow.data.vertices))
        for v in follow.data.vertices:
            near.insert(v.co, v.index)
        near.balance()
        names = [g.name for g in follow.vertex_groups]
        groups = {n: o.vertex_groups.new(name=n) for n in names}
        for v in me.vertices:
            for g in follow.data.vertices[near.find(v.co)[1]].groups:
                groups[names[g.group]].add([v.index], g.weight, "REPLACE")
    paint(o, color)
    o.data.materials.append(mat)
    return o


def stud(bm, at, out, size, tall=1.0):
    turn = out.to_track_quat("Z", "Y").to_matrix().to_4x4()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1, matrix=Matrix.Translation(at) @ turn @ Matrix.Diagonal((size, size * tall, size * 0.5, 1)))


def finery():
    """Jewelled headband, a row of gold studs round the hem, and hanging sash ends."""
    gold, teal, pearl = srgb("#dcaa45"), srgb("#1f8f95"), srgb("#f3ead8")
    jewel = material("jewel", roughness=0.35)
    # Headband: follows the hair's own outline, dipping a little at the brow.
    over = tree_of(wrap, skin)
    seg = 96
    middle = Vector((0, skull_y, 0))
    height = [eye_z + 0.066 + 0.006 * (1 - math.cos(i / seg * math.tau)) / 2 for i in range(seg)]
    reach = []
    for i in range(seg):
        a = i / seg * math.tau
        d = Vector((math.sin(a), -math.cos(a), 0))
        far = 0.0
        for dz in (-0.007, 0, 0.007):
            hit = over.ray_cast(middle + d * 0.4 + Vector((0, 0, height[i] + dz)), -d)
            if hit[0]:
                far = max(far, 0.4 - hit[3])
        reach.append(far)
    reach = [max(reach[(i + k) % seg] for k in (-1, 0, 1)) for i in range(seg)]
    for _ in range(3):
        reach = [(reach[i - 1] + 2 * reach[i] + reach[(i + 1) % seg]) / 4 for i in range(seg)]
    bm, gems = bmesh.new(), bmesh.new()
    rows = []
    for i in range(seg):
        a = i / seg * math.tau
        d = Vector((math.sin(a), -math.cos(a), 0))
        # In, up the outer face with a raised rim on each edge, and in again.
        shape = ((-0.004, -0.009), (0.003, -0.009), (0.003, -0.0065), (0.0015, -0.006), (0.0015, 0.006), (0.003, 0.0065), (0.003, 0.009), (-0.004, 0.009))
        rows.append([bm.verts.new(middle + d * (reach[i] + out) + Vector((0, 0, height[i] + up))) for out, up in shape])
        if i % 4 == 0:
            stud(gems, middle + d * (reach[i] + 0.0025) + Vector((0, 0, height[i])), d, 0.0042 if i % 8 == 0 else 0.0028)
    for i in range(seg):
        j = (i + 1) % seg
        for k in range(7):
            bm.faces.new((rows[i][k], rows[j][k], rows[j][k + 1], rows[i][k + 1]))
    front = Vector((0, -1, 0))
    brow = middle + front * (reach[0] + 0.003) + Vector((0, 0, height[0]))
    stud(gems, brow + Vector((0, 0, -0.016)), front, 0.0062, 1.5)
    band = make("headband", bm, lambda co, n: gold, jewel, bone="head")
    stones = make("stones", gems, lambda co, n: teal if int(round(math.atan2(co.x, skull_y - co.y) / math.tau * seg / 4)) % 2 == 0 else pearl, jewel, bone="head")
    # Studs between the two gold lines at the hem.
    cloth = tree_of(skirt)
    bm = bmesh.new()
    for i in range(56):
        a = i / 56 * math.tau
        d = Vector((math.sin(a), -math.cos(a), 0))
        at = Vector((0, 0, HEM + 0.077))
        hit = cloth.ray_cast(at + d * 0.9, -d)
        if hit[0]:
            stud(bm, hit[0] + d * 0.001, d, 0.0075, 1.5)
    studs = make("studs", bm, lambda co, n: gold, jewel, follow=skirt)
    # Two sash ends, falling from a knot at her left hip.
    bm = bmesh.new()
    sashes = tree_of(sash, skirt, torso)
    for angle, length in ((0.62, 0.5), (0.8, 0.4)):
        rows = []
        for j in range(25):
            t = j / 24
            z = waist + 0.012 - length * t
            row = []
            for i in range(5):
                a = angle + (i / 4 - 0.5) * (0.13 + 0.06 * t) + 0.03 * math.sin(t * 7 + angle * 9)
                d = Vector((math.sin(a), -math.cos(a), 0))
                hit = sashes.ray_cast(Vector((0, 0, z)) + d * 0.9, -d)
                far = 0.9 - hit[3] if hit[0] else 0.15
                row.append(d * (far + 0.006 + 0.004 * (i % 2)) + Vector((0, 0, z)))
            rows.append(row)
        for _ in range(3):
            rows = [rows[0]] + [[(p + 2 * q + n) / 4 for p, q, n in zip(rows[j - 1], rows[j], rows[j + 1])] for j in range(1, 24)] + [rows[-1]]
        rows = [[bm.verts.new(q) for q in row] for row in rows]
        for a, b in zip(rows, rows[1:]):
            for i in range(4):
                bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    ends = make("ends", bm, lambda co, n: mix(srgb("#b5832f"), srgb("#e3bb62"), 0.5 + 0.5 * math.sin(co.z * 260)), sash.data.materials[0], follow=skirt)
    return [band, stones, studs, ends]


# --- Join, and drop anything the runtime doesn't need -------------------------
jewels = finery() if SHAY else []
parts = [skin, eyes, brows, *([necklace(), fringe, *jewels] if SHAY else [beard]), hair, wrap, torso, skirt, sash, *([shoulders, legs, feet, top, shift, cord, drawers] if SHAY else [trousers]), shoes]
# What can be put on and taken off, and the skin that shows without it. The game shows these by
# name (src/game/wardrobe.ts); everything else is always there.
PIECES = {"wear_dress": [torso, skirt, sash, *jewels[2:]], "wear_shift": [top, shift, cord], "wear_drawers": [drawers], "wear_shoes": [shoes], "skin_shoulders": [shoulders], "skin_legs": [legs], "skin_feet": [feet]} if SHAY else {}
bones = {b.name for b in rig.data.bones}
eyes.name, brows.name = "eyes", "brows"
# Share of triangles kept. Folds and strands are over-sampled while being sculpted.
KEEP = {"skin": 0.5, "eyes": 0.35, "beard": 0.09, "turban": 0.4, "torso": 0.6, "skirt": 0.7, "shoes": 0.35}
if SHAY:
    KEEP |= {"skin": 1.0, "locks": 0.55}
for o in parts:
    o.parent = rig
    for m in list(o.modifiers):
        o.modifiers.remove(m)
    for g in [g for g in o.vertex_groups if g.name not in bones]:
        o.vertex_groups.remove(g)
    for k in [a.name for a in o.data.attributes if a.name not in {"Color", "position"} and not a.is_internal and a.is_required is False and a.data_type != "FLOAT2"]:
        if k in o.data.attributes and k not in {".edge_verts", ".corner_vert", ".corner_edge", "material_index", "sharp_face"}:
            o.data.attributes.remove(o.data.attributes[k])
    for f in o.data.polygons:
        f.use_smooth = True
    if not o.data.uv_layers:
        uv = o.data.uv_layers.new(name="UVMap")
        for loop in o.data.loops:
            co = o.data.vertices[loop.vertex_index].co
            uv.data[loop.index].uv = (math.atan2(co.x, -co.y) / math.tau, co.z)
    else:
        o.data.uv_layers[0].name = "UVMap"
    budget = KEEP.get(o.name.split(".")[0], 1.0)
    if budget < 1:
        activate(o)
        m = o.modifiers.new("lod", "DECIMATE")
        m.ratio = budget
        bpy.ops.object.modifier_apply(modifier=m.name)
    if o in (torso, skirt):
        finish_robe(o, cut_skirt if o == skirt else cut_torso, o == skirt)
    elif "Color" not in o.data.color_attributes:
        paint(o, lambda co, n: (1, 1, 1))
    activate(o)
    o.data.color_attributes.active_color = o.data.color_attributes["Color"]
    if o.data.color_attributes["Color"].domain != "CORNER":
        bpy.ops.geometry.color_attribute_convert(domain="CORNER", data_type="FLOAT_COLOR")
    print("PART", o.name, len(o.data.vertices), len(o.data.polygons))
bpy.data.objects.remove(body)
bpy.ops.object.select_all(action="DESELECT")
if SHAY:
    for o in (skin, shoulders, legs, feet):
        o.data.normals_split_custom_set_from_vertices([whole_normals[whole.find(v.co)[1]] for v in o.data.vertices])


def joined(name, objects):
    """One skinned mesh out of several."""
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    if len(objects) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name
    o.modifiers.new("Armature", "ARMATURE").object = rig
    bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
    return o


loose = {id(o) for pieces in PIECES.values() for o in pieces}
person = joined("shay" if SHAY else "townsperson", [o for o in parts if id(o) not in loose])
garments = {name: joined(name, pieces) for name, pieces in PIECES.items()}


def dressed(*names):
    """For the previews."""
    for name, o in garments.items():
        o.hide_render = name not in names


dressed("wear_dress", "wear_drawers", "wear_shoes", "skin_legs")

# --- Animation transfer -------------------------------------------------------
PAIRS = {"pelvis": "hips", "spine_01": "spine.001", "spine_02": "spine.002", "spine_03": "spine.003", "neck_01": "neck", "head": "head"}
for s, S in (("_l", ".L"), ("_r", ".R")):
    PAIRS |= {
        "clavicle" + s: "shoulder" + S, "upperarm" + s: "upper_arm" + S, "lowerarm" + s: "forearm" + S, "hand" + s: "hand" + S,
        "thigh" + s: "thigh" + S, "calf" + s: "shin" + S, "foot" + s: "foot" + S, "ball" + s: "toe" + S,
    }
    for f, F in (("index", "f_index"), ("middle", "f_middle"), ("ring", "f_ring"), ("pinky", "f_pinky"), ("thumb", "thumb")):
        for n in ("01", "02", "03"):
            PAIRS[f"{f}_{n}{s}"] = f"{F}.{n}{S}"
PAIRS = {t: "DEF-" + s for t, s in PAIRS.items()}
# These keep our body's own proportions; limbs are first lined up with the source's rest pose.
KEEP_OFFSET = {"pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "head", "clavicle_l", "clavicle_r", "foot_l", "foot_r", "ball_l", "ball_r"}

UPRIGHT = {"pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "head"}


def rest(armature, name):
    return (armature.matrix_world @ armature.data.bones[name].matrix_local).to_quaternion()


def direction(armature, name):
    b = armature.data.bones[name]
    return (armature.matrix_world.to_3x3() @ (b.tail_local - b.head_local)).normalized()


order = [b.name for b in rig.data.bones if b.name in PAIRS]  # Parents come first.
LEGS = {side: [t for t in PAIRS if t.endswith(side) and t.startswith(("thigh", "calf", "foot", "ball"))] for side in ("_l", "_r")}
FOREARMS = {side: [t for t in PAIRS if t.endswith(side) and not t.startswith(("thigh", "calf", "foot", "ball", "clavicle", "upperarm"))] for side in ("_l", "_r")}


def first_wave(values):
    """The once-per-loop part of a signal, scaled to swing between -1 and 1."""
    n = len(values)
    c = sum(v * math.cos(i / n * math.tau) for i, v in enumerate(values))
    q = sum(v * math.sin(i / n * math.tau) for i, v in enumerate(values))
    size = math.hypot(c, q) or 1
    return lambda i: (c * math.cos(i / n * math.tau) + q * math.sin(i / n * math.tau)) / size


def carriage(world, loaded, ahead, amount):
    """Her bearing: tall, steps close to one line, hips swaying over the standing leg, easy arms.

    `loaded` is 1 when standing on the left leg, `ahead` is 1 when the left foot leads."""
    X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
    hips = about(Y, -6.5 * loaded * amount) @ about(Z, -7 * ahead * amount)
    chest = about(Y, 3 * loaded * amount) @ about(Z, 5 * ahead * amount)
    for name, turn, share in (("pelvis", hips, 1), ("spine_01", hips, 0.45), ("spine_02", chest, 0.5), ("spine_03", chest, 1), ("clavicle_l", chest, 1), ("clavicle_r", chest, 1)):
        world[name] = Quaternion().slerp(turn, share) @ world[name]
    for side, sign in (("_l", 1), ("_r", -1)):
        for t in LEGS[side]:
            if not t.startswith(("foot", "ball")):
                world[t] = about(Y, 4.5 * sign) @ world[t]
        # Straighter elbows: bring the forearm, and the hand with it, halfway in line with the upper arm.
        upper, lower = world["upperarm" + side] @ Y, world["lowerarm" + side] @ Y
        ease = Quaternion().slerp(lower.rotation_difference(upper), 0.5)
        for t in FOREARMS[side]:
            world[t] = ease @ world[t]


pelvis_rest = rig.matrix_world @ rig.data.bones["pelvis"].head_local
for pb in rig.pose.bones:
    pb.rotation_mode = "QUATERNION"
rig.animation_data_create()
speeds = {}


def begin(name):
    rig.animation_data.action = bpy.data.actions.new(name)
    return {}


def key(world, offset, frame, previous):
    """Set every bone to its direction in the world, and the hips this far from standing."""
    for t in order:
        pb = rig.pose.bones[t]
        bone = pb.bone
        parent = bone.parent
        rest_local = bone.matrix_local.to_quaternion()
        if parent:
            parent_world = world.get(parent.name, rig.matrix_world.to_quaternion() @ parent.matrix_local.to_quaternion())
            base = parent_world @ (parent.matrix_local.to_quaternion().inverted() @ rest_local)
        else:
            base = rig.matrix_world.to_quaternion() @ rest_local
        q = base.inverted() @ world[t]
        if t in previous and previous[t].dot(q) < 0:
            q.negate()
        previous[t] = q.copy()
        pb.rotation_quaternion = q
        pb.keyframe_insert("rotation_quaternion", frame=frame)
    pb = rig.pose.bones["pelvis"]
    pb.location = pb.bone.matrix_local.to_quaternion().inverted() @ (rig.matrix_world.to_quaternion().inverted() @ offset)
    pb.keyframe_insert("location", frame=frame)


# How much of each captured lean to keep, in the body and in the head.
BEARING = {
    "idle": (0.25, 0.25), "walk": (0.25, 0.25), "crouch": (0.6, 0.2), "creep": (0.6, 0.2), "push": (0.6, 0.2),
    "carry": (0.35, 0.15), "land": (0.6, 0.35), "air": (0.6, 0.3), "seat": (0.5, 0.5),
}


def transfer(path, pairs, clips):
    """Copy captured clips from another skeleton; `pairs` maps our bones to its bones."""
    existing, had = set(bpy.data.objects), set(bpy.data.actions)
    bpy.ops.import_scene.gltf(filepath=path)
    imported = [o for o in bpy.data.objects if o not in existing]
    actions = {a.name.split(".")[0]: a for a in bpy.data.actions if a not in had}
    source = next(o for o in imported if o.type == "ARMATURE")
    matched = {}
    for t, s in pairs.items():
        q = rest(rig, t)
        if t not in KEEP_OFFSET:
            q = direction(rig, t).rotation_difference(direction(source, s)) @ q
        matched[t] = rest(source, s).inverted() @ q
    hips_rest = source.matrix_world @ source.data.bones[pairs["pelvis"]].head_local
    leg_ratio = bone_head("thigh_l").z / (source.matrix_world @ source.data.bones[pairs["thigh_l"]].head_local).z
    toes = (pairs["ball_l"], pairs["ball_r"])
    for clip, name in clips.items():
        src_action = actions[clip]
        source.animation_data.action = src_action
        if src_action.slots:
            source.animation_data.action_slot = src_action.slots[0]
        previous = begin(name)
        start, end = (int(round(x)) for x in src_action.frame_range)
        feet = []
        loaded = ahead = lambda i: 0.0
        if SHAY and name in ("walk", "carry"):
            lift, lead = [], []
            for f in range(start, end):
                scene.frame_set(f)
                left, right = ((source.matrix_world @ source.pose.bones[b].head) for b in toes)
                lift.append(right.z - left.z)
                lead.append(right.y - left.y)
            loaded, ahead = first_wave(lift), first_wave(lead)
        for f in range(start, end + 1):
            scene.frame_set(f)
            world = {}
            for t in order:
                s = source.pose.bones[pairs[t]]
                q = (source.matrix_world @ s.matrix).to_quaternion()
                if SHAY and name in BEARING and t in UPRIGHT:
                    # The stock poses hunch like a fighter; she holds herself tall and looks ahead.
                    still = rest(source, pairs[t])
                    q = still.slerp(q if still.dot(q) >= 0 else -q, BEARING[name][t in ("neck_01", "head")])
                if name == "run" and t in UPRIGHT:
                    # The stock jog leans like a sprinter; stand it up for a stroll-paced town.
                    still = rest(source, pairs[t])
                    q = still.slerp(q, 0.5) if still.dot(q) >= 0 else still.slerp(-q, 0.5)
                world[t] = q @ matched[t]
            if SHAY and name in ("idle", "walk"):
                carriage(world, loaded(f - start), ahead(f - start), 1)
            offset = ((source.matrix_world @ source.pose.bones[pairs["pelvis"]].head) - hips_rest) * leg_ratio
            offset.x += 0.022 * loaded(f - start)
            key(world, offset, f - start, previous)
            feet.append([(source.matrix_world @ source.pose.bones[b].head) * leg_ratio for b in toes])
        # Ground speed: how fast the lower foot slides back under the body.
        slides = []
        for a, b in zip(feet, feet[1:]):
            k = 0 if a[0].z + b[0].z < a[1].z + b[1].z else 1
            slides.append((b[k].y - a[k].y) * scene.render.fps)
        slides.sort()
        speeds[name] = round(slides[len(slides) // 2], 3)
        print("CLIP", name, start, end, "speed", speeds[name], "hips", round(pelvis_rest.z + offset.z, 3))
    for o in imported:
        bpy.data.objects.remove(o)


def joints(body, hips, side):
    """What a pose needs to reach for things: where its limbs are rooted and how long they are."""
    end = "_l" if side > 0 else "_r"
    way = lambda a, b, turn: body[turn] @ (bone_head(b) - bone_head(a))
    chest, at = hips, "pelvis"
    for t in ("spine_01", "spine_02", "spine_03"):
        chest, at = chest + way(at, t, at), t
    size = lambda a, b: (bone_head(b + end) - bone_head(a + end)).length
    return {
        "shoulder": chest + way("spine_03", "upperarm" + end, "spine_03"), "hip": hips + way("pelvis", "thigh" + end, "pelvis"),
        "arm": (size("upperarm", "lowerarm"), size("lowerarm", "hand")), "leg": (size("thigh", "calf"), size("calf", "foot")),
        "ankle": bone_head("foot" + end).z, "foot": direction(rig, "foot" + end), "ball": direction(rig, "ball" + end),
    }


def posed(name, pose, frames, covers=None):
    """Key a loop from one of the hand-made poses. `covers`: metres travelled in one loop."""
    previous = begin(name)
    if covers:
        speeds[name] = round(covers * scene.render.fps / frames, 3)
    for f in range(frames + 1):
        body, limbs, hips = pose(f / frames)
        world = {t: body[t] @ rest(rig, t) for t in body}
        for end, side in (("_l", 1), ("_r", -1)):
            turn = body["spine_03"]
            world["clavicle" + end] = turn @ rest(rig, "clavicle" + end)
            for part, way in limbs(side, joints(body, hips, side)).items():
                t = part + end
                carried = body["pelvis"] if part in ("thigh", "calf", "foot", "ball") else turn
                at_rest = carried @ direction(rig, t)
                world[t] = at_rest.rotation_difference(Vector(way).normalized()) @ carried @ rest(rig, t)
            hand = world["hand" + end] @ rest(rig, "hand" + end).inverted()
            for t in order:
                if t.endswith(end) and t not in world:
                    world[t] = hand @ rest(rig, t)  # Fingers, gently open.
        key(world, hips - pelvis_rest, f, previous)


transfer(ANIMATIONS, PAIRS, CLIPS)
if SHAY:
    transfer(MORE_ANIMATIONS, {t: "Head" if t == "head" else t for t in PAIRS}, MORE_CLIPS)
    posed("kneel", kneel, 90)
    posed("lie", lie, 90)
    posed("crawl", crawl, CRAWL[1], CRAWL[0])
    posed("creep", creep, CREEP[1], CREEP[0])
    posed("climb", climb, CLIMB[1], CLIMB[0])
    posed("paddle", paddle, PADDLE_FRAMES)
    posed("turn", step_round, TURN[1], math.radians(TURN[0]))
    posed("creepTurn", lambda t: step_round(t, True), TURN[1])
    posed("crawlTurn", crawl_round, ROLL_ROUND[1], math.radians(ROLL_ROUND[0]))
    print("CLIP joints", {k: (round(v, 3) if isinstance(v, float) else tuple(round(c, 3) for c in v)) for k, v in joints({n: Quaternion() for n in UPRIGHT}, pelvis_rest, 1).items()})
MADE = {*CLIPS.values(), *MORE_CLIPS.values(), *(("kneel", "lie", "crawl", "creep", "climb", "paddle", "turn", "creepTurn", "crawlTurn") if SHAY else ())}
# In this order the game reads how fast each clip covers ground.
rig["speeds"] = [speeds[n] for n in ("walk", "run", "creep", "crawl", "push", "climb") if n in speeds]
for a in list(bpy.data.actions):
    if a.name not in MADE:
        bpy.data.actions.remove(a)

# --- Previews and export ------------------------------------------------------
if PREVIEW:
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x, scene.render.resolution_y = 520, 760
    scene.world = bpy.data.worlds.new("w")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.55, 0.62, 0.75, 1)
    scene.world.node_tree.nodes["Background"].inputs[1].default_value = 0.7
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy, sun.data.color = 3.2, (1, 0.9, 0.75)
    sun.rotation_euler = (math.radians(50), 0, math.radians(-35))
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    for o in (sun, cam):
        scene.collection.objects.link(o)
    scene.camera = cam

    def shot(name, clip, frame, yaw, dist, z, lens=50):
        rig.animation_data.action = bpy.data.actions[clip]
        rig.animation_data.action_slot = bpy.data.actions[clip].slots[0]
        scene.frame_set(frame)
        cam.data.lens = lens
        a = math.radians(yaw)
        cam.location = (math.sin(a) * dist, -math.cos(a) * dist, z)
        cam.rotation_euler = (math.pi / 2, 0, a)
        scene.render.filepath = os.path.join(PREVIEW, name + ".png")
        bpy.ops.render.render(write_still=True)

    shot("c_front", "idle", 0, 15, 3.9, 0.9)
    shot("c_face", "idle", 0, 25, 1.1, eye_z - 0.02, 75)
    shot("c_front2", "idle", 0, 0, 1.1, eye_z - 0.02, 75)
    shot("c_back", "idle", 0, 190, 3.9, 0.9)
    shot("c_top", "idle", 0, 0, 0.9, eye_z + 0.12, 75)
    for n in ("crouch", "creep", "air", "land", "seat", "push", "carry", "kneel", "lie", "crawl", "tread", "swim", "climb", "paddle") if SHAY else ():
        shot(f"c_m_{n}", n, 8, 65, 3.9, 0.7)
    shot("c_walk", "walk", 8, 80, 3.9, 0.9)
    shot("c_run", "run", 5, 80, 3.9, 0.9)
    shot("c_run2", "run", 12, 80, 3.9, 0.9)
    if SHAY:
        shot("c_b_crawl", "crawl", 8, 160, 2.6, 0.5)
        shot("c_b_creep", "creep", 8, 160, 3.2, 0.5)
        shot("c_b_climb", "climb", 8, 170, 3.6, 0.8)
        for n in ("creep", "run", "climb", "kneel"):
            shot(f"c_k_{n}", n, 8, 25, 3.2, 0.7)
        dressed("wear_shift", "wear_drawers", "skin_shoulders", "skin_legs", "skin_feet")
        for yaw in (0, 90, 180):
            shot(f"c_u_{yaw}", "idle", 0, yaw, 3.6, 0.85)
        shot("c_u_creep", "creep", 8, 50, 3.4, 0.7)
        shot("c_u_turn", "turn", 6, 30, 3.4, 0.8)
        shot("c_u_crawl", "crawl", 8, 60, 3.0, 0.5)

rig.name = person.name + "_rig"
bpy.ops.object.select_all(action="DESELECT")
rig.select_set(True)
person.select_set(True)
for o in garments.values():
    o.hide_render = False
    o.select_set(True)
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=OUT, export_format="GLB", use_selection=True, export_animations=True,
    export_animation_mode="ACTIONS", export_extras=True, export_image_format="WEBP",
    export_vertex_color="NAME", export_vertex_color_name="Color", export_all_vertex_colors=False,
    export_optimize_animation_size=True,
)
print("DONE", os.path.getsize(OUT), "tris", sum(len(p.vertices) - 2 for o in (person, *garments.values()) for p in o.data.polygons))
