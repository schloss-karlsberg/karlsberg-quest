---
id: TASK-094
aliases:
- TASK-094
title: 'Fast merge signal: gates on every PR, e2e selected by changed paths'
slug: fast-merge-signal
status: done
priority: 1
owner: ''
projects: []
customers: []
tags:
- dev
- env
- testing
sprint: ''
milestone: ''
depends_on: []
due_date: ''
created: 2026-11-28
updated: 2026-12-01
---

# Fast merge signal: gates on every PR, e2e selected by changed paths

## Round 15 baseline (2026-12-01)

The [job timing API](https://docs.github.com/en/rest/actions/workflow-jobs#list-jobs-for-a-workflow-run)
gives runner wait as job creation to start. Setup is job start to the start of Playwright
(checkout, pnpm and Node, install, shared artifact download, browser cache or install, and
encoder when needed). Playwright is the step duration. The job total includes reporting and
cleanup. Wall time runs from workflow creation to the final update.

| Run | Wall | Browser job queue range | Browser setup range | Longest browser job (queue / setup / Playwright) | Test minutes across reports |
| --- | ---: | ---: | ---: | --- | ---: |
| [46571904560](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46571904560) | 10:40 | 0:02–0:04 | 0:14–0:54 | 10:00, #14 (0:03 / 0:18 / 9:39) | 97:24 |
| [46573341661](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46573341661) | 12:23 | 0:03–0:04 | 0:14–0:44 | 11:23, #14 (0:04 / 0:22 / 10:55) | 99:20 |
| [46591320620](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46591320620) | 11:31 | 0:02–0:03 | 0:11–0:34 | 10:34, #7 (0:03 / 0:20 / 10:08) | 94:31 |
| [46664064208](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46664064208) | 15:02 | 0:03–5:00 | 0:14–0:47 | 11:55, #12 (1:04 / 0:16 / 11:35) | 95:38 |
| [46696922794](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46696922794) | 19:43 | 0:02–7:09 | 0:14–0:46 | 12:33, #3 (6:22 / 0:16 / 12:12) | 102:49 |

The newest two full push runs are 46591320620 and 46573341661. Push runs 46702582774 and
46667074294 skipped the browser jobs because the supplied manual full runs had already passed
their exact commits on main. In 46664064208, shard 14 set wall time at 5:00 queue plus 9:12
running. In 46696922794, shards 3 and 14 waited for over six minutes before running for about
12 minutes. Browser setup was mostly 14–28 s (checkout 1–9 s, pnpm/Node/install 5–15 s,
artifact download 1–5 s, browser version/cache 1–5 s). The voice shard sometimes spent another
17–33 s on browser/encoder setup. The shared build and artifact upload took 4–6 s.

Per job in seconds, shown as queue / setup / Playwright / total. Rows without Playwright have
only queue and total durations.

| Job | 46571904560 | 46573341661 | 46591320620 | 46664064208 | 46696922794 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Select specs and build | 2/0/0/21 | 3/0/0/33 | 3/0/0/30 | 3/0/0/31 | 3/0/0/28 |
| Quick browser checks | 3/22/60/87 | 3/16/58/78 | 2/13/74/91 | 3/21/63/88 | 31/21/70/97 |
| Shard 2 | 3/15/289/309 | 3/14/407/424 | 2/13/417/433 | 291/16/264/286 | 177/17/318/339 |
| Shard 3 | 4/19/481/505 | 3/18/479/501 | 2/15/542/560 | 3/16/405/426 | 382/16/732/753 |
| Shard 4 | 3/54/349/406 | 3/44/449/497 | 2/34/282/322 | 4/47/552/605 | 426/18/276/298 |
| Shard 5 | 2/20/518/543 | 3/14/348/366 | 3/20/529/555 | 264/15/378/398 | 2/46/657/707 |
| Shard 6 | 3/19/448/473 | 3/16/378/398 | 2/28/448/481 | 66/19/480/504 | 2/17/402/424 |
| Shard 7 | 3/16/480/500 | 3/14/487/504 | 3/20/608/634 | 3/19/494/518 | 2/16/401/422 |
| Shard 8 | 3/14/443/460 | 4/35/353/394 | 2/11/296/310 | 275/17/325/347 | 429/27/448/481 |
| Shard 9 | 3/19/554/577 | 3/16/425/445 | 2/13/558/580 | 4/23/541/570 | 231/25/351/379 |
| Shard 10 | 3/16/527/546 | 3/14/459/477 | 2/21/440/466 | 94/18/315/338 | 299/28/554/588 |
| Shard 11 | 3/18/348/369 | 3/14/558/575 | 3/19/435/459 | 3/18/300/323 | 131/16/430/450 |
| Shard 12 | 3/21/489/515 | 4/20/642/667 | 2/17/336/358 | 64/16/695/715 | 261/19/542/567 |
| Shard 13 | 3/21/428/454 | 3/20/409/434 | 2/12/438/454 | 3/19/537/560 | 2/21/436/462 |
| Shard 14 | 3/18/579/600 | 4/22/655/683 | 3/27/411/444 | 300/14/534/552 | 400/14/698/715 |
| End-to-end tests | 2/0/0/10 | 3/0/0/11 | 3/0/0/11 | 3/0/0/10 | 4/0/0/9 |
| Report the state of main | — | 2/0/0/2 | 2/0/0/3 | — | — |

The ten slowest specs and individual cases in 46696922794, from all 14 Playwright reports.
Spec time sums cases across shards, including retries. The 10:40 baseline is included for comparison.

| Spec | Latest | Baseline | Case (its own ranking) | Latest | Baseline |
| --- | ---: | ---: | --- | ---: | ---: |
| animals | 7:17 | 6:25 | campaign-handoffs: autosaves through credits | 4:45 | 3:23 |
| photo | 7:02 | 6:52 | animals (d): deer shot from two approaches | 2:55 | 2:02 |
| perf | 4:49 | 4:04 | touch-layout: production phone overlays | 2:43 | 2:08 |
| campaign-handoffs | 4:45 | 3:23 | perf: draw-call and triangle budgets | 2:41 | 2:14 |
| party | 4:18 | 4:08 | turn-light: tree rebuild retains shadows | 2:05 | 2:35 |
| skills | 3:55 | 4:27 | chapter-k4: station, kennel and endings | 2:03 | 1:44 |
| walk | 3:51 | 1:41 | art: high-tier shadows, bloom and AO | 1:58 | 1:47 |
| smoke | 3:28 | 3:40 | animals (e): deer and view handoff | 1:50 | 1:49 |
| touch | 3:26 | 3:29 | avatar-mpfb: crouched idle in both outfits | 1:48 | 1:41 |
| minimap | 3:00 | 2:44 | walk: tour body at the lens, no extra draws | 1:43 | new |

Against the 10:40 baseline the latest full run added 5:25 of test time across all 14 jobs
(264 passes versus 263). The new walk dither test cost 1:43; the existing autosave chain,
deer shot and phone overlays cost 1:22, 0:53 and 0:35 more respectively. The earlier
46664064208 had 1:46 less total test time than the baseline and still took 4:22 longer on the
clock. Both queue pressure and a stale plan caused the critical path to grow. The planner
already assigns individual tests by duration. It underestimated the critical shard loads
even when all runners were free: the 10:40 run still had a ten-minute shard.

## Round 15 plan

Refresh the measured case weights, reduce paint/wait overhead while preserving each checked view,
time the critical path in the run summary, audit PR selection against #195–#199, and measure the
separate painted campaign. Leave the eight-minute target open until a full hosted run proves it.

## Round 15 shard changes

The three recent full reports put 122.4 minutes on the conservative case table. A 14-job
plan reached 9.4 minutes of tests per regular shard. An 18-job plan reached 7.2 minutes
before browser changes, with two slots of the 20-runner pool left for other work. Selected
runs keep the ten-job cap. Queue waits in the baseline came from pool contention, which a
case planner cannot remove by changing weights. Setup already shares one build artifact
within each full run and caches the pnpm store and Chromium.

The walking and animal movement cases and three photo HUD/state cases now prepare between
checked views. The two deer-shot approaches are independently sharded and retain their
pixel probes. The campaign chain keeps its autosaves and reloads.

Full runs now report elapsed wall time through the result step, the longest regular job
and the five slowest specs. A job that ran for over nine minutes produces a warning; the
existing result check still follows Playwright's outcome.

### PR #195–#199 selection audit

| PR | Hosted selection | Quick / suite | Decision |
| --- | --- | --- | --- |
| [#195](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46642598614) | Full, `full-e2e` label (40 of 67 specs without it) | passed / passed | Keep the explicit override for Continue changes. |
| [#196](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46663265696) | Full, boot/player/system contracts | passed / passed | Keep shared coverage. |
| [#197](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46652757455) | 48 of 67 specs in ten jobs | passed / passed | Combat changed the boss fixture exercised by `touch-layout`, which was omitted. The replay now selects 49 specs including it. |
| [#198](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46659887754) | Full, boot/system contracts | passed / passed | Keep shared coverage. |
| [#199](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46696704830) | Full, boot/core/player/builders | passed / passed | Keep shared coverage. |

The later full runs passed. No failure demonstrated a coverage miss. The path replay
and source review found the omitted phone boss layout in #197. It now runs for combat
and shared HUD files. An isolated boss-band change selects the three cases that cover its
layout and input area, plus quick and smoke. Validator-only story or quest changes retain
Gates and quick. Replays use the PR file lists and the workflow's recorded selection reasons.

### Painted campaign baseline and changes

| Main run | Campaign job | Setup to Playwright | Playwright step | K4 and ending inside test |
| --- | ---: | ---: | ---: | ---: |
| [46702582736](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46702582736), `badf046b` | 29:48 | 0:16 | 29:29 | 14:18 |
| [46667073995](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46667073995) | 13:32 | 0:24 | 13:05 | 5:50 |
| [46591320435](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46591320435) | 22:27 | 0:17 | 22:08 | 10:12 |
| [46573341531](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46573341531) | 26:56 | 0:18 | 26:35 | 12:10 |

A warm Chromium install command took one second on each of these runs. The campaign now
skips it on a cache hit, batches each K4 dialogue readiness check with its fixed step, and
stops the finale wait once the actual fade event arrives. The film and the post-fade Jost
checks still run. The painted campaign keeps all of its assertions and now logs every K4
station for future comparisons. The main samples vary by over sixteen minutes, so one
before/after run cannot attribute the whole wall-time difference to the changes.

### First full branch proof and recalibration

[46710069203](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46710069203)
passed 265 cases and skipped the five existing platform cases. Wall time was 10:20, runner
wait was 3–5 s, and setup was 14–37 s. The longest job was shard 9 at 9:32 (9:14 in Playwright),
with the K4 playthrough and the 23 m deer shot taking 2:08 and 1:43. Shards 7 and 8 reached
8:25 and 8:50; their longest cases were K2 (2:45) and the Festsaal at three graphics tiers
(2:18). For the two new deer cases the actual weights were 1:24 and 1:43, versus about 0:55
each from the file estimate.

The next plan uses those full reports and schedules up to 19 of the 20 slots, leaving a slot
for the painted campaign. On four runs' per-case maxima, 16 jobs would plan 8:30 of tests per
job, 18 would plan 7:30, and 19 plans 7:06. Each plan still needs its setup. K2 avoids repeat
fixture setup and resizes for review shots only when they are taken. At its handoff it restores
the caller's viewport, so the campaign keeps painting at its configured CI size in K3 and K4.
The Festsaal, the Chronik and the NPC views retain their real render checks with fewer warm-ups.

### Second full branch proof

[46712691833](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46712691833)
passed 265 cases and skipped the same five. The 19-job plan finished in 9:33 wall time, with
3–5 s browser-job queues. The longest job, shard 6, took 8:46. The high-tier art case alone
took 3:29 on it. Shard 17 took 8:02, with the gallery and the first deer approach as its two
longest cases. The full-suite timing step passed. The next comparison uses the same plan
with one real high-tier art draw on hosted runs and optional gallery review PNGs. The
gallery still makes and tests both photos.

### Hosted campaign and path selection

The [painted branch run 46713081124](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46713081124)
on `b6b2ea30` passed through credits and uploaded all five handoff saves. Wall time was
13:52, with a 13:45 campaign job, 0:17 setup and 13:23 in Playwright. The exact browser cache
hit skipped its install. Versus the 29:48 main job at the base commit, this sample saved
16:03 overall and Playwright fell from 29:29 to 13:23. K3 went from 5:51 to 2:09 and K4
through credits from 14:18 to 4:16. Both logged 36 minutes of game time. Changes in hosted
runner speed contribute to the difference: an earlier main sample already took 13:32.
The same-base [intermediate branch run 46711229374](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46711229374)
had the cache and event changes and still carried the 720p viewport into K3 and K4. Its
job took 28:47, setup 0:15, and Playwright 28:28. K3 and K4 took 18:54 combined before the
viewport fix versus 6:26 after it. The exact cache hit skipped the installer on both runs.

The branch [boss-band selection 46714279121](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46714279121)
passed in 8:37 wall time. It ran the five specs from the path replay, with Quick in its own
job. The PR's own workflow change invokes the full-run guard.

## Round 15 completion evidence

- [x] Measure the regression. The baseline above covers the supplied runs, the two full main pushes, and the 10:40 comparison. It records per-job queue, setup and test time plus the ten slowest specs and cases.
- [x] Reach both timing targets without dropping coverage. The [full branch run 46715832783](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46715832783) passed 265 cases and reported five existing platform skips, in 8:40 wall time with a 7:36 longest job.
- [x] Show the slip. The full hosted result's timing step passed. The warning above nine minutes and the exact boundary are covered by `tests/e2e-shards.test.ts`, and the warning matches the historical 12:33 job.
- [x] Audit the PR path. All five historical Quick checks passed. The #197 replay adds the production phone boss layout, the focused branch run passed, and `tests/e2e-select.test.ts` covers the new rules.
- [x] Remove waste from the painted campaign. The [branch run 46713081124](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46713081124) passed from title to credits in a 13:45 job and logged the same 36 minutes of game time as the 29:48 main run.

| Final full branch run | Wall | Longest browser job | Browser queue | Browser setup | Sum of case durations |
| --- | ---: | --- | ---: | ---: | ---: |
| 46715832783, `c69f3ece` | 8:40 | Shard 5, 7:36 (0:14 setup, 7:18 Playwright) | 0:03–0:09 | 0:14–0:38 | 96:20 |

The high-tier art case fell from 3:29 to 0:16 and its shard from 8:46 to 6:09 on the same assignment. The new speed
measurements used a mostly free runner pool, with one or two campaign jobs also active
during the manual probes. The earlier multi-PR queue waits remain part of the baseline.

## Frames on request (2026-12-01)

- Cases that assert state or DOM load `e2e/helpers/logic-page.ts`: under WebDriver the game
  prepares every frame and paints only on request. Full run 46529359667: 12m 27s without
  runner waits (was 28m 19s), longest shard 11m 50s, 115 runner-minutes (was 267), quick 1m 28s.
- Still above target: the `touch-layout` production phone case (6 to 10 min) sets the shard
  length; with frames on request it never shows the level card (card director hold), so it
  still paints. Next: find that hold, or split the case by viewport size.
- Review (PR #192): the gate is `src/debug/testDraw.ts`, pinned by `tests/test-draw.test.ts`
  (WebDriver and the boolean window flag together; nothing reads it from URL, storage or saves).
  combat, combat-variety, fun-combat, stage-k2k4, chapter-k4 and three K1 views had drawn on
  every step before and drew nothing on hosted runs with frames on request; each checked view
  now draws one real frame (`drawOnce`, `screenshotReady(1)`). A throw injected into the
  real-draw path hung the case until its 30-minute timeout; `screenshotReady` now rejects on an
  uncaught error in this mode, and the case fails within seconds under `CI=1`. Locally `logicPage` is a no-op (review
  screenshots are on), so reproduce hosted behaviour with `CI=1`.
- Lesser: the NaN watchdog (`scene.onAfterRender`) and the shift shader warm-up
  (`scene.onBeforeRender`) run only on real frames, so converted cases check them only at
  drawn views; the painted campaign after each push to main covers the rest.

## Main push budget (2026-11-30)

- Push runs on `main` (10-runner cap) timed out on three commits: 300 measured runner-minutes on
  nine regular shards is about 34 minutes per shard against a 36-minute budget, and stale weights
  (`campaign-handoffs` 16 vs 26 measured, `touch-layout` unmeasured vs 12) hid it. Every full
  suite now plans on 14 runners from recalibrated weights (`scripts/ci/e2e-calibrate.ts`); a
  shard that still runs out lists its unrun tests as a planning failure. Details and run ids in
  `docs/e2e-ci-coverage.md`.

## Wave 3 timing follow-up

- Run 46461262988 took 24m 39s excluding queues and used 244 runner-minutes. Its 251
  first-attempt passes added up to 235.2 Playwright minutes, including 1.1 for quick. The
  longest shard took 24m 06s in the job. Playwright took 23m 46s for 21 passes and five
  skips, with no capture chain on that shard. The longest individual cases across the run
  were the frame cap and power-saving check (5.7m), the quality-presets check (5.1m)
  and K4 (4.9m).
- With 13 regular branch slots, the measured regular work requires at least 18 minutes
  before setup. With nine regular merge-queue slots it requires at least 26 minutes.
  At nine slots, reserve roughly 1.5 minutes for setup and reporting. The 15-minute target
  then allows about 121.5 regular Playwright minutes, a 48% reduction. The eight-minute
  shard target allows 72 regular minutes, a 69% reduction. The new same-run campaign chain
  must also be measured and fit the critical-path budget on its own.
- Start with the expensive groups: touch (21.7m), perf (10.1m), camera (9.1m), photo
  (7.2m) and animals (7.0m). Measure startup versus fixed updates versus SwiftShader
  draws inside those cases. Reuse a boot for repeated setups where test isolation still
  holds, then use prepare-only steps for logic and request exact real frames for pixel and
  frame-pacing assertions. Keep the browser coverage and failure artifacts in the merge suite.
- Recalibrate from the resulting hosted case report and measure one full run with the ten-job
  queue cap. Record test minutes, wall time and queue time separately. Sample narrowly targeted
  PRs separately from changes that require a full game or campaign check.

## Goal

A typical pull request gets its merge signal in minutes. Today every pull request, including one
that changes a single Markdown file, runs the full Playwright suite on 16 hosted runners, the
runners are shared by all open pull requests, and pull requests wait for hours. What protects
`main` (which deploys to the live game) must not get weaker.

## Acceptance criteria

- [x] Measure the current flow before changing it (below).
- [x] A `Gates` check runs the four gates on every pull request.
- [x] Docs, task files and unit tests run the quick check and get an "End-to-end tests" result.
- [x] Runtime changes run the specs their paths can affect plus smoke; shared code and unmapped
      paths run the full suite. The matrix is sized to the selected work.
- [x] The full suite runs on every push to `main`, in the merge queue (`merge_group`) and on demand
      (`workflow_dispatch`, the `full-e2e` label). A red run on `main` opens an issue.
- [x] `gh workflow run e2e.yml -f specs="..." --ref <branch>` keeps working. Fork pull requests work
      with a read-only token and no secrets.
- [x] Unit tests for the selection and the shard plan; dry run against recent pull requests.
- [x] CONTRIBUTING, AGENTS, the architecture notes and both copies of the contribute skill describe the flow.
- [x] The pull request's own run shows the gates job and the selection (full suite, because it
      changes the workflow): see "Hosted runs of this pull request".
- [x] Record the time of a complete full run and the per-spec timings here.
- [x] Replace the estimated minutes in `scripts/ci/e2e-minutes.ts` with the measured ones.

## Measurements (2026-11-27 and 2026-11-28, `gh run list`, `gh api .../actions/runs/<id>/jobs`)

**Runner pool.** The organisation is on the Free plan and the repository is public: 20 hosted
jobs run at a time. On 2026-11-28 at 01:50 UTC exactly 20 jobs were in progress and 74 were
queued, across seven pull-request runs, the post-merge run on `main`, the Release workflow and a
PR-title job. The release and title jobs waited behind e2e shards.

**One full run** (1 build job + 16 shards, 11 completed runs):

| | Value |
| --- | --- |
| Runner time of the shards | 291–368 min per run, about 330 typical |
| Wall time with free runners | 29–48 min (pushes to `main`: 32, 32, 46, 29, 48 min) |
| Longest shard | the campaign alone, 20–47 min; then `touch combat pol-flow notes`, 31–40 min |
| Shortest shard | 7–12 min, so the weights are off by a factor of four |
| Wall time with two or three runs in parallel | 53–67 min; shards waited 14–22 min (median) and up to 29 min for a runner |
| Queue on 2026-11-28 01:20–01:50 | seven runs waiting; a run started at 01:20 still had 4 of 16 shards queued after 30 min |

The same shard takes very different times on different runners: the campaign took 20, 23 and
47 min in three runs of the same code.

**Inside a shard** (run 46086245820): set-up takes about 35 s (checkout 3 s, build artifact 2 s,
pnpm 3 s, Node 3 s, install 1.4 s, browser cache 3 s, `playwright install --with-deps` 14 s).
Playwright itself takes 21 min on average, 97 % of the runner time. The build job takes 20–35 s
(`pnpm build`: 4 s). The build is already shared and the browser already cached, so the time is
in the tests and in how many of them run.

**Gates.** No workflow ran typecheck, unit tests or validate on a pull request. On `main` the
Pages workflow needs 3 s for typecheck, 33 s for the unit tests, under 1 s for validate and 3 s
for the build.

**Flaky failures.** 4 of the 11 full runs failed in one test and passed when the shard was run
again (`art` at `?q=high` twice, the `chapter-k1` pause twice; both fixed since in #128 and #129).
Each repeat cost 15–29 min of wall time, after 3 min to 2.6 h until someone started it.

**Cancellation.** A new push cancels the previous run of the same pull request. A second merge
also cancelled the post-merge run on `main` that was still in progress.

**What `main` requires.** Nothing: `branches/main/protection` answers 404 "Branch not protected"
and `rulesets` is empty. The merge bar is a convention the integrator follows.

**Per spec.** Not available: the hosted reporter printed no durations. Single-spec manual runs
give `chapter-k1` 5.5–8.4 min and `art` 1.8–4.1 min.

**Docs-only pull requests** (#130 with 51 task files, #132 with two Markdown files) each ran all
16 shards.

## Plan

_Status: approved 2026-11-28_

**Approach:** Two levels. The pull request gets a fast signal (gates in a minute, then only the
specs its paths can affect). The full suite runs once per merge or per batch: on every push to
`main`, on a batch branch before `main` moves, in a merge queue if the owner turns one on, and on
demand.

**Files to touch:** `.github/workflows/e2e.yml`, new `.github/workflows/gates.yml`,
new `scripts/ci/` (`e2e-areas.ts` rules, `select-e2e.ts`, `e2e-minutes.ts`, `e2e-timings.ts`),
`scripts/dev/plan-e2e-shards.ts`, `playwright.config.ts`, `tests/e2e-select.test.ts`,
`tests/e2e-shards.test.ts`, CONTRIBUTING, AGENTS, `docs/ARCHITECTURE.md`, `docs/PRD.md`, both
copies of the contribute skill.

**Steps:**
- [x] 1. Measure.
- [x] 2. Selection: rules by path, a spec selects itself, a helper selects its importers, unknown
      paths run everything. Unit tests check the rules against the repository.
- [x] 3. Workflow: gates, selection, sized matrix, always-reporting result job, `merge_group`,
      non-cancelling runs on `main` with an issue on failure, per-spec timings.
- [x] 4. Docs.
- [x] 5. Read the pull request's own run, calibrate the minutes, record the results.

**Test plan:** `pnpm exec vitest run tests/e2e-select.test.ts tests/e2e-shards.test.ts`, the four
gates, a YAML parse and `bash -n` of every workflow step, a local run of the select and plan steps
with the hosted environment variables, a dry run against 18 pull requests, then the pull
request's own hosted run.

**Risks:** A rule can be too narrow. Then a regression shows up in the full run of the merge
(queue, batch branch or push to `main`) and not on the pull request. The rules are a first
version; widen a rule whenever a full run catches what a selected run missed.

**Open questions (owner):** make `Gates` and `End-to-end tests` required; whether to use a merge
queue. The pull request lists the exact settings.

## Design

| Event | What runs | Runners |
| --- | --- | --- |
| Pull request, only docs / `.mc/` / unit tests / tooling | Gates. "End-to-end tests" passes without running a spec. | 2 small jobs |
| Pull request, feature system / content / spec / helper | Gates, the covering specs plus smoke | 1–12, about 8 min of estimated work per shard, never more shards than the longest spec needs |
| Pull request, shared code or a path without a rule | Gates, the full suite | 12 |
| Pull request with the `full-e2e` label, or from a fork | Gates, the full suite | 12 |
| Merge queue (`merge_group`) | Gates, the full suite | 12 |
| Push to `main` | the full suite, unless the same commit already passed it in the queue or in a manual full run | 8, one run at a time and one waiting |
| `workflow_dispatch` | the listed specs, or the full suite | up to 12 |

- The job **"End-to-end tests"** reports in every case (`always()`) and fails when a shard
  failed, was cancelled, timed out or stopped itself, when the plan failed, and when the run was
  cancelled. A manual run of chosen specs reports as
  "End-to-end tests (manual selection)", so it cannot stand in for the pull request's check.
- The campaign runs only with the full suite. Rules never list it.
- Specs import some game modules in Node (save format, layouts). A change to such a module also
  selects the importing specs.
- One retry per failed test on hosted runners, none for the campaign and none in the run on
  `main` after a merge, where a flaky test turns `main` red. On a pull request a test that passes
  on its retry leaves the check green; the result job then raises the warning "Flaky e2e tests"
  and the run summary lists the tests.
- A file that a spec imports or reads with `new URL('../x', import.meta.url)` selects that spec,
  also below a `none` rule (the save fixtures in `tests/fixtures/`).
- **Cancellation fails closed and does not block.** The result job runs with `always()` and is
  in no concurrency group. Pull-request runs have no shared group at the workflow level. The
  jobs "plan" and "e2e" carry the groups instead (`e2e-pr-<n>-plan`, `e2e-pr-<n>-shard-<k>`,
  cancel-in-progress), so a new push cancels the old plan at once and each old shard as soon as
  the new run has planned a shard with the same number. Until then, and for shards the new run
  does not have, a shard stops itself as a failure: a first step and a check once a minute
  compare the commit with the pull request's head (`git ls-remote`, which needs no token
  permission and no API quota). Only runs on `main` share a workflow-level group.
- Each shard writes per-spec minutes; the result job prints one "Spec timings" table per run.
- 12 shards instead of 16 for a full run: the campaign sets the wall time, and 12 + 8 (a run on
  `main`) fit the pool of 20.
- `E2E_SHARED_CODE=quick` (repository variable, unset by default) replaces the full suite on a
  pull request that changes shared code with a cross-section of 11 specs. It is meant for a
  repository where the full suite passes before every merge (batch branches or a merge queue).
- **A merge queue does not batch.** GitHub's documentation says "Merge limits do not combine
  merge_group builds": every pull request that enters the queue gets its own `merge_group` run,
  on a branch that also holds the pull requests ahead of it. A queue therefore costs one full run
  (about 330 runner-minutes) per pull request. The workflow supports it, but the cheap batch is
  the integrator's batch branch: merge several green pull requests into `integrate/<name>`, run
  the full suite once by hand, fast-forward `main`. The push run on `main` finds that run and
  does not repeat the suite.

## Dry run (selection as merged in this pull request, minutes from the estimate table)

Changed paths from `gh api repos/.../pulls/<n>/files`. Expected wall time is the longest shard
plus 2 min for planning, set-up and the result job, with free runners.

| PR | Run | Specs | Shards | Runner-min | Expected wall | Decided by |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| #121 | selected | 6 (animals minimap photo smoke touch tour-slice) | 4 | 54 | 19 min | content/photo/targets.json, systems/photo/data.ts |
| #122 | selected | 33 | 11 | 179 | 19 min | e2e/quests.spec.ts, systems/quests/* |
| #123 | selected | 15 | 8 | 94 | 14 min | e2e/tour-slice.spec.ts, systems/npc/* |
| #124 | full | 62 | 12 | 330 | 32 min | src/i18n/index.ts |
| #125 | full | 62 | 12 | 330 | 32 min | src/debug/hooks.ts, src/debug/stepGate.ts |
| #126 | selected | 10 | 6 | 54 | 12 min | tour pack and story, e2e/tour-slice.spec.ts |
| #127 | full | 62 | 12 | 330 | 32 min | scripts/content-build/speakers.mjs, src/content/* |
| #128 | full | 62 | 12 | 330 | 32 min | playwright.config.ts |
| #129 | selected | 33 | 11 | 194 | 32 min | e2e/helpers/pause.ts (imported by 33 specs, the campaign among them) |
| #130 | none | 0 | 0 | 0 | < 1 min | 51 task files |
| #131 | selected | 3 (fx skills smoke) | 3 | 21 | 11 min | systems/ambience/index.ts |
| #132 | none | 0 | 0 | 0 | < 1 min | a task file and docs/PERFORMANCE.md |
| #133 | full | 62 | 12 | 330 | 32 min | src/boot.ts |
| #134 | full | 62 | 12 | 330 | 32 min | src/boot.ts, src/player/player.ts |
| #135 | full | 62 | 12 | 330 | 32 min | vite.config.ts |
| #136 | selected | 33 | 11 | 179 | 19 min | systems/quests/index.ts, systems/walk/*, src/world/crowd.ts |
| #137 | full | 62 | 12 | 330 | 32 min | src/boot.ts |
| #138 | full | 62 | 12 | 330 | 32 min | scripts/content-build/kapitel1.mjs, src/core/* |

2 run nothing, 7 run a selection, 9 run the full suite: 3,748 runner-minutes for one push each,
against 5,947 today (37 % less). With `E2E_SHARED_CODE=quick` only #128 stays full (it changes a
helper that every spec imports) and the total is 2,539 runner-minutes (57 % less); the full suite
then runs once per batch branch.

## Progress

- Branch `ci/task-094-fast-merge-signal`. PR: https://github.com/schloss-karlsberg/karlsberg-quest/pull/143
- 2026-11-28: measured, implemented, documented. Four gates green
  (`Tests  2562 passed | 17 todo`, content valid with 28 warnings). Workflow YAML parsed and every
  `run` step passed `bash -n`. `actionlint` is not installed here. The select and plan steps were
  run locally with the hosted environment variables for a pull request (this branch: full suite,
  12 shards; #131: `fx skills smoke`, 3 shards; #132: none), a push to `main` (8 shards) and a
  manual `chapter-k2 smoke` run (2 shards).
- The unit test that walks the build's imports caught `content/examples/`, which the first draft
  treated as docs: the example pack is bundled by `import.meta.glob`.

### Review fixes · 2026-11-28

- Fail-open hole: `tests/**` ran nothing, but `e2e/smoke.spec.ts` and `e2e/chapter-prolog.spec.ts`
  read `tests/fixtures/saves/v0.8.0.json`. The import graph now follows
  `new URL('../x', import.meta.url)` and is asked before a `none` rule applies, and
  `tests/fixtures/**` has its own rule. No other hosted spec or helper reads a file outside
  `e2e/` and `src/` (the campaign's saves are its own output below `test-results/`); a unit test
  fails when a spec names such a path relative to the working directory.
- Pull requests from a fork always run the full suite.
- `src/systems/characters/**` and the model and texture rule now include the fight specs:
  `characters/rig.ts` drives the enemy rigs too.
- Flaky tests: warning from the result job, list in the run summary, no retry on `main`.
- The workflow YAML and its expressions were checked by reading, a YAML parse and `bash -n` only:
  `actionlint` is installed neither here nor at the reviewer's. The pull request's hosted run is
  the first real check of the expressions.

### Second review · 2026-11-28

- Two earlier designs of the result job were wrong. With `always()` and a workflow-level group
  with cancel-in-progress, the superseded run of this pull request kept the group for as long as
  its 10-second result job waited for a runner (queued from 02:22 UTC with 112 jobs waiting), and
  the run of the new commit stayed "pending" behind it. With `!cancelled()` the job is skipped in
  a cancelled run, and GitHub counts a skipped check as passing, also when a shard had already
  failed. The design above replaces both.
- The workflow forces the full suite in shell, before the selection script runs, when the pull
  request changes `scripts/ci/`, the shard planner or a workflow, and checks that a full run's
  matrix contains every spec file.

### Hosted runs of this pull request · 2026-11-28

Commit `a8c18b52`, with 120–126 jobs queued in the organisation:

| Job | Waited for a runner | Ran |
| --- | ---: | ---: |
| Gates (run 46099594092) | 20.5 min | 62 s: typecheck 3 s, unit tests 39 s, validate 1 s, build 4 s. Passed. |
| Select specs and build (run 46099594041) | 23 min | 25 s. "full: the pull request changes the e2e selection or a workflow", 12 shards planned, build shared. |
| First shard (11) | 29 min | cancelled for the proof below after 3 min, inside "Run Playwright" |

The run of this commit was queued one second after the push; nothing held it back.

**Cancel proof.** Run 46099594041 was cancelled by hand (`gh run cancel`) at 03:40:45 UTC, with
shard 11 in "Run Playwright" and the other eleven shards waiting for a runner.

| When | Checks API (`commits/a8c18b52/check-runs`) | `gh pr checks 143` |
| --- | --- | --- |
| before | shards `queued` or `in_progress`; no "End-to-end tests" check run yet | shards pending |
| 20 s after | all 12 shards `completed / cancelled`; "End-to-end tests" `queued` | "End-to-end tests" pending, shards fail; exit code 8 |
| 11 min after (its job got a runner) | "End-to-end tests" `completed / failure`; run conclusion `cancelled` | "End-to-end tests" fail; exit code 1 |

The result job logged "End-to-end tests did not pass (mode full, shards: cancelled)". At no
point was the check passing, skipped or neutral. The job "Report the state of main", which never
runs on a pull request, shows as `cancelled` in a cancelled run (it is `skipped` in a normal run).

One more observation, on the earlier `!cancelled()` version (commit `3c6c8ca1`, run 46098490209,
cancelled before any job had a runner): every job ended `completed / cancelled`, and the result
job's check run kept its unevaluated name expression, so that commit had no check named
"End-to-end tests" at all.

Not produced on a real run: a shard that had already failed before the cancel, a shard that
stops itself after a newer push, and a pull request from a fork.

### Transition when this merges

A run that started with the old workflow is in the old workflow-level group
(`e2e-pull_request-refs/pull/<n>/merge`). The new workflow's groups have other names, so the
next push to that pull request does not cancel it, and the old workflow has no self-stop: it
runs all 16 shards for a superseded commit. This happened on this pull request with run
46098490209. Integrator, once per pull request that was open at the merge: after its next push,
list the runs of the branch (`gh run list --workflow e2e.yml --branch <branch>`) and cancel the
older one (`gh run cancel <run-id>`). CONTRIBUTING carries the same note.

## Original rollout follow-ups (historical)

- Calibrate `scripts/ci/e2e-minutes.ts` from the first "Spec timings" table and re-check the
  shard balance. Split specs that turn out to set the wall time (`touch` and `perf` are the
  candidates by estimate). The campaign has two tests; if both are long, give each its own runner.
- Widen or narrow rules in `scripts/ci/e2e-areas.ts` as full runs show what selections miss.
- The release pull request (#22) never gets checks: its workflow runs end as `action_required`.

## Earlier rollout audit (2026-11-30)

Selection and required-result behavior shipped in `59fdc18d` and `2a6eb951`, with
`tests/e2e-select.test.ts` and `tests/e2e-shards.test.ts` covering docs-only, affected paths,
shared changes, forks and named manual dispatch. The original estimates were superseded by the
per-spec timing table in `scripts/ci/e2e-minutes.ts` from successful full run 46104995434 (62 specs,
304 minutes of spec time). GitHub reports 2 h 40 min 24 s end to end, including runner queues.
The slowest launched shard ran 45 min 27 s. Changes to spec structure and future calibration
belong to Package Q. TASK-098 tracks live merge-queue activation.

## Package Q follow-up (2026-11-30)

- The merge suite discovers individual Playwright cases and balances them by measured runner time.
  The “Quick browser checks” job reports independently and runs real title, dialogue, era shift,
  combat, Continue and touch flows.
- The uninterrupted campaign is a separate post-merge workflow. Run it on demand with
  `gh workflow run e2e.yml -f campaign=true --ref <branch>`. The run can upload diagnostic saves.
  The merge suite itself loads fresh handoffs produced during the same browser test.
- Use the [coverage inventory and hosted measurements](../../../docs/e2e-ci-coverage.md) to
  compare case counts and queue-excluded timings.
- A macOS agent sandbox allowed loopback but both Chromium builds failed Mach service
  registration before navigation. Hosted GitHub Actions remains the browser loop in that sandbox.
- Keep the case weights current using `e2e-case-timings-*`. When a shard fails during setup,
  retain earlier measurements for its cases until they run again. Track full-suite wall time
  separately from the queue wait.


## Package Q2 follow-up

- The [targeted Q2 probe](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46483439989)
  passed the real autosave chain in 2m 43s. K4 through the earned Keep credits took 44s.
  Compare 25m 23s and 14m 51s on [#187](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46474508963).
- Hosted gameplay and DOM cases opt into frame preparation without routine SwiftShader draws.
  Real input and fresh browser contexts still exercise save, Continue and settings.
- Full runs use up to 13 browser jobs, and a selected run uses up to five. Quick has its own job.
- Start with `gh workflow run e2e.yml -f specs=quick --ref <branch>`. Add just the changed
  specs for a focused check. See the [coverage inventory and run links](../../../docs/e2e-ci-coverage.md).
