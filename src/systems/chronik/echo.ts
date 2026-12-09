import { lineFree } from '../../world/route';
/**
 * Echo director: stages a memory where the player listens. Smoke silhouettes materialise, walk a
 * few steps, gesture while their line is subtitled (dialogue lines with trigger
 * { event: 'echo:start', id }), whisper and breathe in 3D, then dissolve. The picture drains of
 * colour while the memory plays. Emits echo:start / echo:end.
 */
import { Group, Mesh, type PerspectiveCamera, type ShaderMaterial, Vector3 } from 'three';
import type { GameContext } from '../../core/context';
import type { DialogueLine } from '../../content/types';
import { type BreathLoop, breathing, echoSwell, whisper } from './audio';
import { echoCue, figureSpeakers, lineMs, type QuoteCitation, type TranscriptLine } from './logic';
import { type EchoMark, type EchoStaging, NO_FIGURE, echoStaging } from './staging';
import type { ChronikClue } from './types';
import { GhostFigure } from './world/ghosts';
import { type EchoFigureLike, type EchoTwin, twinEcho } from '../npc/twins';
import { speakerMeta } from '../story/dialogue/speakers';
import { disposeTree, drapedDisc, lin, mistMaterial } from './world/gfx';

export type { TranscriptLine } from './logic';

interface Cue {
  /** Dialogue line id (echo:line). */
  id: string;
  start: number;
  dur: number;
  figure: number;
  speaker: string | null;
  text: string;
  citation?: QuoteCitation;
  shown: boolean;
}

interface Figure {
  ghost: EchoFigureLike;
  from: Vector3;
  to: Vector3;
  pos: Vector3;
  facing: number;
  mark?: EchoMark;
}

const INTRO = 1.9;
const GAP = 0.45;
const OUTRO = 2.4;
const LONG_ECHO_SECONDS = 20;
const RELEASE_SECONDS = 12;

export class EchoDirector {
  clue: ChronikClue | null = null;
  private t = 0;
  private cues: Cue[] = [];
  private figures: Figure[] = [];
  private total = 0;
  private stage = new Group();
  private center = new Vector3();
  private breath: BreathLoop | null = null;
  private stopSwell?: () => void;
  private readonly stopWhispers = new Set<() => void>();
  /** Finished by departure or by taking another clue, without opening a card. */
  private walked = false;
  private credited = false;
  private heldAtStart = 0;
  private clearCaption?: () => void;
  private desat0 = 0;
  private mist: Mesh | null = null;
  private staging: EchoStaging = {};
  private readonly label: HTMLElement;

  constructor(
    private readonly ctx: GameContext,
    private readonly lines: (id: string) => DialogueLine[],
    hudLayer: HTMLElement,
    private readonly onDone: (clue: ChronikClue, transcript: TranscriptLine[], walked: boolean) => void,
  ) {
    this.label = document.createElement('div');
    this.label.className = 'ck-memory-label';
    hudLayer.append(this.label);
    this.stage.name = 'chronik-echo';
  }

  get active(): boolean {
    return this.clue !== null;
  }

  /** Seconds into the current echo and its total length (debug / tests). */
  get progress(): { t: number; total: number; line: number; walking: boolean } {
    return { t: this.t, total: this.total, line: this.cues.findIndex((c) => this.t >= c.start && this.t < c.start + c.dur), walking: this.walked };
  }

  /** During danger, walking away or taking another interaction leaves the memory unread. */
  get fullPlayback(): boolean {
    return this.active && this.requireFullPlayback;
  }

  private requireFullPlayback = false;

  get releaseHint(): 'hold' | 'release' | null {
    if (!this.clue || this.credited || !this.heldAtStart || this.total <= LONG_ECHO_SECONDS || this.requireFullPlayback) return null;
    return this.t + this.heldAtStart >= RELEASE_SECONDS ? 'release' : 'hold';
  }

  get heard(): boolean { return this.credited; }

  releaseListen(cancelled: boolean): void {
    const clue = this.clue;
    const credit = clue && this.releaseHint === 'release' && !cancelled;
    this.heldAtStart = 0;
    if (credit) this.credit(clue, true, true);
  }

