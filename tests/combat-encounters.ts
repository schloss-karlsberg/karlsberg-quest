/**
 * Every fight content places (playtest round 5, docs/ACTION-RPG.md §5.5): quest spawns from
 * content/quests and story `enemy` spawns from content/story, with the pack overrides they carry,
 * the tier quests give them (CHAPTER_TIER) and the build a player has when they meet it. Not a
 * test file itself: `combat-balance.test.ts` fights each one with the bots.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { EnemyGroupState, QuestFile } from '../src/rpg/types';
import { BAUMAGAZIN_WAVE } from '../src/systems/combat/packs';
import { CAMPAIGN_BOSS_BALMS } from '../src/systems/combat/rules';
import { CHAPTER_TIER, spawnGroup } from '../src/systems/quests/logic';
import { cacheGuardSpawn, generatePois } from '../src/systems/travel/pois';
import type { Build, Encounter } from './combat-bots';
import { CHAPTERS } from './combat-bots';

export interface ContentEncounter {
  /** quest id + objective, or story file:beat + group. */
  id: string;
  chapter: string;
  build: Build;
  enc: Encounter;
  boss: boolean;
  /** The chapter's first regular fight (the masher must come through it). */
  first: boolean;
}

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const BOSSES = new Set(['schuldbuch', 'pikeur', 'strohmann', 'steinbrecher']);
const PICK = ['escorts', 'wave', 'aggro', 'veiled', 'leash', 'boss'] as const;

const APPROACH: Record<string, { x: number; z: number }> = {
  'q.k1.kleider.zettel': { x: 1004.85, z: -870.3 }, // Liese
  'q.k1.registratur.briefe': { x: 1218, z: -1159 }, // from the Nordflügel passage
  'q.k1.lohn.buch': { x: 1262, z: -1218.5 }, // the Quader
  'q.k1.zwinger.streuner': { x: 1165, z: -1571 }, // the Zwinger arrival
  'q.k1.karlslust.lichter': { x: 1830, z: 160 }, // from the terraces
  'k2.spur': { x: 1354, z: -815 }, // leave the marker's leg toward the Orangerie
  'k1.enge': { x: 1815, z: 290 }, // descending the cascade
  'k1.enge.2': { x: 1810, z: 274 }, // the stand
  'k2.pikeur': { x: 830, z: -880 }, // the dam approach
};

function field(group: string, x: number, z: number, era: string, time?: string): NonNullable<Encounter['field']> {
  const when = time === 'night' || era === '1793-02' || group.startsWith('k1.enge') || group === 'q.k1.karlslust.lichter' ? 'night'
    : time === 'dusk' || group === 'q.k1.lohn.buch' ? 'dusk' : 'day';
  return { x, z, time: when, from: APPROACH[group], ...(group === BAUMAGAZIN_WAVE ? { wait: 8 } : {}) };
}

/** The build a player has in each chapter. */
export function buildOf(chapter: string): Build {
  return chapter === 'tour' ? TOUR_BUILD : CHAPTERS[chapter]!.build;
}

/** The visitor at the tour's guided first fight in 1789: level 1 with Marlene's staff, no talents. */
export const TOUR_BUILD: Build = { level: 1, weapon: 'item.stab.esche', talents: {} };

const chapterOfFile = (f: string): string => {
  const n = Number(f.slice(0, 2));
  return n === 0 ? 'tour' : `k${n}`;
};

function extra(s: object, quest?: string, objective?: string): Partial<EnemyGroupState> {
  const spec = s as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of PICK) if (spec[k] !== undefined) out[k] = spec[k];
  if (quest) out.quest = quest;
  if (objective) out.objective = objective;
  if (typeof spec.radius === 'number') out.radius = spec.radius;
  return out as Partial<EnemyGroupState>;
}

