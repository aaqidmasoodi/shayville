"""Generates tileable materials no scan library has: Abbasid-size brick, square brick
paving, earth plaster and veined marble. Colour and normal maps go to public/textures. See README.md."""

import os
import sys

import bpy
import numpy as np

OUT = sys.argv[sys.argv.index("--") + 1]
N = 1024
rng = np.random.default_rng(800)
V, U = np.mgrid[0:N, 0:N] / N


def noise(scale, falloff=1.0, stretch=(1, 1)):
    """Tileable noise, roughly -1..1, with features about 1/scale of the tile wide."""
    fy, fx = np.meshgrid(np.fft.fftfreq(N, 1 / N) * stretch[1], np.fft.fftfreq(N, 1 / N) * stretch[0], indexing="ij")
    f = np.hypot(fx, fy)
    spectrum = np.fft.fft2(rng.standard_normal((N, N))) * np.exp(-((f / scale) ** 2)) * (1 + f) ** -falloff
    spectrum[0, 0] = 0
    out = np.real(np.fft.ifft2(spectrum))
    return np.clip(out / (2.2 * out.std()), -1.5, 1.5)


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def rgb(h):
    return np.array([int(h[i : i + 2], 16) / 255 for i in (1, 3, 5)])


def blend(a, b, t):
    return a + (b - a) * t[..., None]


def save(name, color, height, metres):
    """`height` in metres. Blender image rows run bottom to top, matching +V."""
    size = metres / N
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / (2 * size)
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / (2 * size)
    n = np.stack([-dx, -dy, np.ones_like(dx)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    for kind, data, quality in (("color", np.clip(color, 0, 1), 84), ("normal", n * 0.5 + 0.5, 88)):
        image = bpy.data.images.new(f"{name}_{kind}", N, N)
        image.pixels.foreach_set(np.concatenate([data, np.ones((N, N, 1))], -1).astype(np.float32).ravel())
        image.file_format = "WEBP"
        path = os.path.join(OUT, f"{name}_{kind}.webp")
        image.save(filepath=path, quality=quality)
        print("TEX", name, kind, os.path.getsize(path))


def masonry(name, metres, columns, rows, joint, tones, mortar, depth, wobble):
    """Hand-made bricks: uneven edges, worn corners, and wide joints close to their own colour."""
    u = U + noise(26, 0.5) * wobble / metres
    v = V + noise(26, 0.5) * wobble / metres
    row = np.floor(v * rows).astype(int) % rows
    along = u * columns + 0.5 * (row % 2)
    column = np.floor(along).astype(int) % columns
    bw, bh = metres / columns, metres / rows
    edge_u = (0.5 - np.abs(along % 1 - 0.5)) * bw
    edge_v = (0.5 - np.abs(v * rows % 1 - 0.5)) * bh
    # Distance to the brick's edge with rounded corners, in metres.
    r = joint * 1.4
    cu, cv = np.maximum(r - edge_u, 0), np.maximum(r - edge_v, 0)
    edge = np.minimum(np.minimum(edge_u, edge_v), r - np.hypot(cu, cv))
    grain, blotch = noise(300, 0.2), noise(14, 0.8)
    each = rng.random((rows, columns, 3))[row, column]
    worn = joint * (0.5 + 0.35 * each[..., 2] + 0.35 * np.maximum(blotch, 0))
    inside = step(worn * 0.8, worn * 0.8 + 0.005, edge)
    height = inside * (depth * (0.75 + 0.5 * each[..., 0])) + 0.0006 * grain + 0.0012 * blotch
    pits = step(0.75, 1.1, noise(90, 0.1)) * inside
    height -= 0.002 * pits
    palette = np.array([rgb(t) for t in tones])
    brick = palette[(each[..., 1] * len(tones)).astype(int)]
    brick = brick * (0.95 + 0.1 * each[..., 2] + 0.05 * grain + 0.07 * blotch - 0.16 * pits)[..., None]
    sand = rgb(mortar) * (1 + 0.07 * grain + 0.05 * blotch)[..., None]
    color = blend(sand, brick, inside)
    # Wind-blown dust softens everything unevenly.
    color = blend(color, np.broadcast_to(rgb(mortar), color.shape), 0.28 * step(-0.2, 1.2, noise(6, 0.6)))
    save(name, color, height, metres)


masonry("brick", 1.5, 6, 22, 0.014, ["#c9a273", "#d0ab7c", "#c3986a", "#cda77f", "#b98d62"], "#d2b78e", 0.005, 0.004)
masonry("paving", 1.92, 6, 6, 0.012, ["#c6a67c", "#cdae85", "#bf9c72", "#c9a883", "#b79269"], "#b69a70", 0.0035, 0.005)

# Earth plaster (mud, sand and chopped straw), smoothed by hand: gentle hollows, straw
# showing at the surface, a few drying cracks.
METRES = 3.0
straw = np.zeros((N, N))
for _ in range(5200):
    x, y, a = rng.random() * N, rng.random() * N, rng.random() * np.pi
    t = np.arange(rng.integers(5, 15))
    straw[(y + t * np.sin(a)).astype(int) % N, (x + t * np.cos(a)).astype(int) % N] = rng.choice([1.0, 0.7, -0.8])
hollows, patches, grit = noise(5, 0.8), noise(9, 0.9), noise(320, 0.1)
smears = noise(60, 0.6, (0.35, 1.6))
crack = (1 - step(0.004, 0.022, np.abs(noise(9, 0.9) + 0.12 * noise(70, 0.5)))) * step(0.5, 1.0, noise(4, 0.8))
earth = blend(rgb("#cdab7d"), rgb("#bd9768"), step(-0.9, 1.1, patches))
earth = earth * (1 + 0.035 * grit + 0.03 * smears + 0.09 * straw - 0.22 * crack)[..., None]
save("plaster", earth, 0.012 * hollows + 0.0035 * patches + 0.0011 * smears + 0.0007 * grit + 0.0009 * np.abs(straw) - 0.002 * crack, METRES)

# Marble: thin veins where warped noise crosses zero, over soft clouding.
warp = noise(5, 1.2)
cloud = noise(7, 1.0)
broad = 1 - step(0, 0.12, np.abs(noise(3, 1.4, (1, 1.8)) + 0.35 * cloud + 0.12 * noise(40, 0.8)))
fine = 1 - step(0, 0.035, np.abs(noise(6, 1.3) + 0.3 * warp + 0.1 * noise(50, 0.7)))
tint = blend(rgb("#ebe3d3"), rgb("#d9cdb8"), step(-0.8, 1.2, cloud))
tint = blend(tint, rgb("#b5a994"), 0.45 * broad)
tint = blend(tint, rgb("#95866f"), 0.5 * fine * step(-0.4, 0.8, warp))
save("marble", tint, 0.0005 * noise(20, 0.8), 1.5)
