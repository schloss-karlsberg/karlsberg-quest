/**
 * Round twenty: the tour's first fifteen minutes (content/story/00-tour.story.json and the small
 * systems it leans on). The beat-by-beat run is in tour-slice.test.ts and the hand-over in
 * tour-handover.test.ts / story-runtime.test.ts; here are the pieces those do not reach.
 */
import { describe, expect, it } from 'vitest';
import tourJson from '../content/story/00-tour.story.json';
import k1Json from '../content/story/01-kapitel-1.story.json';
import { withheldButtons } from '../src/player/touchMap';
import { deriveStats } from '../src/rpg/stats';
import type { EnemyGroupState } from '../src/rpg/types';
import { upsertGroup } from '../src/systems/combat/rules';
import { CombatSim, TRAINING_HP_FLOOR, type SimInput } from '../src/systems/combat/sim';
import { SHIMMER_SECONDS, shimmerLevel } from '../src/systems/fx/stage/tour-shimmer';
import { SKILL_REMARK_LATER, remarkDue, remarkLater } from '../src/systems/skills/logic';
import { PAGE_CHARS, subtitlePages, voicedTail } from '../src/systems/story/dialogue/presenter';
import { evaluate, type StoryEnv } from '../src/systems/story/engine';
import { inTourArrival } from '../src/systems/story/tourBeats';
import type { Action, Beat, SayAction, StoryFile } from '../src/systems/story/types';
import { FIND, createFindState, stepFind } from '../src/systems/walk/find';
import { fight } from './combat-bots';
import { TOUR_BUILD, contentEncounters } from './combat-encounters';

const tour = tourJson as unknown as StoryFile;
const k1 = k1Json as unknown as StoryFile;
const beat = (id: string): Beat => tour.beats.find((b) => b.id === id)!;
const actionsOf = (b: Beat): Action[] => [...(b.enter ?? []), ...(b.on ?? []).flatMap((r) => r.do), ...(b.exit ?? [])];
const says = (b: Beat): SayAction[] => actionsOf(b).filter((a): a is SayAction => a.do === 'say');

const env = (over: Partial<StoryEnv> = {}): StoryEnv => ({
  era: 'today', x: 524, z: -770, flags: {}, inventory: { clues: [], nouns: [], items: [] }, chronik: {},
  scan: 0, map: false, stance: 'stand', lantern: false, caseFacts: () => null, ...over,
});
/** The view heading that looks from (x, z) at a point (the player looks along (−sin, −cos)). */
const yawTo = (x: number, z: number, tx: number, tz: number): number => Math.atan2(-(tx - x), -(tz - z));

