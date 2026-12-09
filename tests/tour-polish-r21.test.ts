/**
 * Round twenty-one: the play review's leftovers from the round-twenty tour package (PR #214), with
 * the real tour content, the real combat simulation and the real progression core.
 */
import { describe, expect, it, vi } from 'vitest';
import tourJson from '../content/story/00-tour.story.json';
import type { GameContext } from '../src/core/context';
import { EventBus } from '../src/core/events';
import { createInitialState, GameStateStore } from '../src/core/state';
import animals from '../src/systems/animals';
import { createStorySlice } from '../src/systems/story/engine';
import photoTargets from '../content/photo/targets.json';
import footprints from '../public/data/palace/footprints.json';
import type { Footprint } from '../src/data/types';
import { PALACE_R, SHIMMER_FILL, SHIMMER_SECONDS, palaceSilhouette, shimmerLevel } from '../src/systems/fx/stage/tour-shimmer';
import { ENEMIES } from '../src/rpg/enemies';
import { CROWD_STAR, judgeShot, type PhotoView, type Vec3 } from '../src/systems/photo/core';
import { targetFromData, validatePhotoTargets, type PhotoTargetData } from '../src/systems/photo/data';
import { TIP_GROUP_DE, shotTip } from '../src/systems/photo/visibility';
import { CARD_GAP, type Box, placePhotoCard } from '../src/systems/photo/cardPlace';
import { deriveStats } from '../src/rpg/stats';
import type { EnemyGroupState } from '../src/rpg/types';
import { headingOf, upsertGroup } from '../src/systems/combat/rules';
import { CombatSim, TRAINING_HP_FLOOR, TRAINING_LESSON, type SimInput, type TrainingStep } from '../src/systems/combat/sim';
import { ProgressionCore, createProgressionSlice, isTrainingGroup } from '../src/systems/progression/logic';
import { evaluate, type StoryEnv } from '../src/systems/story/engine';
import type { Action, Beat, EnemyAction, StoryFile } from '../src/systems/story/types';
import { TOUR_BUILD } from './combat-encounters';

const tour = tourJson as unknown as StoryFile;
const beat = (id: string): Beat => tour.beats.find((b) => b.id === id)!;
const env = (over: Partial<StoryEnv> = {}): StoryEnv => ({
  era: '1789', x: 1068, z: -840, flags: {}, inventory: { clues: [], nouns: [], items: [] }, chronik: {},
  scan: 0, map: false, stance: 'stand', lantern: false, caseFacts: () => null, ...over,
});

type Player = 'ordinary' | 'masher' | 'idle';
interface LessonRun {
  steps: { step: TrainingStep; at: number; dodged: boolean; helped: boolean }[];
  telegraphs: { at: number; dur: number }[];
  firstHit: number | null;
  killedBeforeFree: number;
  cleared: number | null;
  minHp: number;
  max: number;
  dead: boolean;
}

/**
 * t19 as the tour spawns it (its enemy action), fought in the real simulation under the training
 * floor and its lesson by the visitor at the tour's build (level 1, Marlene's staff):
 *  - ordinary: walks up, strikes about twice a second, and rolls aside half a second into a wind-up
 *    it can see (a new player who reads the prompt);
 *  - masher: walks up and hammers the attack key, never rolls;
 *  - idle: stands where the fight starts and does nothing.
 */
