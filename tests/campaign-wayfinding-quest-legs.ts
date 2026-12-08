import { expect, it } from 'vitest';
import type { Era } from '../src/core/era';
import type { QuestDef } from '../src/rpg/types';
import interiors from '../src/systems/interiors';
import { turninOf } from '../src/systems/quests/logic';
import { objectiveTarget, type WayDeps, type WayPoint } from '../src/systems/quests/wayfinding';
import { checkInteriorStarts, clues, follow, grounds, objectiveArrival, placements, spring, talkRange, type Arrival, type Spot } from './campaign-wayfinding-fixture';

/** Same route walk for each chapter, run in isolated Vitest files to use more than one core. */
export function checkQuestLegs(file: { quests: unknown[] }, story: { chapter: string }, timeout = 180_000): void {
  it(`checks each ${story.chapter} quest marker leg from the preceding objective or giver`, () => {
    const authored = placements(story);
    let precedingMain: Spot = spring;
    const byEra = new Map<Era, { quest: QuestDef; target: WayPoint; start: Spot; objective: string; arrival?: Arrival }[]>();
    for (const q of file.quests as QuestDef[]) {
      let prev: Spot = q.kind === 'main' ? precedingMain : spring;
      if (q.id === 'q.k1.kleider') prev = spring;
      const era = q.era as Era;
      const point = (id: string) => {
        const placed = authored.filter((n) => n.npc === id && n.era === era && n.x !== undefined && n.z !== undefined);
        // Hanne moves from the Küchenhof to the garden gate after the Festsaal.
        return id === 'hanne' && (q.id === 'q.k3.festsaal' || q.id === 'q.k3.jaguar') ? placed.at(-1) : placed[0];
      };
      const add = (target: WayPoint, objective: string, targetEra: Era, arrival?: Arrival) => {
        const legs = byEra.get(targetEra) ?? [];
        legs.push({ quest: q, target, start: prev, objective, arrival });
        byEra.set(targetEra, legs);
        prev = target;
      };
      const giver = 'npc' in q.giver ? point(q.giver.npc) : undefined;
      if (giver?.x !== undefined && giver.z !== undefined) {
        const target: WayPoint = { x: giver.x, z: giver.z, room: giver.room ?? null, r: 2.5, kind: 'npc' };
        if (q.kind === 'main') add(target, 'quest giver', era, talkRange(target));
        else prev = target;
      }
      for (const o of q.objectives) {
        const deps = (player: Spot, pickup?: Spot): WayDeps => ({
          era, player,
          clue: (id) => {
            const c = clues.get(id);
            if (!c) return null;
            return { ...c.where, r: c.where.radius, eras: Array.isArray(c.where.era) ? c.where.era : [c.where.era] };
          },
          npc: (id) => {
            const n = point(id);
            return n?.x !== undefined && n?.z !== undefined ? { x: n.x, z: n.z, room: n.room, era } : null;
          },
          pickups: () => pickup ? [{ ...pickup, room: pickup.room ?? undefined }] : o.drop ? [{ ...player, room: player.room ?? undefined }] : [],
        });
        const targets = o.type === 'collect' && o.place?.length ? o.place.map((p) => objectiveTarget(q, o, deps(prev, p))) : [objectiveTarget(q, o, deps(prev))];
        for (const target of targets) {
          if (!target) continue;
          const shiftApproach = q.id === 'q.k1.karlslust' && o.id === 'terrasse' ||
            q.id === 'q.k2.spur' && o.id === 'zaun' || q.id === 'q.k3.nachmittag' && o.id === 'ehrenhof';
          const targetEra = shiftApproach ? 'today' : (target.era ?? era) as Era;
          add(target, o.id, targetEra, objectiveArrival(q, o, target));
        }
      }
      const turnin = turninOf(q);
      if (typeof turnin === 'object' && 'npc' in turnin) {
        const npc = point(turnin.npc);
        if (npc?.x !== undefined && npc.z !== undefined) {
          const target: WayPoint = { x: npc.x, z: npc.z, r: 2.5, room: npc.room ?? null, kind: 'npc' };
          add(target, 'turn-in', era, talkRange(target));
        }
      }
      if (q.kind === 'main') precedingMain = prev;
    }
    const stranded: string[] = [];
    const arrivals = new Map<Spot, Spot>();
    for (const [era, legs] of byEra) {
      const w = grounds(era, era === '1789');
      const verified = new Set<string>();
      for (const { quest, target, start, objective, arrival } of legs) {
        const { end, reached, valid, trace, buildings } = follow(w, arrivals.get(start) ?? start, target, arrival);
        if (reached) arrivals.set(target, end);
        const label = `${quest.id}.${objective} (${era})`;
        if (!reached || !valid) stranded.push(`${label}: ${trace}`);
        const key = `${target.x}/${target.z}/${target.room}/${target.r}`;
        if (!verified.has(key)) {
          verified.add(key);
          stranded.push(...checkInteriorStarts(w, target, buildings, arrival).map((failure) => `${label}, ${failure}`));
        }
      }
      interiors.dispose();
    }
    expect(stranded).toEqual([]);
  }, timeout);
}
