import { headingOf } from '../src/systems/combat/rules';
import type { CombatSim, SimInput } from '../src/systems/combat/sim';

type Spot = { x: number; z: number };

export interface FieldEncounter extends Spot {
  time: SimInput['time'];
  /** Approach from the preceding objective or a representative side of the published spawn. */
  from?: Spot;
  /** Position when a scripted ambush is triggered. */
  at?: Spot;
}

/** Feed walking positions through the same materialisation, leash and notice checks as the game. */
export function walkCombat(sim: CombatSim, era: string, time: SimInput['time'], path: Spot[]) {
  const dt = 1 / 30;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (3.2 * dt)));
    const yaw = headingOf(dx, dz);
    for (let j = 0; j <= steps; j++) {
      const x = a.x + dx * j / steps;
      const z = a.z + dz * j / steps;
      const events = sim.step(dt, { x, y: 0, z, yaw, moveX: 0, moveZ: 0, attackDown: false, attackPressed: false, bannPressed: false, dodgePressed: false, running: false, blocked: false, safe: null, era, time });
      const first = events.find((e) => e.type === 'aggro' && e.on);
      if (first?.type === 'aggro') return { x, z, yaw, contact: first.e.elite ? `${first.e.kind}*` : first.e.kind, group: first.e.group };
    }
  }
  return null;
}

export function approachEncounter(sim: CombatSim, era: string, field: FieldEncounter, turn = 0) {
  const { x, z, time, from, at } = field;
  if (at) return walkCombat(sim, era, time, [at, field]);
  const angle = headingOf(x - (from?.x ?? x), z - (from?.z ?? z + 1)) + turn;
  const dist = from ? Math.min(40, Math.hypot(x - from.x, z - from.z)) : 40;
  return walkCombat(sim, era, time, [{ x: x + dist * Math.sin(angle), z: z + dist * Math.cos(angle) }, field]);
}
