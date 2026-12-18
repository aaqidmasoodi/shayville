"""Packs the Poly Haven materials (CC0) used by the game into public/textures. See art/README.md."""

import os
import sys

import bpy

SOURCE, OUT = sys.argv[sys.argv.index("--") + 1 :][:2]
MATERIALS = {
    "wood": "dark_wooden_planks",
    "bark": "palm_bark",
    "fabric": "quatrefoil_jacquard_fabric",
}
# Cloth takes its dye from the game, so keep only the weave.
GREY = {"fabric"}
os.makedirs(OUT, exist_ok=True)
settings = bpy.context.scene.render.image_settings
settings.file_format = "WEBP"
settings.color_mode = "RGB"
for name, source in MATERIALS.items():
    for kind, suffix, quality in (("color", "Diffuse", 80), ("normal", "nor_gl", 88)):
        image = bpy.data.images.load(os.path.join(SOURCE, f"{source}_{suffix}.jpg"))
        image.colorspace_settings.name = "sRGB"  # Pass values through untouched.
        if name in GREY and kind == "color":
            px = list(image.pixels)
            for i in range(0, len(px), 4):
                px[i] = px[i + 1] = px[i + 2] = 0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2]
            image.pixels = px
        target = os.path.join(OUT, f"{name}_{kind}.webp")
        image.file_format = "WEBP"
        image.save(filepath=target, quality=quality)
        print("TEX", name, kind, os.path.getsize(target))
