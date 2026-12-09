/**
 * Set pieces (docs/ACTION-RPG.md §14): the Festsaal choice as four things in the room, and the
 * timelines of the endings staged in the engine.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { historyAtTurnin } from '../src/systems/quests/logic';
import { FESTSAAL_LABELS, festsaalSpots } from '../src/systems/interiors/festsaal';
import type { Door, IRoom, Win } from '../src/systems/interiors/types';
import { MATCH, matchAt } from '../src/systems/story/endings/match';
import { BURN_MATCH, STAGE_SECONDS, STAGE_SECONDS_REDUCED, burnShotAt, keepEyesAt, stageAt, stageSeconds } from '../src/systems/story/endings/stage';

const room = {
  index: 3,
  id: 'KB-B01/B01.2.og-festsaal',
  roomId: 'B01.2.og-festsaal',
  floor: 250,
  cx: 10,
  cz: 5,
  // 20 × 10 m, u along +x, v along +z
  frame: { ox: 0, oz: 0, ux: 1, uz: 0, vx: 0, vz: 1, L: 20, W: 10 },
} as unknown as IRoom;
const door = { a: 3, b: 4, kind: 'inner', cx: 0, cz: 5, nx: -1, nz: 0, floor: 250 } as unknown as Door;
const win = { room: 3, cx: 9, cz: 0, nx: 0, nz: -1, y0: 251, y1: 253 } as unknown as Win;

describe('the Festsaal choice: four things in the room', () => {
  const spots = festsaalSpots(room, [door], [win]);
  const at = (k: string) => spots.find((s) => s.key === k)!;

  it('places the handle, the ducat, the clock and the way out — one each, apart', () => {
    expect(spots.map((s) => s.key).sort()).toEqual(['dukat', 'nichts', 'tuergriff', 'uhr']);
    expect(Object.keys(FESTSAAL_LABELS).sort()).toEqual(['dukat', 'nichts', 'tuergriff', 'uhr']);
    for (const a of spots)
      for (const b of spots) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z), `${a.key}–${b.key}`).toBeGreaterThan(1.5);
  });

  it('the ducat lies on the window sill (inside), the way out is inside the door, the clock far from it', () => {
    expect(at('dukat').y).toBeCloseTo(251.02, 2);
    expect(at('dukat').z).toBeGreaterThan(0);
    expect(at('dukat').z).toBeLessThan(0.5);
    expect(at('nichts').x).toBeGreaterThan(0);
    expect(at('nichts').x).toBeLessThan(1);
    expect(at('uhr').x).toBeGreaterThan(15);
    // Hanne at the centre holds the handle out towards the door
    expect(Math.hypot(at('tuergriff').x - room.cx, at('tuergriff').z - room.cz)).toBeLessThan(1);
    expect(at('tuergriff').x).toBeLessThan(room.cx);
    for (const s of spots) expect(s.y).toBeGreaterThan(room.floor);
  });
});

describe('endings staged in the engine', () => {
  it('each ending fades in, plays, fades out to the card', () => {
    for (const id of ['museum', 'burn', 'keep'] as const) {
      const T = STAGE_SECONDS[id];
      expect(stageAt(id, 0, false).fade).toBeGreaterThan(0.8);
      expect(stageAt(id, T / 2, false).fade).toBeLessThan(0.05);
      expect(stageAt(id, T, false).fade).toBeGreaterThan(0.9);
    }
  });

  it('museum: the camera lifts a little and the fog thins towards dawn; the last hound is down before the fade', () => {
    const m0 = stageAt('museum', 0.5, false);
    const m1 = stageAt('museum', STAGE_SECONDS.museum - 1.2, false);
    // a small crane, not a flight: the hounds stay large in the picture
    expect(m1.rise).toBeGreaterThan(m0.rise + 0.8);
    expect(m1.rise).toBeLessThan(2);
    expect(m1.back).toBeLessThan(2.5);
    expect(m1.fog).toBeLessThan(0.4);
    expect(m1.sun).toBeGreaterThan(0.8);
    // hunt:tableau 'lie': hound k is down at 1.6 + 0.85 k + 1.3 s; the fifth before the picture fades
    expect(1.6 + 0.85 * 4 + 1.3).toBeLessThan(STAGE_SECONDS.museum - 1.2);
  });

  it('keep: the dark closes, the view turns round and comes down to the prints, then lifts to the eyes', () => {
    const start = stageAt('keep', 1, false);
    expect(start.turn).toBe(0);
    expect(start.pitch).toBeCloseTo(0);
    // found: turned round, looking down from a lower eye; held there for two seconds
    for (const t of [5.6, 6.6, 7.6]) {
      const k = stageAt('keep', t, false);
      expect(k.dark).toBeCloseTo(1, 2);
      expect(k.turn).toBeCloseTo(Math.PI, 2);
      expect(k.pitch).toBeLessThan(-0.55);
      expect(k.down).toBeGreaterThan(0.5);
      expect(k.zoom).toBeGreaterThan(0.4);
      expect(k.fade).toBeLessThan(0.05);
    }
    // the eyes open while the view lifts along the prints
    expect(keepEyesAt(false)).toBeGreaterThan(6.5);
    expect(keepEyesAt(false)).toBeLessThan(8);
    const end = stageAt('keep', STAGE_SECONDS.keep - 1.3, false);
    expect(end.pitch).toBeGreaterThan(-0.2);
    expect(end.turn).toBeCloseTo(Math.PI, 2);
    expect(end.fade).toBeLessThan(0.05);
  });

  it('burn: the match first (a close lens, the surroundings held dark), then the pages, the memories, the climb', () => {
    // the close-up holds until the paper has caught, then the view lifts to the flying pages
    for (const t of [0.6, MATCH.strike + 0.2, MATCH.catch + 0.3]) {
      const b = stageAt('burn', t, false);
      expect(b.zoom).toBeGreaterThan(0.95);
      expect(b.dim).toBeGreaterThan(0.95);
      expect(b.pitch).toBeLessThan(-0.45);
    }
    expect(stageAt('burn', MATCH.strike + 0.2, false).fade).toBeLessThan(0.1);
    const lifted = stageAt('burn', 3.6, false);
    expect(lifted.zoom).toBeCloseTo(0, 2);
    expect(lifted.dim).toBeCloseTo(0, 2);
    // the flame: dark before the strike, a flare, a steady burn, out when the match is taken away
    expect(matchAt(MATCH.strike - 0.05, false).lit).toBe(false);
    expect(matchAt(MATCH.strike + 0.14, false).level).toBeGreaterThan(1.1);
    expect(matchAt(1.2, false).level).toBeCloseTo(1, 1);
    expect(matchAt(MATCH.reach, false).travel).toBeCloseTo(1, 2);
    expect(matchAt(MATCH.catch, false).burn).toBe(0);
    expect(matchAt(MATCH.catch + 1, false).burn).toBeGreaterThan(0.2);
    expect(matchAt(MATCH.out + 0.1, false).lit).toBe(false);
    expect(BURN_MATCH).toBeGreaterThanOrEqual(MATCH.catch);
    // the memories come before the climb: three pages, three shots, in order
    expect([3.5, 6.5, 9.5, 12.5].map((t) => burnShotAt(t + BURN_MATCH, false).i)).toEqual([0, 1, 2, -1]);
    expect(stageAt('burn', 9 + BURN_MATCH, false).pitch).toBeCloseTo(-0.05, 5);
    expect(stageAt('burn', 14.5 + BURN_MATCH, false).pitch).toBeGreaterThan(0.6);
  });

  it('reduced motion: no flight (still shots, no camera path in between), shorter; the flame is steady', () => {
    expect(STAGE_SECONDS_REDUCED).toBeLessThan(STAGE_SECONDS.museum);
    for (const id of ['museum', 'keep', 'burn'] as const) {
      const T = stageSeconds(id, true);
      expect(T).toBeLessThan(STAGE_SECONDS[id]);
      const a = stageAt(id, T * 0.2, true);
      const b = stageAt(id, T * 0.45, true);
      expect(a.rise).toBe(b.rise);
      expect(a.turn).toBe(b.turn);
      expect(stageAt(id, T, true).fade).toBeGreaterThan(0.9);
    }
    // keep: the second still shows the prints; the eyes open with it
    const k = stageAt('keep', STAGE_SECONDS_REDUCED * 0.7, true);
    expect(k.turn).toBeCloseTo(Math.PI, 5);
    expect(k.pitch).toBeLessThan(-0.4);
    expect(keepEyesAt(true)).toBe(STAGE_SECONDS_REDUCED / 2);
    // burn: the match's still, then the memories fit into the shorter version, then the present
    const t0 = burnShotAt(0, true).t0;
    expect(stageAt('burn', t0 - 0.1, true).zoom).toBe(1);
    expect(stageAt('burn', t0 + 0.1, true).zoom).toBe(0);
    expect([0.5, 2.1, 3.7].map((t) => burnShotAt(t0 + t, true).i)).toEqual([0, 1, 2]);
    expect(burnShotAt(t0 + 5.2, true).i).toBe(-1);
    expect(t0 + 4.8).toBeLessThan(stageSeconds('burn', true) - 1);
    expect(stageAt('burn', 9, true).pitch).toBeCloseTo(-0.05, 5);
    // a steady flame: no flare over 1, already at the corner, and the paper still catches
    const levels = [0.3, 0.6, 1, 1.5, 2].map((t) => matchAt(t, true).level);
    expect(Math.max(...levels)).toBeLessThanOrEqual(1);
    expect(matchAt(0.2, true).travel).toBe(1);
    expect(matchAt(t0, true).burn).toBeGreaterThan(0.2);
  });
});

describe('playtest round 4: no lecture at the climax', () => {
  it('a quest tells history_at_turnin lines at its turn-in (default one, 0 = later or the codex)', () => {
    expect(historyAtTurnin({})).toBe(1);
    expect(historyAtTurnin({ history_at_turnin: 0 })).toBe(0);
    const k4 = JSON.parse(readFileSync('content/quests/04-kapitel-4.quests.json', 'utf8')) as { quests: { id: string; history_at_turnin?: number }[] };
    for (const id of ['q.k4.standpunkt', 'q.k4.stellen']) expect(historyAtTurnin(k4.quests.find((q) => q.id === id)!)).toBe(0);
  });
});