function lesson(player: Player, seconds = 60): LessonRun {
  const spawn = beat('t19').enter!.find((a): a is EnemyAction => a.do === 'enemy' && a.op === 'spawn')!;
  const groups: Record<string, EnemyGroupState> = {};
  const stats = deriveStats({ level: TOUR_BUILD.level, talents: {}, equipped: { weapon: TOUR_BUILD.weapon, charms: [] } }, {});
  const sim = new CombatSim({ heightAt: () => 0 }, groups, { gentle: false, reducedMotion: false, stats, sweep: false, konter: false, waerme: false, dritter: false });
  sim.setNovice(true);
  sim.training = true;
  // the visitor stands about 7 m from the spawn point, as at the arrival
  upsertGroup(groups, { group: spawn.group, kind: spawn.kind!, era: '1789', x: 0, z: -7, count: spawn.count!, radius: spawn.radius!, tier: spawn.tier!, leash: spawn.leash!, escorts: [], wave: [], aggro: spawn.aggro! });
  const run: LessonRun = { steps: [], telegraphs: [], firstHit: null, killedBeforeFree: 0, cleared: null, minHp: sim.p.hp, max: sim.p.max, dead: false };
  const dt = 1 / 30;
  let px = 0;
  let pz = 0;
  let cd = 0;
  let push = { vx: 0, vz: 0, t: 0, dur: 1 };
  let killed = 0;
  for (let time = 0; time < seconds; time += dt) {
    const live = sim.live();
    if (time > 1 && !live.length && !sim.enemies.some((e) => e.state !== 'dissolve')) {
      run.cleared = time;
      break;
    }
    let target = live[0] ?? null;
    for (const e of live) if (Math.hypot(e.x - px, e.z - pz) < Math.hypot(target!.x - px, target!.z - pz)) target = e;
    const inp: SimInput = {
      x: px, y: 0, z: pz, yaw: target ? headingOf(target.x - px, target.z - pz) : 0, moveX: 0, moveZ: 0, attackDown: false, attackPressed: false,
      attackCancelled: false, bannPressed: false, dodgePressed: false, skill: null, running: false, hunted: false, blocked: false, noDodge: false,
      safe: null, era: '1789', time: 'day',
    };
    cd -= dt;
    if (player !== 'idle' && target) {
      const d = Math.hypot(target.x - px, target.z - pz);
      if (d > 2.2) {
        inp.moveX = (target.x - px) / d;
        inp.moveZ = (target.z - pz) / d;
      }
      if (d < 3.4 && cd <= 0) {
        inp.attackPressed = true;
        cd = player === 'masher' ? 0.14 : 0.45;
      }
      const winding = player === 'ordinary' && live.find((e) => e.state === 'windup' && e.t >= 0.5 && Math.hypot(e.x - px, e.z - pz) < 5);
      if (winding && !sim.p.dodge) {
        const l = Math.hypot(winding.x - px, winding.z - pz) || 1;
        inp.moveX = -(winding.z - pz) / l;
        inp.moveZ = (winding.x - px) / l;
        inp.dodgePressed = true;
        inp.attackPressed = false;
      }
    }
    for (const ev of sim.step(dt, inp)) {
      if (ev.type === 'lesson') run.steps.push({ step: ev.step, at: time, dodged: ev.dodged, helped: ev.helped });
      if (ev.type === 'telegraph') run.telegraphs.push({ at: time, dur: ev.dur });
      if (ev.type === 'hit' && run.firstHit === null) run.firstHit = time;
      if (ev.type === 'killed') {
        killed++;
        if (!run.steps.some((s) => s.step === 'free')) run.killedBeforeFree = killed;
      }
      if (ev.type === 'dodge' || ev.type === 'playerHit') {
        const vx = ev.type === 'dodge' ? ev.vx : ev.pushX;
        const vz = ev.type === 'dodge' ? ev.vz : ev.pushZ;
        push = { vx, vz, t: ev.type === 'dodge' ? ev.dur : 0.25, dur: ev.type === 'dodge' ? ev.dur : 0.25 };
      }
    }
    run.minHp = Math.min(run.minHp, sim.p.hp);
    run.dead ||= sim.p.dead;
    const speed = sim.p.swing ? 1.2 : 3.2;
    px += inp.moveX * speed * sim.moveScale * dt;
    pz += inp.moveZ * speed * sim.moveScale * dt;
    if (push.t > 0) {
      px += push.vx * (push.t / push.dur) * dt;
      pz += push.vz * (push.t / push.dur) * dt;
      push.t -= dt;
    }
  }
  return run;
}

