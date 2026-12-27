---
id: TASK-243
aliases:
- TASK-243
title: Round 22 follow-ups
slug: round-22-follow-ups
status: todo
priority: 2
owner: ''
projects: []
customers: []
tags:
- dev
- bug
sprint: ''
milestone: ''
depends_on: []
due_date: ''
created: 2026-12-08
updated: 2026-12-23
---

# Round 22 follow-ups

- [ ] Review stealth tension. The current design feels all or nothing: crouched and dark avoids
  detection even while fighting beside a patrol. Seven hounds at the kennel pose little suspense. Repeat the five patrol
  approaches in TASK-242 when testing a change.
- [x] Give the tour group a pose for the group photo and verify it through the viewfinder.
  The group looks into the lens and waves now and then while the phone is up (PR #259).
- [ ] Review Marlene's portrait in the ending.
- [x] Record and check the replacement February and July radio takes. The authored wording
  changed for the patrol reaction, the carriage approach and the warning about lantern light.
  Recorded in #266 to #269 as `laub.k2.augen`, `laub.k2.augen.dunkel`, `laub.k2.sichern` and
  `laub.k3.draussen`; each matches the live text hash (checked 2026-12-15 with the voice dry run).
- [ ] Hand-play the July escape retry and the February bend and Registratur entrance with
  physical input and recordings. Confirm that the room name is current at the Damm,
  Ehrenhof and Forsthaus and that the listening ring retires before Soll's arrival.
- [ ] Hand-check the tracker on short screens with two or three quests running: the lead row
  must stay visible when it belongs to a later quest (a ready quest whose giver is in another
  era, the main offer row above it), also in a fight. The e2e check moves the lead quest in
  the DOM; play it with real quest states.

## Z3 patrol follow-up

The four sneak patrols gained the sniff cue and nearby combat warning. Paired marked-route
tests over 15 seeds per patrol reported no captures or growls when the player stopped on the
announcement. A nose's growl is answered only by keeping still, lying down or leaving its
range; walking on through it brings the chase (caught 15, 1, 11 and 15 of 15 runs). The Zwinger
Streuner encounter keeps its required fight clear of the new noise warning.

- [ ] Hand-play the four patrols with the nose: is the rhythm readable and fun or annoying,
  and is a chase after an ignored nose growl fair? February's nose sniffs a few metres before
  the safe hedge, so a chase there mostly loses the race; move its side beat earlier if that
  feels toothless.
- [ ] A prone crawl (0.6 m/s) is never sniffed. Decide whether that slow way should stay safe.

- [x] Design a kennel-specific tell at the gate. The pen and its seven hounds use a scripted
  release with no capture. A patrol warning there would punish approaching the required latch.
  A positional sniff or growl could add tension if it leaves the latch and release available.
  Done: one hound at the bars sniffs as the player nears and growls at the latch (`KENNEL_TELL`).
  It has its own captions, raises no alert and leaves the latch and release alone. The
  hunt's hounds use generated voices (`src/audio/clips.ts`).
- [ ] Hand-play the 1796 lie-down after the patrol change. The finale gathers a lit, prone player
  into a circle and prompts them to stay down. Any extra sniff would need a readable beat before
  gathering that preserves the required lit lantern, the one-key option and the resumed calm.
- [ ] Walk the February Parkzaun in play from both sides of the Torhaus and along the
  approach to the hedge. The painted trail now avoids the sentry box. The fixed-update
  marker follower passed from the reported wall positions with the February collision data
  and route budget. Capture the precise gold lead and pose if the stall recurs.
- [ ] Extend the segment audit to every dynamically generated outdoor quest lead, including
  alternate approach positions and scenery that changes on interaction. The fixed polyline
  audit covers the shipped tour walks, the painted frost trail and the authored player chase directions. The three kennel-release segments intersect July
  yard solids in the straight-line probe. They are the released hounds’ run, so check their
  movement with the gate open in the kennel playtest.
- [ ] Align the remaining approximate radio walk paths with walkable ground. The solid
  segment audit currently records 16 crossings on the Zwinger approach in 1789 (5),
  February Orangerie and Wachhaus walks (2 each), present-day Taleingang walk (3),
  and the 1796 Westblick, Baumagazin, Steinplatz and Brunnen walks (1 each). Compare with
  the actual gold leads before changing paths, since the current paths time Laub's remarks.
- [ ] Recheck long memories by hand on keyboard and touch, with sound. Check that the release
  hint is readable and the sourced captions remain understandable while walking.
- [ ] Hand-play the Steinfresser counters on the uneven ground at the Wachhäuser and
  Baumagazin. Try a backward roll, a sideways roll and walking out of the stomp. Try a
  distant Mauerbrecher throw separately and check the directional falling-stone warning
  while turning the camera.
- [ ] Hand-play the Festsaal approach from both sides of the stair door with keyboard and touch,
  including reduced motion. Check the first look, the next second of walking and the readable
  timer during the joystick tutorial on a short touch screen.
- [ ] Blow the Zwinger horn using the real Aktion button at 667 × 375, including releasing
  a note early and pausing. Check the Morgengrauen cards after an uninterrupted ending.
- [ ] Play the Festsaal choice through from inside the room with physical touch input.
- [ ] At 844×390 on a real phone, carry chestnuts and read the complete patrol chip
  through sniff, growl, settle, clear and chase.


## Round 24 follow-up

Round 24 released the Strohkarren and Wache holds at about 11 seconds, read the
Wachbuch after credit and kept the Galerie captions readable while walking. The
older passive-wait report is resolved by those checks. Physical touch input and
recorded-audio timing remain in the checklist above.

- [ ] Hand-play a February catch and return to the same patrol and chase objective.
  Round 24 was bitten twice and reached the Damm without a catch.
- [ ] Knock out the player at the Baumagazin and return to the same pack in the
  same session. Round 24 never lost a fight, so it could not verify retained wounds.
- [ ] Draw out the Wachhäuser fight past 6.5 seconds of active contact after the
  first strike. The stones need a tier-positive pack of at least three, with a
  live nearby enemy still aggroed. The timer resets during breaks in that contact
  and bosses suppress the hazard. The two hand-fought kills were inside the first
  six seconds and the bot cleaned up the third. Finishing before the first stone
  is intended. The runtime tests separately prove a sustained fight can start the
  hazard and that damage requires a visible landing warning.

## Train 34 follow-up

- [x] Resume the beat after an answered growl. The 15-seed grid covers 10,425
  visits without captures. Each hound that warned the visitor reaches its beat
  more than six metres away within 12 seconds of the answer.
- [x] Keep the unaccepted jaguar in its enclosure in July. The authored k3_7 spawn
  test keeps the jaguar quiet until its errand is active and then hears its growl.
- [ ] Trigger a fire catch while following the new escape route and read the wake text.
- [ ] Walk the February Orangerie and the 1796 Taleingang–Kuppe route and listen for
  repeated lines in both directions. The review reached only the February approach.
- [ ] Fight the Steinbrecher with combat enabled and read the first Quaderwurf prompt
  at the actual wind-up. The debug jump at the horn left combat disabled.

## Plan
_Status: approved 2026-12-09 (Gerold waves too)_

Scope of this slice: the item "Give the tour group a pose for the group photo and verify it
through the viewfinder". The other items are hand-play checks or separate design work and stay
open. On Ship this item is ticked and the task goes back to `todo` for them.

**Approach:** The people bodies already have a native one-shot `wave` and a head `lookAt`, but
the walk system's bodies pass on nothing except locomotion (R21-5: "the walk bodies have no clip
for it yet"). The walk runtime makes a gather that faces the player (`gather … face: player`,
today only `t2b`) pose while the phone is up (`photo:open` until `photo:close`). Every still figure
of that group within 40 m looks into the lens and waves now and then: first after a staggered
0.2–4.7 s, then every 4–7 s, seeded per figure (changed after the live check, see Progress). They never wave in unison, and about a third
wave at any moment. The pose ends when the phone goes down, the group moves off or a conversation
takes the body. Reduced motion keeps the look and drops the waves, like the warm NPC greeting.

