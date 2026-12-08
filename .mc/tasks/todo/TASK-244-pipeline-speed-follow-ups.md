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