describe('the first fight is a short lesson: strike, then one clear lunge to roll out of (R21-1)', () => {
  it('teaches the attack first: no enemy attacks and nobody is undone before the dodge was shown', () => {
    const run = lesson('ordinary');
    expect(run.firstHit).not.toBeNull();
    expect(run.steps[0]).toMatchObject({ step: 'dodge', helped: false });
    // the step changes on the first blow that lands, and no wind-up came before it
    expect(run.steps[0]!.at).toBeCloseTo(run.firstHit!, 1);
    expect(run.telegraphs.filter((t) => t.at < run.firstHit!)).toEqual([]);
    expect(run.killedBeforeFree).toBe(0);
  });

  it('then one long, clear wind-up comes, and the roll out of it is noticed', () => {
    const run = lesson('ordinary');
    const lunge = ENEMIES.find((e) => e.id === 'nebelling')!.attacks[0]!;
    const first = run.telegraphs[0]!;
    expect(first.dur).toBe(TRAINING_LESSON.telegraph);
    expect(first.dur).toBeGreaterThanOrEqual(2 * lunge.telegraph);
    // shortly after the dodge prompt (the prompt comes with the step change)
    expect(first.at - run.steps[0]!.at).toBeLessThan(2);
    expect(run.steps[1]).toMatchObject({ step: 'free', dodged: true, helped: false });
    expect(run.steps[1]!.at).toBeLessThan(first.at + first.dur + 1);
    expect(run.steps).toHaveLength(2);
  });

  it('is a fight, not a formality: about 9 s for a bot with perfect aim, against 4 s before', () => {
    // A bot walks straight in, never misses and reacts at once. An ordinary player also hears
    // Laub's line, reads two prompts and turns the camera to each Nebelling: about 20 to 30 s.
    const run = lesson('ordinary');
    expect(run.cleared).not.toBeNull();
    expect(run.cleared!).toBeGreaterThanOrEqual(7);
    expect(run.cleared!).toBeLessThanOrEqual(20);
    // the lesson itself: from the first blow to the roll, a few seconds
    const free = run.steps.find((s) => s.step === 'free')!;
    expect(free.at - run.firstHit!).toBeGreaterThanOrEqual(2.5);
    expect(run.dead).toBe(false);
    expect(run.minHp).toBeGreaterThanOrEqual(Math.ceil(run.max * TRAINING_HP_FLOOR));
  });

  it('lets a masher through after two lesson blows, and the fight ends well within the beat', () => {
    const run = lesson('masher');
    expect(run.steps.map((s) => [s.step, s.dodged])).toEqual([['dodge', false], ['free', false]]);
    expect(run.telegraphs.slice(0, 2).map((t) => t.dur)).toEqual([TRAINING_LESSON.telegraph, TRAINING_LESSON.telegraph]);
    expect(run.cleared!).toBeLessThan(30);
    expect(run.dead).toBe(false);
  });

  it('moves a player who does nothing on: the lunge comes anyway, then the beat ends after 32 s', () => {
    const run = lesson('idle', 40);
    expect(run.firstHit).toBeNull();
    expect(run.steps[0]).toMatchObject({ step: 'dodge', helped: true });
    expect(run.steps[0]!.at).toBeCloseTo(TRAINING_LESSON.attackWait, 0);
    expect(run.steps[1]).toMatchObject({ step: 'free', dodged: false, helped: true });
    expect(run.steps[1]!.at).toBeLessThan(25);
    expect(run.dead).toBe(false);
    expect(run.minHp).toBeGreaterThanOrEqual(Math.ceil(run.max * TRAINING_HP_FLOOR));
    // the story: the passive path ends the beat at 32 s (was 90), any path at 45 s
    const t19 = beat('t19');
    const passive = { 'tour.probe.passiv': true };
    expect(evaluate(t19.complete, env({ flags: passive }), {}, 'c', 31)).toBe(false);
    expect(evaluate(t19.complete, env({ flags: passive }), {}, 'c', 32)).toBe(true);
    expect(evaluate(t19.complete, env({ flags: { 'tour.probe.geschlagen': true } }), {}, 'c', 44)).toBe(false);
    expect(evaluate(t19.complete, env(), {}, 'c', 45)).toBe(true);
  });

  it('keeps the floor and the lesson out of every other fight', () => {
    const stats = deriveStats({ level: 1, talents: {}, equipped: { weapon: 'item.stab.esche', charms: [] } }, {});
    const sim = new CombatSim({ heightAt: () => 0 }, {}, { gentle: false, reducedMotion: false, stats, sweep: false, konter: false, waerme: false, dritter: false });
    expect(sim.training).toBe(false);
    // a new training starts the lesson from the top; leaving it ends the holds
    sim.training = true;
    expect(sim.lesson.step).toBe('attack');
    sim.training = false;
    expect((sim as unknown as { lessonHolds: boolean }).lessonHolds).toBe(false);
  });
});

