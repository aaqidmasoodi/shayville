"""Moves that no captured clip covers: sitting on the ground, lying, crawling, stealing along
in a crouch, climbing a trunk and paddling a boat.

Each pose says where the body leans and where each limb points. The body faces -Y, Z is up,
and `side` is 1 on the left. Hands, elbows and feet that bear weight stay put on the ground
while the body passes over them, which is what makes a gait look real. Used by character.py.
"""

import math

from mathutils import Quaternion, Vector

X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))


def about(axis, degrees):
    return Quaternion(axis, math.radians(degrees))


def kneel(t):
    """Sitting back on the heels, hands resting on the thighs, breathing. `t` runs 0 to 1."""
    breath = math.sin(t * math.tau)
    body = {
        "pelvis": about(X, 4), "spine_01": about(X, 1), "spine_02": about(X, -1 - 0.6 * breath), "spine_03": about(X, 1 - 1.2 * breath),
        "neck_01": about(X, 4), "head": about(X, 1 + 0.6 * breath) @ about(Z, 3 * math.sin(t * math.tau + 1)),
    }
    limbs = lambda side, _j: {
        "thigh": (0.13 * side, -0.97, -0.17), "calf": (-0.06 * side, 0.985, -0.1), "foot": (-0.1 * side, 0.93, -0.36), "ball": (0, 0.97, -0.2),
        "upperarm": (0.17 * side, -0.2, -0.96), "lowerarm": (-0.22 * side, -0.87, -0.42), "hand": (-0.25 * side, -0.9, -0.32),
    }
    return body, limbs, Vector((0, 0.1, 0.235))


def ease(t):
    return t * t * (3 - 2 * t)


def stride(phase, reach, hold=0.6):
    """Where a planted limb is along its track, from -reach (ahead) to reach (behind), and how
    far through its swing back to the front it is, 0 while it is down."""
    phase %= 1
    if phase < hold:
        return -reach + 2 * reach * phase / hold, 0.0
    q = (phase - hold) / (1 - hold)
    return reach - 2 * reach * ease(q), q


def bent(root, target, lengths, pole):
    """Directions of the two parts of a limb that reaches a target, its joint towards `pole`."""
    a, b = lengths
    way = target - root
    d = min(max(way.length, abs(a - b) + 0.01), (a + b) * 0.998)
    way.normalize()
    along = (a * a - b * b + d * d) / (2 * d)
    out = Vector(pole) - way * Vector(pole).dot(way)
    joint = root + way * along + out.normalized() * math.sqrt(max(0.0, a * a - along * along))
    return joint - root, root + way * d - joint


def on_elbow(j, side, ahead, height, least=0.03):
    """Direction of an upper arm whose elbow rests at this height, `ahead` of the shoulder."""
    drop = j["shoulder"].z - height
    out = math.sqrt(max(least * least, j["arm"][0] ** 2 - drop * drop - ahead * ahead))
    return (out * side, ahead, -drop)


def lie(t):
    """Face down, propped on the elbows, looking ahead."""
    breath = math.sin(t * math.tau)
    body = {
        "pelvis": about(X, 88), "spine_01": about(X, 79), "spine_02": about(X, 66 - breath), "spine_03": about(X, 57 - 1.5 * breath),
        "neck_01": about(X, 26), "head": about(X, 7) @ about(Z, 5 * math.sin(t * math.tau + 2)),
    }

    def limbs(side, j):
        # One knee a little bent: nobody lies like a plank.
        loose = 0.3 if side < 0 else 0.07
        return {
            "thigh": (loose * side, 1, -0.03), "calf": (-0.2 * loose * side, 1, 0.0), "foot": (0.25 * side, 0.93, -0.2), "ball": (0.15 * side, 0.97, -0.1),
            "upperarm": on_elbow(j, side, -0.07, 0.05), "lowerarm": (-0.42 * side, -0.9, -0.02), "hand": (-0.3 * side, -0.95, -0.04),
        }

    return body, limbs, Vector((0, 0.3, 0.125))


CRAWL = (0.56, 38)  # Metres in one loop, and frames.


def crawl(t):
    """Low to the ground, elbow and opposite knee by turns."""
    swing = math.sin((t - 0.05) * math.tau)
    body = {
        "pelvis": about(Z, 10 * swing) @ about(Y, 7 * swing) @ about(X, 87), "spine_01": about(Z, 5 * swing) @ about(X, 83),
        "spine_02": about(Z, -3 * swing) @ about(X, 76), "spine_03": about(Z, -9 * swing) @ about(Y, -6 * swing) @ about(X, 70),
        "neck_01": about(Z, -3 * swing) @ about(X, 36), "head": about(X, 12),
    }

    def limbs(side, j):
        mine = t + (0 if side > 0 else 0.5)
        ahead, lifted = stride(mine, CRAWL[0] * 0.3)
        up = math.sin(lifted * math.pi)
        # The knee works with the other arm: drawn up beside her, then pushed straight.
        knee, drawn = stride(mine + 0.5, 1)
        bend = math.radians(40 - 30 * knee)
        rise = math.sin(drawn * math.pi)
        return {
            "thigh": (math.sin(bend) * side, math.cos(bend), -0.1 + 0.05 * rise), "calf": (-0.62 * math.sin(bend) * side, 1, 0.02 + 0.1 * rise),
            "foot": (0.5 * math.sin(bend) * side, 0.9, -0.22), "ball": (0.4 * math.sin(bend) * side, 0.95, -0.12),
            "upperarm": on_elbow(j, side, ahead - 0.03, 0.05 + 0.05 * up), "lowerarm": (-0.3 * side * (1 - up), -0.95, 0.16 * up), "hand": (-0.12 * side, -0.98, -0.05 - 0.1 * up),
        }

    return body, limbs, Vector((0.012 * swing, 0.3, 0.13))


