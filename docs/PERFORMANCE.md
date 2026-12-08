# Karlsberg Quest – Performance, loading, accessibility

How fast the game is, how we measure it, what the graphics presets do, and which accessibility
settings exist. Numbers below were measured on 2026-11-02 (§5.1, render pacing: 2026-11-20);
re-measure after render changes and update the tables (how: §2).

## 1. Budgets

`src/render/perf.ts` → `PERF_BUDGET`. The bench (§2) checks every scene against the first two;
the e2e test fails when a scene is over.

| Budget | Value | Why |
|---|---|---|
| Draw calls per frame (all passes) | ≤ 300 | WebGL call overhead on mid laptops; we use 12–48 |
| Triangles per frame (all passes) | ≤ 1.5 M | integrated GPUs at 1080p; we use 0.55–0.7 M |
| CPU per rendered frame | ≤ 8 ms | systems.frame + world.frame + issuing GL calls, leaves room for GC and audio |
| Frame time | 16.7 ms (60 fps) on a mid laptop GPU | target; the auto-downgrade steps in above 25 ms (above 1.25 × the frame time of a lower cap) |
| Renders per second | the cap (60 default) while playing, ≤ 30 on the title, ≤ 15 or none in menus, none in bullet time (§5.1) | fans: a 120 Hz screen must not mean 120 renders a second, and nothing renders twice for a view that cannot change |
| Data before the first input | < 20 MiB (20,971,520 bytes) | Fresh title with a cold cache, measured by `e2e/perf.spec.ts` |

## 2. Measuring

- **Overlay**: F3 (or settings → Bild & Leistung → Leistungsanzeige, or `?perf`): frame-time graph,
  frame/CPU/GPU ms (avg, p95), draw calls, triangles, geometries/textures/programs, preset, terrain
  chunks, visible/culled trees, the five most expensive systems (update + frame ms).
- **Bench route**: Shift+F3 or `await kq.bench({frames, warmup})` in the console. Nine fixed views
  (`src/debug/bench.ts` → `BENCH_SCENES`): today-fly, today-forest, 1789-fly, 1789-ehrenhof,
  1789-night-pack (1793-02, pack running, lantern lit), 1793-07-festsaal-fire (inside the burning
  hall), 1793-07-fire-outside, 1796-ruin, scan3-fly. Per scene: frame/CPU ms percentiles, GPU ms
  (`EXT_disjoint_timer_query_webgl2`, when the browser exposes it), max calls and triangles,
  geometries/textures/programs, within budget. Result in `kq.lastBench` and as a console table.
- **Before/after**: `kq.baseline()` switches this round's render optimisations off (forest sector
  culling; modules can register more switches in `baselineHooks`), then run the bench again.
- **E2E**: `PERF_LABEL=after npx playwright test e2e/perf.spec.ts` writes
  `test-results/perf/bench-<label>.json` and `load-<label>.json`; `PERF_BASELINE=1` runs the
  baseline, `PERF_FRAMES=n` changes the frames per scene. Headless Chromium uses SwiftShader
  (a CPU rasteriser). Draw calls, triangles and bytes are suitable for e2e assertions. Frame
  and CPU milliseconds depend on the machine and its load.
- **Hosted e2e** normally uses SwiftShader at 640×360 and Niedrig (pixel ratio 1, shorter LOD
  distances, no shadows or MSAA). This quarters the pixel count relative to the default local
  viewport. The draw-call and triangle budget and tier tests use 1280×720. CI also checks the
  first-input transfer budget and retains failure screenshots with trace filmstrips disabled.
  Run the timed cases in `e2e/framerate.spec.ts` and the walk sample in `e2e/walk.spec.ts` on a
  quiet local machine with `scripts/dev/heavy.sh --exclusive`. Use `playwright.gpu.config.ts`
  for the real-GPU specs.
- **Tour group workload (TASK-050).** `e2e/walk.spec.ts` loads all 16 bodies, then samples eight
  stepped frames at the trailhead on each quality tier. Within each scene pass it draws the
  group hidden and visible at the same camera pose and tick. All 16 bodies must submit triangles
  to the main view on every sampled frame. `test-results/walk/perf.json` records the hidden and
  visible peaks and the peak paired delta. The added work must be positive and fit within 190
  draw calls and 130,000 triangles per pass, with room for shadows on Mittel and Hoch.
- **Real GPU, headless**: Chromium with `--enable-gpu --ignore-gpu-blocklist --use-angle=metal`
  (add `--disable-gpu-vsync --disable-frame-rate-limit` for uncapped timing) and call `kq.bench()`.
- **Present-day ground cover on Niedrig (TASK-008):** `e2e/gpu/tour-groundcover.gpu.ts` records six
  fixed views, a second set at 667×375 with touch and reduced motion, a live walking and turning
  sample at each of the four tour stops, and the nine-scene phone bench. The live sample uses the
  60 fps cap with Energiesparen off. Run with the GPU config and label the baseline and changed
  builds `PERF_LABEL=before` and `PERF_LABEL=after`. Compare `phone-route.json` for rendered fps,
  average and p95 frame and CPU times, and all-pass peaks. Use `e2e/perf.spec.ts` for first-input bytes.
- **Tour fittings (TASK-008, slice 2):** the procedural sets at Karlsberger Hof, Felsenpfad and
  the Weiher stream within 45 m and use the same geometry on all presets. At most one is resident
  after scenery streaming settles, including its 80 m unload margin. Its two meshes (merged props
  and generated sign face) have a tested ceiling of 150 triangles per pass. Across a main, shadow
  and reflection pass the conservative ceiling is six draws and 450 triangles. The fittings make
  zero asset requests. Measure the full route and bench against §1 using the same GPU spec with
  `PERF_LABEL=slice2-before` and `PERF_LABEL=slice2-after`.
- **Quelle timing recheck:** PR #26 reported 60 → 55.8 rendered fps at the Quelle on the phone
  route with unchanged p95 frame time. The current spec keeps the original live timing camera
  (1059 / −833, 270°), 2.5 s warm-up and 5 s timing window, then repeats the Quelle sample three
  times. Compare per-window fps, frame and CPU percentiles, frames over 25 ms and all-pass peaks
  in `phone-quelle-recheck.json`. `PERF_LABEL=pr26-before` and `PERF_LABEL=pr26-after` use the
  original six stills for the historical comparison. GPU captures and the recheck are pending.
- **DGM1 surface shading (TASK-008, slice 3):** `PERF_LABEL=slice3-before` and
  `PERF_LABEL=slice3-after` extend the same GPU spec to Mittel and Hoch. It takes six fixed stills
  per tier and records five live walking and turning windows per tier at 1280 × 720 and a 60 fps
  cap. Keep the existing Niedrig phone bench and route as controls. Compare
  `desktop-{medium,high}-route.json` for rendered fps, frame and CPU p95, long frames and all-pass
  peaks. Report Hoch's paired triangle peaks alongside the existing overruns in §3.5. Run the
  first-input test with `PERF_LOAD_QUALITY=high` to check the 20 MiB cap and that the detail request
  starts after play. Hardware captures and timing are pending.
- **Present-day title payload (TASK-008, slice 4).** The first-input test checks the total and
  checks for requests for the LiDAR crop, the palace mesh and the six deferred surface pairs
  before „Neues Spiel“ is enabled. Use `PERF_LOAD_QUALITY=high`, `medium` or `low`.
  Use `PERF_LABEL=slice4-before` and `PERF_LABEL=slice4-after` in the GPU spec for the actual
  Hoch opening, fixed views at each tier and walking samples. Compare `desktop-high-opening.png`
  and the Karlsberger Hof and Ehrenhof stills. Review the route samples for frame and CPU p95 and
  all-pass peaks. Verify the opening through the first shift with `e2e/tour-slice.spec.ts`.
- **Palace plateau props (TASK-008, slice 5).** Use `PERF_LABEL=slice5-before` and
  `PERF_LABEL=slice5-after` with `e2e/gpu/tour-groundcover.gpu.ts` and the same spec in both
  worktrees. The six views per tier include a new plateau angle and the 1789 Ehrenhof control.
  Compare `phone-route.json` for the plateau's 60 fps walking and turning sample, including
  frame and CPU p95, long frames and all-pass peaks. Check all nine scenes in `phone-bench.json`
  against §1. The batch contributes one main draw and at most 312 triangles on Niedrig. Mittel
  and Hoch have up to 408 triangles in the main draw, with one additional draw and the same
  triangle ceiling when the shadow pass runs. The water reflection omits the batch. GPU timings
  and matched stills are pending.
- **Castle understory (TASK-008, slice 6).** Run `e2e/gpu/tour-groundcover.gpu.ts` with
  `PERF_LABEL=slice6-before` on `origin/main` and `PERF_LABEL=slice6-after` on the slice. The
  test pairs six desktop and phone views, including the Weiher, Quelle and plateau. The layer
  builds each site's static batch on first approach within 55 m and reuses it on return. At most
  one batch is visible. The main pass adds one draw and up to 780 triangles on Niedrig or 2,680
  on Mittel and Hoch. The plants are excluded from reflections and the shadow pass. Check the
  phone's rendered fps, CPU p95 and all-pass peaks in `phone-route.json`, and all nine scenes
  in `phone-bench.json`. The slice 6 after capture held 59.94–59.97 rendered fps and passed all
  nine phone bench scenes. The Hoch title transferred 19,833,613 bytes before first input.
- **DGM1 near mesh (TASK-008, slice 7).** Mittel and Hoch stream an optional 220,832-byte
  compressed crop (833 × 769 one-byte samples, 384 KiB ceiling) after play starts. Rebuild it
  with `node --import tsx scripts/prepare-data.ts --mesh-detail`. Up to four visible 128 m LOD0
  chunks split into 32 m tiles. At most nine nearby tiles use a 1 m mesh. The terrain submits up
  to two additional instanced draws and 28,416 additional triangles per pass, including skirts.
  The terrain skips the shadow pass. A Hoch reflection can repeat the terrain draws. Niedrig
  uses its 2 m batches and skips the crop request. Historic and survey views use the base mesh.
  Compare `slice7-before` and `slice7-after` in the same GPU spec at all six poses on each tier.
  Recheck the Niedrig route and nine-scene bench, the Mittel and Hoch route peaks and the first-input
  bytes on Hoch (19,833,613 bytes in the slice 6 capture, 20 MiB cap). Hardware results are pending.

