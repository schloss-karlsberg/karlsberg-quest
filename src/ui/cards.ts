/**
 * Card discipline (docs/ACTION-RPG.md §10): one card or HUD notice on screen at a time.
 *
 * The clue page, quest payout, level-up, standalone skill unlock and HUD toast share the slot.
 * A card that does not get it waits in its own
 * queue; nothing stacks. While a fight, a chase, a boss reveal, the curtain or an NPC conversation
 * is on, the slot is *held*: no card comes up (a card already up steps aside — its own CSS — and
 * its clock stops). A quest payout uses the side dock during ordinary combat and patrol watch,
 * after an open page or card and the quest’s own hand-in dialogue have finished.
 *
 * A card or notice does not come up until it can stay, and once it is up it is shown whole
 * (round-twelve retest F-A1): soft reasons (a line being spoken or about to start, a pack out) and
 * the dialogue box keep a waiting card back but never push one that is up aside, and a card waiting
 * for the slot does not take it from a notice on screen. Only what covers the screen or takes the
 * player's input (a fight, a page, a menu, a curtain or title card, a conversation) still puts an
 * up card aside, its clock stopped.
 *
 *   ctx.ui.cards.claim('reward')   → true while this card may be on screen (call every frame)
 *   ctx.ui.cards.release('reward') → the card went away; the next one may come
 *   ctx.ui.cards.modal('clue:…', open) → a modal card: opens when the slot is free, one at a time
 *   ctx.ui.cards.hold('talk', on)  → extra hold reasons (the NPC panel); the HUD's action reasons hold too
 *
 * A field-book page is something the player asked for (E on a clue, an echo heard out): it goes in
 * front of a slide-in card, which steps aside (`held`) and comes back when the page is read.
 *
 * Tokens are free strings; the kind is the part before the first ':' (tests read `visible()`).
 *
 * Every clock here (the gap between cards, soft holds and their linger, the dialogue wait, a toast's
 * reading time) runs on game time: `tick(dt)` is called from the fixed update, after the systems
 * have published their prompts. Rendered frames never age a card, so the timing is the same at
 * 60 fps, on a slow software renderer and under `?manual` stepping (where a frame is drawn only on
 * request). A paused game stops every clock; `present()` from a rendered frame only re-checks
 * what is visible.
 */
import type { EventBus } from '../core/events';
import type { Hud } from './hud';
import type { ModalHandle, ModalManager } from './modal';

interface QueuedModal {
  token: string;
  open: () => ModalHandle;
  background?: () => boolean;
}

/** Seconds between one card leaving and the next one coming (the eye needs a beat). */
export const CARD_GAP = 0.35;
/** A soft hold (a line being spoken, a hunt) keeps cards back this long after it ends. */
export const SOFT_LINGER = 1.2;
/**
 * Longest a soft reason keeps a waiting card back in one go (s): a chain of lines must not bury it.
 * The soft reason can release between lines or once the line changes.
 */
export const SOFT_MAX = 8;
/** The soft reason for a line being spoken (story): past SOFT_MAX cards wait for a break in it. */
export const SOFT_LINE = 'dialogue';
/** The soft reason for a line about to start (story): a card waits for it rather than being talked over. */
export const SOFT_NEXT = 'line-due';
/** How long waiting notices give an uninterrupted story dialogue box the screen. */
const DIALOGUE_NOTICE_WAIT = 12;

/** How long (s) a priority card's vain claim counts as waiting (it asks again on every update; longer than CARD_GAP). */
const PRIORITY_ASK_S = 0.5;

/** Tallest viewport (CSS px) that uses the short touch layout of touch.css (`max-height: 500px`). */
export const SHORT_LAYOUT_MAX_H = 500;

/**
 * On a short touch layout (a landscape phone) the level and skill cards share the band under the
 * dialogue with the subtitle box, and there is no free spot for either one beside the other
 * (TASK-074). While a caption or subtitle line is up there, the card steps aside (its clock stops)
 * and comes back when the line has gone, like it does for the floating stick. Desktop and taller
 * touch layouts keep both on screen.
 */
