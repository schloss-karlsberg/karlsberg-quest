import { describe, expect, it } from 'vitest';
import type { PlayerSense } from '../src/systems/hunt/perception';
import { makeMode } from '../src/systems/hunt/modes';
import { type PackOptions, PackSim, type SimWorld } from '../src/systems/hunt/sim';
import { TrackField } from '../src/systems/hunt/tracks';

/**
 * Chapter 2 additions to the hunt: the Warner's trail in the hoarfrost (someone else's prints),
 * the scent line that takes a chasing hound round a wall instead of into it, and the W4 hold
 * (a frozen pack never catches).
 */
const DT = 1 / 60;

/** Flat meadow at 300 m with one thin wall x ∈ [−1, 1], z ∈ [−20, 20]. */
function walledWorld(): SimWorld {
  const inWall = (x: number, z: number, r: number) => Math.abs(x) < 1 + r && Math.abs(z) < 20 + r;
  return {
    heightAt: () => 300,
    surfaceAt: () => 'meadow',
    coverAt: () => 0,
    bounds: () => ({ x0: -3000, z0: -3000, x1: 3000, z1: 3000 }),
    trailBreakAt: () => null,
    collide: (x, z, r) => {
      if (!inWall(x, z, r)) return { x, z };
      // out on the nearer side
      const dx = (x < 0 ? -1 - r : 1 + r) - x;
      const dz = (z < 0 ? -20 - r : 20 + r) - z;
      return Math.abs(dx) < Math.abs(dz) ? { x: x + dx, z } : { x, z: z + dz };
    },
  };
}

function player(o: Partial<PlayerSense> = {}): PlayerSense {
  return { x: 0, y: 300, z: 0, stance: 'stand', noise: 0, visibility: 1, lanternLit: false, speed: 0, flying: false, ...o };
}

function opts(o: Partial<PackOptions> = {}): PackOptions {
  return { x: -30, z: 0, radius: 300, intensity: 0.7, hounds: 4, pikeur: false, seed: 11, sight: 15, beacon: 65, gentle: false, rauhnacht: false, ...o };
}