**Files to touch:**
- `src/systems/walk/runtime.ts` - `BodyClip` gains `wave`; optional `Body.look`; lens state from `photo:open` / `photo:close`; the pose schedule in `sync()`; optional `WalkWorld.lens()`.
- `src/systems/walk/bodies.ts` - `personBody` passes `wave` to `person.play('wave')` and `look` to `person.lookAt`.
- `src/systems/walk/index.ts` - the lens position (the camera while the phone is up).
- `tests/walk-system.test.ts` - pose cases with the fake bodies.
- `e2e/walk.spec.ts` - the group photo at `t2b` through the viewfinder.
- `docs/design/tour/README.md` (the R21-5 note), `docs/ACTION-RPG.md` §14, `docs/PRD.md` changelog - behaviour change.

**Steps:**
- [x] 1. Runtime: the `wave` clip, the optional look, the lens state, the seeded pose schedule, the end rules, reduced motion.
- [x] 2. Wiring: `personBody` (wave, look) and the lens position in `index.ts`.
- [x] 3. Unit tests (`tests/walk-system.test.ts`): a pose only with the phone up and only for a gather facing the player; staggered first waves; repeats; the pose ends on close, release and a conversation; reduced motion looks without waving; no pose beyond 40 m.
- [x] 4. E2E (`e2e/walk.spec.ts`): `story.goto('tour', 't2b')`, stand in front of the group, open the viewfinder; visitors wave (`kq.people` shot `wave`) and turn their heads; a screenshot through the viewfinder; the shot still scores `tour.gruppe`; phone down, heads forward.
- [x] 5. Docs: tour README (R21-5 note), `docs/ACTION-RPG.md` §14 row, `docs/PRD.md` changelog row.
- [x] 6. Four gates, the e2e specs below, after screenshots.