export function captionCoversCard(touch: boolean, viewportH: number, captionLines: number): boolean {
  return touch && viewportH <= SHORT_LAYOUT_MAX_H && captionLines > 0;
}

/**
 * The same band problem for a toast (TASK-085): on a short touch layout a long tip in the notice
 * dock reaches down to the subtitle box („Laufschritt …“ over „Vögel zwitschern.“), so it waits
 * while any line is in the box, spoken or a sound caption. Taller layouts keep them apart.
 */
export function subtitlesCoverToast(touch: boolean, viewportH: number, subtitleLines: number): boolean {
  return touch && viewportH <= SHORT_LAYOUT_MAX_H && subtitleLines > 0;
}

export type NoticeKind = 'routine' | 'instruction' | 'award' | 'pickup' | 'receipt' | 'acknowledgement';
const routineNotice = (kind: NoticeKind) => kind === 'routine' || kind === 'instruction';

const RECEIPT_DIALOGUE_WAIT = 3;
const RECEIPT_MAX_AGE = 20;
const acknowledgement = (toast: Toast | undefined | null) => toast?.kind === 'acknowledgement';
const receipt = (toast: Toast | undefined | null) => toast?.kind === 'receipt' || acknowledgement(toast);
const priorityToast = (toast: Toast | undefined | null) => toast?.kind === 'pickup' || receipt(toast);

interface Toast {
  text: string;
  left: number;
  kind: NoticeKind;
  queuedAt: number;
  coveredFor?: number;
  /** Resolve the text at display time, or return null to discard a stale notice. */
  onShow?: () => string | null;
  /** The instruction still applies to the player's current location or state. */
  valid?: () => boolean;
}

export class CardDirector {
  /** The non-modal card or notice on the slot. */
  private owner: string | null = null;
  private dismissOwner: (() => void) | null = null;
  private toast: Toast | null = null;
  /** The toast on the slot is on screen (not stepped aside). */
  private toastVisible = false;
  /** When (clock) a priority card last asked for the slot in vain (−1: none waiting). */
  private askedAt = -1;
  /** When (clock) the level card last asked for the slot without having it (−1: never). */
  private levelAskedAt = -1;
  private overdueLevelAt = -1;
  /** An overdue level may take the next free slot once a payout has had its turn. */
  private payoutServedLevel = false;

  private get overdueLevelWaiting(): boolean {
    return this.overdueLevelAt >= 0 && this.clock - this.overdueLevelAt <= PRIORITY_ASK_S;
  }

  /**
   * Nothing is on the slot and nothing waits for it: no card, no notice, no page, and no priority
   * card that asked in the last moment. The story's `notices: "clear"` condition reads it, so a
   * chapter can show its completion whole before the next chapter's card (round twenty, R20-3).
   */
  get idle(): boolean {
    return this.owner === null && this.modalOwner === null && this.queue.length === 0 &&
      this.toast === null && this.toasts.length === 0 && !this.priorityWaiting;
  }

  /** Routine tips may be queued when the story needs to advance after a notice. */
  get storyIdle(): boolean {
    const owner = this.owner === 'toast' && !this.toastVisible ? null : this.owner;
    return owner === null && this.modalOwner === null && this.queue.length === 0 &&
      (this.toast === null || routineNotice(this.toast.kind)) &&
      !this.toasts.some((toast) => !routineNotice(toast.kind)) && !this.priorityWaiting;
  }