describe('station 1: the look up to the hill (R20-2)', () => {
  const t2 = beat('t2');
  const look = t2.on!.find((r) => r.id === 'blick')!;
  const palace = { x: 1216, z: -1114 };

  it('ends the look prompt when the visitor turns to the hill, not on a clock', () => {
    const prompt = t2.enter!.find((a) => a.do === 'prompt' && a.key === 'Maus')!;
    expect(prompt).toMatchObject({ until: { flag: 'tour.blick' }, touch: 'Wischen: Berg im Osten' });
    const open = { 'tour.blick.offen': true };
    const towards = yawTo(524, -770, palace.x, palace.z);
    expect(evaluate(look.when, env({ flags: open, viewYaw: towards }), {}, 'r', 0)).toBe(true);
    expect(evaluate(look.when, env({ flags: open, viewYaw: towards + (25 * Math.PI) / 180 }), {}, 'r', 0)).toBe(true);
    // looking at the group, or west, is not looking at the hill
    expect(evaluate(look.when, env({ flags: open, viewYaw: towards + (45 * Math.PI) / 180 }), {}, 'r', 0)).toBe(false);
    expect(evaluate(look.when, env({ flags: open, viewYaw: towards + Math.PI }), {}, 'r', 0)).toBe(false);
    // not before Gerold has said where to look, and only once
    expect(evaluate(look.when, env({ viewYaw: towards }), {}, 'r', 0)).toBe(false);
    expect(evaluate(look.when, env({ flags: { ...open, 'tour.blick': true }, viewYaw: towards }), {}, 'r', 0)).toBe(false);
  });

  it('shows the palace outline over the trees for about three seconds, then nothing (FIKTION)', () => {
    expect(look.do).toEqual([
      { do: 'flag', set: { 'tour.blick': true } },
      { do: 'cue', id: 'tour-shimmer', data: palace },
    ]);
    expect(SHIMMER_SECONDS).toBeGreaterThanOrEqual(2);
    expect(SHIMMER_SECONDS).toBeLessThanOrEqual(3.5);
    expect(shimmerLevel(0)).toBe(0);
    expect(shimmerLevel(1.5)).toBe(1);
    expect(shimmerLevel(SHIMMER_SECONDS)).toBeCloseTo(0);
    for (let t = 0.1; t < SHIMMER_SECONDS; t += 0.1) expect(shimmerLevel(t)).toBeGreaterThan(0);
  });

  it('calls the visitor to Gerold a fair time after the look prompt, and his talk is real', () => {
    const order = t2.enter!.map((a) => (a.do === 'say' ? a.id : a.do === 'prompt' ? (a.npc ? 'prompt:npc' : 'prompt:look') : a.do));
    expect(order).toEqual(['flag', 'imhoff.t.02', 'prompt:look', 'flag', 'jostd.t.01', 'npc', 'prompt:npc', 'objective', 'flag']);
    // the talk call follows Jost's line and three more seconds: the look prompt had its time
    expect(t2.enter!.find((a) => a.do === 'npc')).toMatchObject({ op: 'spawn', npc: 'imhoff', delay: 3 });
  });
});

describe('the first photo: the group at the car park (R20-1)', () => {
  const t2b = beat('t2b');
  it('sits between the talk and the walk, teaches the phone and never blocks', () => {
    const ids = tour.beats.map((b) => b.id);
    expect(ids.slice(ids.indexOf('t2'), ids.indexOf('t3') + 1)).toEqual(['t2', 't2b', 't3']);
    expect(says(t2b).map((a) => a.id)).toEqual(['imhoff.t.foto', 'imhoff.t.foto.danke', 'imhoff.t.foto.spaeter']);
    expect(t2b.enter).toContainEqual({ do: 'npc', op: 'gather', group: 'fuehrung', around: 'imhoff', face: 'player' });
    const taken = { 'tour.gruppenfoto': true, 'tour.gruppenfoto.fertig': true };
    expect(evaluate(t2b.complete, env({ flags: taken, photoClosedFor: 0 }), {}, 'c', 3)).toBe(true);
    // Gerold's thanks (or his shrug) play out before the group sets off
    expect(evaluate(t2b.complete, env({ flags: { 'tour.gruppenfoto': true }, photoClosedFor: Infinity }), {}, 'c', 60)).toBe(false);
    expect(evaluate(t2b.complete, env({ photoClosedFor: Infinity }), {}, 'c', 60)).toBe(false);
    // no photo: Gerold lets it go after 22 s with a word (R22d-1), never while the phone is up or just put away
    const lapse = t2b.on!.find((r) => r.id === 'verpasst')!;
    expect(lapse.do.map((a) => (a.do === 'say' ? a.text : a.do))).toEqual(['flag', 'objective', 'prompt', 'Na gut, dann später eins.', 'flag']);
    expect(lapse.do[1]).toEqual({ do: 'objective', text: null });
    expect(lapse.do.at(-1)).toEqual({ do: 'flag', set: { 'tour.gruppenfoto.fertig': true } });
    expect(evaluate(lapse.when, env({ photoClosedFor: Infinity }), {}, 'c', 21)).toBe(false);
    expect(evaluate(lapse.when, env({ photoClosedFor: Infinity }), {}, 'c', 22)).toBe(true);
    expect(evaluate(lapse.when, env({ photoClosedFor: 2 }), {}, 'c', 60)).toBe(false);
    expect(evaluate(lapse.when, env({ flags: { 'tour.gruppenfoto': true }, photoClosedFor: Infinity }), {}, 'c', 60)).toBe(false);
  });
});

