/**
 * Generated sound clips (public/sfx/, credited in LICENSES.json `sounds`): fetched and decoded once,
 * when a system first asks for them. Until a clip is there, and when it cannot be loaded at all,
 * `take()` returns null and the caller plays its synthesised sound.
 */
import { opusPlayable } from '../systems/story/dialogue/voiceManifest';
import type { AudioManager } from './audio';

/**
 * Takes per sound: `<folder>/<name>-<1..n>.webm` (Opus), with an .m4a (AAC) of each for browsers
 * without it. `yap` is Bijou and `woof` Diane on the tour; `horn` is one blast of a
 * hunting horn and `horntail` how it rings out (HORN_CLIP).
 */
export const CLIPS = {
  bark: { dir: 'hounds', takes: 4 },
  howl: { dir: 'hounds', takes: 5 },
  growl: { dir: 'hounds', takes: 2 },
  sniff: { dir: 'hounds', takes: 1 },
  yap: { dir: 'dogs', takes: 3 },
  woof: { dir: 'dogs', takes: 3 },
  fire: { dir: 'fire', takes: 1 },
  horn: { dir: 'horn', takes: 1 },
  horntail: { dir: 'horn', takes: 1 },
} as const;
/**
 * The horn blast: `hz` is the pitch it plays a note of that frequency at (half its own 688 Hz, so
 * the clip sounds an octave above the synthesised horn, where a small hunting horn plays), the
 * seamless stretch (s) that a longer note repeats, and the overlap (s) into `horntail` at its end.
 */
export const HORN_CLIP = { hz: 344.2, loopStart: 0.6, loopEnd: 1.9337, release: 0.06 } as const;
export type ClipName = keyof typeof CLIPS;
export const HOUND_CLIPS = ['bark', 'howl', 'growl', 'sniff'] as const satisfies readonly ClipName[];

/** Opus support, probed with an <audio> element (none outside a browser). */
function probeOpus(): boolean {
  if (typeof Audio === 'undefined') return false;
  const a = new Audio();
  return opusPlayable((t) => a.canPlayType(t));
}

export class SoundClips {
  private readonly buffers = new Map<ClipName, AudioBuffer[]>();
  private readonly loading = new Map<ClipName, Promise<void>>();
  /** The take each sound played last, so that two in a row differ. */
  private readonly last = new Map<ClipName, AudioBuffer>();

  constructor(
    private readonly am: Pick<AudioManager, 'ctx'>,
    private readonly base: string = import.meta.env.BASE_URL,
    private readonly fetchFn: typeof fetch = (...a) => fetch(...a),
    private readonly opus: () => boolean = probeOpus,
  ) {}

  /** Start loading these (each once; a no-op before the first `unlock()`). Settles when all are in or given up. */
  async load(names: readonly ClipName[]): Promise<void> {
    const ctx = this.am.ctx;
    if (!ctx) return;
    await Promise.all(names.map((name) => {
      const running = this.loading.get(name) ?? this.fetchAll(ctx, name);
      this.loading.set(name, running);
      return running;
    }));
  }

  private async fetchAll(ctx: AudioContext, name: ClipName): Promise<void> {
    const { dir, takes } = CLIPS[name];
    const exts = this.opus() ? ['webm', 'm4a'] : ['m4a'];
    await Promise.all(Array.from({ length: takes }, async (_, i) => {
      for (const ext of exts) {
        try {
          const res = await this.fetchFn(`${this.base}sfx/${dir}/${name}-${i + 1}.${ext}`);
          if (!res.ok) continue;
          const buffer = await ctx.decodeAudioData(await res.arrayBuffer());
          this.buffers.set(name, [...(this.buffers.get(name) ?? []), buffer]);
          return;
        } catch {
          // offline or not decodable here: the next format, then the synthesised sound
        }
      }
    }));
  }

  has(name: ClipName): boolean {
    return !!this.buffers.get(name)?.length;
  }

  /** A random take of this sound, or null while there is none. */
  take(name: ClipName): AudioBuffer | null {
    const all = this.buffers.get(name) ?? [];
    const fresh = all.length > 1 ? all.filter((b) => b !== this.last.get(name)) : all;
    const b = fresh[Math.floor(Math.random() * fresh.length)] ?? null;
    if (b) this.last.set(name, b);
    return b;
  }
}

const shared = new WeakMap<object, SoundClips>();

/** The clips of this audio manager, shared by all systems. */
export function soundClips(am: AudioManager): SoundClips {
  let c = shared.get(am);
  if (!c) shared.set(am, (c = new SoundClips(am)));
  return c;
}

/** Play a take of `name` into `dest` after `when` seconds; false while there is none (the caller synthesises). */
export function playClip(am: AudioManager, name: ClipName, dest: AudioNode, { rate = 1, gain = 1, when = 0.01 } = {}): boolean {
  const ctx = am.ctx;
  const buffer = ctx && soundClips(am).take(name);
  if (!ctx || !buffer) return false;
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = rate;
  const g = ctx.createGain();
  g.gain.value = gain;
  src.connect(g).connect(dest);
  src.start(ctx.currentTime + when);
  return true;
}