  /**
   * A priority card (reward, level, skill, quest banner) asked for the slot within the last update
   * or so: card systems ask on every update while they wait. A routine notice then lets it go first
   * instead of taking the slot and being pushed out again.
   */
  private get priorityWaiting(): boolean {
    return this.askedAt >= 0 && this.clock - this.askedAt <= PRIORITY_ASK_S;
  }
  private readonly toasts: Toast[] = [];
  /** The modal page open now (it goes in front of a slide-in card). */
  private modalOwner: string | null = null;
  private modalHandle: ModalHandle | null = null;
  private readonly queue: QueuedModal[] = [];
  private readonly holds = new Set<string>();
  private gap = 0;
  /** A screen that covers the card or notice, such as a title card or a curtain. */
  extraHold: (() => boolean) | null = null;
  /**
   * Keeps tips and unseen receipts back while the subtitle box needs the band. A receipt
   * already on screen keeps reading time when a later caption arrives.
   */
  toastHold: (() => boolean) | null = null;
  pickupsCovered: (() => boolean) | null = null;
  /**
   * A climax beat is running (the story sets it from the beat's `climax`): the level card, the
   * payout card and a standalone skill card do not come up until it is over. One that is up
   * already stays and is shown whole. Pages, toasts and quest banners are not affected.
   */
  climax = false;
  /** A story dialogue box is on screen. */
  dialogueOpen: (() => boolean) | null = null;
  /** A patrol cue is giving the player an instruction. Deferred tips keep their full reading time. */
  patrolReading = false;
  /**
   * A quest payout waits to be shown (the quests system). The level card it pays for goes after
   * it: cause before effect, and „Aufgabe erfüllt“ stays within its few seconds of the turn-in
   * (train 29 play check: a level card first put the payout 6–8 s behind the closed page).
   */
  rewardWaiting: (() => boolean) | null = null;
  private dialogueWait = 0;
  private dialogueYielded = false;
  private readonly requestedCards = new Set<string>();

  constructor(
    private readonly hud: Pick<Hud, 'inAction' | 'showToast' | 'holdToast' | 'closeToast'> & Partial<Pick<Hud, 'receiptBlocked'>>,
    private readonly modals: Pick<ModalManager, 'count'>,
    private readonly worldPromptOwner?: () => string | null,
  ) {}

  private readonly sources = new Map<string, () => unknown[]>();

  /**
   * A card kind that can ride along on another card (the skills system offers its waiting unlock
   * cards; the level card takes them: one card, not two).
   */
  source(kind: string, fn: (() => unknown[]) | null): void {
    if (fn) this.sources.set(kind, fn);
    else this.sources.delete(kind);
  }

  /** Take what `kind` has waiting (empties it there). */
  drain<T>(kind: string): T[] {
    return (this.sources.get(kind)?.() ?? []) as T[];
  }

  /** An extra reason that keeps cards back (the NPC conversation: 'talk'; an echo; the Festsaal). */
  hold(reason: string, on: boolean): void {
    if (on) this.holds.add(reason);
    else if (this.holds.delete(reason)) this.pump(); // a page that waited on it opens now
  }

  /**
   * A soft reason (playtest round 5: the level card came up over Laub's line and over a sneak): it
   * keeps the slide-in cards (reward, level, skill) back — a card up steps aside — but not a page the
   * player asked for (E on a clue). Released, it lingers `SOFT_LINGER` s, so a card does not pop
   * up in the breath between two lines.
   */
  soft(reason: string, on: boolean, line?: unknown): void {
    if (reason === SOFT_LINE) {
      // A change is a boundary even for a low-priority line that does not activate the soft hold.
      const key = line ?? undefined;
      if (this.lineKey !== undefined && key !== this.lineKey) this.lineTurned = true;
      this.lineKey = key;
    }
    if (on) this.softs.set(reason, Infinity);
    else if (this.softs.get(reason) === Infinity) this.softs.set(reason, this.clock + SOFT_LINGER);
  }

  private lineKey: unknown = undefined;
  /** The line on screen gave way to the next one since the last tick. */
  private lineTurned = false;

  private readonly softs = new Map<string, number>();
  private clock = 0;

  /** Since when (clock) the soft reasons have held without a break (−1: not holding). */
  private softSince = -1;
  /** Past SOFT_MAX a break between two lines came: the cards may show for the rest of this spell. */
  private softReleased = false;

  private get softRaw(): boolean {
    for (const v of this.softs.values()) if (v > this.clock) return true;
    return false;
  }

