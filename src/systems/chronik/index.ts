/**
 * Chronik feature: clues in the world (E: examine → card), echoes (hold E) and codex unlocks.
 *
 * Action-RPG rework (docs/ACTION-RPG.md §12): the deduction board (blanks, nouns, "Prüfen",
 * batches of three), Laub's hint ladder and losing unconfirmed finds when caught are gone from
 * play. `chronik:open` opens Codex. The case logic
 * (./logic.ts) stays for old saves and the story's `confirmed` / `caseComplete` / `reading`
 * conditions; the hooks fill / check / solve still work on the state for tests.
 *
 * Talks to other features only through events (src/systems/contracts.ts + ./types.ts) and
 * ctx.state (inventory, chronik, codex, flags; own slice `systems.chronik`).
 * Debug/test API: window.kq.chronik (see ChronikHooks below).
 */
import '../contracts';
import './strings';
import type { GameContext } from '../../core/context';
import type { CaseProgress } from '../../core/state';
import { defineSystem } from '../../core/systems';
import { svg } from '../../ui/dom';
import { clueChime, nearTwinkle } from './audio';
import type { ModalHandle } from '../../ui/modal';
import { clearMemoryLens, EchoDirector, type TranscriptLine } from './echo';
import {
  type BatchResult,
  type ChronikContent,
  type ClueStatus,
  type Discovery,
  applyBatch,
  buildContent,
  caseComplete,
  clueDistance,
  clueEras,
  CHAPTER_ORDER,
  clueRetired,
  clueStatus,
  discover,
  emptyProgress,
  entryComplete,
  requiredScan,
  evaluateBatch,
  hasFind,
  hasRealContent,
  hasSpokenText,
  nounFits,
  opensPage,
  setBlank,
} from './logic';
import { type ChronikBlank, type ChronikClue, type ChronikSlice, createSlice } from './types';
import { pausePageHandle } from '../../ui/pause-pages';
import { openClueCard } from './ui/card';
import { chronikUniforms } from './world/gfx';
import { ClueMarkers } from './world/markers';
import { actionLabel } from '../../ui/actionLabel';
import { gateFrom, scanAllowed } from '../skills/logic';
import { hideWhileQuiet } from '../../core/quiet';
import { WANDERING_STONES } from '../story/stones';

/** Seconds E must be held to start listening to an echo. */
export const HOLD_SECONDS = 0.9;
const MARKER_RANGE = 95;
const RONDELL_ECHO = 'clue.k1.feuerwerk';
/**
 * A page that waits (the player walked on, or it came by itself after an echo) opens only while its
 * find is this fresh, in game seconds. Later it is a note in the Chronik instead of a page that
 * stops the player in the middle of something else (round 22: a page 29 s after its echo).
 */
export const PAGE_FRESH_S = 12;
/** The page slot's answer for a page that became a note. */
const NO_PAGE: ModalHandle = { el: null as unknown as HTMLElement, setBody() {}, close() {}, closed: true };

export interface ChronikHooks {
  /** Opens Codex via `chronik:open`. */
  open(caseId?: string): void;
  /** Closes Codex. */
  close(): void;
  /** Legacy view selector. Both values open Codex. */
  tab(tab: 'board' | 'codex'): void;
  /** Find every clue (no cards): all nouns, codex cards from clues, flags. */
  grantAll(): void;
  fill(caseId: string, entryId: string, blankId: string, nounId: string | null): boolean;
  /** Run the batch check (as the "Prüfen" button). `force` ignores the present-day rule. */
  check(caseId: string, force?: boolean): BatchResult | null;
  /** Fill the correct nouns into the first `n` open fact entries (tests). */
  solve(caseId: string, n?: number): string[];
  examine(clueId: string): boolean;
  listen(clueId: string): boolean;
  skipEcho(): void;
  /** Advance the running echo by `seconds` (deterministic tests; frames may be slow headless). */
  advanceEcho(seconds: number): void;
  echo(): { id: string | null; t: number; total: number; line: number; walking?: boolean };
  status(clueId: string): ClueStatus | null;
  target(): string | null;
  markers(): { id: string; status: ClueStatus | null; vis: number }[];
  caught(): void;
  stuck(caseId: string, seconds: number): void;
  slice(): ChronikSlice;
  content(): { clues: string[]; cases: string[]; facts: string[]; nouns: string[] };
  isOpen(): boolean;
}

declare module '../../core/context' {
  interface GameContext {
    /** Whether a nearby world clue can use a tap of the shared interaction button. */
    chronikTapAvailable?: () => boolean;
    chronikClaimsListen?: () => boolean;
    /** A memory is playing that requires its full scene and holds nearby threats. */
    chronikFullEcho?: () => boolean;
  }
}

declare module '../../debug/hooks' {
  interface KqHooks {
    chronik?: ChronikHooks;
  }
}

// ---------------------------------------------------------------------------------------------

