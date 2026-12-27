/**
 * Feature "say": the desktop key „Etwas sagen“ (J) lets the player character say one of his
 * recorded lines, just for fun. It is kept apart from the story on purpose: its own clip loader
 * and player, a caption instead of the dialogue presenter, no events, no state, no saves. Any
 * story speech or scene stops a running line (./logic.ts `sayBlocked`).
 */
import '../contracts';
import { fastManualSteps } from '../../core/bullet';
import type { GameContext } from '../../core/context';
import { QuietGate } from '../../core/quiet';
import { defineSystem } from '../../core/systems';
import { BUILTIN_MEMORIALS, memorialAt } from '../barks/rules';
import { speakerMeta } from '../story/dialogue/speakers';
import { Voice, type VoiceClip } from '../story/dialogue/voice';
import { type ClipProvider, VoiceClips } from '../story/dialogue/voiceClips';
import { SAY_LINES } from './lines';
import { ShuffleBag, type SayState, sayBlocked } from './logic';

export interface SayDeps {
  clips: ClipProvider | null;
  voice: Pick<Voice, 'playClip'> | null;
  random?: () => number;
}

export class SayRuntime {
  private readonly bag: ShuffleBag<(typeof SAY_LINES)[number]>;
  private clip: VoiceClip | null = null;
  /** Seconds the current line still counts as running (0: none). */
  private left = 0;
  private hideCaption: (() => void) | null = null;
  private preloaded = false;
  private echo = false;
  private conversation = false;
  private photo = false;
  private readonly world: QuietGate;
  private readonly offs: (() => void)[];

  constructor(private readonly ctx: GameContext, private readonly deps: SayDeps) {
    this.bag = new ShuffleBag(SAY_LINES, deps.random);
    const ev = ctx.events;
    this.world = new QuietGate(ev);
    const stop = () => this.stop();
    this.offs = [
      // story speech wins: stop before its recording can be heard over ours
      ev.on('dialogue:say', stop),
      ev.on('cinematic:start', stop),
      ev.on('game:title', stop),
      ev.on('echo:start', () => {
        this.echo = true;
        this.stop();
      }),
      ev.on('echo:end', ({ continues }) => { if (!continues) this.echo = false; }),
      ev.on('echo:over', () => (this.echo = false)),
      ev.on('npc:conversation', ({ open }) => {
        this.conversation = open;
        if (open) this.stop();
      }),
      ev.on('photo:open', () => {
        this.photo = true;
        this.stop();
      }),
      ev.on('photo:close', () => (this.photo = false)),
      ctx.state.subscribe((_state, reason) => {
        if (reason !== 'load' && reason !== 'new') return;
        this.echo = this.conversation = this.photo = false;
        this.stop();
      }),
    ];
  }

  private state(): SayState {
    const ctx = this.ctx;
    const p = ctx.player.position;
    // read first: a clip that has just ended releases its voice here
    const own = this.clip?.playing ? 1 : 0;
    return {
      touch: ctx.input.touchMode,
      paused: ctx.pause.paused,
      menu: ctx.ui.modals.count > 0 || !ctx.input.enabled,
      dialogue: ctx.storySpeech?.busy === true,
      voice: ctx.audio.voices > own,
      scene: ctx.cinematic.cameraOwner !== null || this.world.quiet || ctx.canBark?.('player') === false,
      echo: this.echo,
      conversation: this.conversation,
      photo: this.photo,
      memorial: memorialAt([...BUILTIN_MEMORIALS, ...(ctx.state.state.systems.barks?.memorials ?? [])], p.x, p.z, ctx.era.current, null) !== null,
    };
  }

  update(): void {
    if (this.ctx.input.touchMode) return;
    if (!this.preloaded) {
      this.preloaded = true;
      this.deps.clips?.preload(SAY_LINES.map((l) => ({ id: l.id, text: l.text, speaker: 'player' })));
    }
    if (this.ctx.input.wasPressed('say')) this.press();
  }

  press(): void {
    if (this.left > 0 || sayBlocked(this.state())) return;
    const line = this.bag.next();
    if (!line) return;
    // not decoded (yet), stale or failed: nothing happens
    const ready = this.deps.clips?.take(line.id, line.text, 'player');
    if (!ready) return;
    const meta = speakerMeta('player', this.ctx.content);
    // null with voices muted: the caption still shows, as for any other line
    this.clip = this.deps.voice?.playClip(ready.buffer, meta.voice) ?? null;
    this.left = ready.seconds;
    this.hideCaption = this.ctx.ui.hud.subtitle(meta.name, line.text, (ready.seconds + 1) * 1000);
  }

  /** Every rendered frame, paused or not. */
  frame(dt: number): void {
    if (this.left <= 0) return;
    if (sayBlocked(this.state())) return this.stop();
    this.left -= dt;
    if (this.clip && !this.clip.done) this.left = Math.max(this.left, dt);
    else if (this.left <= 0) this.clip = null;
  }

  stop(): void {
    if (this.left <= 0) return;
    this.left = 0;
    this.clip?.stop();
    this.clip = null;
    this.hideCaption?.();
    this.hideCaption = null;
  }

  dispose(): void {
    this.stop();
    for (const off of this.offs) off();
    this.world.dispose();
  }
}

let rt: SayRuntime | null = null;

export default defineSystem({
  id: 'say',
  after: ['story', 'barks'],
  init(ctx) {
    const clips = fastManualSteps(ctx.params) ? null : new VoiceClips(ctx.audio);
    rt = new SayRuntime(ctx, { clips, voice: new Voice(ctx.audio) });
  },
  update() {
    rt?.update();
  },
  frame(dt) {
    rt?.frame(dt);
  },
  dispose() {
    rt?.dispose();
    rt = null;
  },
});
