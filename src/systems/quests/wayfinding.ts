/**
 * Wayfinding (playtest 2026-11-19: "got stuck at the lake"): where an objective is, what to do
 * there, and when to help. Pure logic, no DOM, no three — tests/wayfinding.test.ts.
 *
 *  - `objectiveTarget` resolves a place for EVERY objective that has one in the world, not only
 *    the ones with `where`: collect → the nearest pickup still lying there, examine / echo → the
 *    clue's place (content packs), talk → where the npc stands, escort → its destination. Before,
 *    examine objectives (the Mauerrest at the dam, the Ehrenhof, the Rondell …) had no marker at
 *    all and the compass pointed at a side quest instead.
 *  - `hintFor` says concretely what to do: the key, the view, the place (distance + direction).
 *  - `StallWatch` fires when the player makes no progress for a while (no objective count change
 *    and not getting closer to the marker).
 */
import type { QuestDef, QuestObjective, QuestPlace } from '../../rpg/types';
import { killMatches, spawnGroup } from './logic';

export interface EncounterTarget {
  id?: string;
  x: number;
  y: number;
  z: number;
  group: string;
  kind: string;
  boss: boolean;
  aggro: boolean;
  quest?: string;
  objective?: string;
  escort?: boolean;
}

export interface WayPoint {
  x: number;
  z: number;
  /** Zone radius (m): inside it the marker fades. */
  r: number;
  era?: string;
  /** A room id identifies an indoor goal. Null identifies an outdoor goal. */
  room?: string | null;
  /** What kind of thing is there (marker icon, hint wording). */
  kind: 'zone' | 'pickup' | 'clue' | 'npc' | 'dest';
  /**
   * A reach objective that introduces an era shift. Show its approach in the present as well.
   */
  anyEra?: boolean;
  /** An engaged enemy is an aim point, even if it is off the walking route. */
  engaged?: boolean;
  liveEnemy?: boolean;
  /** The Steinfresser whose health bar can take over from the world waymark. */
  combatEnemy?: string;
  /** World height of a routed point, including the stair landing or storey it uses. */
  mark?: { x: number; y: number; z: number };
}

export interface WayDeps {
  era: string;
  player: { x: number; z: number };
  /** A clue's place (content packs): eras it exists in. */
  clue(id: string): { x: number; z: number; r: number; eras: string[]; scan?: number; anchor?: string } | null;
  /** Where an npc stands now (npc system's placed map). */
  escortNear?(id: string): boolean;
  npc(id: string): { x: number; z: number; era: string; room?: string } | null;
  /** Pickups of a collect objective still lying in the world. */
  pickups(quest: string, objective: string): { x: number; z: number; era?: string; room?: string }[];
  enemies?: readonly EncounterTarget[];
}

const inEra = (p: { era?: string } | undefined, era: string, fallback?: string) => !p || !(p.era ?? fallback) || (p.era ?? fallback) === era;

/** The nearest of several places (in this era first). */
function nearest<T extends { x: number; z: number; era?: string }>(list: T[], d: WayDeps): T | null {
  let best: T | null = null;
  let bd = Infinity;
  for (const p of list) {
    if (p.era && p.era !== d.era) continue;
    const dd = Math.hypot(p.x - d.player.x, p.z - d.player.z);
    if (dd < bd) {
      bd = dd;
      best = p;
    }
  }
  return best ?? list[0] ?? null;
}

const zone = (p: QuestPlace, kind: WayPoint['kind'] = 'zone', r = 6): WayPoint => ({ x: p.x, z: p.z, r: p.r ?? r, era: p.era, room: p.room ?? null, kind });

function killTarget(q: Pick<QuestDef, 'id' | 'era'>, o: QuestObjective, d: WayDeps): WayPoint | null {
  const groups = o.spawn?.map((spawn, index) => spawnGroup(q, o, spawn, index)) ?? [];
  if (o.group) groups.push(o.group);
  let living: EncounterTarget | null = null;
  let best = Infinity;
  for (const enemy of d.enemies ?? []) {
    if (enemy.escort || enemy.group.endsWith('+escort')) continue;
    const matches = groups.includes(enemy.group) || (enemy.quest === q.id && enemy.objective === o.id) ||
      (groups.length === 0 && killMatches(q, o, { ...enemy, era: d.era }));
    if (!matches || (living?.boss && !enemy.boss)) continue;
    const distance = Math.hypot(enemy.x - d.player.x, enemy.z - d.player.z);
    if (distance >= best && (!enemy.boss || living?.boss)) continue;
    living = enemy;
    best = distance;
  }
  return living ? {
    x: living.x, z: living.z, r: 2, era: d.era,
    kind: 'dest', room: o.where?.room ?? null, mark: { x: living.x, y: living.y, z: living.z }, liveEnemy: true, engaged: living.aggro,
    ...(living.kind === 'steinfresser' && living.id ? { combatEnemy: living.id } : {}),
  } : null;
}