let ctxRef: GameContext | null = null;
let content: ChronikContent;
let markers: ClueMarkers | null = null;
let director: EchoDirector | null = null;
let clueCard: ModalHandle | null = null;
let automaticEcho = false;
let hud: HTMLElement | null = null;
let holdRing: SVGSVGElement | null = null;
let shortHold: { id: string; left: number } | null = null;
let shifting = false;
let rondellWait = 0;
let rondellReminded = false;
let refreshIn = 0;
/** Game seconds this system has run (pages count their freshness in it). */
let clock = 0;
/** A measuring clue waiting for its card (game seconds, so the tape shows first). */
let measured: { clue: ChronikClue; t: number } | null = null;
let target: { clue: ChronikClue; status: ClueStatus } | null = null;
let promptKey = '';
let holding: { t: number; clue: ChronikClue; tap: ChronikClue | null } | null = null;
/** The card slot is held for the listen hold (`chronik-listen`). */
let listenHeld = false;
let nearId: string | null = null;
const offs: (() => void)[] = [];

const slice = (ctx: GameContext): ChronikSlice => {
  const s = ctx.state.slice('chronik', createSlice);
  // older/partial slices (merge on load keeps unknown shapes): fill missing fields
  const d = createSlice();
  for (const k of Object.keys(d) as (keyof ChronikSlice)[]) if (s[k] === undefined) (s as unknown as Record<string, unknown>)[k] = d[k];
  return s;
};

function progress(ctx: GameContext, caseId: string): CaseProgress {
  const ch = ctx.state.mutable.chronik;
  if (!ch[caseId]) ch[caseId] = emptyProgress();
  const p = ch[caseId];
  p.filled ??= {};
  p.readings ??= {};
  p.confirmed ??= [];
  return p;
}

/**
 * Only the clues of the chapters the story has reached are in the world: the later chapters' notes
 * at home (Marlene's letters at the Quelle, Laub's tins …) would otherwise show their markers and
 * take E before their chapter, including during the guided tour. Return null to expose all clues
 * in the sandbox, in tests without a running story, and in chapters outside the order.
 */
function reachedChapters(ctx: GameContext): Set<string> | null {
  const story = (ctx.state.state.systems as Record<string, unknown>).story as { active?: boolean; chapter?: string | null } | undefined;
  if (!story?.active || !story.chapter) return null;
  const i = CHAPTER_ORDER.indexOf(story.chapter);
  return i < 0 ? null : new Set(CHAPTER_ORDER.slice(0, i + 1));
}

/** The clue `chapter` key of the running story chapter, or null without a story. */
function runningChapter(ctx: GameContext): string | null {
  const story = (ctx.state.state.systems as Record<string, unknown>).story as { active?: boolean; chapter?: string | null } | undefined;
  if (!story?.active || !story.chapter) return null;
  return story.chapter;
}

function env(ctx: GameContext) {
  const s = ctx.state.state;
  return {
    found: new Set(s.inventory.clues),
    flags: s.flags,
    skills: s.skills,
    scanMode: ctx.world.scanMode,
    lanternLit: ctx.player.stats.lanternLit,
    chapters: reachedChapters(ctx),
  };
}

function statusOf(ctx: GameContext, c: ChronikClue, e = env(ctx)): ClueStatus {
  const status = clueStatus(c, e);
  if (status === 'needs-scan' && !scanAllowed(requiredScan(c), gateFrom(ctx.state.state, ctx.params))) return 'hidden';
  // The active hunt and the dam approach both allow a fresh listen after an interrupted departure.
  const story = ctx.state.state.systems.story;
  if (c.id === 'clue.k2.landremont' && story?.active && story.chapter === 'k2' &&
    (story.beat === 'k2_11' || (story.beat === 'k2_10' && e.flags['k2.w4'] === true)) &&
    !e.found.has('clue.k2.fackeln')) {
    return clueStatus(c, { ...e, found: new Set([...e.found, 'clue.k2.fackeln']) });
  }
  return status;
}

// ---------------------------------------------------------------------------------------------
// discovery

function doDiscover(ctx: GameContext, clue: ChronikClue, quiet = false): Discovery | null {
  let d: Discovery | null = null;
  ctx.state.update((s) => {
    d = discover(clue, s, slice(ctx));
  }, 'clue');
  if (!d) return null;
  const found = d as Discovery;
  ctx.events.emit('clue:found', { id: clue.id, kind: clue.kind });
  for (const n of found.newNouns) ctx.events.emit('noun:learned', { id: n });
  for (const f of found.newFacts) ctx.events.emit('codex:unlocked', { factId: f });
  if (!quiet) clueChime(ctx.audio);
  refreshIn = 0;
  ctx.save.autosave('clue', true);
  return found;
}

function showCard(ctx: GameContext, clue: ChronikClue, d: Discovery | null, transcript?: TranscriptLine[], automatic = false, keep = false): void {
  const era = ctx.era.current;
  const { x, z } = ctx.player.position;
  const asked = clock;
  // A requested page stays eligible at its source. Once the player has moved on, its
  // delivery must yield to the interaction they are approaching.
  const background = () => automatic || ctx.era.current !== era ||
    Math.hypot(ctx.player.position.x - x, ctx.player.position.z - z) > 3;
  ctx.ui.cards.modal(`clue:${clue.id}`, () => {
    // Its moment has passed: the find is in the Chronik, and the receipt says so.
    if (!keep && background() && clock - asked > PAGE_FRESH_S) {
      note(ctx, clue);
      return (clueCard = NO_PAGE);
    }
    return (clueCard = openClueCard(
      {
        t: ctx.t,
        open: (o) => ctx.ui.modals.open(o),
        content,
        heightAt: (x, z) => ctx.world.heightAt(x, z),
        reducedMotion: ctx.settings.state.reducedMotion,
        onCodex: () => queueMicrotask(() => ctx.events.emit('chronik:open', {})),
      },
      clue,
      d,
      transcript,
    ));
  }, background);
}

