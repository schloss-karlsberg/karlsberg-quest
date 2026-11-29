---
id: TASK-192
aliases:
- TASK-192
title: Fix campaign wayfinding and round-three playtest regressions
slug: round-three-campaign-playtest
status: done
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
created: 2026-11-29
updated: 2026-11-29
---

# Fix campaign wayfinding and round-three playtest regressions

## Plan

- [x] Advance route leads through the ring and keep direction stable through bends, doors and open passages.
- [x] Walk the reported palace stalls with the real player controller and check the camera at the Nordflügel arch.
- [x] Simulate the campaign's marked quest legs and NPC return trips.
- [x] Offer ready turn-ins on E and extend quest dialogue reach on a clear indoor approach.
- [x] Reduce simultaneous pressure in the Küchenhof and on the Raureif trail, with level-appropriate combat simulations.
- [x] Retire obsolete coat and sprint hints, limit the guard bark and align the Chapter 4 opening card.
- [x] Pass the local gates.
- [ ] Verify the hosted Playwright checks.

## Progress

- Branch `fix/night-route-marker` from integration train 6.
- The 60 Hz follower reaches Hanne from the Registratur, the carriage passage and the courtyard stairs.
  It also follows the west approach to the Ehrenhof and takes both directions between the
  Registratur and the Küchenhof. The marked quest legs also pass with streamed interior
  furniture colliders loaded. The Nordflügel camera test covers normal and reduced motion.
- Review PR #168: https://github.com/schloss-karlsberg/karlsberg-quest/pull/168
- Ready turn-ins open on the hand-in card, and the extended indoor approach gives nearby
  documents priority until the turn-in is ready. The NPC and campaign specs use E directly.
- The staged combat keeps six counted letters and three counted hounds. The optional frost pack
  is off the main trail and its elite arrives last. The balance tests use level 3 and level 5
  with the main-quest weapons and unspent talents.
- Follow-up for the owner playthrough: check the archway framing at natural speed and the timing
  of the sprint tip on a small touch screen. The controller and UI tests cover the underlying behaviour.
- Local gates passed with 256 test files, 3,172 passing tests, and 17 existing TODOs.
  Content validation reported 25 warnings and zero errors. The production build passed.
- CI iteration 1: the five-start Hanne follower took 6.8 seconds on the hosted runner. Its
  Vitest timeout now allows for runner speed while the in-game step and stall limits stay in force.
- CI iteration 1 also found that the campaign helper still expected all three frost hounds at
  once. It now verifies two opening hounds, a stronger final hound, and credit for all three.
- The court spec now counts the spoken warning and tests a second sprint after the old cooldown.

## Ehrenhof gate regression (package G)

The arrival quest targeted a point inside the fence. The west-approach test used a separate
exterior coordinate, so it missed the route through the service approach and the premature echo.

- [x] Use the real quest marker outside the west gate, within the inspector's prompt range.
- [x] Turn unadmitted visitors back to the forecourt from the courtyard.
- [x] Require a passed inspection before the gate echo and repair premature progress on Continue.
- [x] Check authored quest marker walks against clue, talk, pickup and gate ranges across K1–K4.
- [x] Check the Tour trough and the story's spatial checkpoint conditions against the follower.
- [x] Keep narrow markers visible, preserve new route shortcuts and keep the scripted patrol and
  Karlslust pursuit directions in front of the active quest markers.

The marker follower verifies the exterior approach. Court and story tests cover the turnback,
arrival order and old-save recovery. The disguise browser spec covers entry through the east side.

PR #169 adds the existing Tour and campaign specs' beat-order assertions. The Vitest follower
drives the gate and the Tour handover steps in order and exercises the other positional
checkpoints individually. Follow-up: drive full chapters from the live marker in one simulation,
including moving NPCs, combat, and the timing of dialogue and cinematic triggers.

The initial hosted run caught a deer photo test stepping without drawing through the
camera hand-back. The animals spec now waits for the override to clear on a rendered frame,
as the Tour spec already does.

The cross-system integration spec listens to the present-day version of its test echo while
K1 is still in the prelude. This keeps the spring wake assertion and respects the admission rule.

The Tour order check uses first entries. The two deliberate t17 reloads report resume events and
remain part of the same beat.

## Round-five marker playtest

- Branch `fix/round5-playtest` from `51df5842`.
- [x] Follow the live lead in one simulation from the moving tour group through every chapter and the Keep credits.
- [x] Continue at each chapter start and recover from main-route knockouts, patrol, garden and Parforce catches, empty oil, smoke and Steinfraß.
- [x] Exercise authored marker legs against the shipped walking collider in the separate wayfinding suite.
- [x] Fix the two Parforce marker handoffs, retain the upper-storey Festsaal direction after smoke and clear the outdated trench direction after the drive.
- [x] Verify the hosted tour-to-credits campaign and all three endings in PR #174.
- [ ] Check real input, camera and audio in the owner playthrough.

The continuous test advances the real story, quest book, tour walkers, Q input gate and progression.
It uses the existing combat simulation at the earned level and weapon. Echoes, feature interaction
events, catches, collision-free movement and the ending presentation are modeled. The collision
suite tests the doors and terrain independently. Two disconnected upper shells, Wintergarten and
Durchgang Nord, remain outside the walkable palace. Follow up with a live walk of the Parforce handoffs and the Festsaal retry, including camera and
input handoffs. Check actual watch timing and audio on the deployed build.

The first hosted run caught a text-only arrival instruction exposed as a map coordinate. The
HUD now requires both coordinates when it falls back to the story objective.