/**
 * The place of an objective, or null (no marker: `noMarker`, an event like "Q halten", a manual
 * step). The era is the place's own (the caller hides markers of another era).
 */
export function objectiveTarget(q: Pick<QuestDef, 'id' | 'era'>, o: QuestObjective, d: WayDeps): WayPoint | null {
  if (o.noMarker) return null;
  switch (o.type) {
    case 'kill': {
      const live = inEra(o.where, d.era, q.era) ? killTarget(q, o, d) : null;
      if (live) return live;
      if (o.where) return zone(o.where);
      const fallback = nearest(o.place ?? [], d);
      return fallback ? zone(fallback) : null;
    }
    case 'escort': {
      const n = o.npc && d.escortNear?.(o.npc) === false ? d.npc(o.npc) : null;
      if (n) return { ...n, room: n.room ?? null, r: 2.5, kind: 'npc' };
      return o.to ? zone(o.to, 'dest') : o.where ? zone(o.where) : null;
    }
    case 'collect': {
      const left = d.pickups(q.id, o.id);
      const p = nearest(left, d);
      if (p) return { x: p.x, z: p.z, r: 1.6, era: p.era ?? o.place?.[0]?.era, room: p.room ?? o.place?.[0]?.room ?? null, kind: 'pickup' };
      if (o.where) return zone(o.where);
      return null;
    }
    case 'talk': {
      const n = o.npc ? d.npc(o.npc) : null;
      if (n) return { x: n.x, z: n.z, r: 2.5, era: n.era, room: n.room ?? null, kind: 'npc' };
      return o.where ? zone(o.where) : null;
    }
    case 'examine':
    case 'echo': {
      const c = o.clue ? d.clue(o.clue) : null;
      const room = c?.anchor && /(?:^|\/)B\d+[a-z]?\.\d+\./.test(c.anchor) ? c.anchor : null;
      if (o.where) {
        const target = zone(o.where, 'clue');
        return c ? { ...target, room: o.where.room ?? room, r: Math.min(target.r, c.r) } : target;
      }
      if (!c) return null;
      // a portable clue (the tablet, the Bussole's page: `anchor: "portable"`) has no place in the
      // world, its `where` is only a nominal spot (in the spring's wall, set by the story). Pointing there sent the player
      // 840 m west in the prologue (playtest round 10, F-25).
      if (c.anchor === 'portable') return null;
      const era = c.eras.includes(d.era) ? d.era : (c.eras[0] ?? q.era);
      // the exact spot: story triggers for clues are 6–9 m, the clue radius (15 m) would hide the mark too soon
      return { x: c.x, z: c.z, r: Math.min(4, c.r), era, room, kind: 'clue' };
    }
    case 'room':
      return o.where ? { ...zone(o.where), room: o.room ?? o.where.room ?? null } : null;
    case 'event':
      if (o.event === 'court:admitted' && o.where) return { ...zone(o.where), room: null };
      return o.where ? zone(o.where) : o.place?.length ? zone(nearest(o.place, d)!) : null;
    case 'reach':
      return o.where && !o.where.room && /\bQ\b/.test(o.text_de)
        ? { ...zone(o.where), anyEra: true }
        : o.where ? zone(o.where) : null;
    default:
      if (o.where) return zone(o.where);
      if (o.place?.length) {
        const p = nearest(o.place, d)!;
        return zone(p);
      }
      return null;
  }
}

/** The guide’s moving marker, photo approach and Quelle interaction stay visible up close. */
export function storyMarkerRadius(chapter: string | null | undefined, beat: string | null | undefined, movingGroup: boolean): number {
  return movingGroup || (chapter === 'tour' && (beat === 't10' || beat === 't16' || beat === 't17')) ? 3 : 6;
}

/** Is this target shown in the current era (including room objectives reachable through a door)? */
export function targetVisible(t: WayPoint | null, era: string, questEra?: string): t is WayPoint {
  return !!t && ((t.anyEra && era === 'today') || inEra(t, era, questEra));
}

const DIRS = ['Norden', 'Nordosten', 'Osten', 'Südosten', 'Süden', 'Südwesten', 'Westen', 'Nordwesten'];

/** "Nordosten" for a grid bearing (deg, 0 = north / −z). */
export function directionWord(bearing: number): string {
  return DIRS[Math.round((((bearing % 360) + 360) % 360) / 45) % 8]!;
}

