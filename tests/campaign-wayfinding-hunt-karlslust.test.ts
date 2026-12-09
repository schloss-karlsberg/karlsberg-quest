import { describe, expect, it, vi } from 'vitest';
import k1Story from '../content/story/01-kapitel-1.story.json';
import { PackSim } from '../src/systems/hunt/sim';
import { coatApproach, COAT_REACH, toLocal, toWorld } from '../src/systems/bleiche/layout';
import quests from '../src/systems/quests';
import { createQuestSlice } from '../src/systems/quests/logic';
import { createStorySlice } from '../src/systems/story/engine';
import type { StoryFile } from '../src/systems/story/types';
import { authoredMarker, within } from './campaign-wayfinding-fixture';
import { activeHunt, authoredPack, cleanUpHuntAfterEach, follow } from './campaign-wayfinding-hunt-fixture';

describe('campaign markers with the active hunt', () => {
  cleanUpHuntAfterEach();

  it('leads to the coat behind the second Bleiche line without crossing Liese’s watch circle', () => {
    const { w, ctx, marker } = activeHunt('1789', 'bleiche');
    const goal = { ...COAT_REACH, r: 1.4 };
    ctx.state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: 'k1_0b',
      objective: { id: 'k1.rock', text: 'Kaspars Rock holen', x: goal.x, z: goal.z } };
    ctx.state.mutable.systems.quests = { ...createQuestSlice(), tracked: ['q.k1.kleider'], quests: {
      'q.k1.kleider': { state: 'active', counts: {}, t: 0 },
    } };
    quests.init(ctx);
    // Approach the actual waypoint in small stops, as a marker follower might do.
    const behind = coatApproach(...toWorld(6.8, 0))!;
    const [u, w0] = toLocal(behind.x, behind.z);
    for (let short = 3.25; short >= -1; short -= 0.25) {
      const [standX, standZ] = toWorld(u, w0 + short);
      ctx.player.teleport(standX, standZ);
      ctx.player.update(1 / 60);
      quests.frame(0.1);
      const point = marker()!;
      expect(within(point, goal, 0.01), `stopped ${short} m short at ${JSON.stringify(point)}`).toBe(short <= 2.5);
    }

    const start = { x: 1035.7, z: -855.1 }; // path from the spring down to the Bleiche
    let clearance = Infinity;
    let passedOutside = false;
    const run = follow(w, start, goal, undefined, ({ position: p }) => {
      clearance = Math.min(clearance, Math.hypot(p.x - 1003.6, p.z + 875.7));
      const [u, w] = toLocal(p.x, p.z);
      if (u > 5.6 && w < -1.7) passedOutside = true;
    }, undefined, {
      lead: () => {
        quests.frame(0.1);
        const point = marker()!;
        return { point, kind: within(point, goal, 0.01) ? 'goal' : 'waypoint' };
      },
    });
    expect(run.reached && run.valid, run.trace).toBe(true);
    expect(clearance, run.trace).toBeGreaterThan(3.6);
    expect(passedOutside, run.trace).toBe(true);
  }, 15_000);

  it.each([
    { crouch: false, x: 1852, z: 248, wait: 10, at: 0 },
    { crouch: true, x: 1852, z: 248, wait: 10, at: 0 },
    { crouch: true, x: 1846, z: 236, wait: 0, at: 0 },
    { crouch: true, x: 1838, z: 240, wait: 0, at: 0 },
    { crouch: true, x: 1858, z: 242, wait: 0, at: 0 },
    { crouch: true, x: 1852, z: 248, wait: 12, at: 0 },
    { crouch: true, x: 1852, z: 248, wait: 8, at: 20 },
    { crouch: true, x: 1852, z: 248, wait: 24, at: 0 },
    { crouch: true, x: 1846, z: 264, wait: 24, at: 0 },
    // a pause after the last Irrlicht at the east shore (review of TASK-240: a hound off its beat)
    { crouch: true, x: 1858, z: 242, wait: 15, at: 0 },
    { crouch: true, x: 1858, z: 242, wait: 40, at: 0 },
    { crouch: false, x: 1852, z: 248, wait: 0, at: 0 },
  ])('follows Karlslust from $x/$z (crouch $crouch, wait $wait s at $at s)', ({ crouch, x, z, wait, at }) => {
    const { w, ctx, step, caught, marker } = activeHunt('1789', undefined, false);
    const beat = (k1Story as StoryFile).beats.find((b) => b.id === 'k1_11')!;
    const goal = { ...authoredMarker(beat, 'k1.rondell', 'k1'), r: 12 };
    const pack = authoredPack(beat);
    const start = { x, z }; // the last will-o'-the-wisps at the Schwanenweiher
    ctx.state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: beat.id,
      objective: { id: 'k1.rondell', text: 'Zum Rondell', x: goal.x, z: goal.z } };
    quests.init(ctx);
    const chasing = vi.fn();
    ctx.events.on('hunt:alert', (event) => {
      if (event.state === 'chasing') chasing();
    });
    let ticks = 0;
    let chasedDuringOpening = false;
    const run = follow(w, start, goal, undefined, (player) => {
      ++ticks;
      player.stats.lanternLit = !crouch;
      if (ticks === 60 * pack.delay!) ctx.events.emit('threat:configure', pack);
      step();
      chasedDuringOpening ||= ticks <= wait * 60 && chasing.mock.calls.length > 0;
    }, undefined, {
      crouch,
      movementEvents: ctx.events,
      stop: wait ? { at, seconds: wait } : undefined,
      interrupted: () => !!caught(),
      lead: () => {
        quests.frame(0.1);
        const point = marker()!;
        return { point, kind: within(point, goal, 0.01) ? 'goal' : 'waypoint' };
      },
    });
    expect(chasedDuringOpening, run.trace).toBe(false);
    if (crouch) {
      expect(caught(), run.trace).toBeNull();
      expect(run.reached && run.valid, run.trace).toBe(true);
    } else {
      expect(chasing, run.trace).toHaveBeenCalled();
      expect(caught(), run.trace).not.toBeNull();
    }
  }, 60_000);

  it.each([false, true])('follows the Rondell story lead with earlier quest steps open (touch %s)', (touchMode) => {
    const { w, ctx, marker } = activeHunt('1789', undefined, false);
    ctx.input.touchMode = touchMode;
    const beat = (k1Story as StoryFile).beats.find((b) => b.id === 'k1_11')!;
    const goal = authoredMarker(beat, 'k1.rondell', 'k1');
    const objective = beat.on!.flatMap((reaction) => reaction.do).find((action) => action.do === 'objective' && action.id === 'k1.rondell');
    if (objective?.do !== 'objective') throw new Error('Missing Rondell objective');
    ctx.state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: beat.id,
      objective: { id: objective.id, text: objective.text!, x: goal.x, z: goal.z } };
    const id = 'q.k1.karlslust';
    ctx.state.mutable.systems.quests = { ...createQuestSlice(), tracked: [id], quests: {
      [id]: { state: 'active', counts: { terrasse: 1, lichter: 5 }, t: 0 },
    } };
    quests.init(ctx);
    const run = follow(w, { x: 1852, z: 248 }, goal, undefined, undefined, undefined, {
      crouch: true,
      lead: () => {
        quests.frame(0.1);
        expect(ctx.ui.hud.questLead?.destination).toMatchObject({ x: goal.x, z: goal.z });
        const point = marker()!;
        return { point, kind: within(point, goal, 0.01) ? 'goal' : 'waypoint' };
      },
    });
    expect(run.reached && run.valid, run.trace).toBe(true);
  }, 60_000);

  it.each([false, true])('lets an upright Karlslust walker freeze at each growl (lantern %s)', (lit) => {
    const { w, ctx, step, caught, marker } = activeHunt('1789');
    const beat = (k1Story as StoryFile).beats.find((b) => b.id === 'k1_11')!;
    const goal = { ...authoredMarker(beat, 'k1.rondell', 'k1'), r: 12 };
    const pack = authoredPack(beat);
    ctx.state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: beat.id,
      objective: { id: 'k1.rondell', text: 'Zum Rondell', x: goal.x, z: goal.z } };
    quests.init(ctx);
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
    // Stop at every growl and walk on once the eye has closed (the hounds have settled and turned away).
    const stop = { at: Infinity, seconds: 0 };
    const run = follow(w, { x: 1852, z: 248 }, goal, undefined, (player) => {
      ++ticks;
      player.stats.lanternLit = lit;
      if (ticks === 60 * pack.delay!) ctx.events.emit('threat:configure', pack);
      step();
      const hold = growls > 0 && (state !== 'calm' || eye > 0);
      if (hold && stop.at === Infinity) Object.assign(stop, { at: ticks / 60, seconds: Infinity });
      if (!hold) Object.assign(stop, { at: Infinity, seconds: 0 });
    }, undefined, {
      movementEvents: ctx.events,
      stop,
      interrupted: () => !!caught(),
      lead: () => {
        quests.frame(0.1);
        const point = marker()!;
        return { point, kind: within(point, goal, 0.01) ? 'goal' : 'waypoint' };
      },
    });
    // The upright walk down the marked route is noticed and warned.
    expect(growls, run.trace).toBeGreaterThan(0);
    if (lit) {
      // A lit lantern is a beacon: standing still does not hide it.
      expect(chased, run.trace).toBe(true);
      expect(caught(), run.trace).not.toBeNull();
    } else {
      expect(chased, run.trace).toBe(false);
      expect(caught(), run.trace).toBeNull();
      expect(run.reached && run.valid, run.trace).toBe(true);
    }
  }, 30_000);

  // Let all hounds turn repeatedly during the full 240-second simulated wait.
  it('keeps every Karlslust hound on its dry beat while nobody comes near (TASK-240 review)', { timeout: 75_000 }, () => {
    const { w, ctx, step } = activeHunt('1789');
    const beat = (k1Story as StoryFile).beats.find((b) => b.id === 'k1_11')!;
    const pack = authoredPack(beat);
    const beats = pack.beats!;
    const update = vi.spyOn(PackSim.prototype, 'update');
    // A beat end in the water is never reached: the hound slid along the shore toward the marked route.
    const offBeat = (h: { x: number; z: number }, b: (typeof beats)[number]) => {
      const vx = b.b.x - b.a.x;
      const vz = b.b.z - b.a.z;
      const t = Math.max(0, Math.min(1, ((h.x - b.a.x) * vx + (h.z - b.a.z) * vz) / (vx * vx + vz * vz)));
      return Math.hypot(b.a.x + t * vx - h.x, b.a.z + t * vz - h.z);
    };
    let ticks = 0;
    let worst = 0;
    const turns = new Map<number, number>();
    follow(w, { x: 1790, z: 380 }, { x: 1700, z: 450, r: 1 }, undefined, () => {
      ++ticks;
      if (ticks === 60) ctx.events.emit('threat:configure', pack);
      step();
      const sim = update.mock.contexts.at(-1) as PackSim | undefined;
      if (!sim) return;
      if (ticks === 61) for (const b of beats) for (const end of [b.a, b.b]) expect(sim.isWater(end.x, end.z), `${end.x}/${end.z}`).toBe(false);
      // after the walk from the spawn point onto the beats
      if (ticks < 60 * 25) return;
      expect(sim.state).toBe('calm');
      sim.hounds.forEach((h, i) => {
        worst = Math.max(worst, offBeat(h, beats[i % beats.length]!));
        const key = h.target ? Math.round(h.target.x * 1000 + h.target.z) : 0;
        if (turns.get(i * 1e7) !== key) turns.set(i, (turns.get(i) ?? 0) + 1);
        turns.set(i * 1e7, key);
      });
    }, undefined, { stop: { at: 0, seconds: 240 } });
    expect(worst).toBeLessThan(3);
    // every sentry keeps turning at both ends
    for (let i = 0; i < 3; i++) expect(turns.get(i) ?? 0, `hound ${i}`).toBeGreaterThan(6);
  });
});