describe('t19 follows the lesson on screen (R21-1)', () => {
  const t19 = beat('t19');
  const rule = (id: string) => t19.on!.find((r) => r.id === id)!;
  const prompts = (as: Action[]) => as.filter((a): a is Extract<Action, { do: 'prompt' }> => a.do === 'prompt');

  it('asks for the attack, then the dodge when the lunge comes, then the rest of the fight', () => {
    expect(prompts(t19.enter!)).toEqual([expect.objectContaining({ action: 'attack', text: 'Zuschlagen: den Nebelling treffen', until: { flag: 'tour.probe.hieb' } })]);
    expect(rule('hieb').when).toEqual({ event: 'combat:lesson', match: { step: 'dodge' } });
    const dodge = prompts(rule('hieb').do)[0]!;
    // the label comes from the binding or the touch button in use, never a fixed key
    expect(dodge).toMatchObject({ action: 'dodge', text: 'Ausweichen, wenn er sich duckt', until: { flag: 'tour.probe.sprung' } });
    expect(dodge.key).toBeUndefined();
    expect(rule('sprung').when).toEqual({ event: 'combat:lesson', match: { step: 'free', dodged: true } });
    expect(prompts(rule('sprung').do)[0]).toMatchObject({ action: 'attack', text: expect.stringMatching(/^Ausgewichen!/) });
    // a roll before the lunge proves nothing: the old rule on any combat:dodge is gone
    expect(t19.on!.some((r) => JSON.stringify(r.when).includes('combat:dodge'))).toBe(false);
  });

  it('repeats the attack prompt for a visitor who never struck, and marks the passive path', () => {
    const passive = rule('passiv');
    expect(prompts(passive.do)[0]).toMatchObject({ action: 'attack', text: 'Zuschlagen: den Nebelling treffen' });
    expect(passive.do).toContainEqual({ do: 'flag', set: { 'tour.probe.sprung': false, 'tour.probe.passiv': true } });
    // both wait on the lesson's end without a roll (latched as the first condition) and split on a blow
    const ended = { 'r.0': 1 };
    const free = { event: 'combat:lesson', match: { step: 'free', dodged: false } };
    expect(passive.when).toEqual({ all: [free, { not: { flag: 'tour.probe.geschlagen' } }] });
    expect(rule('weiter').when).toEqual({ all: [free, { flag: 'tour.probe.geschlagen' }] });
    const struck = { 'tour.probe.geschlagen': true };
    expect(evaluate(passive.when, env(), ended, 'r', 0)).toBe(true);
    expect(evaluate(passive.when, env({ flags: struck }), ended, 'r', 0)).toBe(false);
    expect(evaluate(rule('weiter').when, env({ flags: struck }), ended, 'r', 0)).toBe(true);
    expect(evaluate(rule('weiter').when, env({ flags: struck }), {}, 'r', 0)).toBe(false);
  });

  it('clears every lesson flag on the way out and when the tour is left', () => {
    const lessonFlags = ['combat.training', 'tour.probe.hieb', 'tour.probe.sprung', 'tour.probe.geschlagen', 'tour.probe.passiv'];
    const exitSet = t19.exit!.find((a) => a.do === 'flag') as { set: Record<string, unknown> };
    const leaveSet = tour.leave!.find((a) => a.do === 'flag') as { set: Record<string, unknown> };
    for (const f of lessonFlags) {
      expect(exitSet.set).toHaveProperty([f], null);
      expect(leaveSet.set).toHaveProperty([f], null);
    }
  });
});

describe('the training Nebellinge drop nothing (R21-2)', () => {
  it('rolls no loot for a tour group, and the same kill elsewhere still can', () => {
    const slice = createProgressionSlice();
    const events: string[] = [];
    const core = new ProgressionCore(() => slice, {
      emit: (name) => events.push(name), item: () => undefined, setMembers: () => [], statOptions: () => ({}), setLevelFlag: () => {},
    });
    const def = ENEMIES.find((e) => e.id === 'nebelling')!;
    expect(isTrainingGroup('tour.probe')).toBe(true);
    for (let i = 0; i < 40; i++) {
      expect(core.enemyKilled({ id: `tour.probe#${i}`, group: 'tour.probe', kind: 'nebelling', x: 0, z: 0, era: '1789', boss: false, by: 'light' }, def)).toEqual([]);
    }
    expect(events).not.toContain('loot:drop');
    expect(slice.drops).toBe(0);
    let dropped = 0;
    for (let i = 0; i < 80; i++) dropped += core.enemyKilled({ id: `k1.pack#${i}`, group: 'k1.pack', kind: 'nebelling', x: 0, z: 0, era: '1789', boss: false, by: 'light' }, def).length;
    expect(dropped).toBeGreaterThan(0);
  });
});