  private get softBusy(): boolean {
    if (this.softReleased) return false;
    for (const [reason, until] of this.softs) {
      if (until > this.clock && !(reason === SOFT_LINE && this.dialogueYielded)) return true;
    }
    return false;
  }

  /** A line is on screen now (not only lingering after one). */
  private get lineUp(): boolean {
    return this.softs.get(SOFT_LINE) === Infinity;
  }

  /** Past SOFT_MAX the soft hold lets go at the first moment no line is on screen (tick, clear). */
  private updateSoftRelease(): void {
    if (!this.softRaw) this.softReleased = false;
    else if (!this.softReleased && this.softSince >= 0 && this.clock - this.softSince >= SOFT_MAX && (!this.lineUp || this.lineTurned)) this.softReleased = true;
  }

  private get dialogueHeld(): boolean {
    return !this.dialogueYielded && !!this.dialogueOpen?.();
  }

  private updateDialogueWait(dt: number): void {
    const waiting = this.requestedCards.size > 0 || this.toast !== null || this.toasts.length > 0;
    if (!this.dialogueOpen?.() || !waiting) {
      this.dialogueWait = 0;
      this.dialogueYielded = false;
    } else {
      this.dialogueWait += dt;
      // Keep the slot available while this backlog drains. The next line can start normally.
      if (this.lineTurned && this.dialogueWait >= DIALOGUE_NOTICE_WAIT) this.dialogueYielded = true;
    }
  }

  /** Is the slot held (fight, chase, reveal, being knocked down, conversation …)? */
  private get busy(): boolean {
    return this.holds.size > 0 || this.hud.inAction;
  }

  /**
   * Must a slide-in card stay off the screen now? With no card up: any reason (hard, soft, the
   * dialogue box, a pickup first). For the card up: only what covers the screen or takes the
   * player's input (`screenHeld`) and a pickup in front of it — a line starting or the dialogue box
   * opening never makes it flicker out and back (round-twelve retest F-A1).
   */
  get held(): boolean {
    if (this.owner === 'reward') return this.rewardScreenHeld;
    if (this.owner === 'level') return this.levelScreenHeld;
    if (this.owner !== null) return this.screenHeld || priorityToast(this.toast) ||
      (!this.toast && this.toasts[0]?.kind === 'pickup');
    return this.keptBack;
  }

  /** What keeps a card that is not up yet back. */
  private get keptBack(): boolean {
    return this.hardHeld || this.softBusy || this.pickupWaiting;
  }

  /** What puts a card that is up aside: the screen is covered or the player's input is taken. */
  get screenHeld(): boolean {
    return this.busy || this.screenCovered;
  }

  /** Payouts use the side dock during ordinary combat and patrol watch. */
  get rewardScreenHeld(): boolean {
    return this.screenCovered || this.holds.size > 0 || (this.hud.receiptBlocked ?? this.hud.inAction);
  }

  private get levelScreenHeld(): boolean {
    // Passive echo playback is a caption, which leaves the level dock free on desktop.
    // The active listen gesture and short-phone caption band still hold their own lanes.
    const action = this.hud.receiptBlocked ?? this.hud.inAction;
    return this.screenCovered || action || [...this.holds].some((hold) => hold !== 'echo');
  }

  private get screenCovered(): boolean {
    return this.modalOwner !== null || this.modals.count > 0 || !!this.extraHold?.();
  }

  private get pickupWaiting(): boolean {
    return priorityToast(this.toast ?? this.toasts[0]);
  }

  private get hardHeld(): boolean {
    return this.busy || this.modalOwner !== null || this.modals.count > 0 || !!this.extraHold?.() || this.dialogueHeld;
  }

  /** Why it is held (tests / debug). */
  holdReasons(): string[] {
    const reasons = [...this.holds, ...[...this.softs].filter(([, v]) => v > this.clock).map(([k]) => `soft:${k}`)];
    if (this.hud.inAction) reasons.push('action');
    if (this.extraHold?.()) reasons.push('story');
    if (this.climax) reasons.push('climax');
    if (this.dialogueHeld) reasons.push('dialogue-box');
    if (this.pickupWaiting) reasons.push('pickup');
    if (this.queue.length && !this.nextModal()) reasons.push('world-prompt');
    return reasons;
  }

