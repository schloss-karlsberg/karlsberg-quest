/**
 * Combat balance at the intended build of each chapter (fun pass 2026-11-16, combat variety pass
 * 2026-11-17; docs/ACTION-RPG.md §5.4–§5.5). Bots from `combat-bots.ts` fight a chapter's standard
 * encounter — the pack as content places it, with the elite, the escorts, the second wave and the
 * era's hazards — through the real simulation:
 *
 *  - the **tank** faces the nearest enemy and swings, never moves, never dodges: it must lose at
 *    least 40 % of its Lebenskraft (or go down);
 *  - the **masher** runs at the nearest enemy, hammers the attack, flares the Bannlicht whenever it
 *    can, never dodges, never uses an ability: it must not clear the fight in under 15 s and must
 *    lose at least 40 % (or go down) — a regular fight is not five seconds of clicking;
 *  - the **skilled** bot rolls out of telegraphs and hazards, takes the Rufer and the Nebelweberin
 *    first, breaks guards and mirrors with the Wuchthieb, tears veils with the Bannlicht and uses
 *    the Ausfall, the Erdstoß and the Wirbel: it must win comfortably (more than a third of its
 *    Lebenskraft left) in a fight that still takes a while.
 */
import { describe, expect, it } from 'vitest';
import k2Quests from '../content/quests/02-kapitel-2.quests.json';
import k2Story from '../content/story/02-kapitel-2.story.json';
import type { QuestDef } from '../src/rpg/types';
import { AI, segmentDistance } from '../src/systems/combat/rules';
import type { StoryFile } from '../src/systems/story/types';
import { CHAPTERS, fight } from './combat-bots';
import { FIRST, contentEncounters, markerRouteFights } from './combat-encounters';
import { COMPETENT, NOVICE, humanAttempts, humanFight } from './combat-human';

describe('combat balance per chapter: mashing hurts, skill wins', () => {
  for (const [ch, { build, enc }] of Object.entries(CHAPTERS)) {
    const need = 0.4;
    it(`${ch}: ${enc.count} × ${enc.kind} (tier ${enc.tier}) at level ${build.level} — the tank loses ≥ ${need * 100} %`, () => {
      const r = fight(build, enc, 'tank');
      expect(r.dead || r.lost >= r.max * need, JSON.stringify(r)).toBe(true);
    });
    it(`${ch}: the masher takes ≥ 15 s and loses ≥ ${need * 100} %`, () => {
      const r = fight(build, enc, 'masher');
      expect(r.dead || r.lost >= r.max * need, JSON.stringify(r)).toBe(true);
      expect(r.seconds, JSON.stringify(r)).toBeGreaterThanOrEqual(15);
    });
    it(`${ch}: the skilled bot wins comfortably`, () => {
      const r = fight(build, enc, 'skilled');
      expect(r.dead, JSON.stringify(r)).toBe(false);
      expect(r.killed, JSON.stringify(r)).toBe(enc.count);
      expect(r.left, JSON.stringify(r)).toBe(0);
      expect(r.lost, JSON.stringify(r)).toBeLessThan(r.max * 0.66);
      expect(r.dodges, JSON.stringify(r)).toBeGreaterThanOrEqual(2);
      expect(r.seconds, JSON.stringify(r)).toBeGreaterThanOrEqual(18);
      expect(r.seconds, JSON.stringify(r)).toBeLessThanOrEqual(75);
    });
  }

  it('from K1 on the skilled bot uses its abilities, and a fight is a mixed pack with an elite and a second wave', () => {
    for (const ch of ['k1', 'k2', 'k3', 'k4']) {
      const { build, enc } = CHAPTERS[ch]!;
      const r = fight(build, enc, 'skilled');
      const used = Object.values(r.skills).reduce((a, b) => a + (b ?? 0), 0);
      expect(used, `${ch} ${JSON.stringify(r)}`).toBeGreaterThanOrEqual(2);
      expect(r.waves, `${ch} wave ${JSON.stringify(r)}`).toBe(1);
      expect(r.kinds.some((k) => k.endsWith('*')), `${ch} elite ${JSON.stringify(r)}`).toBe(true);
      expect(new Set(r.kinds.map((k) => k.replace('*', ''))).size, `${ch} mixed ${JSON.stringify(r)}`).toBeGreaterThanOrEqual(3);
    }
  });

  it('the new kinds turn up in their chapters: Foliant K1, Rufer K2 and K4, Scherbling K3', () => {
    expect(fight(CHAPTERS.k1!.build, CHAPTERS.k1!.enc, 'tank').kinds).toContain('foliant');
    expect(fight(CHAPTERS.k2!.build, CHAPTERS.k2!.enc, 'tank').kinds).toContain('rufer');
    expect(fight(CHAPTERS.k3!.build, CHAPTERS.k3!.enc, 'tank').kinds).toContain('scherbling');
    expect(fight(CHAPTERS.k4!.build, CHAPTERS.k4!.enc, 'tank').kinds).toContain('rufer');
  });

  it('the masher bounces off the Foliant and throws its Bannlicht into the Scherbling', () => {
    expect(fight(CHAPTERS.k1!.build, CHAPTERS.k1!.enc, 'masher').blocked).toBeGreaterThan(0);
    expect(fight(CHAPTERS.k3!.build, CHAPTERS.k3!.enc, 'masher').reflected).toBeGreaterThan(0);
  });

  it('gentle mode: the masher gets through the K2 pack and the tank does not go down', () => {
    const { build, enc } = CHAPTERS.k2!;
    const m = fight(build, enc, 'masher', { gentle: true });
    expect(m.dead, JSON.stringify(m)).toBe(false);
    expect(m.left, JSON.stringify(m)).toBe(0);
    const t = fight(build, enc, 'tank', { gentle: true });
    expect(t.dead, JSON.stringify(t)).toBe(false);
  });
});

