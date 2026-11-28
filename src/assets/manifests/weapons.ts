import type { AssetEntry } from '../types';

/**
 * Weapons track (TASK-003, docs/ART-DIRECTION.md §8): own-work models of princely hunting and
 * parade weapons, built in Blender from `art/weapons/` (README there). Nothing places them yet;
 * without eras they are only fetched when a system asks for one. Budget: tests/weapons.test.ts.
 */
const entries: AssetEntry[] = [
  { id: 'weapons.hirschfaenger', kind: 'model', url: 'models/weapons/hirschfaenger.glb', area: 'interiors', bytes: 100004, licence: 'karlsberg-quest.hirschfaenger', note: 'Hirschfänger (hunting hanger), 0.69 m, blade 0.55 m along +z, spine +y (edge down), origin in the middle of the grip; 2,114 triangles, one material.' },
];

export default entries;