  /** The token on screen now (null: none). */
  get showing(): string | null {
    return this.modalOwner ?? (priorityToast(this.toast) && this.owner !== 'reward' ? 'toast' : this.owner);
  }

  /**
   * A non-modal card asks for the slot. True when it owns it (keep showing) or just got it.
   * A card that already owns the slot keeps it while held (it steps aside itself).
   * Quest notices and unlock cards can take the slot from a routine toast.
   */
  claim(token: string, dismiss?: () => void, levelOverdue = false, payoutInClimax = false): boolean {
    if (this.climax && this.owner !== token && (token === 'level' || (token === 'reward' && !payoutInClimax) || token === 'skill')) return false;
    const priority = token === 'skill' || token === 'level' || token === 'reward' || token === 'quest-banner';
    if (priority) this.requestedCards.add(token);
    if (token === 'level' && this.owner !== 'level') {
      this.levelAskedAt = this.clock;
      if (this.owner === 'reward') this.payoutServedLevel = true;
      if (levelOverdue) this.overdueLevelAt = this.clock;
    }
    if (this.owner === token) {
      // The touch UI can switch on while the card shows (a touch laptop's first tap): follow it.
      this.dismissOwner = dismiss ?? null;
      return true;
    }
    // A waiting level card goes before a skill unlock and takes it along (one card, level first):
    // whichever asked first after a fight's hold used to win (round twenty, R20-3).
    const levelFirst = (token === 'skill' && this.levelAskedAt >= 0 && this.clock - this.levelAskedAt <= PRIORITY_ASK_S) ||
      (!this.climax && this.overdueLevelWaiting && (token === 'quest-banner' ||
        (token === 'reward' && this.payoutServedLevel)));
    const reward = token === 'reward';
    // Give a pickup or inspection its immediate receipt before starting a new payout.
    const acknowledgementFirst = reward && (this.toastVisible && acknowledgement(this.toast) ||
      !this.toast && acknowledgement(this.toasts[0]) && !this.rewardScreenHeld && !this.toastHold?.());
    // A queued page that cannot open during ordinary combat leaves the payout lane free.
    const pageFirst = (!reward || !this.busy) && this.nextModal();
    const levelFirstWindow = token === 'level' && levelOverdue;
    const rewardFirst = token === 'level' && !this.payoutServedLevel && !this.rewardScreenHeld && !!this.rewardWaiting?.();
    const held = reward ? this.rewardScreenHeld : levelFirstWindow ? this.levelScreenHeld : this.keptBack;
    if (this.gap > 0 || held || pageFirst || levelFirst || rewardFirst || acknowledgementFirst) {
      if (priority) this.askedAt = this.clock;
      return false;
    }
    // A visible receipt has the rest of its reading window. Other notices still yield to a
    // payout and keep their remaining time. Skill and level cards only take a free slot.
    const receiptReading = this.toast?.kind === 'receipt' && this.toastVisible;
    if (reward && receiptReading) return false;
    if (levelFirstWindow && this.toastVisible && priorityToast(this.toast)) return false;
    const replacesToast = this.owner === 'toast' && priority && (reward || !this.toastVisible ||
      (levelFirstWindow && this.toast?.kind === 'routine'));
    if (this.owner !== null && !replacesToast) {
      if (priority) this.askedAt = this.clock;
      return false;
    }
    if (priority) this.askedAt = -1;
    if (replacesToast || (reward && this.toast)) this.holdToastView(true);
    this.owner = token;
    if (token === 'reward' && this.requestedCards.has('level')) this.payoutServedLevel = true;
    if (token === 'level') {
      this.overdueLevelAt = -1;
      this.payoutServedLevel = false;
    }
    this.dismissOwner = dismiss ?? null;
    return true;
  }

