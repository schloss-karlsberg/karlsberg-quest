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

- [ ] **First: split `tests/campaign-wayfinding-hunt.test.ts` so the balancer can spread it**
      (after PR #224 lands: it changes `tests/campaign-wayfinding-fixture.ts` and makes the file
      about 30 % faster; splitting before would conflict). Measured on PR #225 (run 48060664780,
      293 files, 4,477 passes): unit shard 1 held only the hunt file, 234 s of Vitest time and
      236 s wall; shards 2-4 took 78.5, 69.6 and 83.7 s; Gates took 4 min 36 s from the first
      job to the result (5 min 6 s for the single job before, PR #221). After merging main
      (run 48082307185, 294 files, 4,583 passes, 5 skips) the hunt file took 142 s alone on shard
      1 (shard walls 143.5 / 76.9 / 88.4 / 55.0 s) and Gates took 3 min 8 s from push to result,
      so the hunt file still sets the critical path. The hunt file has 45 cases;
      in the first run the four `k3_6` patrol walks of the July `it.each` alone took 128 s (38, 36, 36, 18 s),
      the next largest were the Karlslust dry-beat case (15 s) and the `k3_7` walks (6-9 s each).
      Split into about three files by scenario (k3_6 patrol walks split in two by way, the
      remaining hunt cases in a third), keep the shared setup in a helper, add their measured
      times to `scripts/ci/unit-file-ms.json` (refresh the hunt entry, still 278,599 ms there). The
      four shard walls sum to about 364 s, so balanced shards land near 90-100 s and Gates near
      2 min 15 s; a fifth shard is the fallback.
- [ ] Measure the longest shard after the round 22 wayfinding changes land. The hosted
      baseline put the hunt file at a median of 279 seconds by itself. If it still sets
      the critical path above two minutes, split independent scenarios into separately
      discoverable test files or make their route fixtures cheaper while preserving every case.
- [ ] Recheck the ten lowest timeout-to-duration ratios using green hosted
      `unit-timings-*` artifacts after those changes. Aim for 4× headroom per route case.
- [ ] Revisit runner capacity with the owner if queueing still keeps Gates above three
      minutes. Record queue and execution time separately in the CI measurements.
- [ ] Recalibrate browser weights in a separate package when fresh full-suite runs show a slow
      shard consistently setting the browser check's wall time.