- **Turn sweep (TASK-088).** `e2e/gpu/turn-luma.gpu.ts` turns the view through 360° on the spot
  at 16 places (car park, Felsenpfad, Weiher, Quelle, plateau, forest and forest edge, every era)
  on each tier, in 2° steps of one fixed tick: a steady turn each way (120° a second) and every
  yaw after the view has rested. Per frame it reads back the mean display luminance (whole frame
  and its thirds) and records what can explain a step: tree and ground-cover lists, the lens's
  position and boom, the haze under the trees, the reflection, the tree casters, and the frame's
  and the shadow pass's triangles. A picture that depends only on where the view is gives three
  equal curves and no step larger than its neighbours. `TURN_LABEL=before|after` names the run,
  `TURN_Q` and `TURN_SPOTS` narrow it, `TURN_CAPTURE=plateau:still:328,330` saves frames,
  `TURN_BENCH=1` runs `kq.bench` uncapped at five fixed views instead. Results in
  `test-results/gpu/turn-luma-<label>-<tier>.json`. Hold the exclusive lane for one tier at a
  time (about three minutes).

## 3. Results

### 3.1 Real GPU (Apple M5 Pro, ANGLE Metal, 1920×1080, pixel ratio 1, Hoch, uncapped)

GPU ms from timer queries, 90 frames per scene after 15 warm-up frames. Apple GPUs clock up and
down (DVFS) under light load, so single GPU numbers vary ±30 % between runs; triangles and calls
are exact.

| Scene | Triangles before | after | GPU ms before | after | CPU ms after | Calls |
|---|---:|---:|---:|---:|---:|---:|
| today-fly | 887 k | **564 k** | 2.5 | 2.4 | 0.60 | 15 |
| today-forest | 877 k | **546 k** | 2.0 | 1.8 | 0.28 | 17 |
| 1789-fly | 791 k | **629 k** | 2.8 | 1.9 | 0.23 | 12 |
| 1789-ehrenhof | 699 k | 686 k | 3.6 | 2.1 | 0.22 | 36 |
| 1789-night-pack | 700 k | 687 k | 4.7 | 3.1 | 0.55 | 40 |
| 1793-07-festsaal-fire | 718 k | 701 k | 4.9 | 4.0 | 0.98 | 40 |
| 1793-07-fire-outside | 673 k | 668 k | 2.9 | 3.6 | 2.27 | 48 |
| 1796-ruin | 681 k | 672 k | 2.4 | 2.4 | 0.78 | 22 |
| scan3-fly | 948 k | **621 k** | 2.4 | 2.4 | 0.79 | 29 |

"Before" = `kq.baseline()` (forest culling off). It does not undo the CPU work below, so the CPU
column is "after" only. Every scene is far inside the budget on this machine (≤ 5 ms GPU at
1080p); the most expensive views are the fire and the night pack (particles, smoke, lantern).

Presets on the same machine (GPU ms / triangles):

| Scene | Niedrig | Mittel | Hoch |
|---|---|---|---|
| today-fly | 1.9 / 300 k | 1.7 / 455 k | 2.4 / 564 k |
| 1789-fly | 1.0 / 524 k | 2.4 / 606 k | 1.9 / 629 k |
| 1789-night-pack | 3.8 / 577 k | 2.4 / 654 k | 3.1 / 687 k |
| 1793-07-festsaal-fire | 3.1 / 567 k | 3.5 / 653 k | 4.0 / 701 k |
| scan3-fly | 1.3 / 326 k | 1.8 / 485 k | 2.4 / 621 k |

On a fast GPU the presets differ little in time (noise dominates); the triangle count and MSAA
(fill rate, see 3.2) are what saves time on integrated GPUs.

### 3.1a Nature round 2 (Apple M5 Pro, ANGLE Metal, headed Chromium, 1440×900, Hoch, uncapped)

`requestAnimationFrame` intervals over 240 frames per view, vsync and frame limit off; the machine
was shared with other jobs, so single runs vary by ±25 %. Before = `b03a39f` (card trees), after =
model trees + impostors + shadow-pass early-outs (docs/ART-DIRECTION.md §5.2).

| View | fps before | p95 before | fps after | p95 after |
|---|---:|---:|---:|---:|
| Title (forest behind the menu) | 47 | 33.9 ms | 85 | 27.1 ms |
| Forest today (1240 / −1060) | 56 | 35.3 ms | 87 | 16.5 ms |
| Forest today B (1632 / −1640, densest) | 40 | 34.2 ms | 101 | 13.2 ms |
| Forest today C (1952 / −1010) | 41 | 33.1 ms | 92 | 16.4 ms |
| Palace 1789 | 49 | 34.9 ms | 59 | 35.0 ms |
| Night 1793-02 | 73 | – | 84 | 16.8 ms |