/**
 * Every fight content places (playtest round 5): the chapter's first fight must not kill a
 * button-masher (the K3 basket fight did, at the intended build); the escorts fit the scene (hounds
 * with hounds, no paper in a hound fight); a pair of
 * Irrlichter is not three seconds of clicking any more.
 */
describe('combat balance per content encounter', () => {
  const all = contentEncounters();
  const regular = all.filter((c) => !c.boss);

  it('finds the content encounters (quests and story)', () => {
    expect(all.length).toBeGreaterThan(30);
    expect(all.filter((c) => c.first).length).toBe(FIRST.length);
    expect(all.some((c) => c.id.includes('k1.rund'))).toBe(true);
  });

  for (const c of all.filter((x) => x.first)) {
    it(`${c.id}: a masher comes through the chapter's first fight (≥ 10 % left), the skilled bot in ≤ 50 s`, () => {
      const m = fight(c.build, c.enc, 'masher');
      expect(m.dead, JSON.stringify(m)).toBe(false);
      expect(m.max - m.lost, JSON.stringify(m)).toBeGreaterThanOrEqual(m.max * 0.1);
      const s = fight(c.build, c.enc, 'skilled');
      expect(s.dead, JSON.stringify(s)).toBe(false);
      expect(s.seconds, JSON.stringify(s)).toBeLessThanOrEqual(50);
    });
  }

  it.each([
    ['q.k1.registratur.briefe', 3, 'item.stab.esche', 4, 3, 'foliant'],
    ['q.k1.karlslust.lichter', 5, 'item.stab.eisen', 4, 3, 'irrlicht*'],
    ['q.k2.spur.streuner', 5, 'item.stab.eisen', 2, 2, 'streuner*'],
    ['poi.k2-allee.1', 5, 'item.stab.eisen', 2, 2, 'streuner*'],
    ['q.k2.wachbuch.lichter', 5, 'item.stab.eisen', 3, 2, 'irrlicht*'],
    ['q.k3.nachmittag.schatten', 7, 'item.stab.silber', 2, 2, 'raffschatten*'],
    ['q.k4.karren.fresser', 9, 'item.stab.bann', 2, 2, 'steinfresser*'],
  ])('%s stages the elite and leaves a level-%i masher breathing room', (id, level, weapon, peak, eliteAfter, kind) => {
    const { enc } = all.find((x) => x.id === id)!;
    const r = fight({ level, weapon }, enc, 'masher');
    expect(r.dead, JSON.stringify(r)).toBe(false);
    expect(r.killed, JSON.stringify(r)).toBe(enc.count);
    expect(r.max - r.lost, JSON.stringify(r)).toBeGreaterThanOrEqual(r.max * 0.18);
    expect(r.peak).toBeLessThanOrEqual(peak);
    expect(r.killsBeforeElite).toBe(eliteAfter);
    expect(r.kinds).toContain(kind);
    expect(r.firstContact).toBeDefined();
    expect(r.firstContact).not.toMatch(/\*$/);
  });

  it('keeps the optional Raureif pack outside aggro range of the authored frost trail', () => {
    const quest = (k2Quests.quests as QuestDef[]).find((q) => q.id === 'q.k2.spur')!;
    const objective = quest.objectives.find((o) => o.id === 'streuner')!;
    const spawn = objective.spawn?.[0];
    expect(objective).toMatchObject({ optional: true, text_de: expect.stringMatching(/^Bonus:/) });
    expect(spawn).toBeDefined();
    const cue = (k2Story as StoryFile).on?.find((r) => r.id === 'k2-spur')?.do[0];
    const trail = cue?.do === 'cue' ? String(cue.data?.path).split(' ').map((p) => p.split(',').map(Number)) : [];
    expect(trail.length).toBeGreaterThan(2);
    const d = Math.min(...trail.slice(1).map(([x, z], i) =>
      segmentDistance(trail[i]![0]!, trail[i]![1]!, x!, z!, spawn!.x, spawn!.z).d));
    expect(d).toBeGreaterThan(AI.aggro + (spawn!.radius ?? 0) + 5);
  });

  it('lets the Baumagazin elite arrive after two Steinfresser, not with the opening pack', () => {
    const { enc, build } = markerRouteFights().find(({ id }) => id === 'q.k4.baumagazin.fresser')!;
    const result = fight(build, enc, 'skilled');
    expect(result.killed).toBe(enc.count);
    expect(result.killsBeforeElite).toBe(2);
  });

  it('a level-1 player with the Eschenstab can finish Liese’s three Mahnbriefe with the Foliant present', () => {
    const bleiche = all.find((x) => x.id === 'q.k1.kleider.zettel')!;
    const result = fight({ level: 1, weapon: 'item.stab.esche' }, bleiche.enc, 'skilled');
    expect(result.kinds).toContain('foliant');
    expect(result.dead, JSON.stringify(result)).toBe(false);
    expect(result.killed, JSON.stringify(result)).toBe(3);
  });

  it('every regular fight: the skilled bot wins with a third left, within 75 s', () => {
    const bad: string[] = [];
    for (const c of regular) {
      const r = fight(c.build, c.enc, 'skilled');
      if (!r.firstContact || r.dead || r.left > 0 || r.killed !== c.enc.count || r.lost > r.max * 0.66 || r.seconds > 75) bad.push(`${c.id} ${JSON.stringify(r)}`);
    }
    expect(bad).toEqual([]);
  });

  it('a pair of Irrlichter has company from first contact, with waves if the fight lasts', () => {
    for (const c of regular.filter((x) => x.enc.kind === 'irrlicht' && x.enc.count === 2)) {
      const r = fight(c.build, c.enc, 'tank', { seconds: 20 });
      expect(r.peak, c.id).toBeGreaterThan(2);
      expect(r.waves, c.id).toBe(1);
    }
  });

  it('hounds fight with hounds and the K3 basket thieves are Raffschatten', () => {
    for (const c of regular.filter((x) => x.enc.kind === 'streuner' && (x.chapter === 'k1' || x.chapter === 'k3'))) {
      const r = fight(c.build, c.enc, 'tank', { seconds: 30 });
      expect(r.kinds.map((k) => k.replace('*', '')).filter((k) => k !== 'streuner'), c.id).toEqual([]);
    }
    const k3 = all.find((x) => x.id === 'q.k3.nachmittag.schatten')!;
    expect([...new Set(fight(k3.build, k3.enc, 'tank', { seconds: 40 }).kinds.map((k) => k.replace('*', '')))]).toEqual(['raffschatten']);
  });

  it('a veiled Streuner resists staff blows until a Bannlicht lands', () => {
    const { build, enc } = CHAPTERS.k1!;
    const veiled = { ...enc, count: 1, extra: { veiled: true } };
    // the tank never flares: it cannot undo it
    const t = fight(build, veiled, 'tank', { seconds: 20 });
    expect(t.killed).toBe(0);
    // the masher flares and then wins
    const m = fight(build, veiled, 'masher');
    expect(m.killed).toBe(1);
  });
});