CREEP = (0.86, 34)


def creep(t):
    """Stealing along with bent knees: each foot set down softly and left there."""
    swing = math.cos((t - 0.02) * math.tau)  # 1 as the left foot lands ahead.
    over = math.sin((t - 0.02) * math.tau)  # 1 with her weight on the left foot.
    body = {
        "pelvis": about(Z, -7 * swing) @ about(Y, -3 * over) @ about(X, 20), "spine_01": about(Z, -3 * swing) @ about(X, 25),
        "spine_02": about(Z, 2 * swing) @ about(X, 28), "spine_03": about(Z, 6 * swing) @ about(Y, 2 * over) @ about(X, 27),
        "neck_01": about(Z, 2 * swing) @ about(X, 14), "head": about(X, 3),
    }

    def limbs(side, j):
        y, lifted = stride(t + (0 if side > 0 else 0.5), CREEP[0] * 0.3)
        up = math.sin(lifted * math.pi)
        back = max(0.0, y / (CREEP[0] * 0.3))
        # The heel peels off as the foot falls behind, and comes down first in front.
        heel = 24 * back ** 2 * (1 - lifted) + 20 * up * (1 - lifted) - 9 * max(0.0, -y / (CREEP[0] * 0.3)) * up
        ankle = j["ankle"] + 0.12 * math.sin(math.radians(max(0.0, heel))) + 0.1 * up
        thigh, calf = bent(j["hip"], Vector((0.075 * side, y - 0.02, ankle)), j["leg"], (0.16 * side, -1, 0.1))
        arm = -swing * side
        return {
            "thigh": thigh, "calf": calf, "foot": about(X, heel) @ j["foot"], "ball": about(X, min(0, -heel * 0.2)) @ j["ball"],
            "upperarm": (0.3 * side, 0.06 - 0.22 * arm, -1), "lowerarm": (-0.08 * side, -0.85 - 0.12 * arm, -0.62), "hand": (-0.1 * side, -0.85, -0.45),
        }

    return body, limbs, Vector((0.022 * over, 0.06, 0.61 + 0.014 * math.cos(2 * t * math.tau)))


TURN = (150, 24)  # Degrees in one loop, and frames.


def pivot(point, degrees):
    """A point on the ground, seen from a body that has turned this far to the left since."""
    return about(Z, -degrees) @ Vector(point)


