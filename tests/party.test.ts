/** The end-of-game party (src/systems/party): the runtime with fake people, bus, set, strip and cinematic. */
import { describe, expect, it } from 'vitest';
import { MemoryStorage, SaveManager } from '../src/core/save';
import { createInitialState, GameStateStore } from '../src/core/state';
import partyCredits from '../content/party/credits.json';
import endingStory from '../content/story/05-enden.story.json';
import voiceManifest from '../public/voice/manifest.json';
import { creditLines, creditSections } from '../src/systems/party/creditContent';
import { CAM_MAX, ORBIT, creditsPlan } from '../src/systems/party/credits';
import { DOUBLES, type GroupPicture, PARTY_ARRIVAL, PROPS, SPOT_LAST, SPOT_ROUND, TF01, groupPicture, partyLayout, propsFor } from '../src/systems/party/placements';
import { CREDITS_CINEMATIC, PartyRuntime, type PartyBus, type PersonLike } from '../src/systems/party/runtime';
import type { StoryFile } from '../src/systems/story/types';
import type { PartySetHandle } from '../src/systems/party/set';
import { PARTY_VARIANTS, type PartySlice, type PartyVariant } from '../src/systems/party/types';

const DT = 1 / 60;

class FakeBus implements PartyBus {
  readonly handlers = new Map<string, ((p: never) => void)[]>();
  readonly log: { n: string; p: any }[] = [];
  on(name: string, fn: (p: never) => void): void {
    this.handlers.set(name, [...(this.handlers.get(name) ?? []), fn]);
  }
  emit(name: string, payload: unknown): void {
    this.log.push({ n: name, p: payload });
    for (const fn of this.handlers.get(name) ?? []) fn(payload as never);
  }
  of(name: string): any[] {
    return this.log.filter((e) => e.n === name).map((e) => e.p);
  }
}

interface FakePerson extends PersonLike {
  spec: string;
  opts: any;
  clips: string[];
  visible: boolean;
  disposed: boolean;
}

interface FakeSet extends PartySetHandle {
  variant: PartyVariant;
  props: string[];
  bursts: number;
  disposed: boolean;
  visible: boolean;
}

function setup(o: { lines?: readonly string[]; cinematic?: 'auto' | 'none' | 'reject'; reduced?: boolean; slice?: PartySlice; sliceOf?: () => PartySlice; specs?: string[]; titleActive?: () => boolean; lastPicture?: boolean } = {}) {
  const bus = new FakeBus();
  const people: FakePerson[] = [];
  const sets: FakeSet[] = [];
  const strip = { shown: [] as string[][], reduced: false, hidden: 0, renders: 0, skipProgress: [] as number[] };
  const picture = { taken: [] as GroupPicture['camera'][], released: 0, free: true, player: [] as { x: number; z: number; yaw: number }[] };
  const world = { era: 'today', player: { x: PARTY_ARRIVAL.museum.x, z: PARTY_ARRIVAL.museum.z, yaw: 0.5, pitch: 0 } };
  const slice: PartySlice = o.slice ?? { variant: null, credits: 'none' };
  // a fake cinematic system: answers cinematic:play with start (or a rejection), stop = end skipped
  const cine = { playing: null as string | null, plays: [] as any[] };
  const mode = o.cinematic ?? 'auto';
  if (mode !== 'none') {
    bus.on('cinematic:play', (p: any) => {
      cine.plays.push(p);
      if (mode === 'reject') {
        bus.emit('cinematic:end', { id: p.id, skipped: true });
        return;
      }
      cine.playing = p.id;
      bus.emit('cinematic:start', { id: p.id, seconds: p.keys.at(-1).t });
    });
  }
  const endCine = (skipped: boolean) => {
    const id = cine.playing;
    if (!id) return;
    cine.playing = null;
    bus.emit('cinematic:end', { id, skipped });
  };
  if (mode !== 'none') bus.on('cinematic:stop', (p: any) => p?.id === cine.playing && endCine(true));
  let n = 0;
  const rt = new PartyRuntime({
    bus,
    log: () => {},
    people: () => ({
      specs: () => o.specs ?? ['guide', ...DOUBLES, 'child.compass', 'extra.1', 'extra.2', 'extra.3', 'extra.4', 'extra.5', 'extra.6', 'extra.7'],
      spawn: (spec, opts) => {
        const p: FakePerson = {
          id: `p${++n}`,
          specId: spec,
          spec,
          opts,
          root: { position: { x: opts.x, y: opts.y ?? 0, z: opts.z } },
          clips: [],
          visible: true,
          disposed: false,
          play: (c) => p.clips.push(c),
          face: () => {},
          setVisible: (v) => (p.visible = v),
          dispose: () => (p.disposed = true),
        };
        people.push(p);
        return p;
      },
    }),
    buildSet: (layout, variant) => {
      const s: FakeSet = {
        variant,
        props: propsFor(variant),
        bursts: 0,
        disposed: false,
        visible: true,
        root: {} as never,
        anchors: Object.fromEntries(propsFor(variant).map((k) => [k, { ...layout.props[k], y: 300 }])),
        setFire: () => {},
        burst: () => s.bursts++,
        update: () => {},
        setVisible: (v) => (s.visible = v),
        drawCalls: () => 2,
        dispose: () => (s.disposed = true),
      };
      sets.push(s);
      return s;
    },
    world: { heightAt: () => 300, player: () => world.player, era: () => world.era },
    slice: o.sliceOf ?? (() => slice),
    titleActive: o.titleActive,
    defaultLines: o.lines ?? ['Karlsberg Quest', 'Danke fürs Spielen'],
    reduced: () => o.reduced === true,
    strip: {
      show: (lines, reduced) => {
        strip.shown.push([...lines]);
        strip.reduced = reduced;
      },
      skipProgress: (progress: number) => strip.skipProgress.push(progress),
      render: () => strip.renders++,
      hide: () => strip.hidden++,
    },
    cinematic: {
      available: () => mode !== 'none',
    },
    ...(o.lastPicture === false ? {} : {
      lastPicture: {
        placePlayer: (x: number, z: number, yaw: number) => {
          Object.assign(world.player, { x, z, yaw });
          picture.player.push({ x, z, yaw });
        },
        takeCamera: (shot: GroupPicture['camera']) => {
          if (!picture.free) return false;
          picture.taken.push(shot);
          return true;
        },
        releaseCamera: () => void picture.released++,
      },
    }),
  });
  const step = (seconds: number) => {
    const k = Math.round(seconds / DT);
    for (let i = 0; i < k; i++) {
      rt.update(DT);
      rt.frame(DT);
    }
  };
  return { bus, rt, people, sets, strip, picture, world, slice, cine, endCine, step };
}