describe('the first fight points at nothing that is not there (R21-3)', () => {
  it('names the goal without a place: the Nebellinge stand in view, the beam and „9 m“ stood on their empty spawn point', () => {
    const obj = beat('t19').enter!.find((a) => a.do === 'objective')!;
    expect(obj).toEqual({ do: 'objective', id: 'tour.probe', text: 'Die Nebellinge mit dem Messstab vertreiben' });
  });
});

describe('the deer stop after a flight (R21-4)', () => {
  const t10 = beat('t10');
  it('moves the group on shortly after Gerold’s flight line and gives the stillness tip only for movement', () => {
    const flight = t10.on!.find((r) => r.id === 'bei-der-gruppe')!;
    expect(flight.when).toEqual({ flag: 'tour.reh.weg' });
    const steps = flight.do.map((a) => (a.do === 'say' ? `${a.id}${a.wait ? ' (wait)' : ''}` : a.do === 'flag' ? `flag ${Object.keys(a.set).join()} +${a.delay}s` : a.do));
    expect(steps).toEqual(['prompt', 'objective', 'imhoff.t.reh.flucht (wait)', 'flag tour.reh.aus +3s']);
    const running = t10.on!.find((r) => r.id === 'zu-schnell')!;
    const impact = t10.on!.find((r) => r.id === 'getroffen')!;
    expect(running.do).toContainEqual(expect.objectContaining({ id: 'imhoff.t.reh.flucht.tipp', wait: true }));
    expect(impact.do).not.toContainEqual(expect.objectContaining({ id: 'imhoff.t.reh.flucht.tipp' }));
    // the tip is no longer on the stop's clock (it came at 38 s, sometimes after the group had gone)
    expect(t10.on!.some((r) => r.id === 'tipp-nach-flucht')).toBe(false);
    expect(evaluate(t10.complete, env({ era: 'today', flags: { 'tour.reh.weg': true, 'tour.reh.aus': true }, photoClosedFor: Infinity }), {}, 'c', 1)).toBe(true);
  });

  it('offers the chestnut only after a photo attempt and while the deer remain', () => {
    vi.stubGlobal('window', {});
    const state = new GameStateStore(createInitialState());
    state.mutable.systems.story = { ...createStorySlice(), active: true, chapter: 'tour', beat: 't10' };
    state.slice('progression', createProgressionSlice).inventory['item.kastanie'] = 2;
    const events = new EventBus();
    const prompt = vi.fn();
    const toast = vi.fn();
    const ctx = {
      events, state, era: { current: 'today' }, tourCrowd: {},
      player: { position: { x: 36, y: 300, z: 0 }, stats: { speed: 0 }, stance: 'stand' },
      world: { heightAt: () => 300, coverAt: () => 0, surfaceAt: () => 'meadow', collider: { enabled: false }, heightfield: { slopeDeg: () => 0 } },
      settings: { state: { reducedMotion: true } },
      ui: { hud: { prompt, subtitle: vi.fn() }, toast, modals: { count: 0 } },
      input: { touchMode: false, bindings: { throw: ['KeyF'] } },
      loop: { time: 0 },
    } as unknown as GameContext;
    const hint = () => prompt.mock.calls.filter((c) => typeof c[1] === 'string' && c[1].includes('Kastanie neben die Rehe'));
    try {
      animals.init(ctx);
      events.emit('animal:request', { do: 'animal', op: 'spawn', kind: 'reh', look: 'ricke', id: 'tour-doe', x: 0, z: 0, yaw: 0, era: 'today', shy: { notice: 30, flee: 20, settle: 25 } });
      // the doe has fled before the briefing ended: the hint would only come once she grazes again
      state.mutable.flags['tour.reh.weg'] = true;
      state.mutable.flags['tour.reh.briefed'] = true;
      for (let i = 0; i < 600; i++) animals.update(1 / 60);
      expect(hint()).toEqual([]);
      expect(toast).not.toHaveBeenCalled();
      delete state.mutable.flags['tour.reh.weg'];
      animals.update(1 / 60);
      expect(hint()).toHaveLength(0);
      events.emit('photo:open', {});
      events.emit('photo:shot', { targets: [], good: [], stars: 0, noSignal: false });
      animals.update(1 / 60);
      expect(hint()).toHaveLength(0);
      events.emit('photo:close', {});
      animals.update(1 / 60);
      expect(hint()).toHaveLength(1);
      for (let frame = 0; frame < 360; frame++) animals.update(1 / 60);
      expect(prompt.mock.calls.at(-1)).toMatchObject(['F', expect.stringContaining('Kastanie'), 'deer-nut']);
    } finally {
      animals.dispose();
      vi.unstubAllGlobals();
    }
  });
});

