---
id: TASK-241
aliases:
- TASK-241
title: Round 20 follow-ups
slug: round-20-follow-ups
status: todo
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
created: 2026-12-08
updated: 2026-12-08
---

# Round 20 follow-ups

- [ ] Start a fresh guided tour from the title on keyboard and at 667 × 375 with touch. Record
  game-clock time at the first voluntary movement, the 1789 handoff to Der Hof, and the first
  fight. The hosted tour slice reported Der Hof at 618.7 s from its opening snapshot, including
  a 64.2 s deliberate straying exercise and two Continue checks at the spring. It teleports
  to the first marker, ends before combat, and cannot supply the other two timings.
- [ ] Check the opening movement hint against the chapter card. Try moving during the card,
  moving before looking, and opening Pause or the map before approaching Gerold. Verify that
  looking, talking, the map and the journal are discoverable before they are needed. Check an
  early trot before the Felsenpfad hint and entering the deer stop already crouched or with the
  phone previously opened. Continue during the wind, deer briefing and spring instructions.
- [ ] Time the stops where the group stands still. In the hosted tour slice the dog stop lasted
  23.0 s and the spring station lasted 25.4 s, including dialogue. Check how much of each is dead
  time after the last useful line, and whether the deer stop offers a clear next action if
  the visitor leaves the lens closed. The deer timeout is part of the current optional photo flow.
- [ ] On a reference GPU, repeat the Ehrenhof ignition and vestibule walk at Normal quality.
  PR #212 measured Low and the vestibule during the review. Also follow the live Glutlinge marker
  from the outer approach and watch it update when the nearest Glutling goes around a corner.
- [ ] At the Karlslust and February growls, try crouching and turning off the lantern
  separately in hand play. PR #213's controller table covers both. Review play verified the
  walk from Q at the Tschifflik to the pond and the marked route to the Rondell.
- [ ] Repeat the Steinplatz payout on a short touch screen. Defeat the Steinbrecher, then pick up
  the scorched page quickly while the Steinfraß warning, the Napoleon page and its history line
  are still running. Expect the payout in the first gap after them (the runtime test measures
  4.9–16.9 s depending on how soon the page is picked up) and Laub's Brunnen directions
  („Eine Seite. In so einem Loch …“) only after the payout has gone. Also try it with an
  earlier receipt or echo page in the shared slot. Round 21 measured 22–23 s of waiting
  when a required clue line and the Gruslinge fight were both ahead of the payout. Check
  that the full five-second payout remains readable while walking and that routine tips do
  not delay the Brunnen directions.

## Tour package (`feat/r20-tour-first-minutes`, 2026-12-08)

The first-fifteen-minutes package changes what the first three checks above look at:

- The tour now has a first fight: beat `t19`, about half a minute after the arrival in 1789
  (three tier-0 Nebellinge, no blow below 30 % life). Time it from the title on keyboard and touch.
- The wind stop holds six seconds after the shot; the trough offers the water after three lines;
  spoken lines keep a two-second tail. Re-time the stops on a build with sound.
- Hand play covered station 1 (look, shimmer, talk, group photo), the deer close-up and the
  look on a sneak approach, the trough, the arrival shot, the fight, the hand-over notices and
  the touch layout at 957 × 677 with touch forced on. Still open: a real phone at 667 × 375, a
  full walk from the title without jumps, and the recordings for the three new lines (TASK-014).

## Polish package (`fix/r21-tour-polish`, 2026-12-08)

Touches the first and third checks above:

- The first fight (`t19`) is now a lesson: strike, one telegraphed lunge with the dodge prompt,
  then free fighting. A do-nothing visitor is carried on at 32 s (once the lesson has freed them),
  anyone at 45 s (90 s before). Time it from the title on keyboard and touch; the target for an
  ordinary player is 20–40 s. A bot with perfect aim clears it in about 9 s.
- The deer stop moves on within about 25 s of a flight (60 s before); the chestnut prompt no
  longer comes after one. Re-time the deer stop with a flight and without one.
- Hand play (local build, jumps by debug hook): the shimmer before and after, the lesson's
  telegraph and dodge prompt, a roll noticed (`dodged: true`), the helped path after two missed
  lunges, the group photo (three stars from the front) and the result card at 842 × 596 on
  keyboard and touch and at 667 × 375 touch. Still open: the lesson timed by a person from the
  title, and a group pose (no clip yet).