`kq.bench` frame p95 after: today-forest 14.5 ms (was 29.4), 1789-night-pack 35.4 ms (was 32.6),
1793-07-festsaal-fire 37.5 ms (was 31.4; avg 28 ms ≈ 35 fps). The forest itself was the cost: its
fragment shading paid twice (main + shadow pass). Toggling layers in the densest view: whole forest
≈ 3.3 ms, impostors ≈ 0.6 ms, props / ground cover ≈ 0.3 ms each, the sun shadows (casting +
9-tap receiving everywhere) ≈ 7 ms — the next knob. The Festsaal fire and the palace views are
bound by the fire / interior effects and stay under 60 fps (open, not this track's code).

### 3.2 SwiftShader (headless e2e, 1280×720, pixel ratio 1, Hoch, 8 frames per scene)

| Scene | Triangles before | after | Frame ms before | after | CPU ms before | after |
|---|---:|---:|---:|---:|---:|---:|
| today-fly | 879 k | 554 k | 373 | 366 | 1.39 | 1.34 |
| today-forest | 876 k | 550 k | 422 | 382 | 0.75 | 1.21 |
| 1789-fly | 788 k | 622 k | 360 | 346 | 0.66 | 0.64 |
| 1789-ehrenhof | 699 k | 686 k | 552 | 632 | 0.56 | 0.66 |
| 1789-night-pack | 696 k | 680 k | 441 | 518 | 1.00 | 1.11 |
| 1793-07-festsaal-fire | 715 k | 698 k | 616 | 470 | 1.18 | 1.24 |
| 1793-07-fire-outside | 671 k | 669 k | 390 | 369 | 1.10 | 1.17 |
| 1796-ruin | 681 k | 671 k | 654 | 452 | 151 ¹ | 119 ¹ |
| scan3-fly | 941 k | 614 k | 589 | 475 | 1.37 | 1.09 |

¹ First render of the ruin compiles its shaders inside the measured frame (SwiftShader compiles
serially); on a GPU the warm-up (§4) does this behind the title.

Where SwiftShader's time goes (fill-bound, measured by switching parts off): 4× MSAA ≈ half of the
frame, terrain 100–120 ms, palace 100–150 ms, forest 36–150 ms. That is the reason Niedrig turns
MSAA off and Mittel uses 2×.

### 3.3 CPU per frame (systems)

Measured with the per-system timers (`systems.stats()`, overlay "Systeme"):

| | before | after |
|---|---|---|
| interiors `frame()` near the palace | 1.2–2.5 ms, garbage every frame (arrays, closures, light sort, shell box rebuild) | < 0.05 ms, no allocations |
| forest rebuild | closures per rebuild | reused buffers, rebuild after 12 m / 20° only |
| terrain LOD pass | new count array per frame | reused |

The whole rendered frame stays ≤ 1 ms CPU in most scenes on the M5 Pro, 2.3 ms at the burning
palace from outside (fire particles).

### 3.4 Triangle budget, phase A (2026-11-21)

Hoch peaked at 2.3–4.2 M triangles (budget 1.5 M) at the palace plateau, the Quelle, the
Felsenpfad and the Weiher, and 1789 at the palace at 2.5–3.7 M with 321–359 calls. Five fixes,
all meant to be invisible at normal viewing distance:

1. **Water reflection only when the water is on screen and near** (`world/water.ts`): the planar
   reflection re-rendered forest, terrain and scenery for any body within 450 m whose centre lay
   ahead, also off screen. Now only a body whose bounding box is in the camera frustum and within
   `reflectDist` = 150 m (`reflectionDistance`); over the last 30 % (105–150 m) the reflection fades
   into the shader's tree-line band (the Mittel look), beyond it the reflection pass is skipped.
2. **Reflection off-phase with the shadow map** (`ReflectionSchedule`): the shadow map re-renders
   every 2nd frame on Hoch; the reflection renders on the frames that re-use it (or after standing
   one frame), so with the usual pattern no frame pays for both. The reflection matrix is
   world-anchored, a one-frame-old image stays in place; a cut (camera jump > 2 m, turn > 3.4°,
   another body, new target, era change) forces a fresh one. When the shadow map re-renders every
   frame (sprinting, fights, bullet time) the reflection renders every 2nd frame.
3. **Forest looking down** (`world/forest.ts` `forestCullMode`): looking steeply down disabled
   culling and drew the whole 700 m ring (17 k impostors in the Quelle ravine). The full ring now
   stays only more than 20 m above the ground (flying, spirit view); on foot whole 64 m tiles
   outside a 3D view cone (frustum corner + 40°, rebuilt after a 20° turn; `world/viewCone.ts`) are
   dropped, everything within 30 m always stays.
4. **Ground cover culling and a distance tuft** (`world/vegetation/groundcover.ts`): the 360° ring
   is cut to the same view cone (everything within 3 m stays, the camera turns fast; rebuilt after
   3 m or a 20° turn), and grass beyond ≈ 12 m (dithered ±2 m per tuft, no ring line) is a 10-blade
   tuft of twice the blade width (60 instead of 132 triangles), where the blades are a pixel wide
   or less. Up close nothing changes.
5. **1789 palace** (`assets/loader.ts`, `systems/interiors/`): the CC0 chandelier's glass came with
   `KHR_materials_transmission`, which makes three.js redraw every opaque object in a transmission
   pre-pass whenever it is in view; at load it becomes alpha-blended glass (`dropTransmission`).
   The interior model groups (fauteuils, chandeliers; one building alone had 28 armchairs at 5.6 k
   triangles) are drawn only inside the building or within 25 m of it (hidden again beyond 28 m) and
   cast sun shadows only while the player is inside (`interiorModelsView`).

Measured on the real GPU (Apple M5 Pro, ANGLE Metal, headless Chromium 1280 × 720, pixel ratio 1,
uncapped), third-person camera 3.6 m, FOV 80°, pitch −6°; 3 s per view with the tier's own shadow
re-use; "peak" = the most expensive frame. Before = `4a3c98c`.

| View | Tier | Calls avg / peak | Triangles avg / peak | Per pass after (main / shadow / reflection, avg M) |
|---|---|---|---|---|
| Palace plateau (1216 / −1114), 270° | Hoch | 231 / 259 → **154 / 182** | 3.44 / 3.95 M → **2.08 / 2.60 M** | 1.57 / 0.52 / – (reflection 0.93 → off) |
| Quelle (1059 / −833), 270° | Hoch | 227 / 254 → **182 / 197** | 3.56 / 4.21 M → **2.72 / 2.79 M** | 1.56 / 0.61 / 0.54 (17 k → 9.7 k impostors) |
| Felsenpfad (683 / −596), 90° | Hoch | 134 / 159 → **135 / 160** | 2.35 / 2.97 M → **2.24 / 2.85 M** | 1.62 / 0.62 / – |
| Weiher (897 / −845), 90° | Hoch | 192 / 215 → **163 / 169** | 1.98 / 2.26 M → **1.57 / 1.59 M** | 0.99 / 0.28 / 0.30 |
| 1789 plateau (1216 / −1114), 180° | Hoch | 330 / 359 → **161 / 188** | 2.18 / 2.50 M → **0.91 / 1.10 M** | 0.73 / 0.19 / – |
| 1789 front (1184 / −1126), 90° | Hoch | 290 / 321 → **184 / 213** | 3.41 / 3.74 M → **1.27 / 1.46 M** | 1.08 / 0.19 / – |
| Palace plateau | Mittel | 146 / 171 → 147 / 172 | 1.32 / 1.62 M → **1.21 / 1.51 M** | 0.92 / 0.30 / – |
| Quelle | Mittel | 128 / 152 → 130 / 155 | 1.54 / 1.97 M → **1.49 / 1.91 M** | 1.07 / 0.42 / – |
| Felsenpfad | Mittel | 132 / 157 → 133 / 158 | 1.49 / 1.88 M → **1.46 / 1.85 M** | 1.07 / 0.39 / – |
| Weiher | Mittel | 131 / 154 → 132 / 155 | 0.86 / 1.03 M → **0.83 / 1.00 M** | 0.66 / 0.17 / – |
| 1789 plateau | Mittel | 223 / 247 → **152 / 174** | 1.62 / 1.91 M → **0.84 / 0.99 M** | 0.69 / 0.15 / – |
| 1789 front | Mittel | 283 / 312 → **179 / 206** | 2.54 / 2.86 M → **1.14 / 1.33 M** | 0.96 / 0.18 / – |

- Peaks with the shadow map forced every frame (the old worst case): Weiher 2.26 → 2.15 M, Quelle
  4.21 → 3.87 M (reflection and shadow coincide every 2nd frame there).
- Still over budget on Hoch: the Felsenpfad and the Quelle (forest model trees and the props,
  each drawn twice: main and shadow pass) and the palace plateau (the shadow pass, 1.03 M at its
  peak). Next phase.
- Look checks: the same camera before / after at every view, the Weiher from 100 / 125 / 160 m
  with the reflection forced on, off and as shipped, the chandelier at 1.8 m and 3 m, the
  walk-up to the furnished wing: no visible difference except the wind phase (session scratchpad
  `tri-phase-a/`).

### 3.5 Triangle budget, phase B (2026-11-21)

After phase A, Hoch still drew 2.1–2.7 M triangles on average at the palace plateau, the Quelle and
the Felsenpfad. Most of that was the forest model trees and the CC0 props, each drawn twice (main
and shadow pass). Three changes, each checked with before / after look pairs:

1. **Props re-packed** (`pnpm assets:pack --simplify`, fresh Poly Haven 1k sources, UVs /
   textures / credits kept; `tests/asset-tris.test.ts` caps them): tree_stump_01 12.3 k → 1.8 k,
   tree_stump_02 8.1 k → 1.9 k, dead_tree_trunk 6.1 k → 1.8 k, both crates 6.6 / 5.2 k → 1.9 / 1.8 k,
   ArmChair_01 5.6 k → 1.8 k, wine_barrel_01 10.8 k → 4.6 k, wicker_basket_01 16.6 k → 8.9 k. The
   barrel and basket stop higher. At ≈ 2 k the barrel's hoops tore away from the staves, and the
   basket's walls vanished because the weave is made of separate strands. Rule: compare the
   simplified surface area with the source; a loss of more than ≈ 5 % shows. The Apfelallee props
   (80–120 k per view) are procedural kit apple trees, not packed assets; they are the next knob
   there.
2. **Quelle ferns as a distance LOD** (`systems/scenery/quelle.ts` `fernDetailed`): the scanned
   clump (`nature.fern.02`, ≈ 5.6 k triangles) stays within 9 m of the trough or 3 m of the trail
   through the hollow. The 10 brook-bank clumps up the ravine use the stylised forest fern
   (`nature2.ferns#fern`, 288 triangles) at the same spot, height and footprint. Together they
   cost less than 75 % of the old triangles (`tests/quelle-ferns.test.ts`). Since TASK-087 the
   hollow also has ten big stylised ferns (`HOLLOW_FERNS`, 288 each), four mossy boulders and the
   trough's overflow fall: about 3.4 k triangles per pass, no new draw call for the kit parts and
   one for the fall. To pay for them, the seven clumps on the slope more than 1.9 m behind the wall
   (`FERN_BEHIND`) are always the stylised fern: about 37 k triangles less per pass, so 13 scanned
   clumps remain in the hollow (20 before). The procedural stonework is ≈ 9 k triangles today and ≈ 5 k in 1789
   (`tests/quelle-place.test.ts` caps it).
3. **Trees** (`world/vegetation/trees.ts`): the lod1 → impostor ring moved from 78·k to 72·k.
   At 60·k and 66·k the pines across the Weiher looked flatter in an A/B flip, so it backed off to
   72. In the shadow pass the model trees draw caster lists with the lod1 geometry (lod0 trees
   included), sorted by distance from the expected shadow focus. Only casters within box + 30 m
   are drawn, which is the same limit the vertex shaders already applied. So the cut changes no
   shadow, but the dropped casters no longer cost vertex work (`renderer.info` counted the
   collapsed instances). The lod1 casters move the edges of near trunk shadows by a few pixels.

The Quelle water box was checked as well. The reflected body is the Weiher, 102 m away, seen
through the trunks (≈ 200 px of 0.92 M). The box is the body plus its bank pad, so it is not a
bounds bug and was left alone.

Measured as in §3.4 (real GPU, Apple M5 Pro, ANGLE Metal, headless Chromium 1280 × 720). Before is
`3b6739d` (phase A plus main).

| View | Tier | Calls avg / peak | Triangles avg / peak | Peak, shadow every frame | Per pass after (main / shadow / reflection, avg M) |
|---|---|---|---|---|---|
| Palace plateau, 270° | Hoch | 154 / 182 → **150 / 173** | 2.08 / 2.60 M → **1.50 / 1.77 M** | 2.60 → 1.77 M | 1.23 / 0.27 / – |
| Quelle, 270° | Hoch | 182 / 197 → **180 / 199** | 2.72 / 2.79 M → **1.98 / 2.17 M** | 3.87 → 2.76 M | 1.20 / 0.29 / 0.49 |
| Felsenpfad, 90° | Hoch | 135 / 160 → **130 / 149** | 2.24 / 2.85 M → **1.51 / 1.80 M** | 2.85 → 1.80 M | 1.23 / 0.29 / – |
| Weiher, 90° | Hoch | 163 / 169 → **160 / 169** | 1.57 / 1.59 M → **1.23 / 1.38 M** | 2.15 → 1.64 M | 0.81 / 0.13 / 0.28 |
| 1789 plateau, 180° | Hoch | 161 / 188 → **160 / 187** | 0.91 / 1.10 M → **0.75 / 0.89 M** | 1.10 → 0.89 M | 0.62 / 0.13 / – |
| 1789 front, 90° | Hoch | 184 / 213 → **184 / 212** | 1.27 / 1.46 M → **1.01 / 1.15 M** | 1.46 → 1.15 M | 0.88 / 0.14 / – |
| Palace plateau | Mittel | 147 / 172 → 144 / 166 | 1.21 / 1.51 M → **0.95 / 1.12 M** | | 0.78 / 0.17 / – |
| Quelle | Mittel | 130 / 155 → 125 / 147 | 1.49 / 1.91 M → **1.04 / 1.24 M** | | 0.83 / 0.21 / – |
| Felsenpfad | Mittel | 133 / 158 → 128 / 147 | 1.46 / 1.85 M → **1.05 / 1.24 M** | | 0.86 / 0.19 / – |
| Weiher | Mittel | 132 / 155 → 128 / 148 | 0.83 / 1.00 M → **0.62 / 0.70 M** | | 0.55 / 0.07 / – |
| 1789 plateau | Mittel | 152 / 174 → 152 / 173 | 0.84 / 0.99 M → **0.68 / 0.78 M** | | 0.58 / 0.10 / – |
| 1789 front | Mittel | 179 / 206 → 179 / 205 | 1.14 / 1.33 M → **0.89 / 1.02 M** | | 0.76 / 0.13 / – |

- Hoch is now at or near the 1.5 M budget on average everywhere except the Quelle (1.98 M). There
  the water reflection (0.49 M, the Weiher through the trunks) was the remaining cost.
- **Reflection screen coverage** (`world/water.ts` `waterCoverage`, `REFLECT_MIN_COVERAGE` 2 %): the
  reflected body's box rectangle at its level is projected and clipped to the screen. Below 2 % the
  planar reflection is skipped and the shader uses the tree-line band. Between 2 % and 4 % it fades
  in, so it does not pop. The Weiher covers 0.4–1.2 % from the Quelle trough and the first 40 m of
  the way down; it reaches 2.3 % at 60 m (fading in) and 5.7 % at 80 m (full), and 20 % on its
  shore. Quelle, Hoch: 1.96 / 2.15 M → **1.49 / 1.78 M** (calls 177 → 142), and 2.73 → 1.78 M with
  the shadow map every frame. The Weiher shore is unchanged. The look pairs (the Quelle play
  view, the trough toward the Weiher, every 20 m of the walk down, the shore) differ by less than
  0.03 mean; the sliver through the trunks looks the same with the band.
- Look checks were done with a frozen clock and a fixed camera before / after:
  - Every re-packed prop at 2–3 m and 10 m: same silhouette and texture, slightly simpler edges.
  - The ferns from the home-base view, down the brook, and on the far bank from 6 / 10 m.
  - The trees and shadows at the Felsenpfad, across the Weiher, and at the palace clearing.
  - The impostor ring at 60 / 66 / 72 / 78.
  - What differs: the wind phase, and near trunk-shadow edges that move a few pixels (lod1 casters)
    (session scratchpad `tri-phase-b/`).

### 3.6 Era shift warm-up (M-17, 2026-11-21)

The mobile tour (kq-mobile, M5 Pro, ANGLE Metal) found the today → 1789 shift stuttering: p95
33 ms mid-shift, worst frame 150–183 ms. On the real GPU the long frames were programs being
compiled at their first draw: three's first use of a program (`getProgramInfoLog` with
`checkShaderErrors`) waits until ANGLE has compiled and linked it, 60–120 ms for a single program
on Metal. The stalls came at the shift's start (point-cloud programs, plus 48 ms of CPU for the
terrain cloud and palace samples), when the veil (t ≈ 0.23 s) and the fade (t ≈ 1.15 s) first
drew, and at the midpoint, when the 1789 world appeared (9 programs, 114 ms). The boot warm-up
did not help: it is skipped under WebDriver, and it compiled with no render target bound, so
every program was keyed for sRGB output while the scene draws into the post target (linear
output). None of those programs were ever reused.

