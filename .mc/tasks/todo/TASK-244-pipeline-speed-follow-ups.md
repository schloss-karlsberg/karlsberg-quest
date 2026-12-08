---
id: TASK-244
aliases:
- TASK-244
title: Pipeline speed follow-ups
slug: pipeline-speed-follow-ups
status: todo
priority: 2
owner: ''
projects: []
customers: []
tags:
- dev
- testing
- env
sprint: ''
milestone: ''
depends_on: []
due_date: ''
created: 2026-12-08
updated: 2026-12-08
---

# Pipeline speed follow-ups

- [ ] Measure post-split local `pnpm test` wall time in a separate session that can run the
      full suite again. Compare to the 73.96 s train 31 baseline at load below 8.
- [ ] Recalibrate browser weights in a separate package: full browser shard 3 now sets the
      wall time and raises the "Full browser shard over nine minutes" warning. Train 31's own
      full run (48102088022, `fef92588`) took 9 min 58 s on shard 3 (next: 9 min 33 s and
      9 min 10 s); the PR #229 run (48107253669) took 10 min 06 s on shard 3 (next: 9 min 28 s,
      8 min 51 s), Playwright 569 s for 16 cases. PR #229 changes no browser spec, so the
      overrun comes from train 31's e2e changes. In shard 3, `touch-layout.spec.ts` took 256 s:
      "campaign overlays and controls fit the real game at compact sizes" 231 s against a
      3.5 min weight, and the renamed "Active tracker rows fit beside the HUD at <size>" and new
      "lead row in a later quest stays readable at <size>" cases have no entry in
      `scripts/ci/e2e-case-minutes.json` (the 1.5 min default applies). The rest of shard 3:
      photo 78 s, twins-echo 45 s, minimap 42 s, pol-flow 34 s, fx 29 s, fun-combat 26 s.

## Progress

- Branch `test/split-hunt-walks` splits the 45 hunt cases into four files. The sorted full-name
  diff is empty. The balancer's five unit tests pass locally.
- Train 31's local baseline passed 302 files and 4,682 cases. The single allowed full local run
  took 73.96 s. The local default remains one command with the default fork pool.
- The [matching hosted train 31 baseline](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/48102104629)
  took 237 s from dispatch to the Gates result. Its Vitest shard walls were
  123.4 / 55.2 / 90.8 / 105.4 s, and the final job waited 69 s after the slowest shard finished.
- [The first split run](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/48103082517)
  checked all 305 expected files and passed 4,677 cases with five existing skips. Vitest shard
  walls were 93.0 / 69.0 / 60.9 / 52.3 s. The largest remaining file was indoor wayfinding at
  91.1 s. The July indoor case is now in its own file, with all five original names preserved
  across both files. Gates took 326 s, including 83 s to start shard 1 and 133 s of its setup.
- The [indoor split run](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/48104456025)
  passed all 306 files, with 4,677 passes and five existing skips. Gates took 142 s.
  Vitest shard walls were 52.3 / 74.8 / 69.9 / 99.3 s. Measured weights place the two
  July patrol files on separate shards.
- The ten tightest cases from the first split run measured 1.69×–3.11× headroom.
  Their full simulations measured 4.00×–13.13× with the new timeouts across the three
  calibrated attempts. See the per-case ratios in the CI notes.
- The [three calibrated attempts](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/48105179242)
  passed Gates in 140, 145 and 160 s. All shards finished within 110 s. Ten of twelve
  shard samples fell in the 60–110 s target band, with the other two finishing at
  55.2 and 54.4 s. The CI notes record startup and aggregate waits separately.