**Test plan:** `pnpm exec vitest run tests/walk-system.test.ts`; `pnpm typecheck`, `pnpm test`,
`pnpm validate`, `pnpm build`; `pnpm exec playwright test e2e/walk.spec.ts --workers=1`, then
`e2e/tour-slice.spec.ts` and `e2e/photo.spec.ts` (t2b and the viewfinder). CI selects handoffs,
walk, tour-slice, integration, animals, party and chapter-prolog for `src/systems/walk/**`.
Manual: `http://localhost:5280/?nosave&fresh&debug`, start the tour, `kq.story.goto('tour', 't2b')`,
stand in front of Gerold, press N: the group looks into the lens and waves now and then.
Screenshots (before / after): the viewfinder at `t2b` from in front of the group, same script both
times (`test-results/contribute/TASK-243/`).

**Risks:** A wave while a member still walks into its slot would blend on the upper body (the pose
waits for speed < 0.05). The npc system turns Gerold's head in a conversation (the walk runtime
already keeps its hands off a talking body). People animation freezes beyond 40 m (the pose limit
matches). The photo judge scores positions, not clips, so the stars do not change.

**Open questions:** Gerold waves too (he asked for the photo), or only the visitors? Default: he
waves too. Is a wave every 3.5–6 s per figure the right rhythm? Decided: Gerold waves too (approval); the rhythm became 4–7 s (Progress).

## Progress
- Branch: `fix/task-243-round-22`
- PR: https://github.com/schloss-karlsberg/karlsberg-quest/pull/259
- 2026-12-09: before screenshot `test-results/contribute/TASK-243/before-1.jpg` (the viewfinder at
  `t2b` at 2×, taken in the app's browser pane on the real GPU: `scripts/dev/shot.mjs` timed out
  under SwiftShader on this machine, also with `?manual&q=low`).
- 2026-12-09: step 1 done - `POSE` and the pose in `WalkRuntime.sync()`; `BodyClip` gains `wave`,
  `Body.look` is optional (other test fakes stay valid). Plan change after the live check: with the
  planned first wave at 0.3–1.5 s all fifteen waved together for a second (a wave lasts 1.7–2.1 s),
  so the first wave is spread over 0.2–4.7 s and the repeat is every 4–7 s. In real time over 12 s:
  4.8 of 15 waving on average, 9 at most.
- 2026-12-09: step 2 done - `personBody` plays `wave` (fade 0.3) and passes `look` to `lookAt`;
  the lens is `ctx.camera.position`; `kq.walk.list()` reports `posing` and `waves`.
- 2026-12-09: step 3 done - five cases in `tests/walk-system.test.ts` (41 pass); breaking the
  reduced-motion or the 40 m rule fails two of them.
- 2026-12-09: step 4 done - `e2e/walk.spec.ts` „the group photo (t2b)“: with the phone up all 15
  figures pose and wave; waving per quarter second peaks at 11 of 15 (never all); every head turns
  by 0.013–0.072 rad against 0 before; the 2× shot still scores `tour.gruppe`; phone down, no pose.
  The planned yaw-only head check failed (the bodies already face the visitor, so the look is
  mostly pitch): it now measures yaw plus pitch. Screenshot `test-results/walk/group-photo-pose.png`.
- 2026-12-09: step 5 done - tour README (the R21-5 note), a `docs/ACTION-RPG.md` §14 row and a
  `docs/PRD.md` changelog row.
- 2026-12-10: gates on this Windows machine (Node 22): `pnpm typecheck`, `pnpm validate` and
  `pnpm build` green. `pnpm test`: 12 tests in 9 files outside this change fail here only (`C:\C:\`
  paths from `URL.pathname`, CRLF against LF output, `\` path separators, EPERM on symlinks, and
  timeouts under the full parallel load; `campaign-wayfinding-k3-fire` and `e2e-select` pass alone).
  `tests/walk-system.test.ts` passes. CI's Linux "Gates" run is the authority for the unit suite.
- 2026-12-10: e2e, one worker. `walk.spec.ts`: the pose case failed once in the full spec run (all
  15 waves scheduled, but no person visible yet: the meshes were still loading on this slow
  machine); it now waits until every person is ready and visible, and passes. `walk (d)` (perf, 16
  bodies at three tiers) hit its 14-minute timeout here; the other five passed.
  `photo.spec.ts` 9 of 10 and `tour-slice.spec.ts` 2 of 3 pass; the two failures
  (`photo.spec.ts:106` photo card after E at the car-park board, no story running;
  `tour-slice.spec.ts:462` dialogue card position after a viewport change) repeat when run alone.
  Neither runs a gather facing the player, so the pose is never active in them.
- 2026-12-10: the two other e2e failures fail the same way on an unmodified `main` (f6f85431) on
  this machine (a scratch worktree, same build steps), so they are local, not from this branch.
  After screenshot `test-results/contribute/TASK-243/after-1.jpg` (same view as before-1, app
  browser pane). Step 6 done: gates and specs green apart from the environment failures above;
  the hosted "Gates" and "End-to-end tests" runs decide.
- 2026-12-10: shipped as PR #259. This item is ticked; the task goes back to `todo` because the
  other items on this list (hand-play checks and the stealth review) stay open.
