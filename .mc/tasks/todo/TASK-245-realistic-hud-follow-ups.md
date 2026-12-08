---
id: TASK-245
aliases:
- TASK-245
title: Realistic HUD hand checks
slug: realistic-hud-follow-ups
status: todo
priority: 2
owner: ''
projects: []
customers: []
tags:
- dev
- testing
sprint: ''
milestone: ''
depends_on: []
due_date: ''
created: 2026-12-08
updated: 2026-12-08
---

# Realistic HUD hand checks

- [x] Add a campaign-derived loadout and shared layout assertion to the live HUD checks.
  Evidence: the marked campaign verifies the export and the HUD specs use it.
- [x] Cover a Chronik receipt through an incoming caption and payout.
  Evidence: `tests/cards.test.ts` checks waiting, continuous display and the full timer.
- [ ] Play the Festsaal choice inside the room on touch from arrival through the stair door.
  Check the lead, all object prompts and the timer with the complete player HUD.
- [ ] On a real 844×390 phone, carry chestnuts and read the patrol chip through sniff, growl,
  settle, clear and chase. Check both the resting and moving stick and reduced motion.
