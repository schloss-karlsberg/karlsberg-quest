import { describe, expect, it, vi } from 'vitest';
import k3 from '../content/quests/03-kapitel-3.quests.json';
import k3Story from '../content/story/03-kapitel-3.story.json';
import { PackSim } from '../src/systems/hunt/sim';
import type { StoryFile } from '../src/systems/story/types';
import { follow } from './campaign-wayfinding-fixture';
import { activeHunt, authoredPack, cleanUpHuntAfterEach } from './campaign-wayfinding-hunt-fixture';
import { testJulyPatrols } from './campaign-wayfinding-hunt-july-fixture';

describe('campaign markers with the active hunt', () => {
  cleanUpHuntAfterEach();
  testJulyPatrols(['sneaks crouched', 'walks upright and ignores the growl']);

  // Preserve all 240 seconds of simulation at each patrol site to see every turn.
  it.each(['k3_6', 'k3_7'])('keeps every %s hound on its beat, clear of walls and water', (beatId) => {
    const { w, ctx, step } = activeHunt('1793-07');
    const beat = (k3Story as StoryFile).beats.find((b) => b.id === beatId)!;
    const pack = authoredPack(beat);
    const beats = pack.beats!;
    expect(beats, 'authored sentry beats').toHaveLength(3);
    const update = vi.spyOn(PackSim.prototype, 'update');
    const offBeat = (h: { x: number; z: number }, b: (typeof beats)[number]) => {
      const vx = b.b.x - b.a.x;
      const vz = b.b.z - b.a.z;
      const t = Math.max(0, Math.min(1, ((h.x - b.a.x) * vx + (h.z - b.a.z) * vz) / (vx * vx + vz * vz)));
      return Math.hypot(b.a.x + t * vx - h.x, b.a.z + t * vz - h.z);
    };
    let ticks = 0;
    let worst = 0;
    const turns = [0, 0, 0];
    const lastTarget: (string | undefined)[] = [];
    const ends = beats.flatMap((b) => [b.a, b.b]);
    if (beatId === 'k3_6') {
      // The walk past the rotunda's east side (the k3 e2e line) is a fair crouched way through:
      // no beat end within 10 m of it (crouched sight is about 9.5 m). A near end 6 m off it caught
      // the crouched e2e walker while it waited for the hounds to turn away.
      const line = [{ x: 1290, z: -1180 }, { x: 1293, z: -1226 }, { x: 1291, z: -1238 }];
      for (const end of ends) for (let i = 1; i < line.length; i++) {
        expect(offBeat(end, { a: line[i - 1]!, b: line[i]! }), `beat end ${end.x}/${end.z}`).toBeGreaterThanOrEqual(10);
      }
    }
    if (beatId === 'k3_7') {
      // Hanne's jaguar is calmed with a lit lantern inside its area: no hound may patrol there
      // (the Zwinger beats once ran straight through it and caught every jaguar run).
      const area = k3.quests.find((q) => q.id === 'q.k3.jaguar')!.objectives[0]!.where as { x: number; z: number; r: number };
      for (const end of ends) {
        expect(Math.hypot(end.x - area.x, end.z - area.z), `beat end ${end.x}/${end.z}`).toBeGreaterThan(area.r);
      }
    }
    // the player waits far away (the palace terrace or the gate)
    const away = beatId === 'k3_6' ? { x: 1290, z: -1150 } : { x: 1270, z: -1300 };
    follow(w, away, { x: away.x + 50, z: away.z, r: 1 }, undefined, () => {
      ++ticks;
      if (ticks === 60) ctx.events.emit('threat:configure', pack);
      step();
      const sim = update.mock.contexts.at(-1) as PackSim | undefined;
      if (!sim) return;
      if (ticks === 61) for (const end of ends) {
        expect(sim.isWater(end.x, end.z), `${end.x}/${end.z} water`).toBe(false);
        expect(w.collider.hits(end.x, end.z, 0.6, w.heightAt(end.x, end.z)), `${end.x}/${end.z} wall`).toBe(false);
      }
      if (ticks < 60 * 25) return;
      expect(sim.state).toBe('calm');
      sim.hounds.forEach((h, i) => {
        worst = Math.max(worst, offBeat(h, beats[i % beats.length]!));
        const key = h.target ? `${h.target.x}/${h.target.z}` : undefined;
        if (key && lastTarget[i] !== undefined && key !== lastTarget[i]) turns[i]!++;
        if (key) lastTarget[i] = key;
      });
    }, undefined, { stop: { at: 0, seconds: 240 } });
    expect(worst).toBeLessThan(2);
    // every sentry keeps turning at both ends (a hound pinned against a wall never turns)
    turns.forEach((n, i) => expect(n, `hound ${i}`).toBeGreaterThan(6));
  }, 60_000);
});
