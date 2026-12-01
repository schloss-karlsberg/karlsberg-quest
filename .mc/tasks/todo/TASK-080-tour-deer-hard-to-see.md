---
id: TASK-080
aliases:
- TASK-080
title: Tour deer are hard to see from the sneak path
slug: tour-deer-hard-to-see
status: review
priority: 3
owner: ''
projects: []
customers: []
tags:
- dev
- tour
- photo
- ux
sprint: ''
milestone: ''
depends_on: []
due_date: ''
created: 2026-11-27
updated: 2026-11-30
---

# Tour deer are hard to see from the sneak path

## Round thirteen (2026-12-01, PR #196)

- Done: the stop's clocks stand still while photo mode is open and for 25 s after it closes; it
  never ends or moves the player under the lens (`photo` condition, `tests/tour-deer-photo-timer.test.ts`).
- Done: darker grey-brown coat (luminance below the haze) with the white rump patch for contrast.
- Measured on SwiftShader: no terrain ridge between the stop or the 15 m point and the glade; the
  pair is 0.7 m tall and reads as two small shapes at 15 m at 1×. From the marker approach the
  third-person avatar stands right on the camera's line to them.
- Left for a model pass: a real roe model (the stand-in is a scaled horse rig) with a readable
  silhouette at 15–30 m, and a check of the deer under fog on a real GPU.

## Current work

- Check same-era load during the deer cinematic for a camera-angle overwrite.
- Check flight feedback from the viewfinder and the retry tip beside the shutter on short touch screens.
- Measure shutter visibility on a slow GPU and check the herd-step allocations.

## Goal

Found in the finish-line playtest (2026-11-27, main 6796810, real GPU, desktop 1309x688). The
roe doe and fawn are the tour's first wow moment. From the sneak path (11 to 14 m, the path is
about 2 m above them) the grey, grazing animals are almost invisible: in third person and in the
viewfinder at 1× they read as two small grey rocks among the ferns inside the objective ring.
Only at 2× zoom did they read as deer (screenshot below). A first-time player sees a marker ring
with "nothing" in it, and the game's own „Tipp“ toast appears.

The bodies were present in the scene. The problems were the view at hand-back, nearby props,
the visibility check at the shutter, and reactions that were hard to read from the path.

## Acceptance criteria

- [x] The `reh` cinematic hands the view back facing the doe and the animal waymark sits above her.
- [x] The grey winter coat has a visible white rump patch and no spots.
- [x] The pair grazes in the 8.5 m clearing at 698 / −773, with a clip-only vigilance glance.
- [x] The photo counts the pixels visible from the placed lens. A hidden pair scores „Verdeckt“
  with a German tip. A clear 1× shot at about 12 m can earn two stars.
- [x] The doe looks up at the player, steps aside, then flees if pressed. A flight prefers open
  ground and starts a 60 s retry window.
- [x] A chestnut landing nearby turns their heads for 8 s. A hit makes both flee.

## Plan
_Status: approved 2026-11-28_

- [x] Merge main and then the contributor’s branch, keeping both parents in history.
- [x] Keep @kniest94’s camera hand-back, seeded grazing glance, winter rump patch, waymark lift
  and route builder support for `slots` and `clear`. Replace the duplicate clearing and head lift.
- [x] Keep the staged reaction above the vigilance glance in pose priority. Use the route’s
  `clear` circle for the glade and the resulting prop scatter when scoring flight endpoints.
- [x] Keep the visibility pass and card tips, flight captions and retry, and chestnut reactions.
  Check that position at hand-back is beyond the notice radius and the pixel pass waits for the lens.
- [x] Regenerate the route stop and keep the authored Felsen slots and TASK-087 spring approach.

## Progress

- The first glance starts within 45 m, lasts 2 s and repeats after a 7–11 s grazing interval seeded
  per deer. The fawn mirrors the doe. Once alert, the staged gaze and pose take over.
- An upright approach triggers the head-up caption at about 27 m in clear sight. At the stop itself
  the player is about 36 m away. An unhurried player outside 20 m is watched. A flight gets the
  takeoff caption and story feedback. The deer look toward a nearby chestnut and flee from a hit.
- For drawn subjects, the pixel pass measures once per shutter. Below 35% visible is „Verdeckt“.
  The third star requires 70% visible, enough size in the frame and close range for both deer.
- Local gates passed on 2026-11-28 (2,963 unit tests passed, 17 todo, 0 failed). Playwright
  listed 19 tests across the animals, tour slice and photo specs. Browser execution is pending.
- Combined PR: https://github.com/schloss-karlsberg/karlsberg-quest/pull/152
- Contributor PR: https://github.com/schloss-karlsberg/karlsberg-quest/pull/155

## Review follow-ups

- A same-era load during a cinematic can restore pre-shot look angles over the saved view.
- The flight caption is invisible while the viewfinder is up.
- The photo card tip may overlap the shutter on short touch screens.
- Shutter visibility measurement cost on slow GPUs is unmeasured.
- The herd step allocates each tick.

## Nov 29 follow-up

- Same-era loads dismiss the outgoing camera shot and keep the loaded view. The
  flight caption stays visible in the finder. The short touch result card has a
  dedicated clear corner. Reused herd step scratch and gaze storage remove hot-loop
  temporary collections and gaze objects.
- The shutter caps GPU attempts at one per 1.5 s, uses a half-height target, and
  falls back to rays after a 64 ms pass budget. Tests model the slow readback and
  verify scene restoration. Measure the first shutter on a slower device.
- A phone-sized game preview reproduced visitors blocking the glade approach.
  The deer beat now gathers them east of the guide. The crowd regression checks the
  approach and cinematic sightlines plus the held departure to the dam.

- Package PR [#165](https://github.com/schloss-karlsberg/karlsberg-quest/pull/165).

## Current starting point (2026-11-30)

PR #152 (`6393430d`) and the follow-ups in #165 and #167 landed. The glade, winter models,
reaction priority, same-era camera hand-back, touch feedback and photo scoring are covered by
`tests/animals-deer.test.ts`, `tests/campaign-wayfinding.test.ts`, `tests/photo-visibility.test.ts`
and the deer camera case in `e2e/tour-slice.spec.ts`. The first real shutter sample is still open
in TASK-202. If it hitches, measure the readback and the fallback separately in
`src/systems/photo/visibility.ts` (64 ms budget). If the glade is obscured from the live view,
start with the `reh` stop in `scripts/content-build/routes/p-fuehrung.spec.json` and the `reh` cinematic
in `src/systems/cinematic/`. Preserve the current downhill sightline and flight behavior.