/**
 * A find or a memory is in the Chronik without a page: a receipt names it and the way there
 * (the Pause key or the touch Pause button, then Codex → Chronik).
 */
function note(ctx: GameContext, clue: ChronikClue): void {
  const key = actionLabel(ctx.input, 'pause', 0, 'Escape');
  // a wandering stone has the story's own receipt („Wandernde Steine n/4“): one is enough
  if (!(clue.id in WANDERING_STONES)) ctx.ui.toast(ctx.t('chronik.noted', { title: clue.title_de, key }), 4200, undefined, 'receipt');
  ctx.events.emit('chronik:noted', { id: clue.id });
}

/** Has anything been examined in this save yet? Asked before a discovery is filed. */
function firstFind(ctx: GameContext): boolean {
  return !hasFind(ctx.state.state.inventory.clues, content.clues);
}

/** A thing examined (E, the tape, a debug call): filed, then a page for reading matter or a note. */
function found(ctx: GameContext, clue: ChronikClue): void {
  const candleInspection = clue.id === 'clue.k2.soll';
  const page = candleInspection || opensPage(clue, { firstFind: firstFind(ctx), firstEcho: false });
  const d = doDiscover(ctx, clue);
  if (d && clue.pickupReceipt_de) {
    ctx.ui.toast(clue.pickupReceipt_de, 2200, undefined, 'acknowledgement');
    ctx.events.emit('chronik:noted', { id: clue.id });
  } else if (page) showCard(ctx, clue, d, undefined, false, candleInspection);
  else if (d) note(ctx, clue);
}

function examine(ctx: GameContext, clue: ChronikClue): boolean {
  const st = statusOf(ctx, clue);
  if (st !== 'available' || !echoFree(clue)) return false;
  if (clue.kind === 'echo') return startEcho(ctx, clue);
  director?.finishAsHeard();
  found(ctx, clue);
  return true;
}

/**
 * A measuring clue (requires the Messen tool, `skill: 'kartograf:3'`) is found by measuring at its
 * place: a `measure:done` on its anchor room / building, or with the tape's middle inside its radius.
 */
function onMeasured(ctx: GameContext, m: { a: { x: number; z: number }; b: { x: number; z: number }; building?: string; room?: string }): void {
  const era = ctx.era.current;
  const mx = (m.a.x + m.b.x) / 2;
  const mz = (m.a.z + m.b.z) / 2;
  for (const c of content.clues.values()) {
    const req = c.requires?.skill;
    if (!req || !/^kartograf:3$/.test(req)) continue;
    const w = c.where;
    const eras = Array.isArray(w.era) ? w.era : [w.era];
    if (!eras.includes(era)) continue;
    const anchor = w.anchor ?? '';
    const anchorBuilding = anchor ? `KB-${anchor.split('/').pop()!.split('.')[0]}` : '';
    const onSpot =
      (!!m.room && (anchor === m.room || anchor.endsWith(`/${m.room}`))) ||
      (!!m.building && anchorBuilding === m.building) ||
      Math.hypot(mx - w.x, mz - w.z) <= (w.radius ?? 20);
    if (!onSpot || statusOf(ctx, c) !== 'available') continue;
    // let the field-book sheet with the figure show for a moment (game time), then the card
    measured = { clue: c, t: 1.2 };
    return;
  }
}

function startEcho(ctx: GameContext, clue: ChronikClue, scripted = false, automatic = scripted || clue.auto === true, heldAtStart = 0): boolean {
  if (!director || !echoFree(clue) || (!scripted && statusOf(ctx, clue) !== 'available')) return false;
  holding = null;
  ctx.ui.hud.prompt(null, undefined, 'chronik');
  promptKey = '';
  automaticEcho = automatic;
  const fullPlayback = clue.id === 'clue.k2.landremont' ||
    ctx.huntThreatActive?.() === true || ctx.ui.hud.acting?.('combat') === true || ctx.combatBossActive?.() === true;
  director.start(clue, fullPlayback, heldAtStart);
  return true;
}

function echoDone(ctx: GameContext, clue: ChronikClue, transcript: TranscriptLine[], walked = false): void {
  const sl = slice(ctx);
  // The first memory heard out opens its transcript as a page (it shows what the Chronik keeps);
  // later ones, one heard while walking on, and one with no speech in it are noted (R22-5).
  // Some older campaign saves only record their earlier chapters' memories as clue credits.
  const heardBefore = sl.echoes.length > 0 || ctx.state.state.inventory.clues.some((id) => {
    const earlier = content.clues.get(id);
    return earlier?.kind === 'echo' && !!earlier.chapter && earlier.chapter !== clue.chapter;
  });
  const page = !walked && opensPage(clue, { firstFind: false, firstEcho: !heardBefore, spoken: hasSpokenText(transcript) });
  if (!sl.echoes.includes(clue.id)) sl.echoes.push(clue.id);
  const d = doDiscover(ctx, clue);
  if (page) showCard(ctx, clue, d, transcript, automaticEcho);
  else note(ctx, clue);
}

