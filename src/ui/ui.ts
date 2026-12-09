import './styles.css';
import './hud-restyle.css';
import { ActionNotices } from './actionNotices';
import { BossBand } from './bossBand';
import { h } from './dom';
import { presentUi, tickUiGameTime } from './gameClock';
import { CardDirector, subtitlesCoverToast, type NoticeKind } from './cards';
import { Hud } from './hud';
import { LoaderView, LoadingRequests } from './loader';
import { ModalManager } from './modal';

/**
 * UI facade on the GameContext (`ctx.ui`):
 *   ctx.ui.hud.prompt('E', 'Lauschen')   ctx.ui.hud.subtitle('Laub', '…')   ctx.ui.toast('…')
 *   ctx.ui.modals.open({ title, body, actions })
 *   ctx.ui.layer('chronik')  → a full-screen container element a feature can fill (kept below modals)
 *   ctx.ui.cards.claim('reward') / .modal('clue:x', open)  → one card or notice at a time (./cards.ts)
 */
export class UI {
  readonly root: HTMLElement;
  readonly hud = new Hud();
  readonly modals: ModalManager;
  readonly loading: LoadingRequests;
  /** One card or notice at a time, held during fights and conversations (./cards.ts). */
  readonly cards: CardDirector;
  readonly actionNotices: ActionNotices;
  /** The phone boss band's measured parts: caption edge and the pill stepping back (./bossBand.ts). */
  readonly bossBand: BossBand;
  private readonly layers = new Map<string, HTMLElement>();

  constructor(parent: HTMLElement, compass: SVGSVGElement, private readonly requestRender: () => void) {
    this.root = h('div.kq-root');
    const loader = LoaderView.inGame(compass);
    this.loading = new LoadingRequests(loader);
    this.root.append(this.hud.el, loader.el);
    parent.append(this.root);
    this.modals = new ModalManager(this.root);
    this.actionNotices = new ActionNotices(
      () => this.modals.count > 0 || !!this.root.querySelector('.kq-title:not(.kq-hidden):not(.fade-out), .kqs-curtain.kqs-down, .kqt-travel-curtain') ||
        document.documentElement.hasAttribute('data-kq-rotate'),
      // An award (a reward line) waits for a boss title, a story card and a combat telegraph
      // caption: they share the centre band on a phone (round-eleven retest F-Z1, „Wurf!“).
      () => !!this.root.querySelector('.kqc-title, .kqs-card, .kqc-tell > span:not(.gone)'),
      // On a phone the caption and the notice share the one slot under the boss bar (round twelve).
      () => !!this.root.querySelector('.kqc-tell > span:not(.gone)'),
    );
    this.root.append(this.actionNotices.el);
    this.bossBand = new BossBand(this.actionNotices.el, () => this.root);
    this.hud.afterFit = () => this.bossBand.fit();
    this.cards = new CardDirector(this.hud, this.modals, () => this.hud.promptFree() ? null : this.hud.promptOwner());
    // a chapter title card holds the slot from the frame it is added until its fade is over (TASK-085:
    // „Stufe IX“ came up over „Der Steinbruch“)
    this.cards.extraHold = () => !!document.querySelector(
      '.kq-title:not(.kq-hidden):not(.fade-out), .kqs-card, .kqs-curtain.kqs-down, .kqs-choice-card.kqs-show, .kqt-travel-curtain, html[data-kq-rotate]',
    );
    this.cards.dialogueOpen = () => !!document.querySelector('.kqs-dlg.kqs-show');
    this.cards.pickupsCovered = () => !!this.cards.dialogueOpen?.() &&
      subtitlesCoverToast(document.documentElement.hasAttribute('data-kq-touch'), window.innerHeight, 1);
    this.cards.toastHold = () =>
      subtitlesCoverToast(document.documentElement.hasAttribute('data-kq-touch'), window.innerHeight, this.hud.subtitleLines);
  }

  toast(text: string, ms?: number, onShow?: () => string | null, kind?: NoticeKind, valid?: () => boolean): void {
    this.cards.enqueueToast(text, ms, onShow, kind, valid);
    this.requestRender();
  }

  feedback(text: string, ms = 2200): void {
    this.actionNotices.feedback(text, ms);
    this.requestRender();
  }

  actionAward(text: string, ms: number): void {
    this.actionNotices.award(text, ms);
    this.requestRender();
  }

  /**
   * One fixed update of game time for the shared UI clocks: the HUD's action linger (a fight's
   * +3 s), the card slot (gap, soft holds, toasts) and the action notices. Called from the fixed
   * update after the systems, never per rendered frame. `paused`: no clock moves.
   */
  tickGameTime(dt: number, paused: boolean): void {
    tickUiGameTime(this, dt, paused);
  }

  /** Per rendered frame: a toast or notice steps aside for a page and back; no clock moves. */
  present(paused: boolean): void {
    presentUi(this, paused);
  }

  /** A named overlay container for a feature (created on first use, hidden by default). */
  layer(id: string): HTMLElement {
    let el = this.layers.get(id);
    if (!el) {
      el = h('div.kq-layer.kq-hidden', { dataset: { layer: id } });
      el.style.position = 'fixed';
      el.style.inset = '0';
      el.style.zIndex = '15';
      this.root.append(el);
      this.layers.set(id, el);
    }
    return el;
  }

  add(el: HTMLElement): void {
    this.root.append(el);
  }
}
