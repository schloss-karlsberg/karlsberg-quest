/**
 * Fire gameplay (pure, fixed-step): the clock over the schedule, per-room state changes and the
 * player's smoke meter ("Rauch statt Öl", bible 04-kapitel-3 §9). No three.js here.
 */
import { distToOutline, pointInPolygon } from '../geom';
import { type FireUnit, type UnitState, burnIntensity, smokeDensity, unitStateAt } from './schedule';

export interface FireChange {
  index: number;
  unit: FireUnit;
  state: Exclude<UnitState, 'none'>;
}

export interface Exposure {
  /** Index of the unit the player stands in (-1 = outside). */
  inside: number;
  /** State of that unit. */
  state: UnitState;
  /** Building causing exposure, including within six metres of a burning footprint. */
  building?: string;
  /** 0..1 smoke density where the player stands. */
  density: number;
  /** 0..1 heat from nearby burning units (for shimmer, caption, audio). */
  heat: number;
  /** Distance (m) to the nearest burning unit outline (Infinity if none). */
  nearest: number;
}

/** Smoke meter fill rates (1 = full meter) per second. */
/**
 * Room for the first attempt in a building (round 17: 15 s standing, 30 s crouched in a burning
 * room) and for every attempt after a smoke knockout there (18 s / 36 s): fill rate divisors.
 */
export const SMOKE_FIRST_EASE = 1.25;
export const SMOKE_RETRY_EASE = 1.5;
/**
 * A fight within a few metres buys air (playtest: six Glutlinge at the K3 stair foot knocked a
 * fighting player out by smoke at full health after 14–17 s). The meter fills at this share while
 * enemies are close; the danger returns once the fight is won or left.
 */
export const SMOKE_FIGHT_SHARE = 0.4;
/** Metres within which an enemy counts as the fight the player is in. */
export const SMOKE_FIGHT_RANGE = 6;
export const SMOKE_RATES = { smoke: 1 / 30, burning: 1 / 12, collapsed: 1 / 5, near: 1 / 45, recover: 1 / 10, collapseHit: 0.35 };

export class FireSim {
  clock = 0;
  /** Player smoke meter 0..1; 1 = thrown back. */
  smoke = 0;
  /** Story hold (bible W5: the timeline stands still while the Festsaal choice runs). */
  hold = false;
  readonly states: UnitState[];
  protectedRooms?: ReadonlySet<string>;

  constructor(
    readonly units: FireUnit[],
    public seconds: number,
  ) {
    this.states = units.map(() => 'none');
  }

  get progress(): number {
    return Math.max(0, Math.min(1, this.clock / this.seconds));
  }

  /** Advance the clock; returns every unit whose state changed (in schedule order). */
  advance(dt: number): FireChange[] {
    if (!this.hold) this.clock += dt;
    return this.sync();
  }

  /** Jump to a clock value (debug / resume); returns the changes since the previous state. */
  setClock(t: number): FireChange[] {
    this.clock = Math.max(0, t);
    return this.sync();
  }

  private sync(): FireChange[] {
    const out: FireChange[] = [];
    const order: UnitState[] = ['none', 'smoke', 'burning', 'collapsed'];
    this.units.forEach((u, i) => {
      const scheduled = unitStateAt(u, this.clock, this.seconds);
      const s = scheduled === 'collapsed' && this.protectedRooms?.has(u.id) ? 'burning' : scheduled;
      const prev = this.states[i]!;
      if (s === prev) return;
      // report every intermediate state once (a big dt may skip 'smoke')
      for (let k = order.indexOf(prev) + 1; k <= order.indexOf(s); k++) {
        out.push({ index: i, unit: u, state: order[k] as FireChange['state'] });
      }
      this.states[i] = s;
    });
    return out;
  }

  intensity(i: number): number {
    const unit = this.units[i]!;
    return burnIntensity(unit, this.clock, this.seconds, this.protectedRooms?.has(unit.id) ? null : unit.collapse);
  }

  smokeOf(i: number): number {
    return smokeDensity(this.units[i]!, this.clock, this.seconds);
  }

  /** What the fire does to someone standing at x/y/z (feet height y). */
  exposure(x: number, y: number, z: number): Exposure {
    let inside = -1;
    let nearest = Infinity;
    let nearestBuilding: string | undefined;
    let heat = 0;
    this.units.forEach((u, i) => {
      const st = this.states[i]!;
      if (st === 'none') return;
      if (Math.abs(u.cx - x) > 80 || Math.abs(u.cz - z) > 80) return;
      const inPlan = pointInPolygon(x, z, u.polygon);
      if (inPlan && y >= u.floor - 1.2 && y <= u.ceiling + 0.5) {
        if (inside < 0 || this.units[inside]!.storey < u.storey) inside = i;
      }
      if (st === 'burning' || st === 'collapsed') {
        const d = inPlan ? 0 : distToOutline(x, z, u.polygon);
        if (d < nearest) {
          nearest = d;
          nearestBuilding = u.building;
        }
        heat = Math.max(heat, this.intensity(i) * Math.max(0, 1 - d / 40));
      }
    });
    const state = inside >= 0 ? this.states[inside]! : 'none';
    const density = inside >= 0 ? this.smokeOf(inside) : nearest < 6 ? 0.25 : 0;
    const building = this.units[inside]?.building ?? (nearest < 6 ? nearestBuilding : undefined);
    return { inside, state, building, density, heat, nearest };
  }

  /**
   * Fill/drain the smoke meter for one fixed step. `low` = crouching/prone (half rate).
   * Gentle mode divides the fill rate by 1.5; a first attempt by SMOKE_FIRST_EASE, a saved retry
   * by SMOKE_RETRY_EASE. `fighting`: an enemy is within SMOKE_FIGHT_RANGE (SMOKE_FIGHT_SHARE).
   */
  breathe(dt: number, e: Exposure, low: boolean, gentle: boolean, retry = false, fighting = false, sheltered = this.hold): boolean {
    let rate = 0;
    // The safe room lets the player get their breath back even while the palace is burning.
    if (sheltered) e = { ...e, inside: -1, state: 'none', nearest: Infinity };
    if (e.inside >= 0 && e.state !== 'none') {
      rate = e.state === 'collapsed' ? SMOKE_RATES.collapsed : e.state === 'burning' ? SMOKE_RATES.burning : SMOKE_RATES.smoke * (0.5 + e.density);
    } else if (e.nearest < 6) {
      rate = SMOKE_RATES.near;
    }
    if (rate > 0) {
      if (low) rate *= 0.5;
      if (gentle) rate /= 1.5;
      rate /= retry ? SMOKE_RETRY_EASE : SMOKE_FIRST_EASE;
      if (fighting) rate *= SMOKE_FIGHT_SHARE;
      this.smoke = Math.min(1, this.smoke + rate * dt);
    } else {
      this.smoke = Math.max(0, this.smoke - SMOKE_RATES.recover * dt);
    }
    return this.smoke >= 1;
  }

  /** A roof/stair came down while the player was inside the unit. */
  hit(): void {
    this.smoke = Math.min(1, this.smoke + SMOKE_RATES.collapseHit);
  }
}
