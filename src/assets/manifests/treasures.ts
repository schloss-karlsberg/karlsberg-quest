import type { AssetEntry } from '../types';

/**
 * Treasures track (TASK-004, docs/ART-DIRECTION.md §8): own-work models of surviving Karlsberg
 * treasures, built in Blender from `art/treasures/` (README there). Nothing places them yet;
 * without eras they are only fetched when a system asks for one. Budget: tests/treasures.test.ts.
 */
const entries: AssetEntry[] = [
  { id: 'treasures.spazierstock', kind: 'model', url: 'models/treasures/spazierstock.glb', area: 'interiors', bytes: 185076, licence: 'karlsberg-quest.spazierstock', note: 'Walking stick of Duke Karl II. August (Munich Schatzkammer no. 1130), 0.902 m, standing along +y with the knob at the top, origin in the middle of the knob; 1,880 triangles, one material.' },
];

export default entries;