// ---------------------------------------------------------------------------------------------
// case API (no board in play any more: old saves, story conditions and tests)

function fill(ctx: GameContext, caseId: string, entryId: string, blankId: string, nounId: string | null): boolean {
  const cs = content.cases.get(caseId);
  const e = cs?.entries.find((x) => x.id === entryId);
  const b = e?.blanks.find((x) => x.id === blankId) as ChronikBlank | undefined;
  if (!cs || !e || !b) return false;
  if (nounId !== null) {
    const n = content.nouns.get(nounId);
    if (!n || !ctx.state.state.inventory.nouns.includes(nounId) || !nounFits(b, n)) return false;
  }
  let changed = false;
  ctx.state.update((s) => {
    const p = progress(ctx, caseId);
    changed = setBlank(p, e, blankId, nounId);
    if (!changed) return;
    // gentle marks belong to the last check
    const sl = slice(ctx);
    if (sl.marks[caseId]) sl.marks[caseId] = sl.marks[caseId].filter((id) => id !== entryId);
    if (e.kind === 'reading') {
      const key = `reading.${caseId}.${entryId}`;
      const vals = p.readings[entryId] ?? {};
      if (entryComplete(p, e)) s.flags[key] = e.blanks.map((x) => vals[x.id]).join('+');
      else delete s.flags[key];
    }
  }, 'chronik');
  if (changed) {
    ctx.events.emit('chronik:fill', { caseId, entryId, blankId, nounId });
    ctx.save.autosave('chronik');
  }
  return changed;
}

function canConfirm(ctx: GameContext): boolean {
  return ctx.era.current === 'today' || !!ctx.state.state.flags['chronik.confirmAnywhere'];
}

function check(ctx: GameContext, caseId: string, force = false): (BatchResult & { blocked?: boolean }) | null {
  const cs = content.cases.get(caseId);
  if (!cs) return null;
  const p = progress(ctx, caseId);
  const r = evaluateBatch(cs, p);
  if (!force && !canConfirm(ctx)) return { ...r, correct: false, confirmed: [], blocked: true };
  if (!r.ready) return r;
  const sl = slice(ctx);
  if (r.correct) {
    let facts: string[] = [];
    ctx.state.update((s) => {
      // (two entries of one batch may reveal the same codex fact: one unlock)
      facts = [...new Set(applyBatch(cs, p, r))].filter((f) => !s.codex.facts.includes(f));
      for (const f of facts) s.codex.facts.push(f);
      sl.since = { clues: [], nouns: [], facts: [] };
      delete sl.marks[caseId];
    }, 'chronik');
    ctx.events.emit('chronik:batch', { caseId, correct: true, confirmed: [...r.confirmed] });
    for (const f of facts) ctx.events.emit('codex:unlocked', { factId: f });
    if (caseComplete(cs, p)) ctx.events.emit('chronik:case-complete', { caseId });
    ctx.save.autosave('chronik:batch', true);
  } else ctx.events.emit('chronik:batch', { caseId, correct: false, confirmed: [] });
  return r;
}

// ---------------------------------------------------------------------------------------------
// world: markers, target, prompt

/**
 * Round 2: a dialogue clue whose NPC stands in the world (npc feature, flag `npc.owns.<clueId>`)
 * is granted in the conversation ('clue:grant'): no marker, no E here.
 */
function npcOwnsTalk(ctx: GameContext, c: ChronikClue): boolean {
  return c.kind === 'dialogue' && ctx.state.state.flags[`npc.owns.${c.id}`] === true;
}

function refreshMarkers(ctx: GameContext): void {
  if (!markers) return;
  const era = ctx.era.current;
  const p = ctx.player.position;
  const e = env(ctx);
  const list: { clue: ChronikClue; status: ClueStatus }[] = [];
  const running = runningChapter(ctx);
  for (const c of content.clues.values()) {
    if (!clueEras(c).includes(era) || npcOwnsTalk(ctx, c)) continue;
    // a past chapter's clue left unfound: no marker any more (E on the spot still works)
    if (clueRetired(c, running)) continue;
    if (clueDistance(c, p.x, p.z) > MARKER_RANGE + c.where.radius) continue;
    list.push({ clue: c, status: statusOf(ctx, c, e) });
  }
  markers.sync(list);
}

