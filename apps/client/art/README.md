# Art sources

The game loads finished files from `public/models` and `public/textures`. They are
built by the scripts here with headless Blender (5.2), so edit a script and rebuild
rather than editing a `.glb`.

| Script                | Makes                                                                                                                       | Arguments after `--`                                             |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `kit.py`              | `kit.glb`: arches, stalls, fountain, palms, doors                                                                           | output file                                                      |
| `world.py`            | `world.glb`: houses, ruins, boats, trees, rocks, grass and simple distant versions                                          | output file                                                      |
| `village.py`          | village houses, yards, household goods and stalls, built by `world.py`                                                      |                                                                  |
| `shapes.py`           | shared shape helpers                                                                                                        |                                                                  |
| `skies.py`            | `public/skies`: photographed skies for each prayer time and weather                                                         | folder of downloaded `.hdr` skies, output folder, optional names |
| `piece.py`            | helpers shared by `kit.py` and `world.py`                                                                                   |                                                                  |
| `ground.py`           | `public/textures/ground.webp`: sand, grass, rock and soil in one strip                                                      | folder of downloaded scans, output file                          |
| `props.py`            | `props.glb`: brassware, fruit, baskets                                                                                      | folder of downloaded models, output file                         |
| `character.py`        | `townsperson.glb`: body, clothes, animation                                                                                 | animation library `.glb`, output file, optional preview folder   |
| `character.py … shay` | `shay.glb`: Shay, the heroine, an original character; same arguments, then the second animation library `.glb`, then `shay` |
| `poses.py`            | hand-made moves for Shay: kneeling, lying, crawling; used by `character.py`                                                 |                                                                  |
| `masonry.py`          | brick, square brick paving, earth plaster and marble, generated at period sizes                                             | output folder                                                    |
| `textures.py`         | `public/textures/*.webp`                                                                                                    | folder of downloaded 1k JPGs, output folder                      |

    blender -b --factory-startup --python-exit-code 1 --python kit.py -- ../public/models/kit.glb

`character.py` needs the MPFB extension with its MakeHuman system assets, so run it
without `--factory-startup`.

Kit meshes are named `<piece>__<surface>`; the surface picks the material in
`src/world/courtyard.ts`. They carry vertex colour with baked occlusion and no UVs:
scanned detail is projected in world space by `src/render/surface.ts`.

Keep overlapping parts at least 5 mm apart in depth, or they flicker.

## What the city is built of

Baghdad sits on river silt with almost no stone nearby. Walls are mud brick or fired
brick (square, flat, buff-coloured, wide gypsum joints) under earth or gypsum plaster,
and floors are square fired brick or packed earth. Marble is an imported luxury: columns
and fountains only. No cut-stone walls, red brick or grey mortar.

## Credits

Every third-party source is CC0 (public domain, no attribution required).

- [Poly Haven](https://polyhaven.com): `dark_wooden_planks`, `palm_bark`, `quatrefoil_jacquard_fabric`,
  `forrest_ground_01`, `rock_face_03`, `dry_ground_rocks`;
  models `brass_pot_01`, `brass_pot_02`, `brass_vase_01`, `brass_vase_03`,
  `brass_goblets`, `brass_diya_lantern`, `planter_pot_clay`, `food_pomegranate_01`,
  `food_apple_01`, `wicker_basket_01`, `wicker_basket_02`, `wooden_bowl_01`
- [MakeHuman / MPFB](https://static.makehumancommunity.org/mpfb.html): body, skin, rig
- [Quaternius Universal Animation Library](https://quaternius.com/packs/universalanimationlibrary.html):
  idle, walk, run

New assets: prefer CC0; CC-BY is fine if credited here. Nothing ripped from other games.