describe('the Warner’s trail (TrackField.addTrail)', () => {
  it('expires ordinary prints on schedule among the held story trail', () => {
    const tracks = new TrackField({ life: 30 });
    const path = [{ x: 0, z: 0 }, { x: 0, z: -4 }];
    tracks.addPlayer(0, 0, 0, 0, 1, 1, null);
    const authored = tracks.addTrail(path, 0, 1, 1, 120);
    tracks.addPack('paw', 1, 1, 1, 0, 0, 1, 1);
    tracks.tick(20);
    const fresh = tracks.addPlayer(0, -2, 0, tracks.now, -1, 1, null);
    tracks.tick(16);

    expect(tracks.prints).toHaveLength(authored + 1);
    expect(tracks.prints.filter((print) => print.agent === -2)).toHaveLength(authored);
    expect(tracks.playerPrintNear(0, 0, 3, tracks.now)).toBe(fresh);
    expect(tracks.readPack(1, 1, 2, tracks.now)).toBeNull();

    tracks.tick(20);
    expect(tracks.playerPrintNear(0, 0, 3, tracks.now)).toBeNull();
    expect(tracks.prints).toHaveLength(authored);

    tracks.tick(120);
    expect(tracks.prints).toHaveLength(0);
  });

  it('a patrol ignores the Warner’s prints after a player print expires', () => {
    const tracks = new TrackField({ life: 30 });
    const far = player({ x: -30, z: 150 });
    const sim = new PackSim(walledWorld(), null, opts({ hounds: 1, from: { x: -30, z: 0 } }), far, tracks);
    const authored = tracks.addTrail([{ x: -30, z: 0 }, { x: -30, z: -4 }], 0, 1, 1, 120);
    tracks.addPlayer(far.x, far.z, 0, tracks.now, 1, 1, null);
    tracks.tick(tracks.life + 5);

    const events = sim.update(DT, far);
    expect(tracks.prints).toHaveLength(authored);
    expect(sim.state).toBe('calm');
    expect(sim.tracking).toBe(false);
    expect(events).not.toContainEqual(expect.objectContaining({ type: 'tracking', on: true }));

    const { x, z } = sim.leader;
    tracks.addPlayer(x, z, 0, tracks.now, 1, 1, null);
    expect(sim.update(0.25, far)).toContainEqual({ type: 'tracking', on: true, x, z });
    expect(sim.tracking).toBe(true);
  });

  it('keeps the last prints up to the cap and starts a fresh segment after clearing', () => {
    const tracks = new TrackField({ max: 2 });
    const first = tracks.addPlayer(0, 0, 0, 0, 1, 1, null)!;
    tracks.addPlayer(0, 0, 0, 1, -1, 1, 'stone');
    const second = tracks.addPlayer(0, -1, 0, 2, 1, 1, null)!;
    const third = tracks.addPlayer(0, -2, 0, 3, -1, 1, null)!;
    expect(tracks.prints).toEqual([second, third]);
    expect(tracks.segmentEnd(first.seg)).toBeNull();
    expect(tracks.segmentEnded(first.seg)).toBe(true);
    tracks.clear();
    expect(tracks.lastBreak).toBeNull();
    expect(tracks.segmentEnded(third.seg)).toBe(true);
    expect(tracks.playerPrintNear(0, -2, 1, 3)).toBeNull();
    expect(tracks.addPlayer(0, -3, 0, 4, 1, 1, null)?.seg).toBe(third.seg + 1);
  });

  it('lays alternating boot prints along a path, skips ground that takes none, and never counts as the player’s trail', () => {
    const T = new TrackField();
    const n = T.addTrail(
      [
        { x: 0, z: 0 },
        { x: 0, z: -30 },
        { x: 20, z: -30 },
      ],
      0,
      1.5,
      0.9,
      600,
      (x) => x < 10, // "water" beyond x = 10
    );
    expect(n).toBeGreaterThan(20);
    expect(T.prints.every((p) => p.kind === 'boot' && p.agent === -2 && p.seg === -1)).toBe(true);
    expect(T.prints.every((p) => p.x < 10)).toBe(true);
    // feet alternate left / right of the line
    expect(new Set(T.prints.slice(0, 6).map((p) => Math.sign(p.x)))).toEqual(new Set([-1, 1]));
    // the hold keeps them fresh: still there long after the normal life
    T.tick(T.life + 100);
    T.prune();
    expect(T.prints.length).toBe(n);
    // the pack never mistakes them for the player's trail
    expect(T.playerPrintNear(0, -10, 5, T.now)).toBeNull();
  });
});

describe('which prints the pack follows in the K2 sneak ("Augen im Nebel")', () => {
  // the k2_2-augen threat: three sentries on beats across the way, the Warner's trail running
  // through them, and your own fresh prints crossing every beat on the way to the hedge
  const BEATS = [
    { a: { x: 1501, z: -559 }, b: { x: 1485, z: -550 } },
    { a: { x: 1480, z: -561 }, b: { x: 1496, z: -569 }, speed: 0.8 },
    { a: { x: 1490, z: -580 }, b: { x: 1474, z: -571 } },
  ];
  const meadow: SimWorld = {
    heightAt: () => 300,
    surfaceAt: () => 'meadow',
    coverAt: () => 0,
    bounds: () => ({ x0: 0, z0: -3000, x1: 3000, z1: 0 }),
    trailBreakAt: () => null,
  };
  /** Unseen and unheard at the hedge: only prints could give you away. */
  const hidden = player({ x: 1478, z: -584, stance: 'crouch', visibility: 0, noise: 0 });

  function field(): TrackField {
    const T = new TrackField();
    T.addTrail(
      [
        { x: 1537, z: -476 },
        { x: 1500, z: -542 },
        { x: 1423, z: -680 },
      ],
      0,
      1.5,
      0.85,
      1500,
    );
    // your crouched walk from the Apfelallee to the hedge, 0.55 m strides
    const from = { x: 1503, z: -536 };
    const to = { x: 1478, z: -584 };
    const n = Math.floor(Math.hypot(to.x - from.x, to.z - from.z) / 0.55);
    for (let i = 0; i <= n; i++) T.addPlayer(from.x + ((to.x - from.x) * i) / n, from.z + ((to.z - from.z) * i) / n, 0.48, 0, i % 2 ? 1 : -1, 0.45, null);
    return T;
  }
  function pack(T: TrackField, beats = true): PackSim {
    const o = opts({ x: 1488, z: -572, radius: 34, intensity: 0.25, hounds: 3, from: { x: 1500, z: -566 } });
    return new PackSim(meadow, null, beats ? { ...o, beats: BEATS } : o, hidden, T, makeMode);
  }

  it('sentries on their beats keep their noses up: neither the Warner’s prints nor yours set them tracking', () => {
    const T = field();
    const sim = pack(T);
    const yours = T.prints.filter((p) => p.agent === -1);
    let crossed = 0;
    for (let i = 0; i < 40 / DT; i++) {
      for (const e of sim.update(DT, hidden)) expect(e.type, JSON.stringify(e)).not.toBe('tracking');
      for (const h of sim.hounds) if (yours.some((p) => Math.hypot(p.x - h.x, p.z - h.z) < 1.4)) crossed++;
    }
    expect(crossed).toBeGreaterThan(0); // they did walk over your prints, more than once
    expect(sim.state).toBe('calm');
    expect(sim.trail).toBeNull();
  });

  it('once they have noticed you, your prints (never the Warner’s) lead them on', () => {
    const T = field();
    // a searching pack casts round where it lost you: right where both trails meet
    const sim = pack(T);
    sim.setState('searching', true);
    sim.lastKnown = { x: 1500, z: -542 };
    for (let i = 0; i < 1 / DT && !sim.trail; i++) sim.update(DT, hidden);
    expect(sim.trail?.seg).toBe(0);
    // a roaming pack (no beats) puts its nose down on your prints when a hound crosses them
    const roam = pack(field(), false);
    let picked: number | null = null;
    for (let i = 0; i < 60 / DT && picked === null; i++) for (const e of roam.update(DT, hidden)) if (e.type === 'tracking' && e.on) picked = roam.trail!.seg;
    expect(picked).toBe(0);
  });
});