function refreshTarget(ctx: GameContext): void {
  target = null;
  if (!clueInputAvailable(ctx)) return;
  const { x, z } = ctx.player.position;
  const nearby = ctx.content.cluesAt(x, z, ctx.era.current);
  if (!nearby.length) return;
  const e = env(ctx);
  const localEcho = nearby.some(({ id }) => {
    const clue = content.clues.get(id);
    return clue?.kind === 'echo' && echoInRoom(ctx, clue) &&
      ['available', 'needs-dark', 'needs-lantern', 'needs-scan'].includes(statusOf(ctx, clue, e));
  });
  const running = runningChapter(ctx);
  // Active objectives and the current chapter take priority. Within that tier, a small
  // distance margin prevents the prompt changing when the player turns at the object itself.
  const forwardX = -Math.sin(ctx.player.yaw);
  const forwardZ = -Math.cos(ctx.player.yaw);
  let bestRank = Infinity;
  let bestDistance = Infinity;
  let bestAim = -Infinity;
  for (const raw of nearby) {
    const c = content.clues.get(raw.id);
    if (!c || (localEcho && c.kind === 'echo' && !echoInRoom(ctx, c)) || c.requires?.skill === 'kartograf:3' || npcOwnsTalk(ctx, c) || !echoFree(c)) continue;
    const st = statusOf(ctx, c, e);
    if (st !== 'available' && st !== 'needs-lantern' && st !== 'needs-dark' && st !== 'needs-scan') continue;
    const other = running !== null && c.chapter !== undefined && c.chapter !== running ? 1 : 0;
    const objective = ctx.questClueActive?.(c.id) ? 0 : 2;
    const rank = other + objective;
    const dx = c.where.x - x;
    const dz = c.where.z - z;
    const distance = Math.hypot(dx, dz) / c.where.radius;
    const aim = distance <= 0.08 ? 1 : (dx * forwardX + dz * forwardZ) / Math.hypot(dx, dz);
    if (rank > bestRank || (rank === bestRank &&
        (distance > bestDistance + 0.08 || (distance >= bestDistance - 0.08 && aim <= bestAim)))) continue;
    bestRank = rank;
    bestDistance = distance;
    bestAim = aim;
    target = { clue: c, status: st };
  }
}

function syncNearMarker(ctx: GameContext): void {
  const id = target?.clue.id ?? null;
  if (id !== nearId) {
    nearId = id;
    markers?.setNear(id);
    if (id) nearTwinkle(ctx.audio);
  }
}

function startAutoEcho(ctx: GameContext): void {
  if (clueInputAvailable(ctx) && target?.clue.kind === 'echo' && target.clue.auto && target.status === 'available' && echoFree(target.clue)) startEcho(ctx, target.clue);
}

/** A memory only occupies its own interaction. Another clue can take over at any distance. */
function echoFree(clue: ChronikClue): boolean {
  const playing = director?.clue?.id;
  return playing !== clue.id &&
    !(playing === 'clue.k2.wache' && !director?.heard && clue.id === 'clue.k2.wachbuch');
}

function clueInputAvailable(ctx: GameContext): boolean {
  const story = ctx.state.state.systems.story;
  const facingPack = story?.active && story.beat === 'k4_12';
  return !facingPack && !shifting && !ctx.pause.paused && !ctx.player.frozen && ctx.input.enabled !== false && ctx.ui.modals.count === 0;
}

function clueHasInput(ctx: GameContext, clue: ChronikClue): boolean {
  const flags = ctx.state.state.flags;
  return !flags['e.owner'] && (ctx.questClueActive?.(clue.id) === true ||
    !(ctx.npcTalkAvailable?.() ?? flags['npc.near']));
}

function tapTarget(ctx: GameContext): ChronikClue | null {
  return target?.status === 'available' && target.clue.kind !== 'echo' && clueHasInput(ctx, target.clue)
    ? target.clue : null;
}

function prerequisiteText(ctx: GameContext, entry: NonNullable<typeof target>): string | null {
  if (entry.status === 'needs-scan') return ctx.t(`chronik.prompt.scan.${requiredScan(entry.clue)}`);
  if (entry.status === 'needs-lantern') return ctx.t('chronik.prompt.dark');
  if (entry.status === 'needs-dark') return ctx.t('chronik.prompt.light');
  return null;
}

function updatePrompt(ctx: GameContext): void {
  let key = '';
  let text = '';
  const objective = !!target && ctx.questClueActive?.(target.clue.id) === true;
  const release = director?.releaseHint;
  if (release && clueInputAvailable(ctx)) {
    key = actionLabel(ctx.input, 'listen', 0, 'KeyE');
    text = ctx.t(release === 'hold' ? 'chronik.prompt.keepListening' : 'chronik.prompt.releaseListening');
  } else if (ctx.input.touchMode && holding && echoFree(holding.clue) && clueInputAvailable(ctx)) {
    // Aktion owns the hold meter and stays visible until the attempt finishes.
    key = actionLabel(ctx.input, 'listen', 0, 'KeyE');
    text = ctx.t('chronik.prompt.listen');
  } else if (clueInputAvailable(ctx) && !holding && target && echoFree(target.clue) && clueHasInput(ctx, target.clue) &&
      (target.status !== 'available' || target.clue.kind !== 'echo' || !target.clue.auto)) {
    key = actionLabel(ctx.input, 'listen', 0, 'KeyE');
    if (target.status === 'needs-scan') {
      key = actionLabel(ctx.input, 'scan', 0, 'Digit2');
      text = prerequisiteText(ctx, target)!;
    } else if (target.status === 'needs-lantern' || target.status === 'needs-dark') {
      key = actionLabel(ctx.input, 'lantern', 0, 'KeyL');
      text = prerequisiteText(ctx, target)!;
    } else if (target.clue.kind === 'echo') {
      text = ctx.t(shortHold?.id === target.clue.id ? 'chronik.prompt.longer' : 'chronik.prompt.listen');
    } else {
      // an echo close by as well → offer both
      const echoNear = !!echoTargetNear(ctx, objective);
      text = echoNear ? ctx.t('chronik.prompt.both') : target.clue.prompt_de ?? ctx.t('chronik.prompt.examine');
    }
  }
  const k = `${key}|${text}|${objective}`;
  if (k === promptKey) return;
  if (key && objective) ctx.ui.hud.prompt(key, text, 'chronik', { objective: true });
  else if (key) ctx.ui.hud.prompt(key, text, 'chronik');
  else if (promptKey) ctx.ui.hud.prompt(null, undefined, 'chronik');
  promptKey = key ? k : '';
}