  /** Dismiss only the notice the player can currently see. */
  dismissNotice(): boolean {
    if (priorityToast(this.toast) && this.toastVisible) {
      this.closeToast();
      return true;
    }
    if (!this.dismissOwner || this.held) return false;
    this.dismissOwner();
    return true;
  }

  enqueueToast(text: string, ms = 2600, onShow?: () => string | null, kind: NoticeKind = 'routine', valid?: () => boolean): void {
    this.pruneToasts();
    if (valid?.() === false) return;
    const sameNotice = (toast: Toast) => toast.text === text && toast.kind === kind && !!toast.valid === !!valid;
    if (this.toast && sameNotice(this.toast)) return;
    const queued = this.toasts.find(sameNotice);
    if (queued) {
      if (onShow) queued.onShow = onShow;
      queued.valid = valid;
      return;
    }
    const notice = { text, left: ms / 1000, onShow, kind, valid, queuedAt: this.clock };
    if (priorityToast(notice)) {
      // A pickup goes ahead of routine notices and keeps their remaining reading time.
      if (this.toast && !priorityToast(this.toast) &&
          !(this.toast.kind === 'instruction' && this.toastVisible)) {
        this.toasts.unshift(this.toast);
        this.holdToastView(true);
        this.closeToast();
      }
      const firstNonPickup = this.toasts.findIndex((toast) => acknowledgement(notice) ? !acknowledgement(toast) : !priorityToast(toast));
      this.toasts.splice(firstNonPickup < 0 ? this.toasts.length : firstNonPickup, 0, notice);
    } else this.toasts.push(notice);
    if (this.toasts.length > 6) {
      // The limit applies to routine toasts. A burst of awards may fill the slot's queue.
      const routine = this.toasts.findIndex((toast) => toast.kind === 'routine');
      if (routine >= 0) this.toasts.splice(routine, 1);
    }
  }

  private readonly closeToast = () => {
    if (priorityToast(this.toast) && this.owner === null) this.gap = CARD_GAP;
    this.toast = null;
    this.toastVisible = false;
    this.hud.closeToast();
    this.release('toast');
  };

  private holdToastView(held: boolean): void {
    this.toastVisible = !held && this.toast !== null;
    this.hud.holdToast(held);
  }

  private pruneToasts(): void {
    for (let i = this.toasts.length - 1; i >= 0; i--) {
      const toast = this.toasts[i]!;
      if (toast.valid?.() === false || (receipt(toast) && this.clock - toast.queuedAt >= RECEIPT_MAX_AGE)) {
        this.toasts.splice(i, 1);
      }
    }
    if (this.toast?.valid?.() === false) this.closeToast();
  }

  /** Remove a queued or visible toast when its instruction no longer applies. */
  discardToast(text: string): void {
    const queued = this.toasts.findIndex((toast) => toast.text === text);
    if (queued >= 0) this.toasts.splice(queued, 1);
    if (this.toast?.text === text) this.closeToast();
  }

  /** At an era change, retire a pickup that reached the HUD. Queued pickups still need to show. */
  retireShownPickup(): void {
    if (this.toast?.kind === 'pickup') this.closeToast();
  }

  clearToasts(): void {
    this.toasts.length = 0;
    if (this.toast) this.closeToast();
  }

