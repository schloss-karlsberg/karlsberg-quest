---
id: TASK-196
aliases:
- TASK-196
title: Fix the round-five combat and touch playtest findings
slug: round-five-combat-touch
status: done
priority: 2
owner: ''
projects: []
customers: []
tags:
- bug
- combat
- ux
sprint: ''
milestone: ''
depends_on: []
due_date: ''
created: 2026-11-29
updated: 2026-11-30
---

# Fix the round-five combat and touch playtest findings

## Plan

- [x] F-T7. Keep encounter kills through knockout, era shift and save recovery. Exercise the scripted encounter roster.
- [x] F-T8. Restore the listen prompt on a short release and verify the other hold interactions.
- [x] F-T9. Check raised and ordinary radio clearance at 844 × 390 and 640 × 360.
- [x] F-T10. Queue the Bleiche notices behind combat and the gate briefing.
- [x] F-T6. Start a fresh chapter shortcut once the systems have registered their hooks.
- [x] Check the phone rules and immediate combat close coverage.
- [x] Verify hosted gates and Playwright.

## Progress

- The Wachhaus Nebelling uses the escort path. Fixed escort and second-wave casualties now carry
  across rematerialisation in the running session. Continue restores the existing primary count
  and boss phase. Survivors can regain HP when rebuilt.
- The Taleingang beat had both a hold prompt and a delayed automatic echo. One completed listen
  now starts the echo. Releasing early restores the prompt. The return and inspection holds
  already reset on release. NPC hand-in is a conversation choice.
- The quest banner uses the shared card slot. The gate briefing yields to combat and the caption
  queue defers background sound cues while the fight or banner uses the screen.
- The chapter start hooks register during boot. The shortcut runs synchronously for a new game,
  before the start autosave. The existing phone tests cover N in the past and immediate closure
  on combat engagement while opening, open, or lowering.

- Branch `fix/round5-combat-touch` starts at `51df5842`. The four local gates pass with
  257 unit test files, 3,276 passing tests and 17 existing TODOs. Content validation reports
  25 warnings and zero errors. The browser checks run on GitHub.
- Draft PR #173 covers the full package. The first CI run caught the old Hanne spec assertion
  that expected the task banner while her conversation was open. The browser spec now checks
  that the banner waits until the conversation closes.

## Follow-up

- On the next human playthrough, verify the Wachhaus escort stays gone after a knockout and check
  the reading order at the Bleiche on a physical landscape touch device.
- If N is blocked at the Bleiche outside combat, capture `kq.photo.state().blocked` and the current
  story beat. The past permits opening the viewfinder with „Kein Netz“. Combat, conversation and
  scene ownership can keep it down.

## Closing audit (2026-11-30)

Done. #173 passed Gates and End-to-end tests. `tests/combat-autosave.test.ts` and
`tests/chapter-k2-runtime.test.ts` cover fixed defeats and release of the Taleingang hold.
`tests/photo-raise.test.ts` covers immediate phone closure. `tests/story-runtime.test.ts` and
`e2e/chapter-k1-disguise.spec.ts` cover the Bleiche notice order, `e2e/touch.spec.ts` the radio
clearance, and `tests/devstart.test.ts` the fresh shortcut. Physical touch and the
Wachhaus knockout are in TASK-202.
