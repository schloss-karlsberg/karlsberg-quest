import type { GameContext } from './context';
import type { KqHooks } from '../debug/hooks';

/**
 * The extension contract for feature systems (hunt, chronik, fire, …).
 * Each feature lives in `src/systems/<feature>/index.ts`, default-exports `defineSystem({...})`
 * and is enabled by ONE line in `src/systems/index.ts`.
 */
export interface GameSystem {
  /** Unique id, also the key of the feature's state slice (`ctx.state.slice(id, …)`). */
  id: string;
  /** Ids of systems that must be initialised before this one. */
  after?: string[];
  /** Called once after the world, player, UI and audio exist (audio may still be locked). */
  init?(ctx: GameContext): void | Promise<void>;
  /** Publish hooks needed during boot, after initialisation and before play starts. */
  attachDebug?(hooks: KqHooks): void;
  /** Fixed-step update (60 Hz, deterministic; not called while paused). */
  update?(dt: number, ctx: GameContext): void;
  /** Fixed-step work that needs the results of this tick’s other systems. */
  lateUpdate?(dt: number, ctx: GameContext): void;
  /** Once per frame preparation, before the player camera is placed. */
  beforeCamera?(dt: number, ctx: GameContext): void;
  /** Once per rendered frame, before rendering (visual-only work; dt = real frame time). */
  frame?(dt: number, ctx: GameContext): void;
  dispose?(): void;
  /**
   * True while this system keeps `ctx.player.frozen` set (a catch, a scene, a knockdown). When the
   * runner disables the system after a throw, the freeze guard (src/core/freeze-guard.ts) frees the
   * player if this system held the freeze and no other live system does.
   */
  holdsFreeze?(): boolean;
}

export type SystemModule = { default: GameSystem };
export type SystemLoader = () => Promise<SystemModule>;

/** Identity helper that gives feature modules type checking and autocompletion. */
export function defineSystem<S extends GameSystem>(s: S): S {
  return s;
}

interface Entry {
  sys: GameSystem;
  failed: boolean;
  /** Smoothed update time in ms (debug panel, perf overlay). */
  ms: number;
  /** Smoothed frame (visuals) time in ms. */
  frameMs: number;
}

export class SystemRegistry {
  private readonly entries: Entry[] = [];
  private ordered: Entry[] = [];
  private initialised = false;
  private readonly disabledFns: ((id: string) => void)[] = [];

  registerSystem(sys: GameSystem): void {
    if (this.entries.some((e) => e.sys.id === sys.id)) throw new Error(`system '${sys.id}' registered twice`);
    const entry = { sys, failed: false, ms: 0, frameMs: 0 };
    this.ordered = sortByDeps([...this.entries, entry]);
    this.entries.push(entry);
  }

  get(id: string): GameSystem | undefined {
    return this.entries.find((e) => e.sys.id === id)?.sys;
  }

  ids(): string[] {
    return this.ordered.map((e) => e.sys.id);
  }

  /** True when the system is registered and has not been disabled after a throw. */
  isLive(id: string): boolean {
    const e = this.entries.find((x) => x.sys.id === id);
    return !!e && !e.failed;
  }

  /** The systems that still run (registration order, dependencies first). */
  liveSystems(): GameSystem[] {
    return this.ordered.filter((e) => !e.failed).map((e) => e.sys);
  }

  /** Called with the id of every system the runner disables (after the console error). */
  onDisabled(fn: (id: string) => void): () => void {
    this.disabledFns.push(fn);
    return () => {
      const i = this.disabledFns.indexOf(fn);
      if (i >= 0) this.disabledFns.splice(i, 1);
    };
  }

  private disable(e: Entry, what: string, err: unknown): void {
    e.failed = true;
    console.error(`[systems] '${e.sys.id}' ${what} and is disabled`, err);
    for (const fn of [...this.disabledFns]) {
      try {
        fn(e.sys.id);
      } catch (err2) {
        console.error(`[systems] a disable listener for '${e.sys.id}' threw`, err2);
      }
    }
  }

  stats(): { id: string; failed: boolean; ms: number; frameMs: number }[] {
    return this.ordered.map((e) => ({ id: e.sys.id, failed: e.failed, ms: e.ms, frameMs: e.frameMs }));
  }

  async initAll(ctx: GameContext): Promise<void> {
    for (const e of this.ordered) {
      try {
        await e.sys.init?.(ctx);
      } catch (err) {
        this.disable(e, 'failed to init', err);
      }
    }
    this.initialised = true;
  }

  attachDebug(hooks: KqHooks): void {
    for (const e of this.ordered) if (!e.failed) e.sys.attachDebug?.(hooks);
  }

  /** Register + init a system after boot (e.g. lazy chapter systems). */
  async add(sys: GameSystem, ctx: GameContext): Promise<void> {
    this.registerSystem(sys);
    if (this.initialised) {
      const e = this.entries.find((x) => x.sys === sys)!;
      try {
        await sys.init?.(ctx);
      } catch (err) {
        this.disable(e, 'failed to init', err);
      }
    }
  }

  update(dt: number, ctx: GameContext): void {
    this.tick('update', dt, ctx);
    this.tick('lateUpdate', dt, ctx);
  }

  private tick(phase: 'update' | 'lateUpdate', dt: number, ctx: GameContext): void {
    for (const e of this.ordered) {
      if (e.failed || !e.sys[phase]) continue;
      const t0 = performance.now();
      try {
        e.sys[phase](dt, ctx);
      } catch (err) {
        this.disable(e, `threw in ${phase}`, err);
      }
      const elapsed = performance.now() - t0;
      e.ms = phase === 'update' || !e.sys.update ? e.ms * 0.95 + elapsed * 0.05 : e.ms + elapsed * 0.05;
    }
  }

  beforeCamera(dt: number, ctx: GameContext): void {
    for (const e of this.ordered) {
      if (e.failed || !e.sys.beforeCamera) continue;
      try {
        e.sys.beforeCamera(dt, ctx);
      } catch (err) {
        this.disable(e, 'threw before camera placement', err);
      }
    }
  }

  frame(dt: number, ctx: GameContext): void {
    for (const e of this.ordered) {
      if (e.failed || !e.sys.frame) continue;
      const t0 = performance.now();
      try {
        e.sys.frame(dt, ctx);
      } catch (err) {
        this.disable(e, 'threw in frame', err);
      }
      e.frameMs = e.frameMs * 0.95 + (performance.now() - t0) * 0.05;
    }
  }

  disposeAll(): void {
    for (const e of [...this.ordered].reverse()) {
      try {
        e.sys.dispose?.();
      } catch (err) {
        console.error(`[systems] '${e.sys.id}' threw in dispose`, err);
      }
    }
  }
}

/** Stable topological sort: registration order, but each system after its `after` deps. */
export function sortByDeps<T extends { sys: GameSystem }>(entries: T[]): T[] {
  const byId = new Map(entries.map((e) => [e.sys.id, e]));
  const out: T[] = [];
  const state = new Map<string, 'visiting' | 'done'>();
  const visit = (e: T, chain: string[]) => {
    const s = state.get(e.sys.id);
    if (s === 'done') return;
    if (s === 'visiting') throw new Error(`system dependency cycle: ${[...chain, e.sys.id].join(' -> ')}`);
    state.set(e.sys.id, 'visiting');
    for (const dep of e.sys.after ?? []) {
      const d = byId.get(dep);
      if (d) visit(d, [...chain, e.sys.id]);
    }
    state.set(e.sys.id, 'done');
    out.push(e);
  };
  for (const e of entries) visit(e, []);
  return out;
}