export function contentEncounters(): ContentEncounter[] {
  const out: ContentEncounter[] = [];
  for (const f of readdirSync(join(ROOT, 'content/quests')).filter((x) => /^0\d-.*\.quests\.json$/.test(x)).sort()) {
    const chapter = chapterOfFile(f);
    const data = JSON.parse(readFileSync(join(ROOT, 'content/quests', f), 'utf8')) as QuestFile;
    for (const q of data.quests)
      for (const o of q.objectives)
        (o.spawn ?? []).forEach((s, i) => {
          const kind = String(s.kind);
          const boss = s.boss === true || BOSSES.has(kind);
          const id = `${q.id}.${o.id}${i ? `.${i}` : ''}`;
          const group = spawnGroup(q, o, s, i);
          const before = q.objectives.find((pre) => o.after?.includes(pre.id) && pre.where)?.where;
          const placement = field(group, s.x, s.z, s.era, s.time);
          if (!placement.from && before && Math.hypot(before.x - s.x, before.z - s.z) > 1) placement.from = before;
          out.push({
            id,
            chapter,
            build: buildOf(chapter),
            boss,
            first: false,
            enc: { group, kind, count: s.count ?? 1, tier: s.tier ?? (boss ? 1 : CHAPTER_TIER[chapter]!), era: s.era, extra: extra(s, q.id, o.id), field: placement },
          });
        });
  }
  const walk = (x: unknown, at: string, chapter: string): void => {
    if (Array.isArray(x)) for (const v of x) walk(v, at, chapter);
    else if (x && typeof x === 'object') {
      const a = x as Record<string, unknown>;
      if (a.do === 'enemy' && a.op === 'spawn' && typeof a.kind === 'string' && !out.some((e) => e.id === `${at}.${String(a.group)}`)) {
        const boss = a.boss === true || BOSSES.has(a.kind);
        const group = String(a.group);
        const era = String(a.era);
        const placement = field(group, Number(a.x), Number(a.z), era, String(a.time));
        // The scripted ambush spawns up to 9 m toward the amphitheatre from the player.
        if (group === 'k1.rund') placement.at = { x: placement.x, z: placement.z + Number(a.near) };
        out.push({ id: `${at}.${group}`, chapter, build: buildOf(chapter), boss, first: false, enc: { group, kind: a.kind, count: Number(a.count ?? 1), tier: Number(a.tier ?? 1), era, extra: extra(a), field: placement } });
      }
      for (const v of Object.values(a)) walk(v, at, chapter);
    }
  };
  for (const f of readdirSync(join(ROOT, 'content/story')).filter((x) => /^0\d-.*\.story\.json$/.test(x)).sort()) {
    const chapter = chapterOfFile(f);
    const data = JSON.parse(readFileSync(join(ROOT, 'content/story', f), 'utf8')) as { beats: { id: string }[] };
    for (const b of data.beats) walk(b, `${chapter}:${b.id}`, chapter);
  }
  // The frost-trail caches use the same spawn requests as the live travel system.
  for (const poi of generatePois().filter((p) => p.kind === 'cache' && p.id.startsWith('poi.k2-allee.'))) {
    const s = cacheGuardSpawn(poi);
    out.push({ id: poi.id, chapter: poi.chapter, build: buildOf(poi.chapter), boss: false, first: false, enc: { group: s.group, kind: s.kind, count: s.count!, tier: s.tier!, era: s.era, extra: extra(s), field: field(s.group, s.x, s.z, s.era) } });
  }
  // The first regular fight on the main path in each chapter.
  for (const id of FIRST) {
    const e = out.find((x) => x.id === id);
    if (e) e.first = true;
  }
  return out;
}

/** The first regular fight of each chapter on the main path. */
export const FIRST = ['q.k1.registratur.briefe', 'q.k2.wachbuch.lichter', 'q.k3.nachmittag.schatten', 'q.k4.karren.fresser'];

/** Gear from mandatory payouts before the fight, with no spent talents or optional equipment. */
export function markerRouteFights() {
  const encounters = new Map(contentEncounters().map((encounter) => [encounter.id, encounter]));
  return ([
    ['q.k1.lohn.buch', 'Schuldbuch', 4, 'esche'],
    ['k2:k2_11.k2.pikeur', 'Pikeur', 6, 'eisen'],
    ['q.k3.strohmann.strohmann', 'Strohmann', 8, 'silber'],
    ['q.k4.steinplatz.brecher', 'Steinbrecher', 10, 'bann'],
    ['q.k3.nachmittag.schatten', 'Küchenhof (Nachmittag)', 7, 'silber'],
    ['q.k3.buch.schatten', 'Küchenhof (Buch)', 8, 'silber'],
    ['q.k3.kabinett.schatten', 'Küchenhof (Kabinett)', 8, 'silber'],
    ['q.k3.festsaal.glut', 'Prunktreppe', 8, 'silber'],
    ['q.k4.karren.fresser', 'Steinfresser (Karren)', 9, 'bann'],
    ['q.k4.baumagazin.fresser', 'Steinfresser (Baumagazin)', 9, 'bann'],
  ] as const).map(([id, name, level, staff]) => {
    const encounter = encounters.get(id);
    if (!encounter) throw new Error(`Missing marker-route encounter ${id}`);
    const balsam = encounter.boss ? CAMPAIGN_BOSS_BALMS[encounter.enc.group!] : 1;
    if (!balsam) throw new Error(`Missing guaranteed supply for ${id}`);
    return { ...encounter, name, build: { level, weapon: `item.stab.${staff}` }, balsam };
  });
}