The fix (`systems/fx/shift/warm.ts`, `slices.ts`, `reveal.ts`) changes nothing on screen:

1. **Idle warm-up** (`ShiftWarmer`), 1.5 s after the palace has loaded, in 3 ms slices. It
   gathers everything not drawn now (the hidden palace, the other era's sets), the shift's own
   materials (stand-ins from `ShiftEffect.warmObjects`) and the next era's model templates (the
   story's shift target, else today ↔ 1789; their assets are prefetched, 7 MB for 1789). For each
   distinct material × kind × vertex layout it makes one stand-in that draws a single primitive.
   The effect's stand-ins borrow its geometries and restore their draw ranges after each draw.
   This lets the effect release the uploaded buffers at teardown, even before the first shift.
   Other stand-ins share the source buffers through temporary geometries. The stand-ins compile
   with `compileAsync` into the post target, then each draws once into the post target (casters
   also into the shadow target,
   `SunShadows.warm`). That builds the pipelines and uploads the buffers and textures. At most
   one program is used for the first time per frame. The other era's terrain textures are
   uploaded with `initTexture`. After every era change the pass runs again. It does not run on
   software GL (e2e); `?warm` / `?nowarm` override that.
2. **Reveal window** (`reveal.ts`). Some objects only exist once the era has switched: chronik
   markers, ambient layers, k1 sets, travel shrine and tripods, Flaschen bottles. While the
   shift's veil hides them (completely while it is 'full', and beyond the reassembly radius
   while it runs 'in'), each new object whose material never drew is held back (layer mask 0)
   while its program compiles in parallel. It comes back once a stand-in has drawn, or as soon
   as the wave reaches it. The first uses spread over the frames of the wave.
3. **Shift start**: the terrain cloud is built ring by ring, always at least 12 m ahead of the
   scan wave (`TerrainCloudJob`; same points as the one-shot build). The palace samples are
   cached by the warm-up. The boot warm-up now compiles into the post target.

Measured with a scratch spec on the real GPU (headless Chromium 1280 × 720, uncapped, third-person
camera at the palace plateau, a shift requested after the warm-up has run, then the shift back;
every frame from the request until 1 s after `shift:done`). Before = `01c3eef`.

| Run (ms) | p50 before → after | p95 before → after | worst before → after | frames > 50 ms | programs compiled in the shift |
|---|---|---|---|---|---|
| high, today → 1789 | 4.1 → 4.3 | 7.9 → 7.6 | 179 → 149 | 6 → 3 | 13 → 7 |
| high, 1789 → today | 4.5 → 4.4 | 8.6 → 7.9 | 111 → 77 | 2 → 1 | |
| medium, today → 1789 | 3.2 → 3.3 | 6.7 → 6.3 | 127 → 116 | 5 → 3 | 13 → 7 |
| medium, 1789 → today | 2.9 → 2.3 | 7.5 → 7.4 | 73 → 72 | 2 → 1 | |

- The idle warm-up itself (about 1.8 s of 3 ms slices after load, 119 stand-in draws) costs one
  frame of about 100–120 ms. That is the one first use on Metal that cannot be split, and it lands
  while the player is standing at the start rather than mid-shift. p95 over the warm-up is 16–23 ms.
- A first version also held the objects that other systems create near the camera on
  `era:change`, and released them all at once when the void opened. That made 1789 → today
  worse (111 → 218 ms). Holding only what the wave reaches later (`HOLD_MIN_R` 10 m) and
  releasing by wave radius fixed it.
- **Era prewarm registry** (`systems/fx/shift/prewarm.ts`, follow-up). Systems that build objects
  only once an era is active register a sample in one line:
  `registerEraMaterials(key, eras, items | factory)`. The idle warm-up draws stand-ins of the
  samples for the next era, and the registry keeps them alive. That matters because a system
  that disposes its materials at the switch would otherwise free the program (three deletes a
  program with its last material), and the new era's identical materials would compile again.
  Registered so far: ambient layers, chronik markers, set workers and signs, Flaschen bottles,
  travel tripod and shrine, the photo board, the interior shells (KB-B02 and the rest), and the
  world pickups (TASK-002: `PickupWorld.samples()`, one plain and one with its light column). Each
  pickup builds its materials anew and frees them when it goes, so the first one of a session
  compiled its three programs in the frame it appeared. With the tour's chestnuts that frame is in
  t3 of every new game. Iris Xe, D3D11, the first chestnuts in view: 3 programs compiled at the
  appearance without the warm-up (`?nowarm`), 0 with it. A sample is best a real object (its own geometry
  layout); a bare material is drawn on a small triangle. Measured today → 1789 against
  `9b7972d`:

  | Run (ms) | worst | frames > 50 ms | programs compiled in the shift |
  |---|---|---|---|
  | high | 149 → 148 | 3 → 3 | 7 → 1 |
  | medium | 116 → 106 | 3 → 3 | 7 → 1 |

  The programs are gone, but the midpoint frame is not. What remains:
  - the one program left: a chronik echo marker's mist and the KB-B02 interior. Since then the
    chronik sample uses real geometry and the interior shell is registered; neither change is
    measured yet;
  - 15 ms of `era:change` handlers on the CPU;
  - one or two frames of about 100 ms with only 4–8 ms of CPU render time, which points to work
    on the GPU or driver side (likely Metal pipeline states for new vertex layouts or blend
    states, and buffer and texture uploads);
  - at shift end (t = 3.5 s), 36 `texSubImage2D` calls take 68–91 ms. This frame was already
    there in `9b7972d`.
- Raw data: the scratchpad `era-shift/` folder (`before.json`, `after7.json`, `registry1.json`).

### 3.7 TASK-008 landscape pass, before/after (2026-11-26)

