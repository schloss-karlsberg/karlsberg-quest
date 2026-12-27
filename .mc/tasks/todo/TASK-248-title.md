---
id: TASK-248
aliases: [TASK-248]
title: Studio intro and title menu
slug: title
status: review
priority: 3
tags: [ui]
created: 2026-12-23
updated: 2026-12-27
---

# Studio intro and title menu

Give the game a distinctive opening and credit Henhouse Games.

## Plan

- [x] Draw an original rooster emblem and show a skippable German studio credit during startup.
- [x] Frame the live landscape with a gilded title, clearer actions and compact help.
- [x] Check keyboard, touch, reduced motion and saves. Update docs and run gates.

## Progress

Branch: feat/task-248-title

PR: https://github.com/schloss-karlsberg/karlsberg-quest/pull/282

Studio and menu implemented. Desktop and phone previews captured. Typecheck, validation and production build passed. See the PR for browser and unit results.

Owner feedback (2026-12-27): the studio credit is short (was 2.6 s). It shows opaque at once, holds 1 s from the first painted frame and fades out in 0.25 s, with a 3 s fallback when no frames arrive.