  start(clue: ChronikClue, requireFullPlayback = false, heldAtStart = 0): void {
    this.finishAsHeard();
    const ctx = this.ctx;
    this.clue = clue;
    this.t = 0;
    this.walked = false;
    this.credited = false;
    this.heldAtStart = heldAtStart;
    this.requireFullPlayback = requireFullPlayback;
    const lines = this.lines(clue.id);
    const st = (this.staging = echoStaging(clue.id) ?? {});
    const speakers = figureSpeakers(lines, [...NO_FIGURE, ...(st.voices ?? [])]);
    // a staged memory draws its own people; a plain one always shows at least one figure
    const figCount = echoStaging(clue.id) ? speakers.length : Math.max(1, speakers.length);

    // stage: in front of the player, towards the clue
    const p = ctx.player.position;
    const dir = new Vector3(clue.where.x - p.x, 0, clue.where.z - p.z);
    if (dir.length() < 1.5) dir.set(-Math.sin(ctx.player.yaw), 0, -Math.cos(ctx.player.yaw));
    if (dir.lengthSq() < 1e-4) dir.set(0, 0, -1);
    dir.normalize();
    const side = new Vector3(-dir.z, 0, dir.x);
    if (st.atClue) this.center.set(clue.where.x, 0, clue.where.z);
    else this.center.set(p.x + dir.x * 5, 0, p.z + dir.z * 5);
    const night = ctx.era.info.night;
    this.figures = [];
    for (let i = 0; i < figCount; i++) {
      const seed = [...(speakers[i] ?? clue.id)].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 17 + i);
      // the historical twins (Mannlich, the Duke) will appear as themselves; until their models
      // land twinEcho() returns null and everyone stays smoke
      const ghost: EchoFigureLike = twinEcho(ctx, speakers[i] ?? '') ?? new GhostFigure(seed, { hat: seed % 3 !== 0, dress: seed % 4 === 1, night });
      const off = (i - (figCount - 1) / 2) * 2.1;
      const mark = st.marks?.[speakers[i] ?? ''];
      (ghost as EchoTwin).sit = !!mark?.sit;
      const from = mark ? new Vector3(mark.x, 0, mark.z) : this.center.clone().addScaledVector(side, off - 0.8).addScaledVector(dir, (i % 2) * 0.9);
      const to = mark ? new Vector3(mark.to?.x ?? mark.x, 0, mark.to?.z ?? mark.z) : this.center.clone().addScaledVector(side, off + 0.8).addScaledVector(dir, (i % 2) * 0.9 - 0.4);
      const look0 = mark?.face ? Math.atan2(mark.face.x - from.x, mark.face.z - from.z) : Math.atan2(to.x - from.x, to.z - from.z);
      const fig: Figure = { ghost, from, to, pos: from.clone(), facing: look0, mark };
      this.stage.add(ghost.object);
      this.figures.push(fig);
    }
    // ground mist under the scene
    const mm = mistMaterial(lin(0xdfe9f2, 1.0));
    this.mist = new Mesh(drapedDisc((x, z) => ctx.world.heightAt(x, z), this.center.x, this.center.z, 6.5, 10, 48, 0.25), mm);
    this.mist.position.set(this.center.x, 0, this.center.z);
    this.mist.renderOrder = 4;
    this.stage.add(this.mist);
    ctx.scene.add(this.stage);

    // cues
    this.cues = [];
    const intro = st.intro ?? INTRO;
    const pace = st.pace ?? 1;
    let t = intro;
    const list: DialogueLine[] = lines.length ? lines : [{ id: '', speaker: '', text_de: `(${clue.text_de ?? clue.title_de})`, trigger: { event: 'echo:start' } }];
    for (const l of list) {
      const { stage, text, citation } = echoCue(l);
      const figure = stage ? -1 : speakers.indexOf(l.speaker);
      const dur = Math.max(2, (lineMs(l.text_de) / 1000) * pace);
      this.cues.push({ id: l.id, start: t, dur, figure, speaker: stage ? null : l.speaker, text, citation, shown: false });
      t += dur + GAP * pace;
    }
    this.total = Math.max(t + (st.outro ?? OUTRO), st.minSeconds ?? 0);

