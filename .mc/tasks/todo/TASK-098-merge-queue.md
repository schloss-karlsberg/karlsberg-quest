---
id: TASK-098
aliases:
- TASK-098
title: 'Merge queue: few open pull requests, nobody waits for the owner'
slug: merge-queue
status: todo
priority: 1
owner: ''
projects: []
customers: []
tags:
- dev
- env
sprint: ''
milestone: ''
depends_on:
- TASK-094
due_date: ''
created: 2026-11-28
updated: 2026-11-30
---

# Merge queue: few open pull requests, nobody waits for the owner

The merge-queue workflow and measured spec weights shipped in #147 (`3699df35`). The
selection and planner tests verify the repository-side configuration.

- [ ] Owner or maintainer: confirm the intended `main: tested merges` ruleset is active and
  requires Gates and End-to-end tests. The active branch-rules query returned no rules for
  `main` during the audit. The recent full-suite runs checked ordinary pushes to `main`.
- [ ] After the first normal queued merge, compare its tested SHA with `main` and confirm the
  post-merge push recognizes the successful queue test. On a dropped entry, check whether
  GitHub cancels the run or the shard stops itself.
- [ ] Verify the release pull request with the documented owner bypass on its next release.

## Package Q follow-up (2026-11-30)

The queue still runs Gates and the full merge suite on the combined commit. The plan now budgets
up to ten runners per merge group, including the early browser check. The merge suite includes
the campaign handoffs and all three endings. The single uninterrupted playthrough runs on the
push to `main`. Measure the first real `merge_group` run against the
[hosted baseline and branch measurements](../../../docs/e2e-ci-coverage.md); repository settings
were outside this package.
