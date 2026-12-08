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

- [ ] Verify four Vitest shards at 60–110 seconds and three consecutive hosted Gates results
      under three minutes. Record per-shard execution, runner waits and setup separately.
      If runner waits or dependency setup still keep Gates over three minutes, review runner
      capacity and cache performance with the owner.
- [ ] Confirm at least 4× timeout headroom for the ten cases that were tightest after the hunt
      split using the hosted `unit-timings-*` artifacts. Record the slowest sample for each.
- [ ] Measure post-split local `pnpm test` wall time in a separate session that can run the
      full suite again. Compare to the 73.96 s train 31 baseline at load below 8.
- [ ] Recalibrate browser weights in a separate package when fresh full-suite runs show a slow
      shard consistently setting the browser check's wall time.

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
