---
id: TASK-240
aliases:
- TASK-240
title: Round 19 playtest follow-ups
slug: round-19-playtest
status: todo
priority: 1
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
created: 2026-12-04
updated: 2026-12-04
---

# Round 19 playtest follow-ups

## Remaining

- [ ] R19-5 and R19-7. Name the Ehrenhof after a July fire knockout and report one catch with the
  original cause if combat and smoke reach their limits close together.
- [ ] R19-6, R19-4 and R19-9. Omit the map hint on a trench retry that expects an era shift.
  Teach stealth before the patrol begins sensing. Retire the Taleingang hint after listening starts.
- [ ] R19-1. Compare frame times on the reference GPU, holding the playtest's Ehrenhof position from
  before ignition through the first entrance. Check low and normal quality.

## Evidence

- R19-1. The real July quest setup at the playtest position reproduced a 30,330-node ground
  search in one frame for the bonus Glutlinge objective. The objective now identifies its
  stairwell. The system-registry test covers the actual ignition sequence and checks quest
  frame timing and expansion budgets. Controller-driven tests walk through the vestibule and
  upstairs. The generic blocked route test holds still for 60 game seconds, then changes the
  blocking state and start cell to verify that searches can resume.

- R19-3. The quest spawns the last Irrlichter at the Schwanenweiher. The controller test reproduced a catch from that area after waiting 12 seconds. The authored patrol beats keep the unlit crouch approach clear after pauses; a lit, upright walk still ends in a catch (`campaign-wayfinding-hunt.test.ts`).
- R19-2. The shipped Rund count and Mahnbrief spawn show the receipt within three seconds with continuous captions. The real Westblick transcript holds its receipt through the rewind test, then releases it on the next tick (`story-runtime.test.ts`).