describe('the group photo: the group faces the visitor, three stars from the front (R21-5)', () => {
  const data = (photoTargets.targets as PhotoTargetData[]).find((t) => t.id === 'tour.gruppe')!;
  const flat = { heightAt: () => 0 };
  // Gerold at the origin facing south (+z, yaw π), his group in an arc 3 to 5 m behind him
  const guide: Vec3 = { x: 0, y: 1.1, z: 0 };
  const group: Vec3[] = [guide, ...[-2, -1, 0, 1, 2].map((i) => ({ x: i * 1.2, y: 1.1, z: -3.5 - Math.abs(i) * 0.3 }))];
  // before the fix the visitors stood round him, to his sides
  const around: Vec3[] = [guide, ...[-4, -3, 3, 4, 5].map((x) => ({ x, y: 1.1, z: 0.5 }))];
  const gruppe = (yaw: number, crowd = group) => ({ ...targetFromData(data, flat.heightAt), at: () => guide, facing: () => yaw, crowd: () => crowd });
  /** The lens `d` m south of Gerold (or north: `side` -1), looking at him. */
  const lens = (d: number, side = 1, fovV = 60): PhotoView => ({ x: 0, y: 1.6, z: side * d, yaw: side > 0 ? 0 : Math.PI, pitch: 0, fovV, aspect: 16 / 9, angularSpeed: 0 });

  it('asks the photo system for Gerold\'s front and the group in the frame', () => {
    expect(data.frame).toMatchObject({ front: true, group: true });
    expect(validatePhotoTargets('targets.json', photoTargets).errors).toEqual([]);
    expect(t2bGather()).toEqual({ do: 'npc', op: 'gather', group: 'fuehrung', around: 'imhoff', face: 'player' });
  });

  it('gives a back view from 2 m two stars, not „Perfekt!“, and says how to get the third', () => {
    const r = judgeShot([gruppe(Math.PI)], 'today', lens(2, -1), flat);
    expect(r.good).toEqual(['tour.gruppe']);
    expect(r.stars).toBe(2);
    expect(r.details[0]!.short).toBe('back');
    expect(shotTip(r, () => 26)).toBe(TIP_GROUP_DE);
  });

  it('gives Gerold alone from the front, the group cut off, two stars', () => {
    const r = judgeShot([gruppe(Math.PI, around)], 'today', lens(2, 1, 30), flat);
    expect(r.good).toEqual(['tour.gruppe']);
    expect(r.stars).toBe(2);
    expect(r.details[0]!.short).toBe('crowd');
  });

  it('gives the group from the front, roughly in the frame, three stars; still easy', () => {
    const r = judgeShot([gruppe(Math.PI)], 'today', lens(7), flat);
    expect(r).toMatchObject({ good: ['tour.gruppe'], stars: 3, verdict: 'perfekt' });
    // a little off to the side is still the front, and part of the group may be cut off
    const side = judgeShot([gruppe(Math.PI - 1)], 'today', lens(7), flat);
    expect(side.stars).toBe(3);
    expect(CROWD_STAR).toBeLessThanOrEqual(0.6);
  });
});

function t2bGather(): Action | undefined {
  return beat('t2b').enter!.find((a) => a.do === 'npc');
}