describe('less waiting (R20-1, R20-7, R20-9)', () => {
  it('moves on six seconds after the wind shot, whether or not the dogs are back', () => {
    const t8 = beat('t8');
    expect(evaluate(t8.complete, env(), {}, 'c', 11.9)).toBe(false);
    expect(evaluate(t8.complete, env(), {}, 'c', 12)).toBe(true);
    const back = { 'c.0.0': 1, 'c.0.1': 1 };
    expect(evaluate(t8.complete, env(), back, 'c', 8)).toBe(true);
  });

  it('offers the water after three lines at the trough; the instruction plays with the offer up', () => {
    const steps = beat('t17').on!.find((r) => r.id === 'laub-anleitung')!.do.map((a) => (a.do === 'say' ? a.id : a.do));
    expect(steps).toEqual(['laub.t.intro', 'player.q.laub', 'laub.t.quelle', 'flag', 'objective', 'autosave', 'laub.t.trog']);
    // spoken reading time before the offer: about 17 s, where it was 98 s
    const before = says(beat('t17')).slice(0, 3).reduce((n, a) => n + a.text!.length, 0);
    expect(before).toBeLessThan(190);
    expect(says(beat('t18')).map((a) => a.id)).toEqual(['player.q.wo', 'laub.t.1789', 'laub.t.intro.b']);
  });

  it('keeps Marlene at the Weiher until the group has reached the spring', () => {
    const despawnsHer = (b: Beat) => (b.enter ?? []).some((a) => a.do === 'npc' && a.op === 'despawn' && 'npc' in a && a.npc === 'marlene');
    expect(despawnsHer(beat('t14'))).toBe(false);
    expect(despawnsHer(beat('t15'))).toBe(true);
  });

  it('pages a long line by sentences and keeps one line, one id, one recording', () => {
    const intro = says(beat('t18')).find((a) => a.id === 'laub.t.intro.b')!.text!;
    const pages = subtitlePages(intro);
    expect(pages.length).toBeGreaterThanOrEqual(2);
    expect(pages.map(([from, to]) => intro.slice(from, to)).join('')).toBe(intro);
    for (const [from, to] of pages) {
      expect(to - from).toBeLessThanOrEqual(PAGE_CHARS);
      expect(intro.slice(from, to).trimEnd()).toMatch(/[.!?]$/);
    }
    expect(intro.slice(...pages.at(-1)!)).toContain('Es war kalt, und es war lang.');
    // every other tour line fits one page
    const long = tour.beats.flatMap(says).filter((a) => subtitlePages(a.text ?? '').length > 1).map((a) => a.id);
    expect(long).toEqual(['laub.t.intro.b']);
    // a line heard out stays about two seconds, not the full reading time again
    expect(voicedTail(65)).toBeCloseTo(2.04);
    expect(voicedTail(400)).toBe(2.6);
  });
});