  private tickToast(dt: number, suspended: boolean): void {
    const pickupsCovered = this.pickupsCovered?.() === true;
    for (let i = this.toasts.length - 1; i >= 0; i--) {
      const queued = this.toasts[i]!;
      if (queued.kind !== 'pickup') continue;
      queued.coveredFor = pickupsCovered ? (queued.coveredFor ?? 0) + dt : 0;
      if (queued.coveredFor >= queued.left) this.toasts.splice(i, 1);
    }
    const next = this.toast ?? this.toasts[0];
    const pickup = priorityToast(next);
    const subtitlesCover = !!this.toastHold?.();
    const covered = !pickup && subtitlesCover;
    // Routine advice waits for the conversation to finish, including when a required
    // card has been allowed through at a line boundary.
    const adviceWaits = (next?.kind === 'routine' && this.patrolReading) ||
      (!!next && routineNotice(next.kind) && !!this.dialogueOpen?.());
    // On a short touch layout the right column below the skills holds crouch, prone and the Aktion
    // pill, so a receipt keeps the notice dock and waits there while subtitles fill the band. The
    // wait does not age it: it shows in the next gap instead of being dropped (review of TASK-240).
    if (receipt(next) && subtitlesCover && !this.toast) {
      for (const toast of this.toasts) if (receipt(toast)) toast.queuedAt += dt;
    }
    const priorityHeld = this.owner === 'reward' || this.owner === 'level' || (receipt(next)
      ? this.screenCovered || this.holds.size > 0 || (this.hud.receiptBlocked ?? this.hud.inAction) || (subtitlesCover && !this.toast) ||
        (!this.toast && !acknowledgement(next) && this.dialogueHeld && this.clock - next!.queuedAt < RECEIPT_DIALOGUE_WAIT)
      : this.hardHeld || (next?.kind === 'pickup' && pickupsCovered));
    if (!this.toast) {
      if (suspended) return;
      // A pickup puts a slide-in card aside without taking away the card's ownership.
      const mayShow = pickup ? !priorityHeld && (this.climax || !this.overdueLevelWaiting) : !covered && !adviceWaits && this.toasts.length > 0 && !this.priorityWaiting && this.claim('toast', this.closeToast);
      if (mayShow) {
        this.toast = this.toasts.shift()!;
        const text = this.toast.onShow ? this.toast.onShow() : this.toast.text;
        if (text === null) this.closeToast();
        else {
          // An interrupted notice has already validated and resolved its text once.
          this.toast.onShow = () => text;
          if (receipt(this.toast)) this.hud.showToast(text, 'receipt');
          else this.hud.showToast(text);
          this.toastVisible = true;
        }
      }
      return;
    }
    // Resume an interrupted toast only when it can be seen, leaving the slot free meanwhile.
    if (!pickup && this.owner !== 'toast') {
      if (!suspended && !covered && !adviceWaits && !this.priorityWaiting && this.claim('toast', this.closeToast)) this.holdToastView(false);
      return;
    }
    const held = pickup ? priorityHeld : this.held || covered;
    this.holdToastView(held);
    if (held || suspended) return;
    this.toast.left -= dt;
    if (this.toast.left <= 0) this.closeToast();
  }

  /** The card is gone: the slot frees after a short gap. */
  release(token: string): void {
    this.requestedCards.delete(token);
    if (token === 'level') {
      this.overdueLevelAt = -1;
      this.payoutServedLevel = false;
    }
    if (this.modalOwner !== null && this.modalOwner === token) {
      this.modalOwner = null;
      this.modalHandle = null;
      this.gap = CARD_GAP;
    } else if (this.owner === token) {
      this.owner = null;
      this.dismissOwner = null;
      this.gap = CARD_GAP;
    }
  }

  /** A modal card (it pauses the game): opened at once when the slot is free, else queued. */
  modal(token: string, open: () => ModalHandle, background?: () => boolean): void {
    this.queue.push({ token, open, background });
    this.pump();
  }

  /** A particular page owns the slot or is still waiting for it. */
  hasModal(token: string): boolean {
    return this.modalOwner === token || this.queue.some((page) => page.token === token);
  }

  /** Modal cards waiting (tests). */
  get pending(): number {
    return this.queue.length;
  }

  /**
   * One fixed update of game time (`dt` s), after the systems' updates. `suspended` (the game is
   * paused, the tab hidden): no clock moves and no new card or toast comes up.
   */
  tick(dt: number, suspended = false): void {
    if (suspended) dt = 0;
    this.clock += dt;
    for (const [k, v] of this.softs) if (v <= this.clock) this.softs.delete(k);
    if (!this.softRaw) this.softSince = -1;
    else if (this.softSince < 0) this.softSince = this.clock;
    this.updateSoftRelease();
    this.updateDialogueWait(dt);
    // A paused frame's re-check must not eat the boundary the next update is due to see.
    if (!suspended) this.lineTurned = false;
    if (this.gap > 0) this.gap = Math.max(0, this.gap - dt);
    if (this.modalHandle?.closed) this.release(this.modalOwner ?? '');
    this.pruneToasts();
    this.pump(true);
    this.tickToast(dt, suspended);
  }

