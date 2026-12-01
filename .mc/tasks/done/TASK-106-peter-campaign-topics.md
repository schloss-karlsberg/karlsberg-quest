---
id: TASK-106
aliases:
- TASK-106
title: Clear the queued armchair clue before talking to Peter in the campaign
slug: peter-campaign-topics
status: done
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
created: 2026-11-29
updated: 2026-12-01
---

# Clear the queued armchair clue before talking to Peter in the campaign

## Evidence

- Runs 46179946828 and 46199112797 failed at the empty Peter topic assertion. The
  first run captured an open armchair clue page. The earlier helper advanced the
  presentation clock too little and could press E while a modal owned input.
- Main now ticks cards in fixed updates and protects the live prompt from background
  clue pages. The shared July playthrough in `e2e/helpers/k3.ts` also waits for the
  specific armchair page at its source, dismisses it, and requires Peter's live talk
  prompt before pressing E. A failure reports the NPC, quest, card and pause state.
- Hosted run [46638984609](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46638984609)
  passed the July chapter selection, including the shared campaign exchange with Peter.
- Hosted run [46638989737](https://github.com/schloss-karlsberg/karlsberg-quest/actions/runs/46638989737)
  passed the uninterrupted title-to-credits campaign with the armchair page and Peter exchange.