describe('the guided first fight in 1789 (R20-14)', () => {
  const t19 = beat('t19');
  const spawn = t19.enter!.find((a) => a.do === 'enemy')!;

  it('opens combat under the training floor with three prologue-tier Nebellinge and names both controls', () => {
    expect(spawn).toMatchObject({ op: 'spawn', group: 'tour.probe', kind: 'nebelling', count: 3, tier: 0, era: '1789', aggro: true });
    expect(t19.enter![0]).toMatchObject({ do: 'flag', set: { 'combat.disabled': null, 'combat.training': true } });
    const prompts = actionsOf(t19).filter((a) => a.do === 'prompt' && a.action);
    // labels come from the binding or the touch button (PromptAction.action), never a fixed key
    expect(prompts.map((a) => (a as { action: string }).action).slice(0, 2)).toEqual(['attack', 'dodge']);
    expect(prompts.every((a) => ['attack', 'dodge'].includes((a as { action: string }).action))).toBe(true);
    for (const p of prompts) expect((p as { key?: string }).key).toBeUndefined();
    // it ends on the last one undone, or by itself: nobody is stuck in a fight they will not take
    expect(evaluate(t19.complete, env({ era: '1789' }), {}, 'c', 44)).toBe(false);
    expect(evaluate(t19.complete, env({ era: '1789' }), {}, 'c', 45)).toBe(true);
    expect(t19.exit).toContainEqual({ do: 'enemy', op: 'despawn', group: 'tour.probe' });
    expect(t19.exit).toContainEqual(expect.objectContaining({ do: 'flag', set: expect.objectContaining({ 'combat.training': null }) }));
    expect(inTourArrival({ active: true, chapter: 'tour', beat: 't19' })).toBe(true);
    expect(inTourArrival({ active: true, chapter: 'k1', beat: 'k1_0' })).toBe(false);
  });

  it('is won by button mashing at level 1 in well under a minute', () => {
    const enc = contentEncounters().find((e) => e.id === 'tour:t19.tour.probe')!;
    expect(enc.build).toBe(TOUR_BUILD);
    const result = fight(TOUR_BUILD, enc.enc, 'masher', { seconds: 60 });
    expect(result.dead).toBe(false);
    expect(result.killed).toBe(3);
    expect(result.seconds).toBeLessThan(40);
    expect(result.lost).toBeLessThan(result.max * 0.5);
  });

  it('cannot be lost: a visitor who only stands there keeps 30 % of the life bar', () => {
    const groups: Record<string, EnemyGroupState> = {};
    const stats = deriveStats({ level: 1, talents: {}, equipped: { weapon: 'item.stab.esche', charms: [] } }, {});
    const sim = new CombatSim({ heightAt: () => 0 }, groups, { gentle: false, reducedMotion: false, stats, sweep: false, konter: false, waerme: false, dritter: false });
    sim.setNovice(true);
    sim.training = true;
    upsertGroup(groups, { group: 'tour.probe', kind: 'nebelling', era: '1789', x: 0, z: -4, count: 3, radius: 3, tier: 0, leash: 30, escorts: [], wave: [], aggro: true });
    const idle: SimInput = {
      x: 0, y: 0, z: 0, yaw: 0, moveX: 0, moveZ: 0, attackDown: false, attackPressed: false, attackCancelled: false,
      bannPressed: false, dodgePressed: false, skill: null, running: false, hunted: false, blocked: false, noDodge: false,
      safe: null, era: '1789', time: 'day',
    };
    let hits = 0;
    for (let i = 0; i < 90 * 30; i++) hits += sim.step(1 / 30, idle).filter((e) => e.type === 'playerHit').length;
    expect(hits).toBeGreaterThan(5);
    expect(sim.p.dead).toBe(false);
    expect(sim.p.hp).toBeGreaterThanOrEqual(Math.ceil(sim.p.max * TRAINING_HP_FLOOR));
    // outside the tour's fight the same blows do end it
    sim.training = false;
    for (let i = 0; i < 240 * 30 && !sim.p.dead; i++) sim.step(1 / 30, idle);
    expect(sim.p.dead).toBe(true);
  });
});