    // look & sound
    this.desat0 = ctx.post.uniforms.uDesaturate!.value as number;
    const fiction = clue.fiction ?? true;
    this.label.textContent = ctx.t(fiction ? 'chronik.memory' : 'chronik.memory.real');
    this.label.classList.toggle('real', !fiction);
    this.label.classList.add('show');
    this.clearCaption = ctx.ui.hud.subtitle(null, ctx.t('chronik.echo.caption'), 2600);
    this.stopSwell = echoSwell(ctx.audio);
    const src = ctx.audio.createSource3D('sfx', { refDistance: 3 });
    if (src) {
      src.setPosition(this.center.x, ctx.world.heightAt(this.center.x, this.center.z) + 1.5, this.center.z);
      this.breath = breathing(ctx.audio, src.input);
      this.breath.setLevel(1);
      const b = this.breath;
      this.breath = {
        setLevel: (v) => b.setLevel(v),
        stop: () => {
          b.stop();
          src.dispose();
        },
      };
    }
    ctx.events.emit('echo:start', { id: clue.id });
  }

  /** Per fixed game tick (never paced by rendering). */
  update(dt: number): void {
    const clue = this.clue;
    if (!clue) return;
    const ctx = this.ctx;
    this.t += dt;
    const t = this.t;
    const p = ctx.player.position;
    // Leaving the staging area files the transcript and releases the story and card slot.
    const room = !this.credited && this.staging.roomBound ? clue.where.anchor : null;
    const anchor = room && ctx.world.roomAnchor?.(room);
    const spaceAt = ctx.world.spaceAt;
    const roomSpace = anchor && spaceAt ? spaceAt(anchor.x, anchor.z, anchor.y) : -1;
    const departed = roomSpace >= 0 && spaceAt
      ? spaceAt(p.x, p.z, p.y) !== roomSpace
      : Math.hypot(p.x - this.center.x, p.z - this.center.z) > (this.staging.leash ?? Math.max(16, clue.where.radius + 10));
    if (departed) {
      this.finishAsHeard();
      return;
    }
    // cues → subtitles + whispers
    for (const c of this.cues) {
      if (c.shown || t < c.start) continue;
      c.shown = true;
      ctx.events.emit('echo:line', { id: clue.id, line: c.id, i: this.cues.indexOf(c), dur: c.dur });
      const name = c.speaker ? speakerMeta(c.speaker, ctx.content).name : null;
      this.clearCaption?.();
      const fictionalScene = (clue.fiction ?? true) && !c.citation;
      this.label.textContent = ctx.t(fictionalScene ? 'chronik.memory' : 'chronik.memory.real');
      this.label.classList.toggle('real', !fictionalScene);
      const caption = c.citation ? `${c.text} (${c.citation.short})` : c.text;
      this.clearCaption = ctx.ui.hud.subtitle(name, caption, c.dur * 1000, !!c.speaker && fictionalScene);
      const fig = this.figures[c.figure];
      if (fig && c.speaker) {
        const src = ctx.audio.createSource3D('voice', { refDistance: 2.5 });
        if (src) {
          const w = fig.pos;
          src.setPosition(w.x, (fig.mark ? p.y : ctx.world.heightAt(w.x, w.z)) + 1.6, w.z);
          const stop = whisper(ctx.audio, src.input, c.dur * 0.75, c.start * 13 + c.figure, 0.2, () => {
            src.dispose();
            if (stop) this.stopWhispers.delete(stop);
          });
          if (stop) this.stopWhispers.add(stop);
          else src.dispose();
        }
      }
    }
    if (t >= this.total) this.finish(false);
  }

  /** Pose and fade on render frames, without advancing the interaction clock. */
  frame(dt: number): void {
    if (!this.clue) return;
    const ctx = this.ctx;
    const t = this.t;
    const p = ctx.player.position;
    const outro = this.staging.outro ?? OUTRO;
    const intro = this.staging.intro ?? INTRO;
    const linesEnd = this.total - outro;
    // figures
    const fadeIn = Math.min(1, t / Math.max(0.3, intro));
    const fadeOut = 1 - Math.min(1, Math.max(0, (t - linesEnd) / Math.max(0.3, outro)));
    const reduced = ctx.settings.state.reducedMotion;
    this.figures.forEach((f, i) => {
      const cue = this.cues.find((c) => c.figure === i && t >= c.start && t < c.start + c.dur);
      const speaking = !!cue;
      const k = Math.min(1, dt * 3);
      f.ghost.talk += ((speaking ? 1 : 0) - f.ghost.talk) * k;
      f.ghost.gesture += ((speaking && i % 2 === 0 ? 1 : speaking ? 0.4 : 0) - f.ghost.gesture) * k * 0.7;
      // walk the path slowly during the scene; stop to speak
      const m = f.mark;
      const walkAt = m?.walkAt ?? intro * 0.5;
      const prog = m?.walkAt !== undefined ? Math.min(1, Math.max(0, (t - walkAt) / 2.2)) : Math.min(1, Math.max(0, (t - walkAt) / Math.max(4, linesEnd)));
      const target = f.from.clone().lerp(f.to, reduced ? (m ? 0 : 0.5) : prog);
      const moving = (m?.walkAt !== undefined || !speaking) && !reduced && prog > 0 && prog < 1 && t < linesEnd && !m?.sit;
      f.pos.lerp(target, reduced ? 1 : Math.min(1, dt * (moving ? 1.2 : 0.4)));
      f.ghost.walkAmt += ((moving ? 1 : 0) - f.ghost.walkAmt) * k;
      f.ghost.walk += dt * 5.2 * f.ghost.walkAmt;
      // face the walk direction, or the listener while speaking
      const look = m?.face && !moving
        ? Math.atan2(m.face.x - f.pos.x, m.face.z - f.pos.z)
        : speaking && !m
          ? Math.atan2(p.x - f.pos.x, p.z - f.pos.z)
          : Math.atan2(f.to.x - f.from.x, f.to.z - f.from.z);
      let d = look - f.facing;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      f.facing += d * Math.min(1, dt * 2.5);
      // inside a room the floor is the player's storey (heightAt is the ground outside)
      const fy = m ? p.y : ctx.world.heightAt(f.pos.x, f.pos.z);
      f.ghost.object.position.set(f.pos.x, fy - (m?.sit ? 0.42 : 0), f.pos.z);
      f.ghost.object.rotation.y = f.facing;
      f.ghost.fade = Math.min(fadeIn * 1.05, fadeOut);
      f.ghost.alpha = reduced ? 0.9 : 0.8 + 0.2 * Math.sin(t * 0.9 + i);
      f.ghost.apply();
    });
    if (this.mist) (this.mist.material as ShaderMaterial).uniforms.uAlpha!.value = 0.6 * Math.min(fadeIn, fadeOut);
    // colour drains from the world while the memory plays
    const desat = 0.55 * Math.min(fadeIn, fadeOut);
    ctx.post.uniforms.uDesaturate!.value = Math.max(this.desat0, desat);
    this.breath?.setLevel(Math.min(fadeIn, fadeOut));
  }

  /** Jump to the end (debug). */
  skip(): void {
    if (!this.clue) return;
    for (const c of this.cues) c.shown = true;
    this.t = this.total;
    this.update(0);
  }

  /** The next interaction takes over. Keep the transcript without stacking an echo card. */
  finishAsHeard(): void {
    if (!this.clue) return;
    this.walked = true;
    this.finish(this.requireFullPlayback);
  }

  /** Stop now; `aborted` skips the discovery. */
  finish(aborted = true): void {
    const clue = this.clue;
    if (!clue) return;
    this.clue = null;
    for (const f of this.figures) f.ghost.dispose();
    this.figures = [];
    if (this.mist) disposeTree(this.mist);
    this.mist = null;
    this.stage.removeFromParent();
    this.stage = new Group();
    this.stage.name = 'chronik-echo';
    this.ctx.post.uniforms.uDesaturate!.value = this.desat0;
    this.breath?.stop();
    this.breath = null;
    this.stopSwell?.();
    this.stopSwell = undefined;
    for (const stop of this.stopWhispers) stop();
    this.stopWhispers.clear();
    this.label.classList.remove('show');
    this.clearCaption?.();
    this.clearCaption = undefined;
    if (this.credited) {
      this.ctx.events.emit('echo:over', { id: clue.id });
      return;
    }
    if (aborted) this.ctx.events.emit('echo:end', { id: clue.id, aborted: true });
    else this.credit(clue, this.walked || this.total > LONG_ECHO_SECONDS);
  }

  private credit(clue: ChronikClue, walked: boolean, continues = false): void {
    this.credited = continues;
    const transcript = this.cues.map((c) => ({ speaker: c.speaker ? speakerMeta(c.speaker, this.ctx.content).name : null, text: c.text, citation: c.citation }));
    // Credited early, the captions keep playing: its holds stay until `echo:over`.
    this.ctx.events.emit('echo:end', continues ? { id: clue.id, continues: true } : { id: clue.id });
    this.onDone(clue, transcript, walked);
  }

  dispose(): void {
    this.finish(true);
    this.label.remove();
  }
}