/** Grid bearing from a to b (deg, 0 = north / −z, 90 = east). */
export function bearingTo(ax: number, az: number, bx: number, bz: number): number {
  return ((Math.atan2(bx - ax, -(bz - az)) * 180) / Math.PI + 360) % 360;
}

/** "120 m" / "1,2 km". */
export function distanceText(m: number): string {
  if (m < 1000) return `${Math.max(1, Math.round(m / (m < 50 ? 1 : 5)) * (m < 50 ? 1 : 5))} m`;
  return `${(m / 1000).toFixed(1).replace('.', ',')} km`;
}

const SCAN_NAME: Record<number, string> = { 1: 'Relief-Blick', 2: 'Lokales Relief', 3: 'VAT' };

export interface HintContext {
  target: WayPoint | null;
  /** The target lies in another era than the one the player is in. */
  otherEra?: string | null;
  currentEra?: string;
  player: { x: number; z: number };
  /** Use the names of the on-screen controls. */
  touch?: boolean;
  shiftLabel?: string;
  /** Scan mode the clue needs (examine). */
  scan?: number;
  /** Name of the npc (talk). */
  npcName?: string;
  /** Name of the item (collect). */
  itemName?: string;
  /** The enemy kind can only be hit after a Bannlicht (the Irrlicht: `needsBann`). */
  needsBann?: boolean;
}

const ERA_NAME: Record<string, string> = { today: 'ins Heute', '1789': 'in den Sommer 1789', '1793-02': 'in den Februar 1793', '1793-07': 'in den Juli 1793', '1796': 'ins Jahr 1796' };

/** The player stands at the marker (inside its ring, at least 8 m). */
export function atMarker(t: WayPoint | null, player: { x: number; z: number }): boolean {
  return !!t && Math.hypot(t.x - player.x, t.z - player.z) < Math.max(8, t.r);
}

/** "120 m Richtung Nordosten" (or "direkt hier" when you stand at it). */
export function whereText(t: WayPoint | null, player: { x: number; z: number }): string {
  if (!t) return '';
  if (atMarker(t, player)) return 'direkt hier';
  return `${distanceText(Math.hypot(t.x - player.x, t.z - player.z))} Richtung ${directionWord(bearingTo(player.x, player.z, t.x, t.z))}`;
}

/**
 * The hint for a goal the story sets without a quest objective (its line names the keys). Round 14
 * (R14-9): „Die Markierung zeigt hin: hier, wo die Markierung ist.“ read like a machine; the
 * distance now comes as a plain sentence, and nothing is added at the marker (the stall clock does
 * not run there: `storyStallHeld`).
 */
export function storyHint(label: string, t: WayPoint | null, player: { x: number; z: number }): string {
  const instruction = /[.!?…]$/.test(label) ? label : `${label}.`;
  if (!t || atMarker(t, player)) return instruction;
  const d = Math.hypot(t.x - player.x, t.z - player.z);
  return `${instruction} Die Markierung ist ${distanceText(d)} entfernt, Richtung ${directionWord(bearingTo(player.x, player.z, t.x, t.z))}.`;
}

/**
 * A story goal's stall clock stands while the player is at its marker: following the guide keeps
 * the player beside a marker that walks on, which is not being stuck (R14-9: the tip came at t14).
 */
export function storyStallHeld(t: WayPoint | null, player: { x: number; z: number }): boolean {
  return atMarker(t, player);
}

/**
 * What to do, concretely (a hint after a stall, and the tracker's "Tipp" line). An objective's own
 * `hint_de` wins; otherwise one is built from its type, the place and the keys.
 */
