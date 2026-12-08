---
id: TASK-243
aliases:
- TASK-243
title: Round 22 follow-ups
slug: round-22-follow-ups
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

# Round 22 follow-ups

- [ ] R22-15. Rework the long passive waits in the Galerie echo (45 s), Strohkarren echo
  (45 s) and Wache echo (34 s). The Wachbuch examine prompt advertised an action that could
  not run until the Wache echo had ended. Preserve the spoken evidence and make the
  interaction available when the prompt says it is.
- [ ] Review stealth tension. The current design feels all or nothing: crouched and dark avoids
  detection even while fighting beside a patrol. Seven hounds at the kennel pose little suspense. Repeat the five patrol
  approaches in TASK-242 when testing a change.
- [ ] Give the tour group a pose for the group photo and verify it through the viewfinder.
- [ ] Review Marlene's portrait in the ending.
- [ ] Record and check the replacement February and July radio takes. The authored wording
  changed for the patrol reaction, the carriage approach and the warning about lantern light.
- [ ] Hand-play the July escape retry and the February bend and Registratur entrance with
  physical input and recordings. Confirm that the room name is current at the Damm,
  Ehrenhof and Forsthaus and that the listening ring retires before Soll's arrival.
- [ ] The quest feed (the „✓ …“ ticks at the right edge) meets the key prompt: at 640 × 360
  keyboard the „Untersuchen“ pill covers the lower tick and a second tick runs off the bottom
  edge; at 842 × 596 touch the Aktion pill sits on both ticks. Seen in the tracker screenshots
  of `e2e/touch-layout.spec.ts` (two quest objectives ticked off next to an examine prompt).
- [ ] Hand-check the tracker on short screens with two or three quests running: the lead row
  must stay visible when it belongs to a later quest (a ready quest whose giver is in another
  era, the main offer row above it), also in a fight. The e2e check moves the lead quest in
  the DOM; play it with real quest states.

- [ ] Hand-play the Steinfresser counters on the uneven ground at the Wachhäuser and
  Baumagazin. Try a backward roll, a sideways roll and walking out of the stomp. Try a
  distant Mauerbrecher throw separately and check the directional falling-stone warning
  while turning the camera.
- [ ] Hand-play the Festsaal approach from both sides of the stair door with keyboard and touch,
  including reduced motion. Check the first look, the next second of walking and the readable
  timer during the joystick tutorial on a short touch screen.
- [ ] Blow the Zwinger horn using the real Aktion button at 667 × 375, including releasing
  a note early and pausing. Check the Morgengrauen cards after an uninterrupted ending.
