import type { SystemLoader } from '../core/systems';

/**
 * Feature systems, in init order (an `after: [...]` in a system overrides the order).
 * ONE line per feature. Each module lives in src/systems/<feature>/index.ts and
 * default-exports `defineSystem({ id, init, update, frame, dispose })`.
 */
export const SYSTEM_LOADERS: SystemLoader[] = [
  () => import('./survey'),
  () => import('./footsteps'),
  () => import('./ambience'),
  () => import('./hunt'),
  () => import('./menagerie'),
  () => import('./fx'),
  () => import('./chronik'),
  () => import('./story'),
  () => import('./interiors'),
  // people contract v0 (modern NPCs behind a mesh-independent handle API, ctx.people); before npc, which binds talkable people
  () => import('./people'),
  // fauna contract v0 (animal bodies behind a mesh-independent handle API, ctx.fauna); the behaviour layer (animals) declares after: ['fauna']
  () => import('./fauna'),
  // tour animals (C5): the roe doe + fawn and Jost's dogs, behaviour over the fauna bodies; today only
  () => import('./animals'),
  () => import('./npc'),
  () => import('./barks'),
  // the desktop key „Etwas sagen“: the player character repeats one of his lines, just for fun
  () => import('./say'),
  () => import('./skills'),
  () => import('./tools'),
  () => import('./scenery'),
  // Action-RPG layer (docs/ACTION-RPG.md): progression before combat before quests
  () => import('./progression'),
  () => import('./combat'),
  () => import('./quests'),
  // world: Vermessungspunkte, fast travel, route POIs, Wegweiser (after combat / quests / story)
  () => import('./travel'),
  // the Fläschchen: 24 hidden bottles, one table, the Journal row and the Regal (after travel)
  () => import('./flaschen'),
  // throw chestnuts, cut ferns and grass with the staff (after progression / combat: their events)
  () => import('./forage'),
  // the Karlsbergquelle: its living water and the touch that starts the time travel (prologue p3q)
  () => import('./quelle'),
  // in-game cinematics (camera takeover, skip, reduced motion; contract C1)
  () => import('./cinematic'),
  // the tour group: Gerold walks the route, the group follows (WP-16, era today)
  () => import('./walk'),
  // the end-of-game party on today's plateau: people, dogs, set, credits strip and orbit (bible 06 §8)
  () => import('./party'),
  // smartphone photo mode (N): present-day photo targets, the album (docs/ARCHITECTURE.md "Fotomodus")
  () => import('./photo'),
  () => import('./minimap'),
  // "Unauffällig": the court's watchers, suspicion, the gate inspection (after npc / scenery / story)
  () => import('./court'),
  // chapter 1's lines for the court (content strings only; after court so they override its placeholders)
  () => import('./court-k1'),
  // F8 notes + passive local telemetry (docs/ARCHITECTURE.md "Notizen & Telemetrie"), last: listens to everyone
  () => import('./notes'),
];