describe('the station-1 shimmer is the palace\'s own silhouette (R21-6, FIKTION)', () => {
  const buildings = footprints.buildings as unknown as Footprint[];
  const cue = beat('t2').on!.find((r) => r.id === 'blick')!.do.find((a) => a.do === 'cue') as unknown as { data: { x: number; z: number } };
  const carPark = { x: 524, z: -770 };

  it('is built from the footprints round the cue point: the corps de logis and its wings, not the gardens', () => {
    const sil = palaceSilhouette(buildings, cue.data, carPark)!;
    expect(sil).not.toBeNull();
    const centre = (b: Footprint) => [b.ring.reduce((n, p) => n + p[0], 0) / b.ring.length, b.ring.reduce((n, p) => n + p[1], 0) / b.ring.length] as const;
    const used = buildings.filter((b) => b.cls !== 'WALL' && b.cls !== 'GARD' && Math.hypot(centre(b)[0] - cue.data.x, centre(b)[1] - cue.data.z) <= PALACE_R).map((b) => b.id);
    expect(used).toEqual(expect.arrayContaining(['KB-B01', 'KB-B02', 'KB-B03']));
    expect(used).not.toContain('KB-B87');
    // walls, a hipped roof per building
    expect(sil.faces.length).toBeGreaterThan(used.length * 8);
    // a long front, not a tower and not a strip
    expect(sil.aspect).toBeGreaterThan(3);
    expect(sil.aspect).toBeLessThan(10);
    for (const f of sil.faces) for (const [u, v] of f) {
      expect(u).toBeGreaterThanOrEqual(0);
      expect(u).toBeLessThanOrEqual(1);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('draws lines only on the walls that face the visitor, so it reads as a building and not a wire frame', () => {
    const front = palaceSilhouette(buildings, cue.data, carPark)!;
    const behind = palaceSilhouette(buildings, cue.data, { x: 2 * cue.data.x - carPark.x, z: 2 * cue.data.z - carPark.z })!;
    // every wall edge has an eaves and a storey line on one side only
    const edges = front.faces.length;
    expect(front.lines.length).toBeLessThan(edges);
    expect(front.lines.length).toBeGreaterThan(0);
    expect(behind.lines.length).toBeGreaterThan(0);
  });

  it('fades in and out softly within about three seconds, the fill faint', () => {
    expect(SHIMMER_SECONDS).toBeLessThanOrEqual(3.5);
    expect(shimmerLevel(0.3)).toBeGreaterThan(0);
    expect(shimmerLevel(0.3)).toBeLessThan(0.5);
    expect(shimmerLevel(SHIMMER_SECONDS - 0.3)).toBeLessThan(0.5);
    expect(SHIMMER_FILL).toBeLessThanOrEqual(0.2);
  });
});

describe('the photo result card moves out of the way at 842 × 596 (R21-7)', () => {
  // rectangles measured in the game at 842 × 596 (group photo, t2b)
  const view: Box = { left: 0, top: 0, right: 842, bottom: 596 };
  const card: Box = { left: 567, top: 324, right: 807, bottom: 526 };
  const minimapDesk: Box = { left: 680, top: 52, right: 822, bottom: 195 };
  const vitals: Box = { left: 18, top: 290, right: 208, bottom: 472 };
  const overlaps = (a: Box, b: Box) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  const placed = (at: { left: number; top: number; scale: number }, from: Box = card): Box => ({
    left: at.left, top: at.top, right: at.left + (from.right - from.left) * at.scale, bottom: at.top + (from.bottom - from.top) * at.scale,
  });

  it('moves a result away from a caption crossing its left edge', () => {
    const card = { left: 426, top: 174, right: 666, bottom: 414 };
    const caption = { left: 344, top: 295, right: 498, bottom: 334 };
    const at = placePhotoCard(card, [caption], { left: 0, top: 0, right: 842, bottom: 596 })!;
    expect(at).toBeTruthy();
    expect(at.left >= caption.right + CARD_GAP || at.top + 240 * at.scale <= caption.top - CARD_GAP).toBe(true);
  });

  it('stays where CSS put it while nothing covers it', () => {
    expect(placePhotoCard(card, [minimapDesk, vitals], view)).toBeNull();
  });

  it('desktop: „Schön geworden. Danke!“ comes up under it, the card goes up the right edge, clear of the minimap', () => {
    const dialogue: Box = { left: 220, top: 424, right: 622, bottom: 512 };
    const at = placePhotoCard(card, [dialogue, minimapDesk, vitals], view)!;
    expect(at).not.toBeNull();
    const box = placed(at);
    for (const b of [dialogue, minimapDesk, vitals]) expect(overlaps(box, b)).toBe(false);
    expect(box.right).toBeGreaterThan(700);
    expect(box.top).toBeGreaterThanOrEqual(minimapDesk.bottom + CARD_GAP);
  });

  it('touch: Aktion, crouch, sprint and lantern no longer cover it, nor the docked dialogue card or the minimap', () => {
    const touchCard: Box = { left: 568, top: 283, right: 808, bottom: 490 };
    const buttons: Box[] = [
      { left: 767, top: 366, right: 819, bottom: 418 }, // crouch
      { left: 705, top: 396, right: 755, bottom: 446 }, // sprint
      { left: 619, top: 464, right: 669, bottom: 514 }, // lantern
      { left: 656, top: 342, right: 759, bottom: 394 }, // Aktion
      { left: 727, top: 10, right: 773, bottom: 55 }, // photo
      { left: 783, top: 10, right: 829, bottom: 55 }, // pause
      { left: 785, top: 63, right: 829, bottom: 107 }, // survey
    ];
    const minimap: Box = { left: 567, top: 43, right: 671, bottom: 147 };
    const dialogue: Box = { left: 8, top: 61, right: 559, bottom: 204 };
    const stick: Box = { left: 238, top: 478, right: 334, bottom: 574 };
    const all = [...buttons, minimap, dialogue, vitals, stick];
    const at = placePhotoCard(touchCard, all, view)!;
    expect(at).not.toBeNull();
    const box = placed(at);
    for (const b of all) expect(overlaps(box, b)).toBe(false);
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.bottom).toBeLessThanOrEqual(596);
    // still readable
    expect(at.scale).toBeGreaterThanOrEqual(0.72);
  });

  it('667 × 375 touch: the CSS place (left, above the stick) stays when it is free', () => {
    const phone: Box = { left: 0, top: 0, right: 667, bottom: 375 };
    const c: Box = { left: 24, top: 160, right: 216, bottom: 297 };
    expect(placePhotoCard(c, [{ left: 480, top: 200, right: 650, bottom: 370 }], phone)).toBeNull();
  });

  it('667 × 375 touch: off the vitals, the stick and its hint, the arc and the docked dialogue card', () => {
    const phone: Box = { left: 0, top: 0, right: 667, bottom: 375 };
    // measured in the game: the CSS place sat on the vitals dock
    const c: Box = { left: 24, top: 143, right: 188, bottom: 297 };
    const all: Box[] = [
      { left: 7, top: 5, right: 314, bottom: 90 }, // dialogue
      { left: 14, top: 170, right: 162, bottom: 325 }, // vitals
      { left: 180, top: 257, right: 275, bottom: 353 }, // stick
      { left: 176, top: 235, right: 280, bottom: 252 }, // „Hier ziehen: gehen“
      { left: 598, top: 166, right: 645, bottom: 213 }, // crouch
      { left: 543, top: 193, right: 588, bottom: 238 }, // sprint
      { left: 465, top: 254, right: 510, bottom: 299 }, // lantern
      { left: 498, top: 145, right: 591, bottom: 191 }, // Aktion
      { left: 511, top: 10, right: 655, bottom: 53 }, // survey, photo, pause
      { left: 422, top: 40, right: 492, bottom: 110 }, // minimap
    ];
    const at = placePhotoCard(c, all, phone)!;
    expect(at).not.toBeNull();
    const box = placed({ ...at }, c);
    for (const b of all) expect(overlaps(box, b)).toBe(false);
  });
});

describe('the touch dialogue card docks in the top band on short tablets (R21-7)', () => {
  it('touch.css puts it under the compass, left of the minimap, from 501 to 820 px tall', async () => {
    const { readFileSync } = await import('node:fs');
    const css = readFileSync(new URL('../src/ui/touch.css', import.meta.url), 'utf8');
    const block = css.slice(css.indexOf('@media (min-height: 501px) and (max-height: 820px)'));
    expect(block.length).toBeGreaterThan(0);
    const rule = block.slice(0, block.indexOf('}'));
    expect(rule).toMatch(/top: calc\(62px \+ var\(--kq-safe-t\)\)/);
    expect(rule).toMatch(/bottom: auto/);
    expect(rule).toMatch(/--kq-minimap-slot/);
  });
});