/** An outdoor echo's listening radius can overlap several floors indoors. */
function echoInRoom(ctx: GameContext, clue: ChronikClue): boolean {
  const room = ctx.state.state.flags['interior.room'];
  if (typeof room !== 'string' || !room) return false;
  const anchor = clue.where.anchor;
  const place = anchor ? ctx.world.roomAnchor?.(anchor) : null;
  return place ? place.roomId === room : anchor === room;
}

function echoTargetNear(ctx: GameContext, objectiveOnly = false): ChronikClue | null {
  const p = ctx.player.position;
  const nearby = ctx.content.cluesAt(p.x, p.z, ctx.era.current);
  for (const raw of nearby) {
    const clue = content.clues.get(raw.id);
    if (clue?.kind === 'echo' && echoInRoom(ctx, clue) && echoFree(clue) && statusOf(ctx, clue) === 'available') return clue;
  }
  const preferred = target?.clue;
  if (preferred?.kind === 'echo' && nearby.some((c) => c.id === preferred.id) &&
      echoFree(preferred) && statusOf(ctx, preferred) === 'available') return preferred;
  for (const raw of nearby) {
    const c = content.clues.get(raw.id);
    if (c?.kind === 'echo' && (!objectiveOnly || ctx.questClueActive?.(c.id)) &&
        echoFree(c) && statusOf(ctx, c) === 'available') return c;
  }
  return null;
}

// ---------------------------------------------------------------------------------------------

function installHooks(ctx: GameContext): void {
  const kq = window.kq;
  if (!kq || kq.chronik) return;
  const getClue = (id: string) => content.clues.get(id);
  kq.chronik = {
    open: (caseId) => ctx.events.emit('chronik:open', caseId ? { caseId } : {}),
    close: () => pausePageHandle('codex')?.close(),
    tab: () => ctx.events.emit('chronik:open', {}),
    grantAll: () => {
      for (const c of content.clues.values()) doDiscover(ctx, c, true);
    },
    fill: (c, e, b, n) => fill(ctx, c, e, b, n),
    check: (c, force) => check(ctx, c, force),
    solve: (caseId, n = Infinity) => {
      const cs = content.cases.get(caseId);
      const done: string[] = [];
      if (!cs) return done;
      for (const e of cs.entries) {
        if (done.length >= n) break;
        if (e.kind !== 'fact' || progress(ctx, caseId).confirmed.includes(e.id)) continue;
        for (const b of e.blanks) if (b.correct) fill(ctx, caseId, e.id, b.id, b.correct);
        done.push(e.id);
      }
      return done;
    },
    examine: (id) => {
      const c = getClue(id);
      if (!c) return false;
      if (c.kind === 'echo') return startEcho(ctx, c, true, false);
      found(ctx, c);
      return true;
    },
    listen: (id) => {
      const c = getClue(id);
      return !!c && startEcho(ctx, c, true);
    },
    skipEcho: () => director?.skip(),
    advanceEcho: (seconds) => {
      for (let t = 0; t < seconds && director?.active; t += 1 / 30) director.update(Math.min(1 / 30, seconds - t));
    },
    echo: () => ({ id: director?.clue?.id ?? null, ...(director?.progress ?? { t: 0, total: 0, line: -1 }) }),
    status: (id) => {
      const c = getClue(id);
      return c ? statusOf(ctx, c) : null;
    },
    target: () => target?.clue.id ?? null,
    markers: () => (markers ? markers.ids().map((id) => ({ id, status: markers!.statusOf(id), vis: markers!.visibility(id) })) : []),
    caught: () => ctx.events.emit('player:caught', { by: 'pack' }),
    stuck: (caseId, seconds) => {
      (slice(ctx).hints[caseId] ??= { stuck: 0, given: [] }).stuck = seconds;
      const sl = slice(ctx);
      if (!sl.seen.includes(caseId)) sl.seen.push(caseId);
    },
    slice: () => structuredClone(slice(ctx)),
    content: () => ({ clues: [...content.clues.keys()], cases: [...content.cases.keys()], facts: [...content.facts.keys()], nouns: [...content.nouns.keys()] }),
    isOpen: () => !!pausePageHandle('codex'),
  };
}

