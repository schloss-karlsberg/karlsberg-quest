---
id: TASK-231
aliases:
- TASK-231
title: 'Tour: fill the silent group walks (t9, t14) and fix the "Wir warten vorne" leash'
slug: tour-silent-walks
status: todo
priority: 3
owner: ''
projects: []
customers: []
tags:
- story
- content
- dev
sprint: ''
milestone: ''
depends_on: []
due_date: ''
created: 2026-12-01
updated: 2026-12-01
---

# Tour: fill the silent group walks (t9, t14) and fix the "Wir warten vorne" leash

Round-thirteen playtest, new-player run: "A lot of following the group with nothing to do. Long
silent stretches of 40–70 s on t9 and t14." Also suspected: "the group walks faster than walking
speed: „Kommst du? Wir warten vorne.“ while I was 11–14 m behind and they kept moving."

## Findings (code check, PR #196)

- **t9 „Am Hang entlang“** and **t14 „Zur Quelle“** (`content/story/00-tour.story.json`) only start
  Gerold's walk (`npc walk … speed 1.9, wait r 25`) and set „Der Gruppe folgen“; nothing is said
  on the way, the chestnut pickups are the only thing to do.
- **The leash** (`src/systems/walk/walker.ts` `stepWalker`) measures the player's distance to the
  **leader** (Gerold, at the head). He stops and barks at 25 m. A player 11–14 m behind the
  group's tail is easily 25 m from Gerold, so he says „Wir warten vorne“ while the followers still
  close up to their slots behind him, which reads as "they keep walking". The walk speed (1.9 m/s)
  is under the player's walk speed, so the group is not too fast.

## Proposal

1. **Walk-and-talk stops on the route.** Add 2–3 short spoken remarks per walk, fired by arc length
   on `p-fuehrung` (a new optional `remarks: [{ at: <m>, line: <id> }]` on the `npc walk` action,
   emitted as `walk:bark` when the leader passes `at`, only while the player is within 25 m and not
   in a conversation). Content: Gerold and group members on what is in view (the Hang, the Wildpark
   fence, the Quelle path), every fact with a source, invented parts labelled FIKTION. They need
   voice clips like the other tour lines (synthetic, credited) or ship subtitle-only first.
2. **One thing to do on t14:** a second small chestnut cluster or a codex Fundstück off the path,
   within the leash.
3. **Leash from the tail:** let the waiting walker measure the player's distance to the nearest
   group member (the follow group's tail), not to the leader, and say „Wir warten vorne“ only once
   the followers have stopped too; or change the line to one that fits a group that is still
   closing up („Wir gehen langsam vor.“).
4. Tests: a walker unit test for the tail leash; a story test that the remarks fire once each.
