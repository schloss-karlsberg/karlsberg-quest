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

- [ ] R19-1. Compare frame times on the reference GPU, holding the playtest's Ehrenhof position from
  before ignition through the first entrance. Check low and normal quality.

## Evidence

- R19-1. The real July quest setup at the playtest position reproduced a 30,330-node ground
  search in one frame for the bonus Glutlinge objective. The objective now identifies its
  stairwell. The system-registry test covers the actual ignition sequence and checks quest
  frame timing and expansion budgets. Controller-driven tests walk through the vestibule and
  upstairs. The generic blocked route test holds still for 60 game seconds, then changes the
  blocking state and start cell to verify that searches can resume.

- R19-3. The quest spawns the last Irrlichter at the Schwanenweiher. The controller test reproduced a catch from that area after waiting 12 seconds. The authored patrol beats keep the unlit crouch approach clear after pauses; a lit, upright walk still ends in a catch (`campaign-wayfinding-hunt.test.ts`). Review: a beat end in the water left one hound sliding along the bank to the route (a crouched catch after a 15 s pause at the east shore, at the playtest's catch spot), and the moved Wegstein failed the POI checks and vanished. The beats now end on dry shore at least 17 m from the route, a test keeps every hound on its beat for 240 s, and the Wegstein stands at 1820/248 (`travel.test.ts`).
- R19-2. The shipped Rund count and Mahnbrief spawn show the receipt within three seconds during the fight. On short touch screens it waits in the notice dock while subtitles fill the band and shows in the next gap without being dropped (review: the first version moved it below the skill row, over crouch, prone and the Aktion pill; `touch-layout.spec.ts` now checks it against the whole fight HUD). The real Westblick transcript holds its receipt through the rewind test, then releases it on the next tick (`story-runtime.test.ts`).
- R19-5. The July fire curtain names the Ehrenhof and the wake lands at 1213/−1111 (`story-runtime.test.ts`).
- R19-7. The fire controller leaves the knockout to combat if Lebenskraft reached zero first (`fx-fire.test.ts`).
- R19-6. The trench wake keeps the map hint quiet at the Q anchor even with the outgoing HUD lead (`travel-runtime.test.ts`).
- R19-4. The last Irrlicht starts the tutorial before the pack can sense, with keyboard and touch labels (`story-runtime.test.ts`).
- R19-9. Starting the real Taleingang echo clears the tracker hint and invalidates the queued toast (`story-runtime.test.ts`).

## Follow-up outside this package

R19-8. Trace the five Steinplatz-to-Brunnen lines by ID. The Steinplatz payout can enqueue a
turn-in and a history line together, while the story has its own queued handoff. Check how those
lines interact with the dialogue hold on the payout notice before changing their timing.
