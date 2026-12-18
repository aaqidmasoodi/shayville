"""Packs ground materials into public/textures/ground.webp: four 512 px tiles stacked
(sand, grass, rock, soil). Red and green hold the normal's x and y, blue the shade.
Colour comes from the game, so one small texture serves every kind of land. See README.md.
"""

import os
import sys

import bpy
import numpy as np

SOURCE, OUT = sys.argv[sys.argv.index("--") + 1 :][:2]
N = 512


def load(name):
    image = bpy.data.images.load(os.path.join(SOURCE, name))
    image.scale(N, N)
    px = np.empty(N * N * 4, np.float32)
    image.pixels.foreach_get(px)
    return px.reshape(N, N, 4)[..., :3]


def even(shade, spread):
    """Centre on mid grey and flatten broad stains, which would show as a repeating pattern."""
    f = np.fft.fft2(shade)
    k = np.hypot(*np.meshgrid(np.fft.fftfreq(N) * N, np.fft.fftfreq(N) * N))
    flat = np.real(np.fft.ifft2(f * (1 - np.exp(-((k / 5) ** 2)))))
    return np.clip(0.5 + flat / flat.std() * spread, 0.05, 0.95)


def scanned(name, spread):
    normal = load(f"{name}_nor_gl.jpg")
    shade = load(f"{name}_Diffuse.jpg") @ np.array([0.3, 0.59, 0.11], np.float32)
    return np.dstack([normal[..., 0], normal[..., 1], even(shade, spread)])


def cloud(rng, low, high):
    """Tiling noise holding only some wavelengths."""
    k = np.hypot(*np.meshgrid(np.fft.fftfreq(N) * N, np.fft.fftfreq(N) * N))
    n = np.real(np.fft.ifft2(np.fft.fft2(rng.standard_normal((N, N))) * ((k >= low) & (k <= high))))
    return n / n.std()


def sand():
    """Wind ripples: long crests that fork and fade, over fine grain."""
    rng = np.random.default_rng(4)
    u, v = np.meshgrid(np.arange(N) / N, np.arange(N) / N)
    phase = 2 * np.pi * (14 * v + 2 * u) + 1.5 * cloud(rng, 1, 5)
    ripple = 0.5 + 0.5 * np.sin(phase + 0.5 * np.sin(phase))
    height = ripple * (0.7 + 0.2 * cloud(rng, 1, 4)) * 2.6 + 0.12 * cloud(rng, 40, 200)
    gx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / 2
    gy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / 2
    length = np.sqrt(gx**2 + gy**2 + 1)
    shade = 0.5 + 0.06 * (ripple - 0.5) + 0.035 * cloud(rng, 60, 256)
    return np.dstack([0.5 - gx / length / 2, 0.5 - gy / length / 2, np.clip(shade, 0, 1)])


layers = [sand(), scanned("forrest_ground_01", 0.13), scanned("rock_face_03", 0.12), scanned("dry_ground_rocks", 0.1)]
px = np.ones((N * 4, N, 4), np.float32)
px[..., :3] = np.concatenate(layers)
image = bpy.data.images.new("ground", N, N * 4)
image.colorspace_settings.name = "Non-Color"
image.pixels.foreach_set(px.ravel())
image.file_format = "WEBP"
image.save(filepath=os.path.join(OUT, "ground.webp"), quality=100)
print("TEX", os.path.getsize(os.path.join(OUT, "ground.webp")))