describe('the scent line: chasing round a wall', () => {
  /** The player runs from the pack's side round the wall's end and stops behind it. */
  const path = [
    { x: -12, z: 0 },
    { x: -12, z: 26 },
    { x: 12, z: 26 },
    { x: 12, z: 0 },
  ];
  function at(t: number): PlayerSense {
    const speed = 6.2;
    let s = t * speed;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1]!;
      const b = path[i]!;
      const d = Math.hypot(b.x - a.x, b.z - a.z);
      if (s <= d) return player({ x: a.x + ((b.x - a.x) * s) / d, z: a.z + ((b.z - a.z) * s) / d, speed, noise: 1 });
      s -= d;
    }
    return player({ x: 12, z: 0, speed: 0 });
  }

  it('a hound pressed against the wall follows where the player went and closes in behind it', () => {
    const sim = new PackSim(walledWorld(), null, opts({ mode: 'parforce', headStart: 1, from: { x: -30, z: 0 } }), { x: -12, z: 30 }, null, makeMode);
    // the pack held back (frozen) while the player runs round the wall's end and stops behind it
    sim.frozen = true;
    for (let i = 0; i < 14 / DT; i++) sim.update(DT, at(sim.time));
    expect(sim.scent.length).toBeGreaterThan(20);
    sim.frozen = false;
    // he keeps panting behind it: heard, never seen
    const p = player({ x: 12, z: 0, speed: 2, noise: 1, visibility: 0 });
    let usedLine = false;
    let minD = Infinity;
    for (let i = 0; i < 40 / DT && !sim.caught; i++) {
      sim.update(DT, p);
      if (sim.agents.some((a) => a.scentI >= 0)) usedLine = true;
      for (const a of sim.hounds) minD = Math.min(minD, Math.hypot(a.x - p.x, a.z - p.z));
    }
    expect(usedLine).toBe(true);
    // without the line they would stand at x = −1 behind the wall, 13 m away for ever
    expect(sim.caught !== null || minD < 5).toBe(true);
  });

  it('a frozen pack (W4 hold) does not catch', () => {
    const sim = new PackSim(walledWorld(), null, opts({ x: 30, z: 80, mode: 'parforce', headStart: 0.5, from: { x: 30, z: 80 }, target: { x: 0, z: 2000 } }), { x: 30, z: 82 }, null, makeMode);
    const p = player({ x: 30, z: 84, speed: 0 });
    sim.frozen = true;
    for (let i = 0; i < 8 / DT; i++) sim.update(DT, p);
    expect(sim.caught).toBeNull();
    // let go: they have him in seconds
    sim.frozen = false;
    for (let i = 0; i < 8 / DT && !sim.caught; i++) sim.update(DT, p);
    expect(sim.caught).not.toBeNull();
  });
});