Before is the pre-epic baseline (`6d288275`, before PR #26). After is `main` after PR #50 (slice 7).
All captures used a real GPU with ANGLE Metal. Desktop used Hoch at 1280 × 720. Phone used Niedrig
at a 667 × 375 landscape viewport, DPR 3, with reduced motion.

| View | Before | After | Changes |
|---|---|---|---|
| Felsenpfad | ![Felsenpfad before](images/task-008/felsenpfad-before.jpg) | ![Felsenpfad after](images/task-008/felsenpfad-after.jpg) | Rock outcrops, a trail sign and 1 m near-field LiDAR terrain. |
| Palace plateau | ![Palace plateau before](images/task-008/palace-plateau-before.jpg) | ![Palace plateau after](images/task-008/palace-plateau-after.jpg) | Benches, sandstone courses, understory and groundcover. |
| Weiher (phone) | ![Weiher on phone before](images/task-008/phone-weiher-before.jpg) | ![Weiher on phone after](images/task-008/phone-weiher-after.jpg) | Shore and reed groundcover on the phone tier. |

The phone route (Niedrig, 667 × 375, ANGLE Metal) held 59.9–60 fps at all five stops. Desktop held
60 fps on Hoch and Mittel. On Hoch, slice 7 increased the triangle count by about 1% and added
0–1 draw calls.
Hoch transferred 19,837,246 bytes before first input against a 20,971,520-byte budget.

### 3.8 Palace interiors and the Festsaal fire (TASK-021, 2026-11-26)

The frame times in §3.1a are historical. Code inspection identifies several costs to test on the
same hardware and Hoch preset. The original Palace 1789 row does not specify a camera pose.
This pass uses the 1789 front and plateau positions from §3.4, the Ehrenhof sweep and a Festsaal
sweep for comparison.

- **Palace shell and rooms.** Interior walls, floors and procedural furnishings are already
  merged per building. The shell tested up to 48 room boxes and 24 door boxes per fragment.
  Both sets now reject fragments outside their combined bounds before checking individual boxes.
  The shell and the room mesh stop shading in the sun-depth pass after applying their existing
  cutouts, including open windows, doors, ruined walls and collapsed ceilings. This saves
  fragment work even if draw calls and triangles stay the same. Niedrig has no sun-depth pass.
- **Room lighting and materials.** The window light map is already baked. A building uses up to
  12 shader lights, including up to four flickering fire spots, with zero point-light shadow
  maps. The existing light budget and falloff are preserved. Fire spots use four reusable
  selection slots with a separate active count. The shader indexes room state directly and skips
  empty or out-of-range light slots. Mittel and Hoch skip the procedural parquet calculation that
  their textured finish replaces. Niedrig keeps the procedural parquet.
- **Fire and transparency.** The interior submitted the same billboards twice and discarded
  the wrong blend mode in each fragment shader. Smoke now has a separate batch and keeps its
  order relative to the additive flames. Cold buildings submit candles only. Ember streams now use
  nine tightly fitted spark quads, moving their animation and hashes to the vertex shader.
  The interior builder writes each spark position and size directly into its instance buffers.
  At most 2.7% of a stream's original quad area is covered by those quads, before overlap and
  clipping. Peak triangles may rise while fragment work falls. The spark shape and trajectories
  are preserved. Sparks that overlap within one stream blend individually, so their combined
  highlight can differ. Flame tongues, wall fire, the ceiling smoke bank and heat shimmer
  retain their close-range layers and tuning.
- **Exterior fire.** The window and roof fire, embers and smoke already use instanced batches
  or point clouds with preset-dependent counts. The renderer sorts the transparent draw
  objects, with no per-particle sort. The facade's fire map now evaluates burn and soot once
  per contributing room and skips the texture upload when its input bytes match. Roof smoke
  cards, the smoke screen and fullscreen post FX remain potential fill costs.

Run the two labelled builds in a clean checkout. The baseline is main before this PR (the merge
base) with only the corrected benchmark harness from the PR applied on top, so both builds use the
same harness: `src/debug/bench.ts`, `src/boot.ts` and `src/core/loop.ts` (the `holdvisuals` flag)
and `e2e/gpu/palace-fire.gpu.ts`. Leave the forest baseline toggle off so that both runs use the
same forest settings. Once the PR is merged, use `BASE=<merge commit>^` and run `after` at the
merge commit instead.

```sh
git fetch origin main dev/task-021
PR=origin/dev/task-021
BASE=$(git merge-base origin/main "$PR")   # main before this PR
HARNESS="src/debug/bench.ts src/boot.ts src/core/loop.ts e2e/gpu/palace-fire.gpu.ts"
git switch --detach "$BASE"
git checkout "$PR" -- $HARNESS
pnpm install && pnpm build && PERF_LABEL=before KQ_E2E_PORT=5361 scripts/dev/heavy.sh --max-hold 15 -- pnpm exec playwright test -c playwright.gpu.config.ts e2e/gpu/palace-fire.gpu.ts --workers=1 --reporter=line
git restore --source=HEAD --staged --worktree -- $HARNESS
git switch --detach "$PR"
pnpm install && pnpm build && PERF_LABEL=after KQ_E2E_PORT=5361 scripts/dev/heavy.sh --max-hold 15 -- pnpm exec playwright test -c playwright.gpu.config.ts e2e/gpu/palace-fire.gpu.ts --workers=1 --reporter=line
```

The spec uses headed Chromium with ANGLE Metal, uncapped frame timing and a pixel ratio of 1.
Hoch and Mittel run at 1440 × 900. The 667 × 375 Niedrig profile uses touch and reduced motion.
The script calls `kq.bench` with 240 measured frames per view after at least 90 frames and eight
seconds of warm-up. It reports 239 frame intervals after dropping the first timing. Manual mode
freezes the simulation and forces fresh sun shadows. The front and plateau teleports take a
simulation step and check that room tracking clears the Corps de logis before warm-up. The palace
front, plateau and 1789 Festsaal are available through `only`, alongside the default nine scenes.

The two fire poses use the same camera sweep and hold the fire at 120 s during warm-up in both
builds. Each pose is measured once at 120 s and once with the fire schedule advancing by 1/60 s
before each measured render, through 124 s. The advancing run includes facade raster rewrites and
texture uploads when burn and soot bytes change. The `after` Hoch run checks each palace and fire
sample against the 16.7 ms target on the reference GPU.

Compare `test-results/palace-fire-gpu/{before,after}/{high,medium,low}.json` for frame p95 and
average, CPU p95, GPU time when available, calls and triangles. `scenes` contains the fixed fire
samples and the control views. `advancing` contains the second set of fire samples. Each fire
sample reports its clock range. Repeat the runs on an idle machine if the p95 varies.

Each still loads a fresh page with `?manual&holdvisuals`, sets the pose and advances visual time
by 80 renders of 0.1 s. Automatic renders have zero visual delta. The script then stops the loop
and takes the screenshot of the held frame. Compare the paired interior and exterior PNGs for
fire size, smoke, candle light, surface detail and window or door clipping. On a physical phone,
compare Niedrig on both builds at the same resolution and settings. Check the palace views and
fire in motion using touch and compare frame p95 and visual quality with reduced motion enabled.

| Hoch scene | Frame p95 before | Frame p95 after |
|---|---:|---:|
| `1793-07-festsaal-fire` | pending | pending |
| `1789-festsaal` | pending | pending |
| `1789-palace-front` | pending | pending |
| `1789-palace-plateau` | pending | pending |
| `1789-ehrenhof` | pending | pending |
| `1793-07-fire-outside` | pending | pending |
| `1793-07-festsaal-fire` (advancing) | pending | pending |
| `1793-07-fire-outside` (advancing) | pending | pending |
| `today-forest` (control) | pending | pending |

**Open: owner hardware acceptance (not done).** The agent sandbox could not start the preview
server (`listen EPERM`), so no paired GPU timings exist yet and the table above stays `pending`.
TASK-021 is not accepted until the owner, or a contributor with the reference machine, has:

1. run both commands above on the reference GPU and Hoch preset of §3.1a on an idle machine and
   filled the table from `test-results/palace-fire-gpu/{before,after}/high.json` (fixed and
   advancing samples); every `after` palace and fire row needs frame p95 ≤ 16.7 ms
   (`withinFrameTarget: true`);
2. compared the paired held stills from the same runs on Hoch and Mittel (fire size, smoke,
   candle light, surface detail, window and door clipping);
3. checked Niedrig on a physical phone on both builds (after each build above, run
   `pnpm preview --host` and open `http://<LAN IP>:5281/?q=low` on the phone; touch controls,
   reduced motion on) in the burning Festsaal,
   `1793-07` outside the palace and the 1789 palace views, with no p95 or visual regression.

If the 16.7 ms target is missed, isolate the remaining cost by timing
roof smoke, the interior smoke bank, the sun pass and the post passes independently before
changing effect density or detail by tier.
### 3.8 Minimap (TASK-015)

The minimap draws into a 144 × 144 Canvas 2D backing at about 10 Hz with zero additional 3D draw
calls. At the tour car park, the unit test asserts 36 submitted path segments and one footprint
fill and stroke per redraw. The bounds of one of the 103 building footprints intersect the view.
Bounds are cached and checked before each ring is submitted. The historical terrain layer uses one image
crop per redraw. The game paints one pixel per ground cell during minimap initialization or when the
player first enables it in settings. The first historical frame uses the cached canvas.
The sheet image comes from the same cache as Karte. Each tick reuses the view and marker coordinates.

`e2e/minimap.spec.ts` instruments the real context at the tour car park for ten warmed redraws. It
logs the Canvas 2D calls per redraw and the time between the first paper fill and the north label,
which covers draw submission and excludes browser compositing. The same spec logs the first era
change and historical redraw at 667 × 375 with touch emulation and low graphics. Run
`node --import tsx scripts/bench-minimap.ts` for a separate Node CPU benchmark with a stub context.
In the review checkout, that benchmark measured 7.988 ms to allocate and paint the 1,424,375-cell
terrain buffer and 0.010 ms per warmed present-day redraw. It excludes canvas upload and compositing.
A local headless run on 2026-11-28 (Apple Silicon, Chromium with ANGLE on SwiftShader, all six minimap
tests passed) logged 100 Canvas 2D calls and 0.040 ms of submission per warmed redraw at the tour car
park, about 0.4 ms per second at 10 Hz. At 667 × 375 touch, the cold era change took 18.700 ms, and the
first historical frame took 3061.6 ms in software rendering, of which the minimap's Canvas 2D submission was
0.200 ms. The rest of that frame is 3D work after the era change, not minimap cost.

### 3.8 Fixed-step and render hot paths (TASK-033, 2026-11-26)

`src/core/loop.ts` drives a 60 Hz simulation and a separately paced render callback. In
`src/boot.ts` each fixed step polls input through the player and systems. Each drawn frame runs
the camera, system overlays and world updates before the draw passes. The sweep prioritised work
that recurs on these paths, including frames where the camera or displayed UI stays still.

| Path | Finding and change |
|---|---|
| Terrain culling (`src/world/terrain.ts`, drawn frame) | A stationary view used to repeat the whole chunk scan and mark visible instance buffers for upload. Reuse the batches while the camera's view-projection matrix, position, far distance, LOD scale and detail eligibility match. Dataset replacement and relief installation invalidate the cache. The terrain test observes a full scan on the first update, zero box tests on the identical update and a new scan after a projection or LOD change. |
| Hunt overlay (`src/systems/hunt/overlay.ts`, drawn frame) | Cache arrow SVG nodes and recalculate positions when the angle, node or viewport changes. Compare the vignette opacity in integer thousandths before formatting it. In the reduced-motion test, 180 frames easing toward full alert used to write `0.750` 180 times and now make zero writes after the first `0.750`. A changed displayed value still writes once. |
| Wading (`src/player/player.ts`, fixed step) | Sample the proposed depth once. When it exceeds the wading limit, check the current depth to decide whether to block the move. Probe distinct axis positions only for blocked diagonal steps. Use the accepted probe for wading speed and `stats.inWater`. The tests count one query on a dry step, two on straight movement into the wading limit (previously four or five on the initial sweep), and three or four on blocked diagonal steps. |
| Input and flight (`src/player/input.ts`, `src/player/player.ts`, fixed step) | Polls return early for empty key sets and use precomputed virtual codes and direct binding checks. Virtual touch actions still work with remapped keys. Flight reuses one player-owned target vector. The previous flight update constructed one `Vector3` per flying step in source. |

Keep temporary math objects with their owner and reuse a query result within the step when its
inputs match. For work cached across frames, track every input that can change the result and
exercise both reuse and invalidation in tests. Compare DOM values at their written precision so
that a change invisible to the player does not trigger formatting or a style assignment.
Operation counts above come from unit tests and code inspection. Frame-time and garbage-collection
effects still need a browser profile.
### 3.8 Tour crowd (TASK-022)

The same character geometry and LOD bands apply on all presets. With all 15 visitors in view,
the loaded tour bodies cost 161 draws and 118,392 triangles per color pass at 10 m, and 161 draws
and 112,431 triangles at 20 m. These are body mesh counts from `tests/people.test.ts`. Relative to
`dev/task-016` the in-view mesh cost is +0 draws and +0 triangles at each distance. The guide
uses the smaller mesh at 20 m and the solid stand-ins skip the alpha-hash shader path.

Frustum culling stays active in the camera and shadow passes. The wider shared bounds can keep a
body drawn slightly longer at a frustum edge. Each skinned part and ghost depth twin also starts
with a mesh-local sphere for render-list sorting, avoiding CPU skinning on its first visible frame.
The maximum camera range stays at 60 m. The 58 m re-entry threshold prevents toggling near that
limit. The story also keeps the departing group
drawn during the Bussole beat while it is still within range. Phone frame times need a rendered
run.

### 3.9 Placed people, solid (TASK-092, 2026-11-28)

Story NPCs (`src/systems/npc/`) are drawn as solid rigged bodies on every preset instead of smoke
figures. Measured on the Apple M5 Pro (ANGLE Metal, headless Chromium, 1280×720, pixel ratio 1,
„Bildrate: unbegrenzt“, vsync off), 240 frames per row from `kq.perf()`, the same camera in the
Ehrenhof in 1789 (1226 / −1112, looking west) on `main` (f8a75ff; later commits
up to a1eba05 change docs only) and on the branch. „k1 people“
are all ten chapter 1 placements at their story positions; four of them stand within 60 m (the
Gardist at 14 m, the Lakai at 17 m, the gate Gardist at 31 m, Soll at 49 m). The last row is not a
story scene: all 16 roster figures in two rows 9 to 12 m ahead, as an upper bound.

| Preset | Scene | Draw calls before → after (peak) | Triangles before → after | CPU ms avg before → after | Frame ms avg / p95 before → after |
|---|---|---|---|---|---|
| Niedrig | court, no people | 89 → 89 | 387,508 → 387,508 | 1.34 → 1.35 | 1.51 / 2.4 → 1.52 / 2.5 |
| Niedrig | court, k1 people | 132 → 136 | 486,056 → 423,064 | 1.37 → 1.49 | 1.58 / 2.5 → 1.69 / 2.6 |
| Niedrig | 16 figures in view | 156 → 279 | 542,336 → 509,970 | 1.40 → 1.56 | 1.60 / 2.6 → 1.78 / 2.1 |
| Mittel | court, no people | 136 (158) → 136 (158) | 648,440 → 648,440 | 1.98 → 1.97 | 2.21 / 3.4 → 2.21 / 3.3 |
| Mittel | court, k1 people | 384 (406) → 207 (254) | 798,435 → 701,090 | 2.08 → 2.00 | 2.39 / 3.2 → 2.36 / 3.3 |
| Mittel | 16 figures in view | 548 (570) → 420 (538) | 891,755 → 829,366 | 2.53 → 3.01 | 2.79 / 3.2 → 3.30 / 4.3 |

- **Niedrig, the busiest story scene:** 136 draw calls against the budget of 300, +0.12 ms CPU and
  +0.11 ms frame time on this machine. The four people in range add 47 draws (about 12 each: the
  model's material slots plus hat and prop); the smoke figures added 43, because all ten were drawn
  at any distance (about 4 draws each). A solid body is not drawn beyond 60 m.
- **Mittel:** the scene is cheaper than before (384 → 207 draws, the peak back under 300). The ghost
  look drew every part twice (colour pass and depth pre-pass twin) for all ten figures at any
  distance; the solid look draws each part once, plus the shadow pass, within 60 m only.
- **Upper bound:** 16 solid figures in view cost about 190 draws per pass, the same as the 16 tour
  bodies (§2, `GROUP_BUDGET`). On Mittel with the shadow pass that peaks over the 300-call budget
  (538), as the ghost look did (570). The story places at most four people within 60 m of each
  other; a scene with more needs merged bodies or a tighter range first.
- Placed solid figures use alpha hash for their fade. People-API visitors use it within the
  third-person lens range. Stand-ins reuse their palette materials and the authored guide selects
  from shared opacity bands. Both draw through their existing geometry and cast whole shadows.
- Not measured: a mid-range laptop GPU and a phone. GPU time was not available (no timer query in
  this run). SwiftShader frame times are not meaningful (§2).

### 3.9 Hosted e2e memory (TASK-075, 2026-11-27)

The hosted e2e shards ran out of memory (16 GB) with two `chrome-headless` processes at 9 + 6 GB,
with and without trace recording.

Reproduced in a Linux container like the runner: 4 CPUs, Playwright 1.64.1 image,
chrome-headless-shell, ANGLE/SwiftShader, 640×360, Niedrig, no trace.

**Cause.** `kq.step` drew synchronously, and nothing paces those draws. A spec loop of
45 × `kq.step(1)` in one evaluate queues 45 frames for SwiftShader, which needs about 0.8 s per
frame. The renderer main thread then blocks in a GPU round trip (native code, so a CDP pause
never lands), and the SwiftShader threads use about 3.4 of the 4 CPUs.

While the renderer is blocked, the renderer and browser processes each grow by 28–40 MB/s. The
growth is in 2 MiB anonymous mappings (PartitionAlloc heap, not shared memory). The GPU process
stays at 300–380 MB. The memory drains once the main thread runs again.

**Browser.**

- Only chrome-headless-shell grows like this.
- Full Chromium in new-headless mode (`channel: 'chromium'`) stalls the same way but stays flat:
  renderer 540 MB, browser 200 MB.
- `--disable-gpu-compositing` does not help.
- Real-time play without `?manual` stays flat after boot (2 min of walking at about 1 fps).

**Fix** (`src/debug/stepGate.ts`). The step and press hooks draw only once a WebGL2 fence on
their previous draw has signalled. Otherwise they prepare the frame and queue a paint, as with
`?manual&faststep`. `kq.step(n, { draw: true })` forces a draw for render measurements.

Same container, same build otherwise:

| Run | Before | After |
| --- | --- | --- |
| 14 × 45 `kq.step(1)`, one evaluate each | batches 1.0–6.3 s, stall from batch 4 (> 70 s), renderer 1.4 → 2.9 GB and browser 1.2 → 2.5 GB in 50 s, still rising (with trace: container limit of 7 GB in 140 s) | all 14 batches; 3.2–7.6 s while the boot backlog drains, then 0.09–0.19 s; browser 2.7 → 0.17 GB, renderer settles at 1.5 GB |
| Camera sequence (3 × F-03 with shots, F-07 40 steps, 6 dodges) | screenshots 49–70 s (on the runner the growth started at F-07) | done in 144 s; F-07 0.2 s; screenshots 15–28 s; peaks renderer 2.9 GB, browser 0.9 GB, both drain |
| One `kq.step(1)` per evaluate | 45 steps in 76–101 s, renderer up to 4.0 GB | unchanged: the rAF loop's own full draws (every frame in `?manual` under WebDriver) pace it at about 1.6 fps; memory swings up to 3.3 GB / 1 GB and drains |

### 3.10 Foraging (TASK-090, 2026-11-28)

Cutting plants adds no meshes and no shader code. `GroundCover` and `NatureProps` read a list of
at most 48 mown circles (`src/world/vegetation/cuts.ts`) while they build their instance lists,
and rebuild once when the list changes: on a cut, on each of the two growth steps and when a
circle runs out. With the list empty the builders skip the lookup.

Measured with `e2e/gpu/forage.gpu.ts` on the Felsenpfad (Apple M5 Pro, ANGLE Metal, Hoch, 1,059
grass tufts and 197 ferns, bushes and flower clumps in the lists): `Nature.frame` takes 0.00 ms
on a frame without a change and 0.17 ms on average (0.5 ms at most) on a frame that rebuilds
after a cut, with 19 circles active. A swing triggers at most one rebuild.

Draw calls: none while nothing flies. A chestnut in flight is one small mesh (at most four), the
trail and the aim arc are one point list each, the landing ring one mesh, and all leaves, shell
bits and drops share one instanced pool of 160 two-triangle cards.

Niedrig draws no forest-floor props, so the nearest plants the staff can cut (at most 48 within
20 m) show as broad-leaved clumps in one extra instanced layer of the ground cover: one draw and
at most 4,224 triangles, no asset request, rebuilt after every 4 m walked or a change of the cut
list. In the past eras, where Niedrig has no ground cover, this layer is the only one drawn.
### 3.10 Turning the view: light and shadow (TASK-088, 2026-11-28)

Owner report: „a visual bug sometimes when the player rotates (light/darker)“. Measured with the
turn sweep (§2) on an Apple M5 Pro (ANGLE Metal, headless Chromium, 1280 × 720, `?manual`, so
the shadow map is drawn every frame). Before is `f8a75ff7`. „Largest step“ is the largest change
of the frame's mean display luminance (0..255) between two neighbouring 2° yaws in any of the
three passes, not counting steps in which a wall or a slope moved the lens; a typical step is
0.2–0.4. „Haze“ is the range of `uUnderCanopy` over the turn.

| Place | Tier | Largest step before | after | Haze before | after | Triangles avg / peak before | after | Shadow pass avg before | after |
|---|---|---|---|---|---|---|---|---|---|
| Car park | Mittel | 1.4 at 164° | 1.4 | 0.45–0.50 | 0.45 | 0.85 / 1.01 M | 0.84 / 0.98 M | 206 k | 196 k |
| Felsenpfad | Mittel | **7.6** at 110° | **3.1** | 1.00 | 1.00 | 1.17 / 1.29 M | 1.17 / 1.30 M | 348 k | 350 k |
| Weiher | Mittel | **15.8** at 330° | **2.3** | 1.00 | 1.00 | 0.71 / 0.76 M | 0.69 / 0.76 M | 167 k | 151 k |
| Quelle | Mittel | **5.6** at 106° | **1.5** | 1.00 | 1.00 | 1.12 / 1.30 M | 1.12 / 1.23 M | 371 k | 366 k |
| Palace plateau | Mittel | **28.8** at 110° | **1.1** | 0.45 | 0.45 | 1.10 / 1.17 M | 1.09 / 1.17 M | 325 k | 313 k |
| Forest at the corps de logis | Mittel | **11.9** at 330° | **1.6** | 1.00 | 1.00 | 1.05 / 1.13 M | 1.05 / 1.12 M | 311 k | 303 k |
| Forest edge (1216 / −1052) | Mittel | **11.5** at 132° | **1.9** | 0.51–1.00 | 0.69 | 1.06 / 1.14 M | 1.04 / 1.11 M | 314 k | 295 k |
| 1789 Ehrenhof | Mittel | 0.7 at 172° | 0.7 | 0.45 | 0.45 | 0.85 / 1.02 M | 0.85 / 1.02 M | 253 k | 253 k |
| 1789 forest edge (912 / −616) | Mittel | 3.3 at 302° | 3.3 | 0.51–1.00 | 0.94 | 0.87 / 1.21 M | 0.86 / 1.18 M | 157 k | 154 k |
| Car park | Hoch | 1.4 at 164° | 1.4 | 0.45–0.50 | 0.45 | 1.29 / 1.50 M | 1.27 / 1.45 M | 327 k | 310 k |
| Felsenpfad | Hoch | **7.7** at 110° | **3.1** | 1.00 | 1.00 | 1.67 / 1.85 M | 1.67 / 1.88 M | 526 k | 529 k |
| Weiher | Hoch | **15.8** at 330° | **2.0** | 1.00 | 1.00 | 1.33 / 1.80 M | 1.31 / 1.79 M | 286 k | 268 k |
| Quelle | Hoch | **10.5** at 342° | **1.2** | 1.00 | 1.00 | 1.59 / 1.87 M | 1.58 / 1.77 M | 523 k | 513 k |
| Palace plateau | Hoch | **28.5** at 330° | **1.2** | 0.45 | 0.45 | 1.72 / 1.89 M | 1.73 / 1.93 M | 510 k | 515 k |
| Forest at the corps de logis | Hoch | **11.7** at 330° | **1.6** | 1.00 | 1.00 | 1.54 / 1.66 M | 1.52 / 1.59 M | 480 k | 462 k |
| Forest edge (1216 / −1052) | Hoch | **11.7** at 132° | **2.2** | 0.51–1.00 | 0.69 | 1.55 / 1.66 M | 1.54 / 1.62 M | 468 k | 458 k |
| 1789 Ehrenhof | Hoch | 0.7 at 318° | 0.7 | 0.45 | 0.45 | 1.19 / 1.38 M | 1.19 / 1.38 M | 268 k | 268 k |
| 1789 forest edge (912 / −616) | Hoch | 3.4 at 302° | 3.4 | 0.51–1.00 | 0.94 | 1.21 / 1.56 M | 1.21 / 1.52 M | 206 k | 209 k |
| Palace plateau | Niedrig | 0.8 at 198° | 0.8 | 0.45 | 0.45 | 257 / 292 k | 257 / 292 k | – | – |
| Forest edge (1216 / −1052) | Niedrig | 2.8 at 190° | 1.5 | 0.51–1.00 | 0.69 | 258 / 294 k | 258 / 294 k | – | – |
| 1796 forest edge | Niedrig | 2.7 at 100° | 1.4 | 0.51–1.00 | 0.94 | 351 / 614 k | 351 / 614 k | – | – |

Three causes:

1. **Trees out of view stopped casting** (Mittel and Hoch). The forest rebuilds its instance
   lists for the view sector after every 20° of a turn, and the caster lists were filled from the
   same cut. Under the 19° sun a tree behind the camera shades the ground in front of it, so
   each rebuild switched those shadows on or off: one frame, 90–110° either side of the sun's
   azimuth, on the plateau a quarter of the frame's brightness (the ground alone 63 of 255).
   Now a tree the picture leaves out stays a caster while its shadow can fall into the shadow
   box and into the picture.
2. **Casters were picked by a disc of box + 30 m** (Mittel and Hoch). A 25 m tree throws its
   shadow 70 m, so trees on the sun's side joined and left the casters with their shadow well
   inside the box, as the box moves with the view: after 1 was fixed, a 10 m patch in front of
   the player still flashed (plateau, 1.6). Now a tree casts while its shadow, foot to tip,
   comes within the box's radius plus a crown (`castGap`).
3. **The haze under the trees followed the lens** (all tiers). The lens circles the character
   3.6 m out; at a forest edge a turn on the spot moved the haze between 0.5 and 1.0, eased over
   about a second (89 such spots on a 4 m grid of the present-day paths; open against closed
   cover is 2–8 of 255 on the same frame). Now it is taken where the character stands.

Frame cost. The casters added by 1 are a fifth of the shadow pass where the sun stands behind
the camera (Hoch, plateau: 510 k → 623 k triangles in the pass on average over the turn). Two
things pay for them. Trees down-sun of the box, and trees whose shadow points away behind the
camera, are no longer drawn. And the casters turn into impostors from 60 · k m instead of the
picture's 72 (`CAST_N1`): look pairs at seven views per tier, same instant and camera, differ by
0.03–0.5 of 255 on average and in 0.06–1.5 % of the pixels by more than 12 per channel; side by
side the pictures cannot be told apart. Over the seven present-day places the frame draws 1.525 M →
1.516 M triangles on Hoch (shadow pass 446 k → 436 k) and 1.009 M → 0.999 M on Mittel (292 k →
282 k); the largest peak is 1.89 M → 1.93 M on Hoch (plateau, sun at the back) and unchanged on
Mittel. Niedrig has no shadow pass and draws what it drew. Draw calls are the same within one.

Frame time from `kq.bench` (`TURN_BENCH=1`: uncapped, the shadow map every frame), baseline and
branch alternately inside one hold of the exclusive lane, three rounds on Hoch and two on Mittel
(mean frame ms / GPU timer ms):

| Scene | Hoch before | after | Mittel before | after |
|---|---|---|---|---|
| today-forest (turns 160° in the forest) | 4.10 / 10.3 | 4.15 / 10.2 | 2.71 / 5.5 | 2.66 / 5.7 |
| today-fly | 3.03 / 9.2 | 2.99 / 8.7 | 2.29 / 6.5 | 2.23 / 6.4 |
| 1789-fly | 2.40 / 5.6 | 2.43 / 5.4 | 1.99 / 4.7 | 2.03 / 4.9 |
| 1789-ehrenhof | 2.51 / 5.3 | 2.56 / 5.2 | 1.88 / 3.6 | 1.89 / 3.6 |
| 1796-ruin | 3.54 / 7.9 | 3.54 / 7.8 | 2.14 / 4.6 | 2.16 / 4.5 |

The rounds of one build agree to about 0.1 ms, and so do the two builds. Runs in separate holds do
not: the same scene with identical work (1789 Ehrenhof) measured 2.5 ms and 3.9 ms an hour apart
on the shared machine, so a before / after has to be interleaved like this.

What is left are steps of the scene itself, the same before and after: the lens cutting in
where its boom meets the spring house's wall or the ravine's slope at the Quelle (up to 30 in
1789, when the character then fills the frame), a trunk at the lens dithered away (the forest
edges, 3–4), a signpost leaving the frame's corner at the Felsenpfad (3.1), the sun or a quest
beacon entering the view (1–2).

### 3.11 Tour view: the lens fade with 16 people (TASK-230, 2026-12-03)

Round sixteen, on the real GPU (Apple M5 Pro, ANGLE Metal, the desktop Chrome, 1720×1232 canvas
pixels, Hoch): the tour group is 15 visitors and the guide. People at the third-person lens, or
between it and the character, are not drawn (`lensDistance` / `lensFade` in npc/look.ts).
A body that is not drawn keeps its mesh, its material and its draw call (opacity 0 with alpha
hash discards every fragment; the shadow pass draws it whole), so the fade adds no draws, no
materials and no allocation per frame.

Frame time with and without the fade, measured interleaved in the same session: ten or more
alternating batches of 24–30 frames each, every frame finished on the GPU before the next one
(`readPixels` of one pixel after the draw), so the figures are the cost of a whole frame without
the 60 Hz cap, not a frame rate. The machine was shared with another GPU session while this ran;
only the difference between the two columns means anything.

| Scene | Fade on: median / mean ms | Fade off: median / mean ms | Draw calls on / off | People at the lens (not drawn / fading) |
|---|---|---|---|---|
| Quelle stop, the group standing round the guide, camera in the gathering | 28.1 / 30.8 | 29.1 / 28.4 | 404 / 404 | 2 / 1 |
| Walk from the car park, the player inside the two files | 26.2 / 27.2 | 28.1 / 30.4 | 435–497 / 412–496 (the same scene moving) | 0–1 / 0–3 |

The two columns agree within the spread of the batches (a batch varied by 20 % and more with the
other session's load). Triangles per frame are identical in the standing scene (1,575,277). In
free play on a walk, main-thread time per frame was 5.5–5.8 ms with the fade and 5.4–5.9 ms
without (`kq.perf()`, four alternating windows of 240 frames each).

The camera's low-prop pass costs one comparison per set-dressing solid and probe; the tour dogs'
heel places are two reused objects and a centroid over at most 15 visitors per tick.

## 4. Loading

On the fresh present-day title, the historic palace mesh and the architecture pairs for ashlar,
clay tiles, parquet, marble, finished wood and cobbles wait until play starts. The title keeps
present-day terrain, trees, props and surfaces at the selected preset. Karlsberger Hof's bench and
wayfinder use the opening wood and sandstone layers. Mittel and Hoch fill the remaining slots of
their texture arrays in the background. Niedrig uses flat architecture shading. The historic
title and skip-title paths request their visible assets eagerly.

The Hoch run from PR #35 transferred **26,753,846 bytes** before the first input. The palace mesh
accounted for 4,373,227 bytes and the six surface pairs for 2,550,738 bytes in that file list.
Subtracting those URLs leaves **19,829,881 bytes** against the strict 20 MiB gate. A new
Playwright run for slice 4 measured **19,830,220 bytes** on Hoch.

The castle understory streams after the title on entry to the present-day world. It imports the
slice 5 plateau module to reuse its dry-verge filter and reserve the prop footprints. The plateau
prop mesh and colliders still build within 100 m of the plateau. Both modules use path and terrain
data already in memory. Run the byte spec with `PERF_LOAD_QUALITY=high` to check request timing
for both scenery chunks and the strict 20 MiB cap.

### Earlier loading measurements

These measurements predate TASK-008 slice 4. They used `e2e/perf.spec.ts` on a localhost preview
build with a cold cache and SwiftShader.

| | before | after |
|---|---|---|
| Bytes until the title takes input | 9.15 MB (palace awaited) | **4.5 MB** critical; the palace (4.6 MB) streams in parallel and is not awaited |
| Total fetched while the title shows | 8.73 MiB (9.15 MB) | 9.15 MB (same files) |
| Title ready | 557 ms | 507 ms (local; the gain grows with slower connections, where the 4.6 MB palace no longer blocks) |
| Progress | text only | bar with streamed byte progress of the four terrain rasters (`role=progressbar`) |

Timeline (marks in `window.__kqReady`, after): boot 26 ms → data 108 ms → world 362 ms → systems
500 ms → ready 507 ms; palace 507 ms. Largest files: palace `buildings.glb` 4.6 MB, `h2025` 1.4 MB,
`canopy` 1.1 MB, `h1789` 1.0 MB, main JS 285 KB gzip, four fonts 250 KB.

At boot, `renderer.compileAsync(scene, camera)` warms the current scene into the post target
(parallel compile where the driver offers `KHR_parallel_shader_compile`). The era shift's idle
warm-up prepares the deferred palace after it has loaded (§3.6). Under WebDriver, `?warm` enables
boot shader warm-up.

## 5. Graphics presets and the auto-downgrade

The first automatic graphics change in a session names the game as the source and points to the Graphics control under Settings → Picture & Performance. Later automatic adjustments in that session stay quiet.

`src/render/quality.ts`. Settings → Bild & Leistung → Grafik: Niedrig / Mittel / Hoch.

| | Niedrig | Mittel | Hoch |
|---|---|---|---|
| Max pixel ratio | 1 | 1 (was 1.25) | 1.25 (was 1.5) |
| MSAA | off | 2× | 4× |
| Terrain LOD distance | 0.6 | 0.8 | 1 (200 / 450 / 1000 m) |
| Tree rings near / far | 110 / 480 m | 140 / 600 m | 170 / 700 m |
| Sun shadow map | none | 1024², re-used every 2nd frame | 2048², re-used every 2nd frame |
| fx particles | low | high | high |
| Point cloud (Röntgenblick) | sparser | full | full |
| Ground cover radius | 14 m, present day | 21 m | 30 m |
| Present-day terrain shading | 2 m | 1 m near the tour and palace | 1 m near the tour and palace |

Niedrig samples one ground-cover candidate per square metre and caps the visible list at 128
10-blade grass tufts, 16 reed clumps and 8 flowers. With all three caps filled, the procedural meshes
submit three draws and 11,088 triangles. The layer is excluded from shadow and reflection passes
and adds no asset requests.

The optional 896 × 832 DGM1 crop streams once after play starts on Mittel or Hoch. It uses
1,816,196 compressed bytes and one mipmapped RGBA8 texture (about 3.8 MiB including mipmaps).
The terrain pass uses up to one additional filtered texture read per fragment in the blend, with
zero extra geometry, draw calls or render passes. The blend fades across the outer 16 m of the
crop, from 45 m to 100 m from the camera and through the shallow shore. Historic eras and survey
overlays use the base surface; Niedrig skips the detail read and a Niedrig-only session skips the
request. The 2 m heightfield still supplies geometry and collision on all three presets.

- **Bildrate** 30 / **60** / unbegrenzt (default 60): the most frames a second while playing
  (`core/loop.ts` `FramePacer`: on a 120 Hz screen 60 draws every 2nd display frame with even
  spacing, 30 every 4th). The fixed 60 Hz simulation does not depend on it.
- **Energiesparen** (off by default): 30 fps, pixel ratio ≤ 1, no AO, no planar water
  reflection, on top of any preset. On battery (Battery API, Chromium only) a toast suggests it
  once, 15 s after the start; nothing switches by itself.
- **Planar water reflection** (Hoch only): the nearest body on screen within 150 m, fading to
  the tree-line band from 105 m; re-rendered on the frames that re-use the shadow map (§3.4).
- **Shadow re-use**: a frame keeps the last shadow map only while it is still exact: the focus
  moved less than ¾ of a texel (walking 3.2 m/s = 5.3 cm a 60 fps frame keeps it on Hoch and
  Mittel; sprinting 6.2 m/s = 10.3 cm re-renders), the sun did not turn, the map is ≤ 25 ms old
  (so at 30 fps every frame re-renders), and never in a fight or in bullet time.

- **Auflösung der 3D-Ansicht** (50–100 %) scales the 3D resolution under the preset's pixel-ratio cap; the UI
  stays sharp.
- Moving between displays reapplies the tier and resolution scale at the new pixel density.
  Resizing sets the canvas size and pixel ratio in one drawing-buffer update, skips unchanged
  sizes, and updates the camera and post targets together. An empty viewport keeps its last valid
  projection until it has a size again.
- After WebGL context restoration, even a held view requests a frame. That frame bakes the model
  trees' impostor atlas again (Mittel and Hoch; deferred until the trees are shown), rebuilds the
  current sky lighting before the water reflection samples it, and refreshes active shadow and
  water maps. GPU timing starts with fresh queries.
- Bloom on Mittel and Hoch adds each blurred level back onto the finer image. FX use the low
  particle budget for a low session override or first-run device tier. Changing the tier during
  the Steinfraß resizes its dust and adjusts the ruin grains at the current meter at once. Its
  terrain cloud is rebuilt in 2 ms slices per frame while the previous cloud stays visible.
- **First run** guesses a preset from the GPU name (`WEBGL_debug_renderer_info`): software
  rasterisers, phones and tablets → Niedrig; Intel / AMD integrated → Mittel; else Hoch.
- **Grafik automatisch anpassen** (on by default): when the average frame time stays above 25 ms for six
  seconds in a row while playing, the preset goes one step down (Hoch → Mittel → Niedrig → 75 %
  resolution), with a toast saying so. Stalls ≥ 250 ms (shader compiles, loading rooms, tab
  switches), era shifts and the first seconds are ignored. A pause breaks the slow-play streak. Off under WebDriver, `?manual` and
  in bullet time. Under a 30 fps cap the threshold is 1.25 × 33 ms (`slowMsFor`), so the cap's
  own frame time does not count as slow.

### 5.1 Render pacing and the fan round (2026-11-20)

Owner report: the laptop fans get loud (MacBook Pro M-series, 120 Hz ProMotion). Causes
(research of the same day): no frame cap (Chrome renders at 120 Hz), rendering never idled
(title, menus and bullet time drew at the full rate), Hoch at pixel ratio 1.5, the shadow map
re-rendered every frame. What changed:

1. **Frame cap** „Bildrate“ (default 60), see above.
2. **Idle rendering** (`renderRate`, docs/ARCHITECTURE.md §3): title ≤ 30 fps; pause menu,
   journal, map, cards and other "still" panels draw once and hold the frame; dialogue and other
   live panels 15 fps after a 1.5 s settle; bullet time only on request (pilot frames, `kq.step`,
   `screenshotReady`, hooks, real input); hidden tab nothing and the AudioContext suspended; the
   rAF loop parks while it has nothing to do.
3. **Pixel-ratio caps** Hoch 1.25, Mittel 1.
4. **Shadow re-use** every 2nd frame on every tier with shadows (Hoch and Mittel; Niedrig has none).
5. **Energiesparen**, see above.

The browser regression check waits for queued redraws to drain and observes the draw counter over
60 animation callbacks. Pause and bullet time hold the last frame: at most two draws from
asynchronous requests (a streamed asset, the delayed camera-zoom save) may fall in the window,
while a redraw on every callback fails. Leaving bullet time must produce further draws after the
badge redraw.

Measured on the real GPU (Apple M5 Pro, ANGLE Metal, headless Chromium, 1512 × 982 at device
pixel ratio 2 like a 14" MacBook Pro, `--disable-gpu-vsync --disable-frame-rate-limit` so the
GPU, not a display, limits the rate; script `measure.mjs` in the session scratchpad, `?idle`
gives the player's policy under automation). Before = `02340f5`. The machine was shared with
another session's GPU work, so single numbers vary by ±10 %; ratios hold.

| View | Before: renders/s | After: renders/s | After, „unbegrenzt“: fps |
|---|---:|---:|---:|
| Title, Hoch | 53 (GPU-bound) | **30** | – (title stays ≤ 30) |
| Title, Mittel | 73 (GPU-bound) | **30** | – |
| Densest forest (1632 / −1640), Hoch | 66 (GPU-bound) | **60** | 87 (+32 %) |
| Densest forest, Mittel | 108 (GPU-bound) | **60** | 129 (+19 %) |
| Pause menu over the forest, Hoch | 65 | **0** (frame held) | |
| Journal, Hoch | 69 | **0** | |
| Bullet time (`kq.pilot.bulletTime(true)`), idle | 66 | **0** | |
| Bullet time, one `act` with 3 frames / `screenshotReady()` | 3 / 3 | 3 / 3 | |

- GPU load at the 60 cap, estimated as renders/s ÷ uncapped fps: Hoch ≈ 69 %, Mittel ≈ 47 %
  (before: 100 % on every view, menus included; on a 120 Hz screen Mittel would have drawn 108
  frames a second).
- `kq.perf()` in the forest at the cap: frame 16.7 ms avg, CPU of the render callback 1.8 ms
  (before 14.9 ms: the callback blocked on a saturated GPU).
- Pixel ratio: Hoch draws 1890 × 1227 instead of 2268 × 1473 (−31 % pixels), Mittel 1512 × 982
  instead of 1890 × 1227 (−36 %).
- Shadow re-use, standing in the forest at 60 fps: 50 % of the shadow passes skipped.
- **No visible shadow swimming** (checked on the real GPU, script `swim.mjs`): the same walking
  frame drawn with the re-used and with a fresh map. Static shadows (buildings, trees) are
  identical, pixel for pixel; only the walking avatar's own shadow lags (≤ 0.11 % of pixels
  differ by more than 12 / 255, max 58 / 255), invisible at 1:1. Sprinting re-renders every
  frame (0 differing pixels).
- Not measured here: a real 120 Hz display (headless has none; `tests/core.test.ts` checks the
  pattern for 120 / 60 / 144 / 50 Hz with jitter), Safari (60 Hz rAF by default anyway).

## 6. Accessibility settings

Settings page (`src/ui/settings.ts`): five sections with a sticky jump bar (Spiel, Steuerung,
Bild & Leistung, Barrierefreiheit, Ton), every control labelled (`<label for>`), sliders announce
their value (`aria-valuetext`), help text under rows that need it, Tab/Shift+Tab stay inside the
open dialog, visible focus outlines.

| Setting | Effect |
|---|---|
| Sanfter Modus | slower pack, no knock-downs, thinner smoke, finds kept (with explanation) |
| Maus-Y / Maus-X umkehren, Mausempfindlichkeit, Sichtfeld | camera |
| Tastenbelegung | remap every action (physical keys, layout-aware names via the Keyboard Map API), × removes a key, reset; keyboard look on Komma / Punkt / Bild↑ / Bild↓ / Numpad 4 6 8 2 (play without a mouse) |
| Untertitelgröße klein / mittel / groß / sehr groß, Untertitel-Hintergrund 0–100 % | subtitles readable on any scene |
| Keine Lichtblitze | era-shift flash, fire collapse flashes, candle and fire flicker damped to ≤ 25 % (default from `prefers-reduced-motion`) |
| Weniger Bewegung | no head bob, calm transitions (existing) |
| Kontrastreiche Anzeige | solid dark backings behind every HUD element, larger crosshair, bolder text (default from `prefers-contrast: more`) |
| Farbenblind-sichere Farben | relief scan in Okabe-Ito blue ↔ orange instead of blue ↔ red |
| Gesamtlautstärke, Musik, Geräusche, Stimmen, Umgebung | voices (dialogue, echo whispers) on their own bus; the music slider now also drives the dread drone |

Pause → Steuerung reads the effective bindings each time it opens. It shares the settings
editor's layout-aware labels for printable keys and localized names for control keys. It shows
alternate keys and unbound actions, including the survey tools. Movement and keyboard look
retain their direction groups. Relief cycling lists Umschalt chords and marks a bound Shift key
as a standalone reverse shortcut. Escape is the fixed Pause key. Resetting the editor restores
the current defaults in the reference.

## 7. Known gaps

- No measurement on a real mid-range laptop (Intel Iris Xe / AMD 680M); the Mittel/Niedrig guess
  for those GPUs is a heuristic, the auto-downgrade is the safety net.
- GPU timer numbers on Apple silicon are noisy (DVFS); compare triangles/calls first.
- The palace fragment shader (fbm stone and roof detail) is the largest remaining GPU cost in
  1789 views; not optimised this round.
- Chapter content packs are bundled into the story chunk (~100 KB gzip), not lazy-loaded per
  chapter.
- The shader warm-up cannot be verified headless (SwiftShader compiles serially).
- Fan round leftovers (research 2026-11-20, wins 6–8): the auto-downgrade still reads only frame
  time (no missed-frame or thermal signal, never steps back up); the first-run guess still gives
  Apple GPUs Hoch; no dynamic resolution. A live dialogue renders 15 fps after its 1.5 s settle:
  NPC idle motion behind the panel looks a little stepped.
- Later / parked: the GPU/driver-side part of the era-shift stall (§3.6). Around the midpoint,
  one or two frames take about 100 ms with only 4–8 ms of CPU render time. That is likely Metal
  creating pipeline states for new vertex layouts or blend states, which compiling programs ahead
  does not cover. At shift end (t ≈ 3.5 s), 36 `texSubImage2D` calls take 68–91 ms; the texture
  is not identified yet. Not measured further; it needs a GPU-side trace.


### Deer and shutter work (2026-11-29)

The animals runtime reuses its herd stepper, input, event buffer and follow-ref
map. Deer reuse their gaze coordinates, and body sync visits the two animal
lists directly. Event objects still carry each actual state change.

A shutter visibility target is 180 px high. The live photo path attempts a
pixel measurement at most once every 1.5 seconds and stops issuing further
passes when a synchronous render/readback crosses 64 ms. Further shots in that
session use sight rays. The overshoot of one already-issued WebGL pass is
included in the measured duration. This policy was tested with a simulated
slow readback. Device GPU time remains unmeasured.


## Campaign wayfinding fixtures

The five route-heavy campaign suites share the decoded terrain, palace shell, indoor plans,
building inputs and light grids within each test file. Each traversal still gets its own player
and navigation state, and each world gets fresh collision overlays, fire state and save state.
The route assertions continue to use the shipped collision geometry.
