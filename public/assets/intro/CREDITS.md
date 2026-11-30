# Credits

The code in this repository is MIT-licensed (see `LICENSE`). Every texture,
HDRI and model under `public/assets/` comes from [Poly Haven](https://polyhaven.com)
and is CC0 (public domain); no attribution is required, but it is given here.

Each entry: shipped file(s) — Poly Haven id "Name" (author where known) — what was done to it.

## Page background (`public/assets/page/`)

- `marble-ground.webp` — `marble_01` "Marble 01" (Rob Tuytel) — 2k diffuse; the interior of one block cropped and mirrored into a jointless tile, desaturated, lightened and cooled, WebP. https://polyhaven.com/a/marble_01
- `marble-veins.webp` — `marble_rock_01` "Marble Rock 01" — 2k diffuse; greyscale, blurred to remove speckle, levels compressed to soft grey veining on white, 1600 px WebP; multiplied over the ground in CSS. https://polyhaven.com/a/marble_rock_01

## Intro: bow (`public/assets/intro/bow/`)

- `walnut_diff.jpg`, `walnut_nor.jpg`, `walnut_arm.jpg` — `smoked_walnut_veneer` "Smoked Walnut Veneer" — 1k diffuse, normal (GL), ARM. https://polyhaven.com/a/smoked_walnut_veneer
- `flamed_diff.jpg` — `flamed_black_veneer` "Flamed Black Veneer" — 1k diffuse. https://polyhaven.com/a/flamed_black_veneer
- `leather_diff.jpg`, `leather_nor.jpg` — `brown_leather` "Brown Leather" — 1k diffuse, normal (GL). https://polyhaven.com/a/brown_leather
- `bamboo_diff.jpg`, `bamboo_nor.jpg` — `bamboo_veneer` "Bamboo Veneer" — 1k diffuse, normal (GL). https://polyhaven.com/a/bamboo_veneer

## Intro: landscape (`public/assets/intro/landscape/`)

- `sky_2k.hdr`, `sky_1k.hdr` — `qwantani_sunset_puresky` "Qwantani Sunset (Pure Sky)" — HDRI at 2k (2048×1024); `sky_1k.hdr` is the same file downsized to 1024×512 (its pixels match a 2×2 average of the 2k file), loaded on touch devices instead of the 2k. https://polyhaven.com/a/qwantani_sunset_puresky
- `slope_diff.jpg`, `slope_nor.jpg` — `rocky_terrain_02` "Rocky Terrain 02" — 1k diffuse, normal (GL), re-encoded. https://polyhaven.com/a/rocky_terrain_02
- `cliff_nor.jpg` — `marble_cliff_03` "Marble Cliff 03" — 1k normal (GL), re-encoded. Its diffuse is `shared/cliff_diff.jpg`. https://polyhaven.com/a/marble_cliff_03

## Intro: sanctuary (`public/assets/intro/sanctuary/`)

- `stone_diff.jpg`, `stone_nor.jpg`, `stone_arm.jpg` — `marble_rock_02` "Marble Rock 02" — 1k diffuse, normal (GL), ARM. https://polyhaven.com/a/marble_rock_02
- `paving_diff.jpg`, `paving_nor.jpg`, `paving_arm.jpg`, `paving_diff_2k.jpg`, `paving_nor_2k.jpg` — `worn_rock_natural_01` "Worn Rock Natural 01" — 1k and 2k diffuse, normal (GL); 1k ARM. https://polyhaven.com/a/worn_rock_natural_01
- `rock_nor.jpg`, `rock_arm.jpg` — `marble_cliff_03` "Marble Cliff 03" — 1k normal (GL), ARM. Its diffuse is `shared/cliff_diff.jpg`. https://polyhaven.com/a/marble_cliff_03
- `bark_diff.jpg`, `bark_nor.jpg`, `bark_arm.jpg` — `bark_platanus` "Bark Platanus" — 1k diffuse, normal (GL), ARM. https://polyhaven.com/a/bark_platanus
- `olive_sprig.png` — `island_tree_02` "Island Tree 02" — leaf atlas recomposed into a 512 px olive sprig card with alpha. https://polyhaven.com/a/island_tree_02
- `marble_bust_01/` (`marble_bust_01.gltf`, `marble_bust_01.bin`, `textures/marble_bust_01_diff_1k.jpg`, `textures/marble_bust_01_nor_gl_1k.jpg`, `textures/marble_bust_01_rough_1k.jpg`) — `marble_bust_01` "Marble Bust 01" — 1k glTF, unmodified. https://polyhaven.com/a/marble_bust_01

## Intro: shared (`public/assets/intro/shared/`)

- `cliff_diff.jpg` — `marble_cliff_03` "Marble Cliff 03" — 1k diffuse, re-encoded. Used by both the landscape's cliffs and the sanctuary's rock outcrop (and the bronze's patina). https://polyhaven.com/a/marble_cliff_03