const live = (people: FakePerson[]) => people.filter((p) => !p.disposed);
const byName = (people: FakePerson[], who: string) => live(people).find((p) => p.opts.name === `party:${who}`)!;

describe('party placements (bible 06 §8.1)', () => {
  it('16 people round TF-01 (guide, Marlene, 7 doubles, 7 extras), props in the clearing, moved with `at`', () => {
    const L = partyLayout('keep');
    expect(L.people).toHaveLength(16);
    expect(L.people.filter((p) => p.double).map((p) => p.who)).toEqual([...DOUBLES]);
    expect(L.people.find((p) => p.who === 'guide')).toMatchObject({ spec: 'guide', speaker: 'imhoff', x: 1214, z: -1112 });
    for (const p of L.people) expect(Math.hypot(p.x - TF01.x, p.z - TF01.z)).toBeLessThan(14);
    for (const k of Object.keys(PROPS) as (keyof typeof PROPS)[]) expect(Math.hypot(PROPS[k].x - TF01.x, PROPS[k].z - TF01.z)).toBeLessThan(14);
    const M = partyLayout('keep', { x: TF01.x + 10, z: TF01.z - 5 });
    expect(M.people[3]!.x - L.people[3]!.x).toBeCloseTo(10);
    expect(M.props.fireBowl.z - L.props.fireBowl.z).toBeCloseTo(-5);
    // no two people on the same spot
    for (const v of ['museum', 'burn', 'keep'] as const) {
      const ps = partyLayout(v).people;
      for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) expect(Math.hypot(ps[i]!.x - ps[j]!.x, ps[i]!.z - ps[j]!.z), `${v} ${ps[i]!.who}/${ps[j]!.who}`).toBeGreaterThan(0.6);
    }
  });
});