export default defineSystem({
  id: 'chronik',
  after: ['survey'],
  init(ctx) {
    ctxRef = ctx;
    ctx.chronikFullEcho = () => director?.fullPlayback === true;
    measured = null;
    target = null;
    promptKey = '';
    shifting = false;
    rondellWait = 0;
    rondellReminded = false;
    refreshIn = 0;
    clock = 0;
    nearId = null;
    const include = !hasRealContent(ctx.content.packs) || ctx.params.has('placeholder');
    content = buildContent(ctx.content.packs, include);
    ctx.chronikClaimsListen = () => clueInputAvailable(ctx) && !ctx.state.state.flags['e.owner'] &&
      (!!holding || (!!target && echoFree(target.clue) && ctx.questClueActive?.(target.clue.id) === true));
    ctx.chronikTapAvailable = () => {
      if (shifting || ctx.ui.modals.count > 0) return false;
      const { x, z } = ctx.player.position;
      const nearby = ctx.content.cluesAt(x, z, ctx.era.current);
      if (!nearby.length) return false;
      const e = env(ctx);
      return nearby.some(({ id }) => {
        const c = content.clues.get(id);
        return !!c && c.kind !== 'echo' && c.requires?.skill !== 'kartograf:3' && !npcOwnsTalk(ctx, c) && echoFree(c) && statusOf(ctx, c, e) === 'available';
      });
    };
    slice(ctx);
    markers = new ClueMarkers((x, z) => ctx.world.heightAt(x, z));
    ctx.scene.add(markers.group);
    // 'world:quiet' (the party): the clue markers hide, their state runs on underneath
    const quiet = hideWhileQuiet(ctx.events, markers.group);
    offs.push(() => quiet.dispose());
    hud = ctx.ui.layer('chronik-hud');
    hud.classList.remove('kq-hidden');
    hud.classList.add('ck-hud');
    hud.style.pointerEvents = 'none';
    holdRing = svg(`<svg class="ck-hold" viewBox="0 0 54 54" aria-hidden="true"><circle class="bg" cx="27" cy="27" r="22"/><circle class="fg" cx="27" cy="27" r="22" stroke-dasharray="138.2" stroke-dashoffset="138.2" transform="rotate(-90 27 27)"/></svg>`);
    hud.append(holdRing);
    director = new EchoDirector(ctx, (id) => content.echoLines.get(id) ?? [], hud, (clue, tr, walked) => echoDone(ctx, clue, tr, walked));

    const ev = ctx.events;
    offs.push(
      ev.on('lantern:toggle', () => (refreshIn = 0)),
      ev.on('era:change', () => {
        rondellWait = 0;
        rondellReminded = false;
        holding = null;
        target = null;
        updatePrompt(ctx);
        director?.finish(true);
        markers?.clear();
        refreshIn = 0;
      }),
      ev.on('shift:begin', () => {
        shifting = true;
        rondellWait = 0;
        holding = null;
        updatePrompt(ctx);
        director?.finish(true);
      }),
      ev.on('shift:done', () => {
        shifting = false;
        refreshIn = 0;
      }),
      ev.on('game:title', () => {
        holding = null;
        director?.finish(true);
        refreshIn = 0;
      }),
      ev.on('scan:mode', () => (refreshIn = 0)),
      ev.on('story:beat', () => (refreshIn = 0)),
      ctx.state.subscribe((_state, reason) => {
        if (reason !== 'load' && reason !== 'new') return;
        director?.finish(true);
        shifting = false;
        rondellWait = 0;
        rondellReminded = false;
        holding = null;
        measured = null;
        target = null;
        markers?.clear();
        refreshIn = 0;
      }),
      ev.on('echo:play', ({ id }) => {
        const c = content.clues.get(id);
        if (c && !shifting && clueEras(c).includes(ctx.era.current) && !ctx.state.state.inventory.clues.includes(id)) startEcho(ctx, c, true);
      }),
      // caught: the echo stops; nothing is lost any more (docs/ACTION-RPG.md §12)
      ev.on('player:caught', () => {
        holding = null;
        director?.finish(true);
        refreshIn = 0;
      }),
      // round 2: measuring clues (clue.k3.messen) are found with the tape
      ev.on('measure:done', (m) => onMeasured(ctx, m)),
      // round 2: npc conversations / story `grant` discover a clue without the card
      ev.on('clue:grant', ({ id, card }) => {
        const c = content.clues.get(id);
        if (!c) return;
        const d = doDiscover(ctx, c, !card);
        // story grant {card: true}: show the field-book card like an examined clue (newly found only)
        // (an authored page: it waits for its turn however long that takes)
        if (card && d) showCard(ctx, c, d, undefined, true, true);
      }),
    );
  },

  update(dt, ctx) {
    clock += dt;
    if (shifting) return;
    director?.update(dt);
    if (director?.releaseHint && (!ctx.input.isDown('listen') || ctx.input.wasCancelled('listen'))) {
      director.releaseListen(ctx.input.wasCancelled('listen') || !clueInputAvailable(ctx));
    }
    const memory = director?.clue;
    const pos = ctx.player.position;
    // If the next place needs the memory as a prerequisite, walking there counts as listening.
    // Clues that share the same spot still wait for the authored sequence. A memory that must be
    // seen whole (during danger) only ends at its own leash, never by this shortcut.
    if (memory && !director?.fullPlayback && clueDistance(memory, pos.x, pos.z) > memory.where.radius &&
        ctx.content.cluesAt(pos.x, pos.z, ctx.era.current).some((c) =>
          c.requires?.clues?.includes(memory.id) && !ctx.state.state.inventory.clues.includes(c.id))) {
      director?.finishAsHeard();
    }
    refreshTarget(ctx);
    startAutoEcho(ctx);
    const inp = ctx.input;
    const rondell = target?.clue.id === RONDELL_ECHO ? target.clue : null;
    const player = ctx.player.position;
    if (!rondell || !ctx.player.stats.lanternLit || ctx.ui.modals.count > 0 ||
        clueDistance(rondell, player.x, player.z) > rondell.where.radius) rondellWait = 0;
    else if (!rondellReminded && (rondellWait += dt) >= 3) {
      rondellReminded = true;
      ctx.events.emit('dialogue:say', {
        id: 'laub.k1.rondell-licht', speaker: 'laub', text: ctx.t('chronik.rondell.reminder'),
        until: { any: [{ lantern: false }, { leave: { x: rondell.where.x, z: rondell.where.z, r: rondell.where.radius } }, { not: { era: ctx.era.current } }] },
      });
    }
    if (measured && (measured.t -= dt) <= 0 && ctx.ui.modals.count === 0) {
      const c = measured.clue;
      measured = null;
      if (statusOf(ctx, c) === 'available') examine(ctx, c);
    }
    // E: tap = examine, hold = listen (when both are near, the tap waits for the release)
    const pressE = inp.wasPressed('listen');
    if (shortHold) {
      shortHold.left -= dt;
      if (pressE || shortHold.left <= 0 || target?.clue.id !== shortHold.id) shortHold = null;
    }
    if (!clueInputAvailable(ctx)) {
      holding = null;
      updatePrompt(ctx);
      return;
    }
    const objective = !!target && ctx.questClueActive?.(target.clue.id) === true;
    if (pressE && target && clueHasInput(ctx, target.clue)) {
      const blocked = prerequisiteText(ctx, target);
      if (blocked) {
        inp.consumePress('listen');
        ctx.ui.feedback?.(blocked);
      }
    }
    if ((pressE || (inp.wasPressed('interact') && inp.locked)) && target?.status === 'available' &&
        clueHasInput(ctx, target.clue)) {
      const echo = pressE ? echoTargetNear(ctx, objective) : null;
      const tap = tapTarget(ctx);
      if (echo) {
        inp.consumePress('listen');
        holding = { t: 0, clue: echo, tap };
      } else if (tap && examine(ctx, tap)) {
        if (pressE) inp.consumePress('listen');
        refreshTarget(ctx);
      }
    }
    if (holding) {
      const attempt = holding;
      const stillNear = clueDistance(attempt.clue, player.x, player.z) <= attempt.clue.where.radius &&
        statusOf(ctx, attempt.clue) === 'available' && echoFree(attempt.clue);
      if (!stillNear || !clueHasInput(ctx, attempt.clue) || inp.wasCancelled('listen')) holding = null;
      else if (!inp.isDown('listen')) {
        holding = null;
        if (attempt.tap && tapTarget(ctx) === attempt.tap && examine(ctx, attempt.tap)) refreshTarget(ctx);
        else if (attempt.t > 0) shortHold = { id: attempt.clue.id, left: 2.2 };
      } else {
        attempt.t += dt;
        if (attempt.t >= HOLD_SECONDS && startEcho(ctx, attempt.clue, false, false, attempt.t)) refreshTarget(ctx);
      }
    }
    // The hold meter replaces the prompt while E is down: a waiting page must not open into the
    // hold and take the listen (CI chapter-k4 „cart echo“; a card never swallows a prompted press).
    if (listenHeld !== (holding !== null)) ctx.ui.cards.hold('chronik-listen', (listenHeld = holding !== null));
    updatePrompt(ctx);
  },

  frame(dt, ctx) {
    installHooks(ctx);
    const cam = ctx.camera;
    const collider = ctx.world.collider;
    if ((director?.active || (clueCard && !clueCard.closed)) && !ctx.cinematic?.cameraOwner && collider?.cameraHits) {
      clearMemoryLens(cam, ctx.player.position, (x, z, r, y) => collider.cameraHits(x, z, r, y));
    }
    chronikUniforms.uPix.value = ctx.renderer.domElement.height / (2 * Math.tan((cam.fov * Math.PI) / 360));
    chronikUniforms.uMotion.value = ctx.settings.state.reducedMotion ? 0.35 : 1;
    refreshIn -= dt;
    if (refreshIn <= 0) {
      refreshIn = 0.2;
      refreshMarkers(ctx);
    }
    refreshTarget(ctx);
    syncNearMarker(ctx);
    startAutoEcho(ctx);
    markers?.frame(dt);
    director?.frame(ctx.pause.paused ? 0 : dt);
    updatePrompt(ctx);
    // Touch shows the same simulation progress on Aktion.
    ctx.ui.hud.promptProgress?.('chronik', (holding?.t ?? 0) / HOLD_SECONDS);
    // hold-to-listen ring
    if (holdRing) {
      const show = !ctx.input.touchMode && !!holding?.clue && holding.t > 0.08;
      holdRing.classList.toggle('show', show);
      const fg = holdRing.querySelector('.fg') as SVGCircleElement | null;
      fg?.setAttribute('stroke-dashoffset', String(138.2 * (1 - Math.min(1, (holding?.t ?? 0) / HOLD_SECONDS))));
    }
  },

  dispose() {
    for (const off of offs.splice(0)) off();
    director?.dispose();
    clueCard = null;
    shortHold = null;
    holding = null;
    listenHeld = false;
    markers?.dispose();
    hud?.remove();
    if (ctxRef) {
      delete ctxRef.chronikTapAvailable;
      delete ctxRef.chronikClaimsListen;
      delete ctxRef.chronikFullEcho;
      if (window.kq) delete window.kq.chronik;
    }
    ctxRef = null;
  },
});