/** Give a memory or its card room in frame when the ordinary camera stops against a wall. */
export function clearMemoryLens(
  cam: PerspectiveCamera,
  player: { x: number; y: number; z: number },
  hits: (x: number, z: number, radius: number, above?: number) => boolean,
): void {
  const { x, y, z } = cam.position;
  const clearance = 0.85;
  if (!hits(x, z, clearance, y - 0.25)) return;
  const adjust = (px: number, py: number, pz: number) => {
    if (hits(px, pz, clearance, py - 0.25) || !lineFree(player.x, player.z, px, pz,
      (ax, az) => hits(ax, az, 0.18, player.y + 1.2), 0.2)) return false;
    cam.position.set(px, py, pz);
    cam.lookAt(player.x, player.y + 1.35, player.z);
    return true;
  };
  // First try the existing shoulder. If the player is still against the wall, try the other sides.
  for (const f of [0.2, 0.4, 0.6, 0.8]) {
    if (adjust(x + (player.x - x) * f, y, z + (player.z - z) * f)) return;
  }
  const behind = Math.atan2(x - player.x, z - player.z);
  for (let i = 1; i < 8; i++) {
    const a = behind + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 4;
    if (adjust(player.x + 1.5 * Math.sin(a), player.y + 1.9, player.z + 1.5 * Math.cos(a))) return;
  }
}
