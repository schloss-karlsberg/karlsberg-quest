import { expect, it } from 'vitest';
import k3 from '../content/quests/03-kapitel-3.quests.json';
import k3Story from '../content/story/03-kapitel-3.story.json';
import hunt from '../src/systems/hunt';
import quests from '../src/systems/quests';
import { createQuestSlice } from '../src/systems/quests/logic';
import { createStorySlice } from '../src/systems/story/engine';
import type { StoryFile } from '../src/systems/story/types';
import { questMarker, within } from './campaign-wayfinding-fixture';
import { activeHunt, authoredPack, follow } from './campaign-wayfinding-hunt-fixture';

// July daytime patrols (round 21 review). The real Player follows the live quest marker at 60 Hz
// and computes its own speed, noise and visibility; the lantern stays out (it is day). Each way
// of playing reacts to the hunt's own alert events like a player watching the eye.
const julyWays = {
  'sneaks crouched': { crouch: true, react: 'none' },
  'walks upright and ignores the growl': { crouch: false, react: 'none' },
  'crouches at the growl': { crouch: false, react: 'crouch' },
  'stops at the growl until the eye closes': { crouch: false, react: 'stop' },
} as const;
const julyPatrols = [
  { beatId: 'k3_6', from: { x: 1300, z: -1170 }, quest: 'q.k3.festsaal', goalId: 'pforte', counts: { saal: 1, wahl: 1, hinaus: 1 } as Record<string, number> },
  { beatId: 'k3_7', from: { x: 1270, z: -1293 }, quest: 'q.k3.hunde', goalId: 'streuner', counts: {} as Record<string, number> },
];

export function testJulyPatrols(ways: readonly (keyof typeof julyWays)[]) {
  it.each(julyPatrols.flatMap((leg) => ways.map((way) => ({ ...leg, way }))))(
    'plays the $beatId patrol on the marked route: $way', ({ beatId, from, quest, goalId, counts, way }) => {
      const beat = (k3Story as StoryFile).beats.find((b) => b.id === beatId)!;
      const pack = authoredPack(beat);
      const goal = questMarker(k3, quest, goalId);
      const { crouch, react } = julyWays[way];
      const results = { runs: 0, reached: 0, warned: 0, chased: 0, caught: 0, stranded: 0, growls: 0 };
      // The full matrix (5 starts × 3 arrival waits) runs with KQ_R21_REPORT=1; the gate runs a subset
      // under the same assertions.
      const full = process.env.KQ_R21_REPORT === '1';
      const runs = full ? [-2, -1, 0, 1, 2].flatMap((dx) => [0, 6, 12].map((wait) => ({ dx, wait }))) : [{ dx: -2, wait: 0 }, { dx: 0, wait: 6 }, { dx: 2, wait: 12 }];
      for (const { dx, wait } of runs) {
        const { w, ctx, step, caught, marker } = activeHunt('1793-07');
        ctx.state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: beatId };
        ctx.state.mutable.systems.quests = { ...createQuestSlice(), tracked: [quest], quests: {
          [quest]: { state: 'active', counts, t: 0 },
        } };
        quests.init(ctx);
        const start = { x: from.x + dx, z: from.z };
        // k3_6 arms the pack two seconds into the beat; k3_7 when the player leaves the gate (22 m)
        const armed = (t: number, at: { x: number; z: number }) => beatId === 'k3_6' ? t >= pack.delay! : !within(at, from, 22);
        let spawned = false;
        let state = 'calm';
        let eye = 0;
        let growls = 0;
        let chased = false;
        let ticks = 0;
        ctx.events.on('hunt:alert', (event) => {
          eye = event.level;
          if (event.state === state) return;
          state = event.state;
          if (state === 'suspicious') growls++;
          if (state === 'chasing') chased = true;
        });
        // the arrival wait: standing at the start (k3_6) or 14 s into the walk (k3_7)
        const arrival = beatId === 'k3_6' ? 0 : 14;
        const stop = { at: wait ? arrival : Infinity, seconds: wait };
        const run = follow(w, start, goal, undefined, (player) => {
          ++ticks;
          player.stats.lanternLit = false;
          if (!spawned && armed(ticks / 60, player.position)) {
            spawned = true;
            ctx.events.emit('threat:configure', pack);
          }
          if (react === 'crouch' && growls > 0 && player.stance !== 'crouch') player.setStance('crouch');
          step();
          if (react === 'stop' && ticks > (arrival + wait) * 60) {
            const hold = growls > 0 && (state !== 'calm' || eye > 0);
            if (hold && stop.at === Infinity) Object.assign(stop, { at: ticks / 60, seconds: Infinity });
            if (!hold) Object.assign(stop, { at: Infinity, seconds: 0 });
          }
        }, undefined, {
          crouch, movementEvents: ctx.events, stop,
          interrupted: () => !!caught() || ticks > 200 * 60,
          lead: () => {
            quests.frame(0.1);
            const point = marker()!;
            return { point, kind: within(point, goal, 0.01) ? 'goal' : 'waypoint' };
          },
        });
        results.runs++;
        results.reached += Number(run.reached && !caught());
        results.warned += Number(growls > 0);
        results.chased += Number(chased);
        results.caught += Number(!!caught());
        results.stranded += Number(!run.reached && !caught());
        results.growls = Math.max(results.growls, growls);
        hunt.dispose();
        quests.dispose();
      }
      if (process.env.KQ_R21_REPORT) console.log({ beatId, way, ...results });
      const detail = JSON.stringify(results);
      // nobody ends between the gate and the hounds: every run arrives or is caught
      expect(results.stranded, detail).toBe(0);
      if (way === 'walks upright and ignores the growl') {
        // noticed most of the time, and whoever walks on after the growl is caught
        expect(results.warned, detail).toBeGreaterThan(results.runs / 2);
        expect(results.caught, detail).toBe(results.warned);
      } else {
        // sneaking, crouching at the growl and freezing until the eye closes all get through
        expect(results.caught, detail).toBe(0);
      }
    }, 300_000,
  );
}