  /**
   * Per rendered frame: only what is visible follows the screen (a toast steps aside for a page or
   * menu and back when it closes). No clock moves and no card or toast comes up. A waiting page
   * opens only while the game is paused: a frame drawn on request during play (a teleport,
   * `?manual`) must not open a page before the next fixed update has published its prompts.
   */
  present(paused = false): void {
    if (this.modalHandle?.closed) this.release(this.modalOwner ?? '');
    if (paused) {
      // A paused screen (the pause menu under a page) is the beat between two pages, and the
      // player cannot act: the next page the player asked for may open over it now.
      this.gap = 0;
      this.pump(true);
    }
    this.tickToast(0, true);
  }

  private pump(afterPrompts = false): void {
    // Check background pages after the gameplay systems have published this frame's prompts.
    const next = this.nextModal();
    if (!next || (next.background?.() && (!afterPrompts || this.modals.count > 0 || this.owner === 'reward')) ||
        this.modalOwner !== null || this.gap > 0 || this.busy || this.extraHold?.()) return;
    this.queue.splice(this.queue.indexOf(next), 1);
    this.modalOwner = next.token;
    const handle = next.open();
    this.modalHandle = handle;
    if (handle.closed) {
      this.release(next.token);
      return;
    }
    // every way out (OK, Escape, the backdrop, closeAll) goes through the handle's close
    const close = handle.close.bind(handle);
    handle.close = () => {
      close();
      this.release(next.token);
    };
  }

  private nextModal(): QueuedModal | undefined {
    const prompt = this.worldPromptOwner?.();
    return this.queue.find((page) => !page.token.startsWith('clue:') ||
      !prompt || (prompt !== 'npc' && !page.background?.()));
  }

  /** Forget everything (a new game, a load). */
  clear(): void {
    this.queue.length = 0;
    this.clearToasts();
    this.owner = null;
    this.dismissOwner = null;
    this.modalOwner = null;
    this.modalHandle = null;
    this.gap = 0;
    this.softs.clear();
    this.softSince = -1;
    this.softReleased = false;
    this.lineKey = undefined;
    this.lineTurned = false;
    this.dialogueWait = 0;
    this.dialogueYielded = false;
    this.requestedCards.clear();
    this.levelAskedAt = -1;
    this.overdueLevelAt = -1;
    this.payoutServedLevel = false;
    this.askedAt = -1;
    this.toastVisible = false;
  }

  /** The kinds of cards and notices visible in the DOM now (tests: never more than one). */
  static visible(): string[] {
    if (typeof document === 'undefined') return [];
    const out: string[] = [];
    const vis = (sel: string) =>
      [...document.querySelectorAll<HTMLElement>(sel)].some((el) => {
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.05 && r.width > 2 && r.height > 2;
      });
    if (vis('[data-testid="chronik-card"]')) out.push('clue');
    if (vis('.kqq-reward:not(.kq-notice-out):not([hidden])')) out.push('reward');
    if (vis('.kq-toast:not(.kq-notice-out):not([hidden])')) out.push('toast');
    if (vis('.kqp-card:not(.kqp-out):not(.kqp-held)')) out.push('level');
    if (vis('.kqk-card:not(.kqk-out):not(.kqk-held)')) out.push('skill');
    if (vis('.kqs-choice-card.kqs-show')) out.push('choice');
    return out;
  }
}

/** Keep the shared slot held across the whole shift, including any gap in dialogue. */
export function bindShiftNotices(events: EventBus, cards: CardDirector): void {
  const release = () => cards.hold('shift', false);
  events.on('shift:begin', () => cards.hold('shift', true));
  events.on('era:change', () => cards.retireShownPickup());
  events.on('shift:done', release);
  events.on('save:loaded', release);
}
