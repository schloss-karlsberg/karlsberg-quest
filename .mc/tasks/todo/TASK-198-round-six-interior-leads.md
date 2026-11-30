---
id: TASK-198
aliases:
- TASK-198
title: Fix round-six interior leads and tour arrival
slug: round-six-interior-leads
status: todo
priority: 1
owner: ''
projects: []
customers: []
tags:
- bug
- story
- ux
sprint: ''
milestone: ''
depends_on: []
due_date: ''
created: 2026-11-30
updated: 2026-11-30
---

# Fix round-six interior leads and tour arrival

- [ ] During the next approved voice batch, record `laub.t.seite` for the current wording in
  `content/story/00-tour.story.json`. It has no entry in `public/voice/manifest.json`.
  Use the existing voice workflow and check the manifest text hash and `tests/voice-assets.test.ts`.
  The shipped subtitle and murmur fallback cover the line until the clip is available.

Done on main: #176 passed Gates and End-to-end tests. `tests/campaign-wayfinding.test.ts`
walks the shipped interior geometry, `tests/story-runtime.test.ts` covers the ordered tour
lines in both motion modes, and `e2e/framerate.spec.ts` and `e2e/minimap.spec.ts` cover
read-only settings. The phone refusal cue shipped with the handoff. Natural-speed arrival and
physical touch checks are in TASK-202.