describe('the K2 patrol gives a reading window (round 14, R14-3)', () => {
  const meadow: SimWorld = {
    heightAt: () => 300,
    surfaceAt: () => 'meadow',
    coverAt: () => 0,
    bounds: () => ({ x0: 0, z0: -3000, x1: 3000, z1: 0 }),
    trailBreakAt: () => null,
  };
  const BEATS = [
    { a: { x: 1501, z: -559 }, b: { x: 1485, z: -550 } },
    { a: { x: 1480, z: -561 }, b: { x: 1496, z: -569 }, speed: 0.8 },
    { a: { x: 1490, z: -580 }, b: { x: 1474, z: -571 } },
  ];
  // standing upright with the lantern lit right where the warning starts
  const lit = player({ x: 1500, z: -542, lanternLit: true, visibility: 1, noise: 0.4 });
  const chaseAt = (calm?: number) => {
    const o = opts({ x: 1488, z: -572, radius: 34, intensity: 0.25, hounds: 3, from: { x: 1500, z: -566 }, beats: BEATS, ...(calm ? { calm } : {}) });
    const sim = new PackSim(meadow, null, o, lit, null, makeMode);
    for (let i = 0; i < 30 / DT; i++) {
      sim.update(DT, lit);
      if (sim.state === 'chasing') return i * DT;
    }
    return Infinity;
  };

  it('a lit, standing player is chased at once without the calm, and not before it ends with it', () => {
    expect(chaseAt()).toBeLessThan(6);
    expect(chaseAt(12)).toBeGreaterThanOrEqual(12);
  });

  // Reactions use the stats Player.update produces on open meadow (stance visibility × 1.1 while moving).
  it.each(['stop', 'crouch', 'lantern', 'ignore', 'stop-lit'] as const)('gives time to %s after the first growl', (reaction) => {
    const o = opts({ x: 1488, z: -572, radius: 34, intensity: 0.25, sight: 24, hounds: 3, from: { x: 1500, z: -566 }, beats: BEATS });
    const me = { ...lit, speed: 3.2, noise: 0.4 };
    const sim = new PackSim(meadow, null, o, me, null, makeMode);
    for (let i = 0; i < 12 / DT && sim.state === 'calm'; i++) sim.update(DT, me);
    expect(sim.state).toBe('suspicious');
    for (let i = 0; i < 2 / DT; i++) sim.update(DT, me);
    expect(sim.state).toBe('suspicious');
    // React outside the unlit sight cone, or stop where the growl came from hearing.
    if (reaction === 'stop') Object.assign(me, { speed: 0, noise: 0, visibility: 1, lanternLit: false });
    if (reaction === 'stop-lit') Object.assign(me, { speed: 0, noise: 0, visibility: 1 });
    if (reaction === 'crouch') Object.assign(me, { stance: 'crouch', speed: 1.6, noise: 0.18, visibility: 0.605, lanternLit: false });
    if (reaction === 'lantern') Object.assign(me, { lanternLit: false, visibility: 1 });
    const caught = reaction === 'ignore' || reaction === 'stop-lit';
    for (let i = 0; i < (caught ? 3 : 2) / DT; i++) sim.update(DT, me);
    expect(sim.state).toBe(caught ? 'chasing' : 'calm');
  });

  it('freezing is an answer to a growl, not a cloak: a patrol that has not growled sees a still figure', () => {
    const o = opts({ x: 1488, z: -572, radius: 34, intensity: 0.25, sight: 24, hounds: 3, from: { x: 1500, z: -566 }, beats: BEATS });
    // Standing still, upright and unlit, a few metres beyond the near sense of the first beat.
    const still = player({ x: 1493, z: -548 });
    const sim = new PackSim(meadow, null, o, still, null, makeMode);
    let seen = false;
    for (let i = 0; i < 20 / DT && !seen; i++) {
      sim.update(DT, still);
      seen = sim.state !== 'calm';
    }
    expect(seen).toBe(true);
  });

  // Round 21 review: in the July garden a walker who kept walking after the growl and got out of
  // earshot inside the three seconds was let go, and reached the gate.
  it.each(['walks on', 'stops'] as const)('a growl that is walked away from still brings the hounds (%s)', (reaction) => {
    const o = opts({ x: 1488, z: -572, radius: 34, intensity: 0.25, sight: 24, hounds: 3, from: { x: 1500, z: -566 }, beats: BEATS });
    const me = player({ x: 1500, z: -545, speed: 3.2, noise: 0.45, visibility: 1, lanternLit: false });
    const sim = new PackSim(meadow, null, o, me, null, makeMode);
    for (let i = 0; i < 20 / DT && sim.state === 'calm'; i++) sim.update(DT, me);
    expect(sim.state).toBe('suspicious');
    if (reaction === 'stops') Object.assign(me, { speed: 0, noise: 0 });
    for (let i = 0; i < 3.2 / DT; i++) {
      // straight away from the beats at walking pace
      if (reaction === 'walks on') me.z += 3.2 * DT;
      sim.update(DT, me);
    }
    expect(sim.state).toBe(reaction === 'stops' ? 'calm' : 'chasing');
  });

  // Round 21 review: a walker who stopped at every growl and walked on two seconds after the calm
  // crossed a whole patrol in a loop of growls (21 in one July garden run) and was never chased.
  it.each(['impatient', 'patient'] as const)('stopping answers a growl, stop-and-go does not (%s)', (style) => {
    const o = opts({ x: 1488, z: -572, radius: 34, intensity: 0.25, sight: 24, hounds: 3, from: { x: 1500, z: -566 }, beats: BEATS });
    const walk = { stance: 'stand' as const, speed: 3.2, noise: 0.45, visibility: 1, lanternLit: false };
    const still = { speed: 0, noise: 0, visibility: 1, lanternLit: false };
    const me = player({ x: 1500, z: -545, ...walk });
    const sim = new PackSim(meadow, null, o, me, null, makeMode);
    let calmAt = -1;
    let last = sim.state;
    let growls = 0;
    let chasedAt = -1;
    const eye: number[] = [];
    for (let i = 0; i < 60 / DT && chasedAt < 0; i++) {
      const t = i * DT;
      const waiting = style === 'impatient' ? t - calmAt < 2 : sim.alert > 0.01;
      Object.assign(me, growls > 0 && (sim.state !== 'calm' || waiting) ? still : walk);
      sim.update(DT, me);
      if (sim.state !== last) {
        if (sim.state === 'suspicious') growls++;
        if (sim.state === 'calm') calmAt = t;
        if (sim.state === 'chasing') chasedAt = t;
        last = sim.state;
      }
      if (calmAt >= 0 && growls === 1) eye.push(sim.alert);
    }
    expect(growls).toBeGreaterThan(0);
    if (style === 'impatient') expect(chasedAt).toBeGreaterThan(0);
    else expect(chasedAt).toBe(-1);
    // the eye drains over the settle instead of dropping to nothing at the calm
    expect(eye[6]).toBeGreaterThan(0.25);
  });

  it('the calm is a reading window, not a free pass: walking on lit and upright ends it', () => {
    const o = opts({ x: 1488, z: -572, radius: 34, intensity: 0.25, hounds: 3, from: { x: 1500, z: -566 }, beats: BEATS, calm: 12 });
    const me = player({ x: 1500, z: -542, lanternLit: true, visibility: 1, noise: 0.4, speed: 3.2 });
    const sim = new PackSim(meadow, null, o, me, null, makeMode);
    // straight at the hedge corner (1478, -584) at walking pace: about 47 m, inside the 12 s window
    const goal = { x: 1478, z: -584 };
    const len = Math.hypot(goal.x - me.x, goal.z - me.z);
    const ux = (goal.x - me.x) / len;
    const uz = (goal.z - me.z) / len;
    let noticedAt = Infinity;
    for (let i = 0; i < 12 / DT; i++) {
      if (Math.hypot(goal.x - me.x, goal.z - me.z) > 7) {
        me.x += ux * 3.2 * DT;
        me.z += uz * 3.2 * DT;
      }
      sim.update(DT, me);
      if (sim.state !== 'calm') { noticedAt = i * DT; break; }
    }
    expect(noticedAt).toBeLessThan(12);
    // the player who did as told (lantern out, crouched) keeps the window while creeping on
    const dark = player({ x: 1500, z: -542, lanternLit: false, stance: 'crouch', visibility: 0.55, noise: 0.18, speed: 1.6 });
    const sim2 = new PackSim(meadow, null, o, dark, null, makeMode);
    for (let i = 0; i < 11 / DT; i++) {
      dark.x += ux * 1.6 * DT;
      dark.z += uz * 1.6 * DT;
      sim2.update(DT, dark);
      expect(sim2.state).toBe('calm');
    }
    expect(sim2.calmT).toBeGreaterThan(0);
  });

  it('the authored calm covers reading the instruction and Laub’s line plus three seconds', async () => {
    const { readFileSync } = await import('node:fs');
    const { holdSeconds } = await import('../src/systems/story/dialogue/presenter');
    const story = JSON.parse(readFileSync(new URL('../content/story/02-kapitel-2.story.json', import.meta.url), 'utf8'));
    const pack = JSON.parse(readFileSync(new URL('../content/packs/kapitel-2.pack.json', import.meta.url), 'utf8'));
    const beat = story.beats.find((b: { id: string }) => b.id === 'k2_2');
    const rule = beat.on.find((r: { id: string }) => r.id === 'k2_2-augen');
    const threat = rule.do.find((a: { do: string }) => a.do === 'threat');
    const say = rule.do.find((a: { do: string }) => a.do === 'say');
    const leise = beat.on.find((r: { id: string }) => r.id === 'k2_2-leise').do[0];
    const line = pack.dialogue.find((d: { id: string }) => d.id === say.line).text_de as string;
    const instruction = (leise.text as string).replace('{lantern}', 'L').replace('{crouch}', 'C');
    const laubEnds = (say.delay ?? 0) + line.length / 42 + holdSeconds(line);
    const calmEnds = (threat.delay ?? 0) + threat.calm;
    expect(calmEnds).toBeGreaterThanOrEqual(holdSeconds(instruction) + 3);
    expect(calmEnds).toBeGreaterThanOrEqual(laubEnds + 3);
  });
  it('the K1 Karlslust patrol holds its noses until Laub’s „Gehen Sie leise“ was read, plus three seconds', async () => {
    const { readFileSync } = await import('node:fs');
    const { holdSeconds } = await import('../src/systems/story/dialogue/presenter');
    const story = JSON.parse(readFileSync(new URL('../content/story/01-kapitel-1.story.json', import.meta.url), 'utf8'));
    const rule = story.beats.flatMap((b: { on?: { id: string }[] }) => b.on ?? []).find((r: { id: string }) => r.id === 'k1_11.damals');
    const say = rule.do.find((a: { do: string }) => a.do === 'say');
    const threat = rule.do.find((a: { do: string }) => a.do === 'threat');
    const laubEnds = say.delay + say.text.length / 42 + holdSeconds(say.text);
    expect(threat.delay + threat.calm).toBeGreaterThanOrEqual(laubEnds + 3);
  });
});

describe('paced Parforce route horns', () => {
  // Playtest of PR #210: picking up and losing the prints in the snow still blew found / lost
  // 0.2 s apart. On a paced route only ParforceMode announces, after a state has held.
  it.each([
    [[{ x: 0, z: -60 }], false],
    [undefined, true],
  ] as const)('trail pickup and loss with via %j sound the horn: %s', (via, sounds) => {
    const tracks = new TrackField({ life: 30 });
    const sim = new PackSim(walledWorld(), null, opts({ mode: 'parforce', headStart: 1, from: { x: -30, z: 0 }, via: via ? [...via] : undefined }), { x: -12, z: 30 }, tracks, makeMode);
    sim.update(DT, player({ x: -12, z: 30 }));
    const trail = sim as unknown as { beginTrail(seg: number, seq: number, x: number, z: number): void; endTrail(broken: boolean): void };
    trail.beginTrail(0, 1, -20, 10);
    trail.endTrail(true);
    const horns = sim.update(DT, player({ x: -12, z: 30 })).filter((e) => e.type === 'horn');
    expect(horns.length > 0).toBe(sounds);
  });
});