describe('the hand-over into „Der Hof“ (R20-3)', () => {
  const t20 = beat('t20');
  it('shows the tour\'s completion as one labelled level card and waits for the slot to clear', () => {
    expect(tour.ownsCompletion).toBe(true);
    expect(t20.enter!.filter((a) => a.do === 'xp')).toEqual([{ do: 'xp', amount: 539, reason: 'story:tour', label: 'Die Führung abgeschlossen' }]);
    expect(actionsOf(t20).some((a) => a.do === 'say')).toBe(false);
    const done = (t: number, noticesClear: boolean) => evaluate(t20.complete, env({ era: '1789', noticesClear }), {}, 'c', t);
    expect(done(4, true)).toBe(false);
    expect(done(5, true)).toBe(true);
    expect(done(20, false)).toBe(false);
    expect(done(30, false)).toBe(true);
  });

  it('keeps Laub\'s remark on a new tool for the tool\'s first use', () => {
    expect(t20.enter!.filter((a) => a.do === 'skill')).toEqual([
      { do: 'skill', id: 'relief', tier: 3, remark: 'use' },
      { do: 'skill', id: 'kartograf', tier: 1, remark: 'use' },
    ]);
    const flags = { [`${SKILL_REMARK_LATER}relief`]: 3, [`${SKILL_REMARK_LATER}kartograf`]: 1 };
    expect(remarkLater(flags, 'relief')).toBe(3);
    expect(remarkLater({}, 'relief')).toBe(0);
    expect(remarkDue(flags, { scan: 0, map: false })).toBeNull();
    // the lower relief modes have their own barks: „VAT“ is spelled out in the VAT view
    expect(remarkDue(flags, { scan: 1, map: false })).toBeNull();
    expect(remarkDue(flags, { scan: 3, map: false })).toEqual({ skill: 'relief', level: 3 });
    expect(remarkDue(flags, { scan: 0, map: true })).toEqual({ skill: 'kartograf', level: 1 });
  });

  it('gives one new task at the Bleiche and the way in with the letter done', () => {
    const offers = (id: string) => k1.beats.find((b) => b.id === id)!.enter!.filter((a) => a.do === 'quest' && a.op === 'offer').map((a) => (a as { id: string }).id);
    expect(offers('k1_0')).toEqual([]);
    expect(offers('k1_0b')).toEqual(['q.k1.kleider']);
    expect(offers('k1_0c')).toEqual(['q.k1.ankunft']);
    // the chapter's own repair still credits the gate if the offer came after it
    expect(k1.on!.some((r) => r.id === 'settle.k1.ankunft.wechsel')).toBe(true);
  });
});

describe('touch: buttons come when they are taught (R20-8)', () => {
  const stage = { tour: true, combatOff: true, armed: false, photoOpen: false, groupOffer: false };
  it('starts the tour without the combat and ability buttons', () => {
    expect(withheldButtons(stage).sort()).toEqual(['attack', 'balm', 'bannlicht', 'dodge', 'lock', 'shift', 'skills']);
    // the shutter, the staff from the Weiher on, and „Zur Gruppe“ on the Epoche button
    expect(withheldButtons({ ...stage, photoOpen: true })).not.toContain('attack');
    expect(withheldButtons({ ...stage, armed: true })).not.toContain('attack');
    expect(withheldButtons({ ...stage, groupOffer: true })).not.toContain('shift');
  });
  it('brings in attack and dodge with the first fight, the rest when the tour is over', () => {
    expect(withheldButtons({ ...stage, combatOff: false, armed: true }).sort()).toEqual(['balm', 'bannlicht', 'lock', 'shift', 'skills']);
    expect(withheldButtons({ ...stage, tour: false })).toEqual([]);
  });
});

describe('rejoining the group (R20-12)', () => {
  it('lands the visitor inside the guide\'s resume radius', () => {
    expect(FIND.behind + FIND.maxTail).toBeLessThan(12);
  });
  it('stays quiet through the fade that follows a rejoin', () => {
    const s = createFindState();
    const far = { dt: 0.5, dist: 64, bearing: 90, heading: 270, holding: false, moving: false };
    let called = 0;
    for (let i = 0; i < 160; i++) called += stepFind(s, far).call ? 1 : 0;
    expect(called).toBe(1);
    expect(s.prompt).toBe(true);
    let out = stepFind(s, { ...far, holding: true });
    for (let i = 0; i < 4 && !out.rejoin; i++) out = stepFind(s, { ...far, holding: true });
    expect(out.rejoin).toBe(true);
    // the story fades for a second before it moves the player: still 64 m apart, and no call
    for (let i = 0; i < 4; i++) expect(stepFind(s, far)).toMatchObject({ call: false, marker: null, prompt: false });
    // arrived beside the group: the grace ends, and a new stray episode works as before
    expect(stepFind(s, { ...far, dist: 8 }).call).toBe(false);
    expect(s.grace).toBe(0);
    let again = 0;
    for (let i = 0; i < 40; i++) again += stepFind(s, { ...far, dist: 50 }).call ? 1 : 0;
    expect(again).toBe(1);
  });
});