export function hintFor(o: QuestObjective & { hint_de?: string }, h: HintContext): string {
  const interact = h.touch ? 'Aktion antippen' : 'E drücken';
  const shift = h.touch ? 'Epoche' : (h.shiftLabel ?? 'Q');
  const tapShift = `${shift} ${h.touch ? 'antippen' : 'drücken'}`;
  const returnHome = `${shift} halten, um zur Quelle im Heute zurückzukehren.`;
  if (o.hint_de) return h.touch
    ? o.hint_de.replace(/\bdort E([.?!])/g, `dort ${interact}$1`).replace(/\(E\)/g, '(Aktion)')
    : o.hint_de;
  const where = whereText(h.target, h.player);
  const go = where ? ` (${where})` : '';
  if (h.otherEra === 'today') return `Das Ziel liegt im Heute. ${returnHome}`;
  if (h.otherEra) {
    const next = `dort ${tapShift}, um ${ERA_NAME[h.otherEra] ?? h.otherEra} zu wechseln.`;
    const anchor = h.target?.anyEra ? `Zur Markierung gehen${go}, ${next}` : `Zum Ankerpunkt gehen, ${next}`;
    return h.currentEra && h.currentEra !== 'today' ? `Zuerst ${returnHome} ${anchor}` : anchor;
  }
  switch (o.type) {
    case 'kill': {
      if (h.touch) return h.needsBann
        ? `Erst Bannlicht antippen, dann mit Hieb zuschlagen${go}.`
        : `Zur Markierung gehen${go} und Hieb antippen. Halten löst einen Wuchthieb aus.`;
      if (h.needsBann) return `Erst mit dem Bannlicht blenden (Rechtsklick oder G), dann mit dem Stab zuschlagen (Klick oder K)${go}.`;
      return `Zur Markierung gehen${go} und mit dem Stab zuschlagen: Klick oder K, gehalten ein Wuchthieb.`;
    }
    case 'collect':
      return `Der Lichtschein zeigt ${h.itemName ? `„${h.itemName}“` : 'den Gegenstand'}${go}: hingehen, dann ${h.touch ? interact : 'E'}.`;
    case 'talk':
      return `${h.npcName ?? 'Die Person'} wartet${go}: hingehen und ${interact}.`;
    case 'examine':
    case 'echo': {
      const action = o.type === 'echo'
        ? `${h.touch ? 'Aktion' : 'E'} zum Lauschen gedrückt halten`
        : interact;
      if (h.touch) return h.scan
        ? `Unter „Erkunden“ → „Relief“ den Modus „${h.scan === 1 ? 'Schummerung' : SCAN_NAME[h.scan] ?? 'Relief'}“ wählen. Zur Markierung gehen${go} und ${action}.`
        : `Zur Markierung gehen${go} und ${action}.`;
      if (h.scan) return `Taste ${h.scan} (${SCAN_NAME[h.scan] ?? 'Relief'}) drücken, zur Markierung gehen${go} und ${action}.`;
      return `Zur Markierung gehen${go} und ${action}.`;
    }
    case 'event':
      if (o.event === 'era:change') return o.match?.to === 'today' || (h.currentEra && h.currentEra !== 'today') ? returnHome : `Am Ankerpunkt ${tapShift}.`;
      return where ? `Zur Markierung gehen${go}.` : 'Folge der Aufgabenanzeige.';
    case 'calm':
      if (o.animal === 'jaguar' || o.animal === 'k3.jaguar') return `Laterne anlassen, den Jaguar anvisieren und das Bannlicht dreimal auslösen${go}. Nicht zuschlagen.`;
      return `${h.touch ? 'Ausweichen antippen' : 'Ausweichen (Leertaste)'}, bis es müde wird, nicht zuschlagen${go}.`;
    case 'escort':
      return `Vorausgehen, die Person folgt dir${go}.`;
    case 'room':
      return `Den Raum im Schloss finden${go}.`;
    case 'photo':
      return `${h.touch ? '„Fotomodus“ öffnen' : 'N: Fotomodus'}. Geh nah heran, halte das Motiv ruhig in der Bildmitte und löse aus${go}.`;
    default:
      return where ? `Der Lichtstrahl zeigt das Ziel: ${where}.` : 'Folge der Aufgabenanzeige.';
  }
}

/**
 * No progress for `limit` seconds → a hint. Progress is an objective count change (the caller
 * changes `key`), or walking a good stretch closer to the marker. After a hint the clock starts
 * again (the next one comes a little later).
 */
export class StallWatch {
  private key = '';
  private t = 0;
  private best = Infinity;
  private shown = 0;

  constructor(readonly limit = 60) {}

  /** Seconds since the last progress (tests). */
  get idle(): number {
    return this.t;
  }

  /** How many hints fired for the current key. */
  get hints(): number {
    return this.shown;
  }

  reset(key = this.key): void {
    this.key = key;
    this.t = 0;
    this.best = Infinity;
    this.shown = 0;
  }

  /** `dt` = 0 while a fight, a conversation or a modal holds the game. True: show a hint now. */
  tick(dt: number, key: string, dist: number | null): boolean {
    if (key !== this.key) this.reset(key);
    if (!key) return false;
    if (dist !== null) {
      if (dist < this.best - 12) {
        // getting closer counts as progress (but the first reading only sets the mark)
        if (this.best !== Infinity) this.t = 0;
        this.best = dist;
      }
    }
    this.t += dt;
    const due = this.limit * (this.shown === 0 ? 1 : 1.5);
    if (this.t >= due) {
      this.t = 0;
      this.shown++;
      return true;
    }
    return false;
  }
}