describe('required campaign fights with main-quest gear and unspent talents', () => {
  // Keep all 50 seeds and the full novice retries and practiced fights per encounter.
  it.each(markerRouteFights())('$name lets a novice win within three tries and rewards practiced play', ({ build, enc, boss, balsam }) => {
    const seeds = Array.from({ length: 50 }, (_, i) => i + 1);
    const novice = seeds.map((seed) => humanAttempts(build, enc, seed, { ...NOVICE, balsam }));
    const competent = seeds.map((seed) => humanAttempts(build, enc, seed, { ...COMPETENT, balsam }, 1)[0]!);
    const missed = novice.flatMap((r, i) => r.at(-1)?.won ? [] : [{ seed: i + 1, times: r.map((a) => a.seconds) }]);
    expect(missed).toEqual([]);
    expect(competent.flatMap((r, i) => r.won ? [] : [i + 1])).toEqual([]);
    expect(competent.filter((r) => r.hp >= r.max / 4).length).toBeGreaterThanOrEqual(boss ? 45 : 40);
    if (!boss) return;
    expect(novice.flat().every((a) => a.seconds <= 180)).toBe(true);
    expect(novice.every((attempts) => {
      const last = attempts.at(-1)!;
      return last.weakHits > 0 || (last.settledDeparture && attempts.some((attempt) => attempt.weakHits > 0));
    })).toBe(true);
    expect(competent.every((r) => r.weakHits > 0)).toBe(true);
    expect([...novice, ...competent.map((r) => [r])].every(([first]) => first!.phaseTwoNewAttack)).toBe(true);
    expect(novice.filter((r) => r.some((a) => a.windupSwings > 0)).length).toBeGreaterThanOrEqual(40);
    // The Strohmann's first opening closes visibly at its cap (round 26): a competent player who reads
    // the closed knot steps back instead of swinging into silent zeros. 44 of 50 still take a hit (the
    // train-36 base had 48). Every other boss keeps the 45.
    expect(competent.filter((r) => r.hitsTaken > 0).length).toBeGreaterThanOrEqual(enc.kind === 'strohmann' ? 44 : 45);
  }, 25_000);

  // Lower bounds from the tour and preceding mandatory payouts and kills. Each level is specified
  // before the encounter's XP, without side quests, bonuses, drops or Codex XP.
  const encounters = new Map(contentEncounters().map((encounter) => [encounter.id, encounter]));
  it.each([
    ['q.k1.kleider.zettel', 3, 'item.stab.esche'],
    ['q.k1.registratur.briefe', 3, 'item.stab.esche'],
    ['q.k1.lohn.buch', 4, 'item.stab.esche'],
    ['q.k1.zwinger.streuner', 5, 'item.stab.eisen'],
    ['q.k1.karlslust.lichter', 5, 'item.stab.eisen'],
    ['k1:k1_14b.k1.enge', 5, 'item.stab.eisen'],
    ['k1:k1_14b.k1.enge.2', 5, 'item.stab.eisen'],
    ['q.k2.wachbuch.lichter', 5, 'item.stab.eisen'],
    ['k2:k2_11.k2.pikeur', 6, 'item.stab.eisen'],
    ['q.k3.nachmittag.schatten', 7, 'item.stab.silber'],
    ['q.k3.buch.schatten', 8, 'item.stab.silber'],
    ['q.k3.strohmann.strohmann', 8, 'item.stab.silber'],
    ['q.k3.hunde.streuner', 9, 'item.stab.silber'],
    ['q.k4.karren.fresser', 9, 'item.stab.bann'],
    ['q.k4.baumagazin.fresser', 9, 'item.stab.bann'],
    ['q.k4.steinplatz.brecher', 10, 'item.stab.bann'],
  ])('%s is winnable at level %i with %s', (id, level, weapon) => {
    const encounter = encounters.get(id)!;
    const balsam = encounter.boss ? 2 : 1;
    const seeds = 24;
    const wins = Array.from({ length: seeds }, (_, i) =>
      humanFight({ level, weapon }, encounter.enc, i + 1, { profile: { balsam } }),
    ).filter((result) => result.won).length;
    expect(wins).toBeGreaterThanOrEqual(18);
  });
});