def step_round(t, low=False):
    """Turning left on the spot: each foot is set down turned in or out, and the body follows."""
    over = math.sin((t - 0.02) * math.tau)
    reach = TURN[0] * 0.3
    lean = (20, 25, 28, 27, 14, 3) if low else (1, 2, 2, 1, 1, 0)
    ahead = (0, 2, 5, 8, 12, 15)  # Her head goes first, then the shoulders, then the hips.
    body = {n: about(Z, ahead[i]) @ about(Y, (-2.5 if i == 0 else 1) * over) @ about(X, lean[i]) for i, n in enumerate(("pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "head"))}

    def limbs(side, j):
        # Turning left, a planted foot swings back to the right beneath her.
        way, lifted = stride(t + (0 if side > 0 else 0.5), reach)
        up = math.sin(lifted * math.pi)
        at = pivot((0.085 * side, 0.0, 0.0), way)
        ankle = Vector((at.x, at.y - 0.015, j["ankle"] + (0.08 if low else 0.06) * up))
        knee = pivot((0.12 * side, -1, 0.1), way * 0.6)
        thigh, calf = bent(j["hip"], ankle, j["leg"], knee)
        foot = about(Z, -way) @ about(X, 12 * up)
        if low:
            arms = {"upperarm": (0.3 * side, -0.02, -1), "lowerarm": (-0.08 * side, -0.9, -0.62), "hand": (-0.1 * side, -0.85, -0.45)}
        else:
            arms = {"upperarm": (0.2 * side, 0.06 - 0.08 * over * side, -1), "lowerarm": (0.08 * side, -0.3, -0.95), "hand": (0.02 * side, -0.25, -0.95)}
        return {"thigh": thigh, "calf": calf, "foot": foot @ j["foot"], "ball": foot @ j["ball"], **arms}

    return body, limbs, Vector((0.018 * over, 0.04 if low else 0.0, (0.61 if low else 0.812) + 0.008 * math.cos(2 * t * math.tau)))


ROLL_ROUND = (55, 44)


def crawl_round(t):
    """Turning left flat on her front: the elbows walk round and the legs follow."""
    over = math.sin((t - 0.02) * math.tau)
    body = {
        "pelvis": about(Z, 2) @ about(Y, 5 * over) @ about(X, 87), "spine_01": about(Z, 6) @ about(X, 82), "spine_02": about(Z, 11) @ about(X, 73),
        "spine_03": about(Z, 16) @ about(Y, -5 * over) @ about(X, 65), "neck_01": about(Z, 22) @ about(X, 32), "head": about(Z, 27) @ about(X, 10),
    }

    def limbs(side, j):
        way, lifted = stride(t + (0 if side > 0 else 0.5), 1)
        up = math.sin(lifted * math.pi)
        # An elbow set out to the left passes under her and ends on the right.
        out = 0.11 * side - 0.1 * way
        drop = j["shoulder"].z - 0.05 - 0.06 * up
        ahead = -math.sqrt(max(0.0009, j["arm"][0] ** 2 - drop ** 2 - out ** 2)) * 0.7
        bend = 0.16 + 0.3 * max(0.0, way * side)
        return {
            "thigh": (bend * side, 1, -0.04 + 0.03 * up), "calf": (-0.5 * bend * side, 1, 0.02 + 0.08 * up), "foot": (0.3 * side, 0.92, -0.2), "ball": (0.2 * side, 0.96, -0.1),
            "upperarm": (out, ahead, -drop), "lowerarm": (-0.24 * side - 0.2 * way, -0.95, 0.14 * up), "hand": (-0.1 * side, -0.98, -0.05),
        }

    return body, limbs, Vector((0.0, 0.3, 0.128))


CLIMB = (0.78, 40)
TRUNK = 0.4  # How far in front of her the middle of the trunk is.


def climb(t):
    """Up a trunk: hands hauling, soles gripping its sides, opposite limbs together."""
    swing = math.cos((t - 0.1) * math.tau)
    body = {
        "pelvis": about(Y, 6 * swing) @ about(X, 14), "spine_01": about(Y, 3 * swing) @ about(X, 14), "spine_02": about(Y, -2 * swing) @ about(X, 10),
        "spine_03": about(Y, -6 * swing) @ about(X, 7), "neck_01": about(X, -2), "head": about(X, -13),
    }

    def limbs(side, j):
        y, lifted = stride(t + (0 if side > 0 else 0.5), CLIMB[0] * 0.3)
        off = math.sin(lifted * math.pi)
        hand = Vector((0.19 * side + 0.04 * side * off, -TRUNK + 0.05 + 0.09 * off, 1.3 - y))
        upper, lower = bent(j["shoulder"], hand, j["arm"], (0.9 * side, 0.5, -0.8))
        y, lifted = stride(t + (0.5 if side > 0 else 0), CLIMB[0] * 0.3)
        off = math.sin(lifted * math.pi)
        foot = Vector((0.2 * side + 0.05 * side * off, -TRUNK + 0.13 + 0.06 * off, 0.3 - y))
        thigh, calf = bent(j["hip"], foot, j["leg"], (1.0 * side, -0.55, 0.35))
        return {
            "thigh": thigh, "calf": calf, "foot": (-0.45 * side, -0.85, -0.2), "ball": (-0.45 * side, -0.85, 0.05),
            "upperarm": upper, "lowerarm": lower, "hand": (-0.5 * side, -0.6, 0.5),
        }

    return body, limbs, Vector((0.0, 0.06, 0.74 + 0.02 * math.cos(2 * t * math.tau)))


PADDLE_FRAMES = 48


def paddle(t):
    """Kneeling in a boat with a paddle over the right side: reach, pull, lift and swing back."""
    back, lifted = stride(t, 1, 0.5)
    lean = -back
    up = math.sin(lifted * math.pi)
    kneeling, legs, hips = kneel(0)
    body = {
        "pelvis": about(X, 8 + 5 * lean), "spine_01": about(Z, 5 * lean) @ about(X, 10 + 7 * lean), "spine_02": about(Z, 9 * lean) @ about(X, 11 + 9 * lean),
        "spine_03": about(Z, 14 * lean) @ about(Y, 4) @ about(X, 11 + 9 * lean), "neck_01": about(Z, 5 * lean) @ about(X, 8), "head": about(X, 3),
    }

    def limbs(side, j):
        pose = {k: v for k, v in legs(side, j).items() if k in ("thigh", "calf", "foot", "ball")}
        if side > 0:  # Over the top of the shaft, across her body.
            hand = Vector((0.0, -0.3 - 0.06 * lean, 0.8 + 0.03 * up))
        else:
            hand = Vector((-0.42, -0.26 - 0.22 * lean, 0.49 + 0.13 * up))
        upper, lower = bent(j["shoulder"], hand, j["arm"], (0.7 * side, 0.5, -0.6))
        return {**pose, "upperarm": upper, "lowerarm": lower, "hand": (-0.25, -0.8, -0.1) if side > 0 else (-0.15, -0.75, -0.4)}

    return body, limbs, hips
