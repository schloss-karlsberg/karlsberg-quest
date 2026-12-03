---
id: TASK-239
aliases:
- TASK-239
title: 'Enable the Orangerie chase camera regression'
slug: orangerie-chase-camera-regression
status: done
priority: 2
owner: ''
projects: []
customers: []
tags:
- camera
- story
sprint: ''
milestone: ''
depends_on: []
due_date: ''
created: 2026-12-03
updated: 2026-12-04
---

# Orangerie chase camera regression

- Once package N’s squeeze fix is on main, enable the Orangerie wall case in `tests/campaign-camera-interior.test.ts` and verify the camera distance and pitch along the real February escape route.
- **Done (train 25, PR #209 + PR #210):** the Orangerie wall case in `tests/campaign-camera-interior.test.ts` runs unskipped on the combined branch and passes: along the eight-point February escape route (four samples per leg, heading along the route) the walking lens stays farther than 1.45 m from the player and its pitch above −0.5 rad with #209’s shoulder-height squeeze rule.
