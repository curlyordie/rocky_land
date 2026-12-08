# Third-party assets

Used by the storybook look (the default; `?look=v1` falls back to the previous look). Everything here is CC0 (public domain), so no attribution or
non-commercial terms apply; credit is given anyway as a courtesy.

| Asset | Used for | Source | Licence |
|---|---|---|---|
| KayKit Medieval Hexagon Pack 1.0 (Kay Lousberg) — `building_home_A/B`, `building_tavern`, `building_market`, `building_well`, `building_windmill`, `barrel`, `bucket_water`, `crate_*`, `sack`, `wheelbarrow`, `fence_wood_straight(_gate)`, `rock_single_A–E`, `waterlily_A/B`, `waterplant_A–C`, `tree_single_A/B` and `hexagons_medieval.png` | Cottage, pub, market stall, riverbank rocks and plants, market props | https://github.com/KayKit-Game-Assets/KayKit-Medieval-Hexagon-Pack-1.0 | CC0 1.0 — http://creativecommons.org/publicdomain/zero/1.0/ |
| KayKit City Builder Bits 1.0 (Kay Lousberg) — `streetlight`, `bench`, `firehydrant`, `trash_A`, `bush`, `car_taxi` and `citybits_texture.png` | Street furniture at the crossroads | https://github.com/KayKit-Game-Assets/KayKit-City-Builder-Bits-1.0 | CC0 1.0 — http://creativecommons.org/publicdomain/zero/1.0/ |
| Quaternius Animated Dog (Quaternius) — rigged `Dog` with `Idle` and `Walking` clips | Ricky, reshaped in game into a black-and-tan dachshund (bone scaling, painted vertex-colour coat, plus procedural ears, collar and eyebrow dots) | https://quaternius.com/ (Ultimate Animated Animal Pack; CC0) | CC0 1.0 — http://creativecommons.org/publicdomain/zero/1.0/ |

Source glTF files live in `scripts/look-assets/{kk,cb}` (the dog's source is `scripts/look-assets/dog/quaternius-dog.glb`; `node scripts/look-assets/dog-build.mjs` writes `public/assets/v2/ricky-dog.gltf` and `.bin`). `node scripts/look-assets/build.mjs` merges them, dedups,
quantizes them into `public/assets/v2/storybook-kit.gltf` plus `storybook-kit.bin` and the two palette
PNGs (about 80 KB gzipped together), which the game fetches lazily with the storybook look. In game every model is restyled the same way:
a triplanar hand-painted brush texture (generated on a canvas, `src/v2/paint.js`) over the palette, a warmer and
calmer palette, painted vegetation, and emissive neon/window glow that comes up after dusk.

All other textures in the storybook look are painted procedurally at runtime; there are no photo textures.