it('bounds Pikeur reinforcements through a complete marker-route fight', () => {
  const relevant = markerRouteFights().filter(({ enc }) => ['pikeur', 'schuldbuch', 'steinbrecher'].includes(enc.kind));
  const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;
  for (const { name, enc, build, balsam } of relevant) {
    const trials = Array.from({ length: 24 }, (_, i) => humanFight(build, enc, i + 1, { profile: { ...COMPETENT, balsam } }));
    const won = trials.filter((trial) => trial.won);
    if (process.env.KQ_R18_REPORT) console.log({
      name, won: won.length, seconds: median(won.map((trial) => trial.seconds)),
      enemyHp: median(won.map((trial) => trial.enemyHp)),
      dps: median(won.map((trial) => trial.damageTaken / trial.seconds)).toFixed(2), balsam,
      peakAdds: Math.max(...trials.map((trial) => trial.peakAdds)),
      phaseAdds: Math.max(...trials.flatMap((trial) => Object.values(trial.addsByPhase))),
      lateAdds: Math.max(...trials.map((trial) => trial.lateAdds)),
    });
    if (enc.kind !== 'pikeur') continue;
    expect(won.length).toBeGreaterThanOrEqual(20);
    expect(median(won.map((trial) => trial.seconds))).toBeLessThan(95);
    for (const trial of trials) {
      expect(trial.peakAdds).toBeLessThanOrEqual(2);
      expect(Object.values(trial.addsByPhase).every((count) => count <= 2)).toBe(true);
      expect(trial.lateAdds).toBe(0);
    }
  }
});
