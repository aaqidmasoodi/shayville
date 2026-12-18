"""Photographed skies, from Poly Haven HDR panoramas to light web textures.

Keeps only the half above the horizon, takes the sun out (the game draws its own, so it can
move), and stores the square root of the light so 8 bits are enough for a smooth gradient.
Run: blender -b --factory-startup --python skies.py -- <folder of .hdr> <output folder> [names]
"""

import json
import math
import os
import sys

import bpy
import numpy as np

SRC, OUT, *ONLY = sys.argv[sys.argv.index("--") + 1 :]
SKIES = {
    "fajr": "qwantani_dusk_2",
    "sunrise": "kloppenheim_06",
    "dhuhr": "kloofendal_48d_partly_cloudy",
    "asr": "kloofendal_43d_clear",
    "golden": "table_mountain_2",
    "maghrib": "belfast_sunset",
    "isha": "qwantani_night",
    "storm": "overcast_soil",
}
# How many times brighter than its average a sky may go before it clips to white.
HEADROOM = 5.0


def blurred(a, r):
    """Box blur three times over, wrapping round the compass but not over the top."""
    for _ in range(3):
        p = np.concatenate([a[:, -r:], a, a[:, :r]], 1)
        c = np.cumsum(np.pad(p, ((0, 0), (1, 0), (0, 0))), 1, dtype=np.float64)
        a = ((c[:, 2 * r + 1 :] - c[:, : -2 * r - 1]) / (2 * r + 1)).astype(np.float32)
        p = np.pad(a, ((r, r), (0, 0), (0, 0)), mode="edge")
        c = np.cumsum(np.pad(p, ((1, 0), (0, 0), (0, 0))), 0, dtype=np.float64)
        a = ((c[2 * r + 1 :] - c[: -2 * r - 1]) / (2 * r + 1)).astype(np.float32)
    return a


os.makedirs(OUT, exist_ok=True)
facts = {}
for name, source in SKIES.items():
    if ONLY and name not in ONLY:
        continue
    image = bpy.data.images.load(os.path.join(SRC, f"{source}.hdr"))
    w, h = image.size
    px = np.empty(w * h * 4, np.float32)
    image.pixels.foreach_get(px)
    sky = px.reshape(h, w, 4)[h // 2 :, :, :3]  # Row 0 is the horizon.
    bpy.data.images.remove(image)
    h //= 2
    elevation = (np.arange(h) + 0.5) / h * (math.pi / 2)
    weight = np.cos(elevation)[:, None]
    luma = sky @ np.array([0.3, 0.59, 0.11], np.float32)

    # Where the light is strongest, looked for in a softened copy so a hot pixel can't win.
    small = luma[: h // 8 * 8, : w // 8 * 8].reshape(h // 8, 8, w // 8, 8).mean((1, 3))
    if name == "isha":
        small = small * 0 + 1
    j, i = np.unravel_index(np.argmax(small), small.shape)
    sun_x = (i + 0.5) * 8 / w
    sun_up = (j + 0.5) * 8 / h * 90

    if name == "isha":
        # Town lights along the horizon: there were none. Keep the glow of the sky above them,
        # which is darker.
        # The game draws the stars, sharp at any size; the photograph gives the Milky Way.
        wide = blurred(sky, 24)
        soft = blurred(np.minimum(sky, wide * 1.12), 7)
        edge = int(h * 0.36)
        degrees = np.degrees(elevation)[:, None, None]
        k = np.clip((degrees - 18) / 22, 0, 1)
        k = k * k * (3 - 2 * k)
        band = np.median(soft[edge : int(h * 0.5)], (0, 1))
        glow = soft * k + band * (1 - k) * (1 + 0.5 * np.exp(-degrees / 9))
        # Cooler than the camera saw it, and half the size: nothing in it is sharp now.
        sky = glow * np.array([0.34, 0.47, 0.72], np.float32)
        sky = sky[: h // 2 * 2].reshape(h // 2, 2, w // 2, 2, 3).mean((1, 3))
        h, w = h // 2, w // 2
        weight = weight[::2]

    # Average without the glare, or a clear sky would be stored as nearly black.
    luma = sky @ np.array([0.3, 0.59, 0.11], np.float32)
    mean = float((np.minimum(luma, np.median(luma) * 4) * weight).sum() / (weight.sum() * w))
    top = mean * HEADROOM
    peak = sky.max(2, keepdims=True)
    # Roll off towards white instead of cutting, so cloud edges near the sun stay soft.
    x = peak / top
    sky = sky / np.maximum(peak, 1e-9) * top * np.where(x < 0.6, x, 0.6 + 0.4 * (1 - np.exp(-(x - 0.6) / 0.4)))

    def average(rows):
        return [round(float(v) / mean, 3) for v in (sky[rows] * weight[rows][..., None]).sum((0, 1)) / (weight[rows].sum() * w)]

    facts[name] = {
        "sunX": round(sun_x, 4),
        "sunUp": round(sun_up, 1),
        "average": average(slice(0, h)),
        "horizon": average(slice(0, h // 10)),
        "zenith": average(slice(h * 2 // 3, h)),
    }
    out = np.ones((h, w, 4), np.float32)
    out[..., :3] = np.sqrt(np.clip(sky / top, 0, 1))
    result = bpy.data.images.new(name, w, h)
    result.colorspace_settings.name = "Non-Color"
    result.pixels.foreach_set(out.ravel())
    result.file_format = "WEBP"
    path = os.path.join(OUT, f"{name}.webp")
    result.save(filepath=path, quality=95)
    print("SKY", name, w, h, os.path.getsize(path) // 1024, "KB", json.dumps(facts[name]))
    bpy.data.images.remove(result)