describe('party runtime', () => {
  it.each([
    ['museum', 'npc:double.jost', 0],
    ['burn', undefined, 0],
    ['keep', 'player', 0.6],
  ] as const)('variant %s spawns the people, the set and the dogs, then emits party:ready', (variant, follow, shine) => {
    const c = setup();
    c.bus.emit('party:set', { variant });
    expect(live(c.people)).toHaveLength(16);
    expect(c.sets).toHaveLength(1);
    expect(c.sets[0]!.props.includes('archiveBox')).toBe(variant === 'museum');
    expect(c.sets[0]!.props).toEqual(expect.arrayContaining(['table', 'cake', 'pot', 'stove', 'fireBowl', 'lightsA', 'lightsB', 'lantern1', 'lantern2', 'chair']));
    expect(c.sets[0]!.bursts).toBe(variant === 'burn' ? 1 : 0);
    // speakers bound: the guide, Marlene (stand-in), the doubles
    expect(byName(c.people, 'guide').opts.speaker).toBe('imhoff');
    expect(byName(c.people, 'marlene')).toMatchObject({ spec: 'extra.7', opts: { speaker: 'marlene', seed: 9071 } });
    expect(byName(c.people, 'double.jost').opts.speaker).toBe('jostd');
    expect(byName(c.people, 'mats').spec).toBe('child.compass');
    // dogs through the animals system
    const req = c.bus.of('animal:request');
    expect(req.filter((r) => r.op === 'spawn').map((r) => [r.id, r.kind, r.look])).toEqual([
      ['diane', 'hund', 'diane'],
      ['bijou', 'hund', 'bijou'],
    ]);
    const lie = req.filter((r) => r.op === 'lie');
    expect(lie).toHaveLength(2);
    if (follow) expect(lie.every((r) => r.follow === follow)).toBe(true);
    else expect(lie.every((r) => typeof r.x === 'number' && Math.hypot(r.x - PROPS.fireBowl.x, r.z - PROPS.fireBowl.z) > 10)).toBe(true);
    expect(req.filter((r) => r.op === 'shine')).toEqual(shine ? [{ op: 'shine', id: 'diane', k: shine }, { op: 'shine', id: 'bijou', k: shine }] : []);
    expect(c.bus.of('party:ready')).toEqual([{ variant }]);
    expect(c.slice.variant).toBe(variant);
  });

  it('per-variant activities: museum leans in round the guide, burn rings the fire bowl, sitters sit', () => {
    const m = setup();
    m.bus.emit('party:set', { variant: 'museum' });
    const g = byName(m.people, 'guide');
    expect(g.clips).toContain('talk');
    const hanne = byName(m.people, 'double.hanne');
    expect(Math.hypot(hanne.opts.x - g.opts.x, hanne.opts.z - g.opts.z)).toBeLessThan(1.5);
    // neighbours face him (yaw toward the guide)
    const yawTo = (a: any, b: any) => Math.atan2(-(b.x - a.x), -(b.z - a.z));
    expect(hanne.opts.yaw).toBeCloseTo(yawTo(hanne.opts, g.opts));
    expect(byName(m.people, 'double.herzog').clips).toContain('sit');
    const b = setup();
    b.bus.emit('party:set', { variant: 'burn' });
    for (const who of ['guide', 'double.mannlich', 'double.liese', 'marlene']) {
      const p = byName(b.people, who);
      expect(Math.hypot(p.opts.x - PROPS.fireBowl.x, p.opts.z - PROPS.fireBowl.z)).toBeLessThan(3);
    }
    // the ring is open towards the arrival and the host stands across the fire from it
    const arrive = PARTY_ARRIVAL.burn;
    const bearing = (p: { x: number; z: number }) => Math.atan2(p.x - PROPS.fireBowl.x, p.z - PROPS.fireBowl.z);
    const off = (p: { x: number; z: number }) => Math.abs(Math.atan2(Math.sin(bearing(p) - bearing(arrive)), Math.cos(bearing(p) - bearing(arrive))));
    for (const p of live(b.people).filter((q) => Math.hypot(q.opts.x - PROPS.fireBowl.x, q.opts.z - PROPS.fireBowl.z) < 3)) expect(off(p.opts)).toBeGreaterThan(0.9);
    expect(off(byName(b.people, 'guide').opts)).toBeGreaterThan(2.6);
    // interact people repeat their one-shot
    const k = setup();
    k.bus.emit('party:set', { variant: 'keep' });
    const soll = byName(k.people, 'double.soll');
    const before = soll.clips.filter((c) => c === 'interact').length;
    k.step(20);
    expect(soll.clips.filter((c) => c === 'interact').length).toBeGreaterThan(before + 1);
  });

  it('world:quiet: held from party:set until the end of the credits or party:clear, once each way', () => {
    const quiet = (c: ReturnType<typeof setup>) => c.bus.of('world:quiet');
    // natural end of the credits: the world wakes for the free play, the party stays
    const a = setup();
    a.bus.emit('party:set', { variant: 'museum' });
    const ready = a.bus.log.findIndex((e) => e.n === 'party:ready');
    expect(a.bus.log.findIndex((e) => e.n === 'world:quiet')).toBeLessThan(ready);
    expect(quiet(a)).toEqual([{ on: true, reason: 'party' }]);
    a.bus.emit('party:credits', {});
    a.step(Math.ceil((a.rt.credits!.plan.seconds + 1) / DT));
    expect(a.bus.of('credits:done')).toEqual([{ skipped: false }]);
    expect(quiet(a)).toEqual([
      { on: true, reason: 'party' },
      { on: false, reason: 'party' },
    ]);
    expect(a.rt.party).not.toBeNull();
    // party:clear without credits (a re-set keeps the one hold)
    const b = setup();
    b.bus.emit('party:set', { variant: 'burn' });
    b.bus.emit('party:set', { variant: 'keep' });
    b.bus.emit('party:clear', {});
    expect(quiet(b)).toEqual([
      { on: true, reason: 'party' },
      { on: false, reason: 'party' },
    ]);
    // a party re-issued after the credits (resume into the free play) leaves the world awake
    const c = setup({ slice: { variant: 'keep', credits: 'done' } });
    c.bus.emit('party:set', { variant: 'keep' });
    expect(quiet(c)).toEqual([]);
    // dispose gives the markers back
    const d = setup();
    d.bus.emit('party:set', { variant: 'museum' });
    d.rt.dispose();
    expect(quiet(d).at(-1)).toEqual({ on: false, reason: 'party' });
  });

  it('the cue bridge: story:cue party:set / party:credits / party:clear', () => {
    const c = setup();
    c.bus.emit('story:cue', { id: 'party:set', data: { variant: 'burn', at: { x: 1220, z: -1110 } } });
    expect(c.bus.of('party:ready')).toEqual([{ variant: 'burn' }]);
    expect(c.rt.party!.layout.centre).toEqual({ x: 1220, z: -1110 });
    c.bus.emit('story:cue', { id: 'party:credits', data: { lines: ['Eins', 'Zwei'] } });
    expect(c.bus.of('credits:start')).toHaveLength(1);
    expect(c.strip.shown).toEqual([['Eins', 'Zwei']]);
    c.bus.emit('story:cue', { id: 'party:clear' });
    expect(c.rt.party).toBeNull();
    expect(c.bus.of('credits:done')).toEqual([{ skipped: true }]);
    // a bad variant does nothing
    c.bus.emit('story:cue', { id: 'party:set', data: { variant: 'fireworks' } });
    expect(c.rt.party).toBeNull();
    expect(c.bus.of('party:ready')).toHaveLength(1);
  });

  it('credits: a keys cinematic round the party that takes the game (lockInput), spotlights in order once each, credits:done once at the natural end', () => {
    const c = setup();
    c.bus.emit('party:set', { variant: 'keep' });
    c.bus.emit('party:credits', {});
    const play = c.cine.plays[0];
    expect(play).toMatchObject({ id: CREDITS_CINEMATIC, skippable: false, lockInput: true });
    expect(play.keys.at(-1).t).toBeLessThanOrEqual(60);
    const [start] = c.bus.of('credits:start');
    expect(start.seconds).toBeGreaterThanOrEqual(play.keys.at(-1).t);
    // the cinematic ends on its own at the end of its keys (not skipped): the credits run on
    c.step(play.keys.at(-1).t + 0.05);
    c.endCine(false);
    expect(c.bus.of('credits:done')).toHaveLength(0);
    c.step(start.seconds);
    const spots = c.bus.of('party:spotlight');
    // 9: the doubles and Mats round the clearing, Gerold last; Marlene none
    expect(spots.map((s) => s.i)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(new Set(spots.slice(0, 8).map((s) => s.who))).toEqual(new Set(SPOT_ROUND));
    expect(spots[8].who).toBe(SPOT_LAST);
    expect(spots.some((s) => s.who === 'marlene' || s.who === 'extra.7')).toBe(false);
    expect(c.bus.of('credits:done')).toEqual([{ skipped: false }]);
    expect(c.strip.hidden).toBe(1);
    expect(c.slice.credits).toBe('done');
    // afterwards: the party stands, nothing more
    c.step(10);
    expect(c.bus.of('credits:done')).toHaveLength(1);
    expect(live(c.people)).toHaveLength(16);
    expect(c.cine.playing).toBeNull();
  });

  it('the camera way holds while the player moves or looks: no cinematic:stop, every spotlight, credits:done {skipped: false} at its end', () => {
    for (const move of ['walk', 'look'] as const) {
      const c = setup();
      c.bus.emit('party:set', { variant: 'burn' });
      // a key held from the walk in: the player is still moving when the credits start
      if (move === 'walk') c.world.player.x += 0.5;
      c.bus.emit('party:credits', {});
      expect(c.cine.plays[0]).toMatchObject({ lockInput: true, skippable: false });
      c.step(4);
      if (move === 'walk') c.world.player.x += 3;
      else c.world.player.yaw += 0.4;
      c.step(1);
      expect(c.bus.of('cinematic:stop')).toEqual([]);
      expect(c.cine.playing).toBe(CREDITS_CINEMATIC);
      expect(c.rt.credits!.cam).toBe('on');
      expect(c.strip.hidden).toBe(0);
      c.step(c.rt.credits!.plan.seconds);
      expect(c.bus.of('credits:done')).toEqual([{ skipped: false }]);
      expect(c.bus.of('party:spotlight')).toHaveLength(9);
    }
  });

  it('the closing card says what the credits say: its lines are lines of the strip', () => {
    expect(partyCredits.end.years).toContain('1777–1793');
    expect(partyCredits.end.lines.length).toBeGreaterThanOrEqual(2);
    for (const line of partyCredits.end.lines) expect(partyCredits.closing).toContain(line);
    expect(partyCredits.end.lines.at(-1)).toBe('Danke fürs Spielen');
  });

  it('the last picture: two rows facing the camera, the player in the middle of the front row, nobody hides anybody; undone, everybody is back', () => {
    for (const variant of ['museum', 'burn', 'keep'] as const) {
      const c = setup();
      c.bus.emit('party:set', { variant });
      const before = live(c.people).map((p) => ({ ...p.root.position }));
      const g = groupPicture(c.rt.party!.layout);
      expect(c.rt.lastPicture(true)).toBe(true);
      expect(c.rt.pictured).toBe(true);
      expect(c.rt.lastPicture(true)).toBe(false);
      expect(c.picture.taken).toEqual([g.camera]);
      expect(c.picture.player).toEqual([{ ...g.player, yaw: g.yaw }]);
      // everybody stands in the picture, a body's width apart, the player among them
      const spots = [...live(c.people).map((p) => p.root.position), g.player];
      expect(Object.keys(g.people)).toHaveLength(16);
      for (const [i, a] of spots.entries()) for (const b of spots.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.85);
      // seen from the camera: the player in the middle, everyone inside the lens, all turned to it
      const cam = g.camera.eye;
      const fwd = { x: Math.sin(-g.yaw + Math.PI), z: -Math.cos(-g.yaw + Math.PI) };
      const right = { x: -fwd.z, z: fwd.x };
      const view = (p: { x: number; z: number }) => ({ side: (p.x - cam.x) * right.x + (p.z - cam.z) * right.z, depth: (p.x - cam.x) * fwd.x + (p.z - cam.z) * fwd.z });
      expect(Math.abs(view(g.player).side)).toBeLessThan(0.05);
      const half = Math.tan((g.camera.fov * Math.PI) / 360) * (16 / 9);
      for (const p of spots) {
        const v = view(p);
        expect(v.depth).toBeGreaterThan(5);
        expect(Math.abs(v.side) / v.depth).toBeLessThan(half * 0.85);
      }
      // through the lens the back row looks out of the gaps of the front row: no face behind another
      const bearings = spots.map((p) => view(p)).map((v) => v.side / v.depth).sort((a, b) => a - b);
      for (let i = 1; i < bearings.length; i++) expect(bearings[i]! - bearings[i - 1]!).toBeGreaterThan(0.045);
      expect(c.bus.of('animal:request').filter((r: any) => r.op === 'lie' && typeof r.x === 'number').length).toBeGreaterThanOrEqual(2);
      expect(byName(c.people, 'mats').clips.at(-1)).toBe('wave');
      // the card closes: the camera goes back, the guests return to their places
      const dogsBefore = c.bus.of('animal:request').length;
      expect(c.rt.lastPicture(false)).toBe(true);
      expect(c.picture.released).toBe(1);
      expect(c.rt.pictured).toBe(false);
      expect(live(c.people).map((p) => ({ ...p.root.position }))).toEqual(before);
      // the player stays there and turns round to the party; the dogs go back to this ending's place
      expect(c.picture.player.at(-1)).toEqual({ ...g.player, yaw: g.yaw + Math.PI });
      const dogs = c.bus.of('animal:request').slice(dogsBefore);
      expect(dogs).toHaveLength(2);
      for (const d of dogs) expect(d).toMatchObject(variant === 'burn' ? { op: 'lie', x: expect.any(Number) } : { op: 'lie', follow: variant === 'keep' ? 'player' : 'npc:double.jost' });
      expect(c.rt.lastPicture(false)).toBe(false);
    }
    // the camera is not free, or no party stands: no picture, nobody moves
    const held = setup();
    held.bus.emit('party:set', { variant: 'keep' });
    held.picture.free = false;
    const at = live(held.people).map((p) => ({ ...p.root.position }));
    expect(held.rt.lastPicture(true)).toBe(false);
    expect(live(held.people).map((p) => ({ ...p.root.position }))).toEqual(at);
    expect(setup().rt.lastPicture(true)).toBe(false);
    // the party goes while the picture stands: the camera is given back
    const gone = setup();
    gone.bus.emit('party:set', { variant: 'burn' });
    gone.rt.lastPicture(true);
    gone.bus.emit('party:clear', {});
    expect(gone.picture.released).toBe(1);
    expect(gone.rt.pictured).toBe(false);
  });

  it('emits credits:done once on dismissal or when the orbit is interrupted', () => {
    // A keyboard dismissal ends the credits and stops the orbit, including at the start.
    const a = setup();
    a.bus.emit('party:set', { variant: 'burn' });
    a.bus.emit('party:credits', {});
    a.bus.emit('party:skip', {});
    a.bus.emit('party:skip', {});
    expect(a.cine.playing).toBeNull();
    expect(a.bus.of('credits:done')).toEqual([{ skipped: true }]);
    expect(a.bus.of('cinematic:end')).toEqual([{ id: CREDITS_CINEMATIC, skipped: true }]);
    a.step(80);
    expect(a.bus.of('credits:done')).toHaveLength(1);
    expect(a.bus.of('party:spotlight').length).toBeLessThan(9);
    // Later in the camera way the keyboard dismisses the credits the same way.
    const b = setup();
    b.bus.emit('party:set', { variant: 'keep' });
    b.bus.emit('party:credits', {});
    b.step(4);
    b.bus.emit('party:skip', {});
    expect(b.bus.of('credits:done')).toEqual([{ skipped: true }]);
    expect(b.bus.of('cinematic:stop')).toHaveLength(1);
    // the button (kq.party.skip) at once
    const d = setup();
    d.bus.emit('party:set', { variant: 'museum' });
    d.bus.emit('party:credits', {});
    d.rt.skip();
    expect(d.slice.credits).toBe('done');
    expect(d.strip.hidden).toBe(1);
    expect(d.cine.playing).toBeNull();
    expect(d.bus.of('credits:done')).toEqual([{ skipped: true }]);
    // Keyboard dismissal also works without a cinematic system.
    const e = setup({ cinematic: 'none' });
    e.bus.emit('party:credits', {});
    e.bus.emit('party:skip', {});
    expect(e.bus.of('credits:done')).toEqual([{ skipped: true }]);
    // the cinematic ended under us (era change, death): skipped
    const f = setup();
    f.bus.emit('party:set', { variant: 'keep' });
    f.bus.emit('party:credits', {});
    f.step(3);
    f.endCine(true);
    expect(f.bus.of('credits:done')).toEqual([{ skipped: true }]);
  });

  it('keeps all lines open without animation or camera movement until a reduced-motion dismissal', () => {
    const lines = ['Karlsberg Quest', 'Mitwirkende', 'Danke fürs Spielen'];
    const { rt, bus, step, strip, slice } = setup({ lines, reduced: true });
    bus.emit('party:set', { variant: 'burn' });
    bus.emit('party:credits', {});
    step(rt.credits!.plan.seconds + 10);
    expect(strip.shown).toEqual([lines]);
    expect(strip.reduced).toBe(true);
    expect(strip.renders).toBe(0);
    expect(bus.of('cinematic:play')).toEqual([]);
    expect(bus.of('credits:done')).toEqual([]);
    expect(slice.credits).toBe('playing');
    bus.emit('party:skip', {});
    rt.skip();
    expect(bus.of('credits:done')).toEqual([{ skipped: true }]);
    expect(strip.hidden).toBe(1);
    expect(rt.quiet).toBe(false);
    expect(rt.party?.variant).toBe('burn');
  });

  it('continues the camera through a long ticker using another pass', () => {
    const { bus, rt, cine, endCine, step } = setup({ lines: Array(37).fill('Credit') });
    bus.emit('party:set', { variant: 'museum' });
    bus.emit('party:credits', {});
    const first = cine.plays[0];
    step(first.keys.at(-1).t);
    endCine(false);
    expect(cine.playing).toBe(`${CREDITS_CINEMATIC}-encore-1`);
    expect(cine.plays).toHaveLength(2);
    expect(cine.plays[1].keys[0]).toMatchObject({ t: 0, eye: first.keys.at(-1).eye });
    expect(rt.spotlights).toHaveLength(9);
    expect(bus.of('credits:done')).toEqual([]);
    step(rt.credits!.plan.seconds);
    expect(bus.of('cinematic:end').filter(({ id }) => id === CREDITS_CINEMATIC)).toHaveLength(1);
    expect(bus.of('credits:done')).toEqual([{ skipped: false }]);
  });

  it.each([false, true])('fills the skip hint on game time for one continuous hold (reduced motion: %s)', (reduced) => {
    const { bus, rt, step, strip } = setup({ reduced });
    bus.emit('party:credits', {});
    expect(rt.setSkipHeld(true)).toBe(false);
    step(3.1);
    expect(rt.setSkipHeld(true)).toBe(true);
    step(0.5);
    expect(strip.skipProgress.at(-1)).toBeCloseTo(0.5);
    rt.frame(0.5);
    expect(strip.skipProgress.at(-1)).toBeCloseTo(0.5);
    expect(bus.of('credits:done')).toEqual([]);
    rt.setSkipHeld(false);
    expect(strip.skipProgress.at(-1)).toBe(0);
    rt.setSkipHeld(true);
    step(0.5);
    expect(bus.of('credits:done')).toEqual([]);
    step(0.6);
    expect(bus.of('credits:done')).toEqual([{ skipped: true }]);
    expect(bus.of('credits:exit')).toEqual([{}]);
  });

  it('a rejected camera (held elsewhere) does not end the credits', () => {
    const c = setup({ cinematic: 'reject' });
    c.bus.emit('party:set', { variant: 'keep' });
    c.bus.emit('party:credits', {});
    expect(c.bus.of('credits:done')).toHaveLength(0);
    expect(c.rt.credits!.cam).toBe('off');
    c.step(c.rt.credits!.plan.seconds + 0.1);
    expect(c.bus.of('credits:done')).toEqual([{ skipped: false }]);
    expect(c.bus.of('party:spotlight')).toHaveLength(9);
  });

  it('party:clear disposes the people, the set and the dogs', () => {
    const c = setup();
    c.bus.emit('party:set', { variant: 'keep' });
    c.bus.emit('party:clear', {});
    expect(c.people.every((p) => p.disposed)).toBe(true);
    expect(c.sets[0]!.disposed).toBe(true);
    expect(c.bus.of('animal:request').filter((r) => r.op === 'despawn').map((r) => r.id)).toEqual(['diane', 'bijou']);
    expect(c.slice.variant).toBeNull();
    expect(c.bus.of('credits:done')).toHaveLength(0);
    // a new party:set replaces the old one
    c.bus.emit('party:set', { variant: 'museum' });
    c.bus.emit('party:set', { variant: 'burn' });
    expect(live(c.people)).toHaveLength(16);
    expect(c.sets.filter((s) => !s.disposed)).toHaveLength(1);
  });

  it('other eras hide the party; conversations hold the gestures', () => {
    const c = setup();
    c.bus.emit('party:set', { variant: 'keep' });
    c.world.era = '1789';
    c.bus.emit('era:change', { from: 'today', to: '1789' });
    expect(live(c.people).every((p) => !p.visible)).toBe(true);
    expect(c.sets[0]!.visible).toBe(false);
    c.world.era = 'today';
    c.bus.emit('era:change', { from: '1789', to: 'today' });
    expect(live(c.people).every((p) => p.visible)).toBe(true);
    const soll = byName(c.people, 'double.soll');
    c.bus.emit('npc:conversation', { npc: 'solld', open: true });
    const n = soll.clips.length;
    c.step(20);
    expect(soll.clips.length).toBe(n);
    c.bus.emit('npc:conversation', { npc: 'solld', open: false });
    expect(soll.clips.length).toBeGreaterThan(n);
  });

  it('uses the assembled lines unless the request has a nonblank override', () => {
    const { bus, rt, strip } = setup({ lines: ['Gemeinsamer Abspann'] });
    bus.emit('party:credits', {});
    rt.skip();
    bus.emit('party:credits', { lines: [' Extra ', ' ', 0] });
    rt.skip();
    bus.emit('party:credits', { lines: [' '] });
    expect(strip.shown).toEqual([['Gemeinsamer Abspann'], ['Extra'], ['Gemeinsamer Abspann']]);
  });

  it.each(PARTY_VARIANTS)('shows new contributor and asset rows in the %s party', (variant) => {
    const sections = creditSections({
      assets: [{ source: 'https://kenney.nl/assets/test', author: 'Beispielstudio', licence: 'CC0-1.0' }],
    }, {
      people: [{ name: 'Beispielperson', role: 'Übersetzung', links: ['https://example.org'] }],
      closing: 'und alle, die noch kommen',
    });
    const { bus, strip } = setup({ lines: creditLines(sections) });
    bus.emit('party:set', { variant });
    bus.emit('party:credits', {});
    expect(strip.shown[0]).toEqual(expect.arrayContaining([
      'Beispielperson · Übersetzung',
      'Kenney (CC0-1.0): Beispielstudio',
    ]));
  });

  it.each([false, true])('retires the strip on title and skips saved credits once on Continue (reduced motion: %s)', (reduced) => {
    let title = false;
    const s = setup({ reduced, titleActive: () => title });
    s.rt.set({ variant: 'keep' });
    s.rt.startCredits({});
    title = true;
    s.bus.emit('game:title', {});
    expect(s.rt.credits).toBeNull();
    expect(s.strip.hidden).toBe(1);
    expect(s.slice.credits).toBe('playing');
    s.bus.emit('save:loaded', { slot: 'auto' });
    expect(s.bus.of('credits:done')).toEqual([]);
    title = false;
    s.bus.emit('game:start', { resumed: true });
    s.bus.emit('game:start', { resumed: true });
    expect(s.bus.of('credits:done')).toEqual([{ skipped: true }]);
    expect(s.slice.credits).toBe('done');
    expect(s.strip.shown).toHaveLength(1);
    expect(s.rt.quiet).toBe(false);
  });

  it('resume: credits playing at save time end skipped once (game start or load); no party in the save clears', () => {
    const a = setup({ slice: { variant: 'keep', credits: 'playing' } });
    a.bus.emit('game:start', { resumed: true });
    expect(a.bus.of('credits:done')).toEqual([{ skipped: true }]);
    expect(a.rt.party?.variant).toBe('keep');
    a.bus.emit('game:start', { resumed: true });
    expect(a.bus.of('credits:done')).toHaveLength(1);
    expect(a.slice.credits).toBe('done');
    // a load while the credits play: one done for the live run (the saved one was 'playing' too)
    const b = setup();
    b.bus.emit('party:set', { variant: 'burn' });
    b.bus.emit('party:credits', {});
    b.slice.credits = 'playing';
    b.slice.variant = null;
    b.bus.emit('save:loaded', { slot: 'auto' });
    expect(b.bus.of('credits:done')).toEqual([{ skipped: true }]);
    expect(b.strip.hidden).toBe(1);
    expect(b.rt.party).toBeNull();
    b.step(80);
    expect(b.bus.of('credits:done')).toHaveLength(1);
    expect(b.bus.of('party:spotlight')).toHaveLength(0);
    // a save that held no credits: nothing
    const c = setup({ slice: { variant: null, credits: 'done' } });
    c.bus.emit('game:start', { resumed: true });
    expect(c.bus.of('credits:done')).toHaveLength(0);
  });

  it.each([false, true])('does not finish the loaded slot from abandoned credits (reduced motion: %s)', (reduced) => {
    const store = new GameStateStore(createInitialState());
    const sliceOf = () => store.slice('party', (): PartySlice => ({ variant: null, credits: 'none' }));
    const save = new SaveManager(store, new MemoryStorage());
    const game = setup({ sliceOf, reduced });
    expect(save.save('before-party')).toBe(true);
    game.rt.set({ variant: 'keep' });
    game.rt.startCredits({});
    expect(save.load('before-party')).toBe(true);
    game.endCine(true);
    game.bus.emit('save:loaded', { slot: 'before-party' });
    expect(game.bus.of('credits:done')).toEqual([]);
    expect(sliceOf()).toEqual({ variant: null, credits: 'none' });
    expect(game.rt.party).toBeNull();
    expect(game.rt.credits).toBeNull();
    expect(game.rt.quiet).toBe(false);
    expect(game.strip.hidden).toBe(1);
  });
});

describe('credits plan', () => {
  it('holds each spotlight through the longest shipped caption or recording', () => {
    const L = partyLayout('museum');
    const people = L.people.map((p) => ({ who: p.spec, x: p.x, z: p.z }));
    const plan = creditsPlan(L.centre, people.filter((p) => (SPOT_ROUND as readonly string[]).includes(p.who)), 37, people.find((p) => p.who === SPOT_LAST));
    const reactions = (endingStory as unknown as StoryFile).beats.find((beat) => beat.id === 'e3')!.on!;
    for (const spot of plan.spots) {
      const hold = plan.keys.find((key) => key.t > spot.t)!.t - spot.t;
      const lines = reactions.filter((reaction) => {
        const condition = 'all' in reaction.when
          ? reaction.when.all.find((part) => 'event' in part && part.event === 'party:spotlight')
          : reaction.when;
        return !!condition && 'event' in condition && condition.event === 'party:spotlight' && condition.match?.who === spot.who;
      }).flatMap((reaction) => reaction.do);
      expect(lines.length).toBeGreaterThan(0);
      for (const line of lines) {
        if (line.do !== 'say') throw new Error('Expected a spotlight line');
        const clip = voiceManifest.lines[line.id as keyof typeof voiceManifest.lines];
        const seconds = Math.max(line.text!.length / 42, (clip?.durationMs ?? 0) / 1000) + line.ms! / 1000;
        expect(hold, line.id).toBeGreaterThan(seconds);
      }
    }
  });

  it('orbits r 14 round the centre, holds for reading time in angle order with Gerold last, stays within the cinematic key limit', () => {
    for (const v of ['museum', 'burn', 'keep'] as const) {
      const L = partyLayout(v);
      const ppl = L.people.map((p) => ({ who: p.spec, x: p.x, z: p.z }));
      const circle = ppl.filter((p) => (SPOT_ROUND as readonly string[]).includes(p.who));
      const last = ppl.find((p) => p.who === SPOT_LAST)!;
      const plan = creditsPlan(L.centre, circle, 3, last);
      expect(plan.spots).toHaveLength(9);
      expect(plan.spots[8]!.who).toBe('guide');
      expect(plan.camSeconds).toBeLessThanOrEqual(CAM_MAX);
      for (let i = 1; i < plan.keys.length; i++) expect(plan.keys[i]!.t).toBeGreaterThan(plan.keys[i - 1]!.t);
      for (const k of plan.keys) {
        const e = k.eye as { x: number; z: number };
        expect(Math.hypot(e.x - L.centre.x, e.z - L.centre.z)).toBeCloseTo(ORBIT.r, 1);
      }
      // the hold after each spot looks at that person (a key at the hold's end)
      for (const s of plan.spots) {
        const d = ppl.find((p) => p.who === s.who)!;
        const k = plan.keys.find((q) => q.t > s.t && q.t <= s.t + ORBIT.hostDwell + 1e-6 && q.ease === 'linear' && (q.look as { x: number })?.x === d.x)!;
        expect(k, `${v} ${s.who}`).toBeTruthy();
        expect(k.t - s.t).toBeGreaterThanOrEqual(ORBIT.minDwell - 1e-6);
      }
      for (let i = 1; i < plan.spots.length; i++) expect(plan.spots[i]!.t - plan.spots[i - 1]!.t).toBeGreaterThanOrEqual(ORBIT.minDwell);
    }
    // many lines: the strip sets the length
    const L = partyLayout('keep');
    expect(creditsPlan(L.centre, L.people.filter((p) => p.double).map((p) => ({ who: p.spec, x: p.x, z: p.z })), 40).seconds).toBe(160);
  });
});
