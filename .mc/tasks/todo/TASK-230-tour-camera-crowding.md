---
id: TASK-230
aliases:
- TASK-230
title: 'Tour camera: crowding by walkers, rocks and poles'
slug: tour-camera-crowding
status: todo
priority: 3
owner: ''
projects: []
customers: []
tags:
- camera
- render
- dev
sprint: ''
milestone: ''
depends_on: []
due_date: ''
created: 2026-12-01
updated: 2026-12-01
---

# Tour camera: crowding by walkers, rocks and poles

Round-thirteen playtest R13-8: in the tour the camera is very close and the frame is cluttered.

- At the Quelle trough the player model dithers and a dark blurred pole or branch cuts across the screen.
- On the Felsenpfad the camera hugged a huge rock that filled a third of the view.
- Walking in the group, other walkers' heads and bodies fill the frame.

## Still open

- Play the full tour on desktop and at 640×360. Require a clear view while passing visitors,
  the Felsenpfad and Quelle fittings. Identify any remaining offending mesh from the lens.
  The present-day sandstone and spring props now opt into the lens fade.
- Sample the moving group and the near-lens fade with 16 people on a real GPU. The fixed-frame
  coverage checks draw work. The authored guide uses shared opacity variants, and each
  stand-in reuses its existing material. The fade adds no draws or per-frame allocations.
