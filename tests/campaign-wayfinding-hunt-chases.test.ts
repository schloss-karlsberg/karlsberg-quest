import { describe, expect, it, vi } from 'vitest';
import k4 from '../content/quests/04-kapitel-4.quests.json';
import k1Story from '../content/story/01-kapitel-1.story.json';
import k2Story from '../content/story/02-kapitel-2.story.json';
import k4Story from '../content/story/04-kapitel-4.story.json';
import { PackSim } from '../src/systems/hunt/sim';
import quests from '../src/systems/quests';
import { createQuestSlice } from '../src/systems/quests/logic';
import { createStorySlice } from '../src/systems/story/engine';
import type { StoryFile } from '../src/systems/story/types';
import { authoredMarker, questMarker, type Spot, within } from './campaign-wayfinding-fixture';
import { activeHunt, authoredPack, cleanUpHuntAfterEach, follow } from './campaign-wayfinding-hunt-fixture';

describe('campaign markers with the active hunt', () => {
  cleanUpHuntAfterEach();

  it.each([
    ...[0, 3, 54].map((at) => ({ crouch: true, marked: true, at })),
    { crouch: false, marked: true, at: 0 },
    { crouch: false, marked: false, at: 0 },
  ])('runs the live frost patrol (crouch $crouch, marked route $marked, pause at $at s)', ({ crouch, marked, at }) => {
    const { w, ctx, step, caught, marker } = activeHunt('1793-02', 'apfelallee');
    const beat = (k2Story as StoryFile).beats.find((b) => b.id === 'k2_2')!;
    const goal = { ...authoredMarker(beat, 'k2.leise', 'k2'), r: 7 };
    const pack = authoredPack(beat);
    const start = { x: 1513, z: -533 }; // outer edge of the approach reaction, coming from the Parkzaun
    ctx.state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k2', beat: beat.id,
      objective: { id: 'k2.leise', text: 'Zur Hecke', x: goal.x, z: goal.z } };
    quests.init(ctx);
    const found = vi.fn();
    ctx.events.on('hunt:alert', (event) => {
      if (event.state === 'chasing') found();
    });
    const update = vi.spyOn(PackSim.prototype, 'update');
    let clearance = Infinity;
    let t = 0;
    const result = follow(w, start, goal, undefined, (player) => {
      t++;
      if (t === 60 * pack.delay!) {
        expect(player.stats.lanternLit).toBe(false);
        ctx.events.emit('threat:configure', pack);
      }
      step();
      const sim = update.mock.contexts.at(-1) as PackSim | undefined;
      if (sim && sim.calmT === 0) for (const hound of sim.hounds) {
        // The nose deliberately comes within sniffing distance of the marker.
        if (crouch && hound.idx === sim.opt.nose?.hound) continue;
        const distance = Math.hypot(hound.x - player.position.x, hound.z - player.position.z);
        clearance = Math.min(clearance, distance - sim.opt.sight);
      }
    }, undefined, {
      crouch,
      movementEvents: ctx.events,
      // Allow time to read at the start, or pause near the last turn.
      stop: crouch && at > 0 ? { at, seconds: 8 } : !marked ? { at: 8, seconds: 12 } : undefined,
      interrupted: () => !!caught(),
      lead: () => {
        if (!marked) return { point: goal, kind: 'goal' };
        quests.frame(0.1);
        const point = marker()!;
        return { point, kind: within(point, goal, 0.01) ? 'goal' : 'waypoint' };
      },
    });
    if (marked) {
      expect(caught(), result.trace).toBeNull();
      expect(result.reached && result.valid, result.trace).toBe(true);
      if (crouch) {
        expect(found).not.toHaveBeenCalled();
        // Clear even the full calm sight range before stance and darkness reduce it.
        expect(clearance, result.trace).toBeGreaterThanOrEqual(0);
      }
    } else {
      expect(found).toHaveBeenCalled();
      expect(caught(), result.trace).not.toBeNull();
    }
  }, 15_000);

  it.each([
    { story: k1Story, beatId: 'k1_14', era: '1789' as const, from: { x: 1811, z: 363 }, markers: ['k1_14.damals'] },
    { story: k1Story, beatId: 'k1_14c', era: '1789' as const, from: { x: 1810, z: 274 }, markers: ['k1_14c.damals'] },
    { story: k2Story, beatId: 'k2_10', era: '1793-02' as const, from: { x: 1222, z: -1118 }, markers: ['k2_10-horn', 'k2_10-terrasse', 'k2_10-ost', 'k2_10-w4', 'k2_10-hang-ost', 'k2_10-hang'] },
  ].flatMap((chase) => [true, false].map((sprint) => ({ ...chase, sprint }))))('follows the chase markers during $beatId (sprint $sprint)', ({ story, beatId, era, from, markers, sprint }) => {
    const { w, ctx, step, caught, goalEvent } = activeHunt(era);
    const beat = (story as StoryFile).beats.find((b) => b.id === beatId)!;
    const pack = authoredPack(beat);
    const dieEnge = beatId === 'k1_14';
    const goal = dieEnge ? { ...authoredMarker(beat, 'k1.flucht', 'k1'), r: 9 } : { ...pack.target!, r: pack.goalRadius! };
    const slice = { ...createStorySlice(), active: true, chapter: story.chapter, beat: beatId };
    ctx.state.mutable.systems.story = slice;
    quests.init(ctx);
    const goals = markers.map((id, i) => {
      const a = beat.on?.find((reaction) => reaction.id === id)?.do.find((action) => action.do === 'objective');
      if (a?.do !== 'objective') throw new Error(`Missing chase marker ${id}`);
      return { x: a.x!, z: a.z!, text: a.text!, id: a.id, r: (beatId === 'k2_10' ? [16, 14, 24, 9, 22, 25][i] : goal.r)! };
    });
    let leg = 0;
    let closest = Infinity;
    const k2 = beatId === 'k2_10';
    const horns: { t: number; signal: string }[] = [];
    const cues: number[] = [];
    const pressure: { at: number; closest: number }[] = [];
    let bites = 0;
    if (k2) {
      ctx.events.on('hunt:horn', ({ signal }) => {
        horns.push({ t: ctx.loop.time, signal });
        cues.push(ctx.loop.time);
      });
      ctx.events.on('hunt:pressure', ({ close }) => {
        cues.push(ctx.loop.time);
        if (close) pressure.push({ at: ctx.loop.time, closest: Infinity });
      });
      ctx.events.on('hunt:bite', () => bites++);
    }
    const walk = follow(w, from, goal, dieEnge ? undefined : () => goalEvent.mock.calls.length > 0, (player) => {
      step();
      if (k2 && ctx.loop.tick % 6 === 0) {
        for (const agent of window.kq?.hunt?.state()?.agents ?? []) {
          if (agent.kind !== 'hound') continue;
          const distance = Math.hypot(agent.x - player.position.x, agent.z - player.position.z);
          closest = Math.min(closest, distance);
          const reaction = pressure.at(-1);
          if (reaction && ctx.loop.time - reaction.at <= 12) reaction.closest = Math.min(reaction.closest, distance);
        }
      }
    }, undefined, {
      sprint,
      stop: sprint || k2 ? undefined : { at: 4, seconds: 20 },
      begin: () => {
        ctx.events.emit('threat:configure', pack);
        if (k2) window.kq?.lantern?.toggle(true);
      },
      lead: () => {
        const p = ctx.player.position;
        const at = goals[leg]!;
        if (leg < goals.length - 1 && within(p, at, at.r)) {
          leg++;
          if (leg === 3 && k2) ctx.events.emit('story:cue', { id: 'hunt:hold', data: { seconds: 8 } });
        }
        slice.objective = goals[leg]!;
        quests.frame(0.1);
        const point = ctx.ui.hud.questLead!.target!;
        return { point, kind: within(point, goal, 0.01) ? 'goal' : 'waypoint' };
      },
      segment: () => leg,
      interrupted: () => !!caught() || goalEvent.mock.calls.length > 0,
    });
    if (k2 && process.env.KQ_R18_REPORT) console.log({ sprint, seconds: walk.seconds, closest, pressure, bites, horns, cues });
    if (k2) {
      expect(horns[0]?.signal).toBe('search');
      expect(horns.at(-1)?.signal).toBe('call-off');
      const warnings = horns.slice(0, -1);
      expect(warnings.every((horn, i) => i === 0 || horn.t - warnings[i - 1]!.t >= 4.9), JSON.stringify(horns)).toBe(true);
      expect(cues.every((time, i) => i === 0 || time - cues[i - 1]! <= 20), JSON.stringify(cues)).toBe(true);
      expect(pressure).toHaveLength(3);
      expect(pressure.filter((pass) => pass.closest < 8)).toHaveLength(sprint ? 2 : 3);
      expect(bites).toBeLessThan(pack.maxBites!);
      expect(closest).toBeLessThan(8);
    }
    expect(caught(), walk.trace).toBeNull();
    expect(walk.valid, walk.trace).toBe(true);
    expect(leg).toBe(goals.length - 1);
    if (dieEnge) {
      expect(walk.reached, walk.trace).toBe(true);
      expect(goalEvent).not.toHaveBeenCalled();
    } else expect(goalEvent).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ mode: 'parforce' }));
  }, 15_000);

  it('still catches when a player stops for longer than the chase gives room', () => {
    const { w, ctx, step, caught } = activeHunt('1789');
    const beat = (k1Story as StoryFile).beats.find((b) => b.id === 'k1_14c')!;
    const pack = authoredPack(beat);
    const goal = { ...pack.target!, r: pack.goalRadius! };
    ctx.state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k1', beat: beat.id,
      objective: { id: 'k1.wasser', text: 'Zum Wasser', x: goal.x, z: goal.z } };
    quests.init(ctx);
    const walk = follow(w, { x: 1810, z: 274 }, goal, undefined, step, undefined, {
      stop: { at: 4, seconds: 40 },
      begin: () => ctx.events.emit('threat:configure', pack),
      lead: () => {
        quests.frame(0.1);
        return { point: ctx.ui.hud.questLead!.target!, kind: 'waypoint' };
      },
      interrupted: () => !!caught(),
    });
    expect(caught(), walk.trace).not.toBeNull();
    expect(walk.seconds).toBeGreaterThan(24);
  }, 15_000);

  function driveScenario() {
    const { w, ctx, step, marker, caught, goalEvent } = activeHunt('today');
    const goal = questMarker(k4, 'q.k4.standpunkt', 'treiben');
    const pack = authoredPack((k4Story as StoryFile).beats.find((b) => b.id === 'k4_9')!);
    ctx.state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_9' };
    ctx.state.mutable.systems.quests = { ...createQuestSlice(), tracked: ['q.k4.standpunkt'], quests: {
      'q.k4.standpunkt': { state: 'active', counts: { brunnen: 1, echo: 1 }, t: 0 },
    } };
    quests.init(ctx);
    return { w, ctx, step, marker, caught, goalEvent, pack, goal };
  }

  it('explains an attempted shortcut before the soft catch and follows the route after retry', () => {
    const { w, ctx, step, marker, caught, goalEvent, pack, goal } = driveScenario();
    const wake = (k4Story as StoryFile).beats.find((b) => b.id === 'k4_9')!.wake!;
    const homed = vi.fn();
    ctx.events.on('player:caught', homed);
    const shortcut = follow(w, wake, goal, undefined, step, undefined, {
      sprint: true,
      begin: () => ctx.events.emit('threat:configure', pack),
      interrupted: () => !!caught(),
    });
    expect(caught(), shortcut.trace).not.toBeNull();
    expect(ctx.ui.feedback).toHaveBeenCalledExactlyOnceWith(
      'Die Meute sperrt die Abkürzung. Geh zum markierten Wegpunkt.', 3600);
    for (let i = 0; i < 180; i++) step();
    expect(homed).toHaveBeenCalledExactlyOnceWith({ by: 'pack', soft: true });
    expect(ctx.state.state.systems.hunt?.pack).toBeNull();

    const retry = follow(w, wake, goal, undefined, step, undefined, {
      begin: () => ctx.events.emit('threat:configure', pack),
      lead: () => {
        quests.frame(0.1);
        const point = marker()!;
        return { point, kind: within(point, goal, 0.01) ? 'goal' : 'waypoint' };
      },
    });
    expect(retry.reached && retry.valid, retry.trace).toBe(true);
    expect(homed).toHaveBeenCalledTimes(1);
    expect(goalEvent).toHaveBeenCalledTimes(1);
  }, 15_000);

  it.each([
    { savedAt: { x: 1268, z: -1484 }, via: 1 },
    { savedAt: { x: 1203, z: -1546 }, via: null },
  ])('continues a partially completed drive from an unchanged pack snapshot (via $via)', ({ savedAt, via }) => {
    const { w, ctx, step, marker, caught, goalEvent, pack, goal } = driveScenario();
    ctx.events.on('save:loaded', () => ctx.player.readState(ctx.state.state.player));
    const walk = follow(w, savedAt, goal, undefined, step, undefined, {
      begin: () => {
        ctx.events.emit('threat:configure', pack);
        const snapshot = structuredClone(ctx.state.state.systems.hunt?.pack);
        ctx.player.writeState(ctx.state.mutable.player);
        expect(ctx.save.save('mid-drive')).toBe(true);
        ctx.player.teleport(1383, -1477);
        expect(ctx.save.load('mid-drive')).toBe(true);
        step();
        expect(ctx.state.state.systems.hunt?.pack).toEqual(snapshot);
        expect(ctx.player.position).toMatchObject(savedAt);
        if (via === null) expect(ctx.huntDriveWaypoint?.()).toBeNull();
        else expect(ctx.huntDriveWaypoint?.()).toMatchObject(pack.via![via]!);
      },
      lead: () => {
        quests.frame(0.1);
        return { point: marker()!, kind: 'waypoint' };
      },
      interrupted: () => !!caught(),
    });
    expect(caught()).toBeNull();
    expect(walk.reached && walk.valid, walk.trace).toBe(true);
    expect(goalEvent).toHaveBeenCalledTimes(1);
  }, 15_000);

  it.each([false, true])('follows the present-day drive without retreat or a catch (sprint %s)', (sprint) => {
    const { w, ctx, step, marker, caught, goalEvent, pack, goal } = driveScenario();
    const from = { x: 1387, z: -1479 };
    const waypoints = [...pack.via!, goal];
    const heads: Spot[] = [];
    let remaining = Infinity;
    let biggestRetreat = 0;
    const walk = follow(w, from, goal, undefined, (p) => {
      step();
      if (caught()) return;
      const waypoint = ctx.huntDriveWaypoint?.() ?? goal;
      const index = waypoints.findIndex((at) => within(at, waypoint, 0.01));
      const length = Math.hypot(p.position.x - waypoint.x, p.position.z - waypoint.z) +
        waypoints.slice(index + 1).reduce((sum, at, i) => {
          const before = waypoints[index + i]!;
          return sum + Math.hypot(at.x - before.x, at.z - before.z);
        }, 0);
      biggestRetreat = Math.max(biggestRetreat, length - remaining);
      remaining = length;
    }, undefined, {
      sprint,
      stop: sprint ? undefined : { at: 32, seconds: 20 },
      begin: () => ctx.events.emit('threat:configure', pack),
      lead: () => {
        quests.frame(0.1);
        const point = marker()!;
        if (!heads.length || !within(heads.at(-1)!, point, 0.01)) heads.push(point);
        return { point, kind: within(point, goal, 0.01) ? 'goal' : 'waypoint' };
      },
      interrupted: () => !!caught(),
    });
    expect(caught(), walk.trace).toBeNull();
    expect(walk.reached && walk.valid, walk.trace).toBe(true);
    expect(walk.seconds).toBeLessThan(sprint ? 60 : 115);
    expect(biggestRetreat, walk.trace).toBeLessThanOrEqual(0.01);
    expect(heads[0]).toMatchObject({ label: 'Wegpunkt zum Zwinger' });
    expect(waypoints.every((point) => heads.some((head) => within(head, point, 0.01))), walk.trace).toBe(true);
    expect(goalEvent).toHaveBeenCalledExactlyOnceWith({ mode: 'drive', x: goal.x, z: goal.z });
  }, 15_000);
});
