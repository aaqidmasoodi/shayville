"""Moves that no captured clip covers: sitting on the ground, lying down and crawling.

Each pose says where the body leans and where each limb points. The body faces -Y, Z is up,
and `side` is 1 on the left. Used by character.py.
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
    limbs = lambda side: {
        "thigh": (0.13 * side, -0.97, -0.17), "calf": (-0.06 * side, 0.985, -0.1), "foot": (-0.1 * side, 0.93, -0.36), "ball": (0, 0.97, -0.2),
        "upperarm": (0.17 * side, -0.2, -0.96), "lowerarm": (-0.22 * side, -0.87, -0.42), "hand": (-0.25 * side, -0.9, -0.32),
    }
    return body, limbs, Vector((0, 0.1, 0.235))


def lie(t, effort=0.0):
    """Face down, propped on the elbows, looking ahead. `effort` 1 crawls: opposite arm and knee."""
    swing = math.sin(t * math.tau) * effort
    breath = math.sin(t * math.tau) * (1 - effort)
    body = {
        "pelvis": about(Z, 7 * swing) @ about(X, 84), "spine_01": about(Z, 4 * swing) @ about(X, 76), "spine_02": about(X, 66 - breath),
        "spine_03": about(Z, -5 * swing) @ about(X, 60 - 1.5 * breath), "neck_01": about(X, 32), "head": about(X, 8),
    }

    def limbs(side):
        reach = swing * side  # 1: this arm is out in front, and the other knee drawn up.
        pull = max(0.0, -reach)
        lift = 0.1 * max(0.0, math.cos(t * math.tau) * side) * effort
        return {
            "thigh": (0.1 * side + 0.62 * pull * side, 1 - 0.55 * pull, -0.05), "calf": (0.02 * side - 0.35 * pull * side, 1, 0.02),
            "foot": (0.1 * side, 0.95, -0.22), "ball": (0.05 * side, 0.98, -0.12),
            "upperarm": (0.3 * side, -0.38 - 0.5 * reach, -0.86 + lift), "lowerarm": (-0.2 * side, -0.97, -0.1 + lift), "hand": (-0.05 * side, -0.99, -0.06),
        }

    return body, limbs, Vector((0, 0.3, 0.125))
