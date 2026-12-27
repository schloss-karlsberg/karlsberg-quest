import type { SaveManager } from '../core/save';
import { t } from '../i18n';
import { h } from './dom';
import type { BootLoader } from './loader';
import { showStudio } from './studio';
import { newsUnseen, versionLabel } from './news';

type TitleStart = 'new' | 'continue' | 'extra';

export interface TitleCallbacks {
  params?: URLSearchParams;
  save: Pick<SaveManager, 'availability' | 'readRaw' | 'load' | 'enabled' | 'storageUnavailable'>;
  onStart(mode: TitleStart): void;
  onLicences(): void;
  /** „Neuigkeiten“ (release notes); call `title.refreshNews()` once they were seen. */
  onNews?(): void;
  confirm(text: string): Promise<boolean>;
  /** Extra entries for the current saves. A successful action continues into the game. */
  extraActions?(): TitleAction[];
  continueDetails?(): string;
}

/**
 * Extension points for features (the story system installs them at init): the new-game flow
 * (content warning, name entry, tour map) and the settings page. Without hooks the
 * title starts a new game directly.
 */
export interface TitleHooks {
  /** Render into `host`. Resolve false to cancel, or return a callback to apply choices at start. */
  beforeNewGame?(host: HTMLElement): Promise<boolean | (() => void)>;
  openSettings?(): void;
}
export interface TitleAction {
  label: string;
  testid: string;
  details?: string;
  run(): boolean;
}
export const titleHooks: TitleHooks = {};

/** Title screen: a compass and menu over the slowly drifting world. */
export class TitleScreen {
  readonly el: HTMLElement;
  private readonly page: HTMLElement;
  private readonly startBtn: HTMLButtonElement;
  private readonly startDetails: HTMLElement;
  private readonly continueRow: HTMLElement;
  private readonly newBtn: HTMLButtonElement;
  private readonly saveStatus: HTMLElement;
  private readonly settingsBtn: HTMLButtonElement;
  private readonly extrasEl: HTMLElement;
  private readonly newsBadge: HTMLElement;
  private busy = false;
  private hideTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly cb: TitleCallbacks, private readonly loader?: BootLoader) {
    this.startBtn = h('button.kq-btn.primary.kq-hidden', { disabled: true, 'data-testid': 'title-continue', 'aria-describedby': 'kq-continue-details', onclick: () => this.start('continue') }, t('title.continue'));
    this.startDetails = h('small.kq-hidden', { id: 'kq-continue-details', 'data-testid': 'title-continue-details' });
    this.continueRow = h('div', [this.startBtn, this.startDetails]);
    this.newBtn = h('button.kq-btn', { disabled: true, 'data-testid': 'title-new', onclick: () => this.newGame() }, t('title.newGame'));
    this.saveStatus = h('p.kq-hidden', { role: 'status', 'data-testid': 'title-save-status' });
    this.updateStartActions(this.offersSavedGames && cb.save.availability() === 'readable');
    this.settingsBtn = h('button.kq-btn', { 'data-testid': 'title-settings', onclick: () => titleHooks.openSettings?.() }, t('pause.settings'));
    this.extrasEl = h('div.kq-title-extras.kq-hidden');
    this.renderExtras(cb.save.readRaw());
    this.newsBadge = h('span.kq-news-badge', { 'aria-label': t('news.unseen'), title: t('news.unseen') });
    const newsBtn = h('button.kq-link.kq-news-link', { 'data-testid': 'title-news', onclick: () => cb.onNews?.() }, [h('span', t('title.news')), this.newsBadge]);
    this.refreshNews();
    const [name, subtitle] = t('game.title').split(' ');
    this.page = h('div.kq-title-page', [
      h('div.kq-rose', { 'aria-hidden': 'true' }),
      h('h1', { 'aria-label': t('game.title') }, [name, ' ', h('span', subtitle)]),
      h('p.note', t('title.headphones')),
      this.saveStatus,
      h('div.actions', [this.continueRow, this.newBtn, this.extrasEl, this.settingsBtn]),
      h('details.controls', [h('summary', t('pause.controls')), h('p', t('title.hint'))]),
      h('div.kq-title-links', [newsBtn, h('button.kq-link', { onclick: () => cb.onLicences() }, t('title.licences'))]),
      h('p.kq-title-version', { 'data-testid': 'title-version' }, versionLabel()),
    ]);
    // Holding the key that skipped the studio credit must not click the button focus lands on.
    const onkeydown = (event: KeyboardEvent) => {
      if (event.repeat && (event.key === 'Enter' || event.key === ' ') && (event.target as Element).closest('button, a, summary')) event.preventDefault();
    };
    this.el = h('div.kq-title', { 'data-testid': 'title', onkeydown }, this.page);
  }

  /** Move the first-paint loader only once the title is connected, keeping its viewport position. */
  adoptLoader(): void {
    if (!this.loader) return;
    this.el.append(this.loader.el);
    showStudio(this.el, this.page, () => {
      if (!this.newBtn.disabled) this.focusStart();
    });
  }

  /** Show or hide the „neu“ badge on „Neuigkeiten“ (newest notes not opened yet). */
  refreshNews(): void {
    this.newsBadge.classList.toggle('kq-hidden', !newsUnseen());
  }

  setReady(): void {
    const autosave = this.cb.save.readRaw();
    const availability = this.cb.save.availability();
    const canContinue = this.offersSavedGames && availability === 'readable';
    const unreadable = availability === 'unreadable';
    this.busy = false;
    this.startBtn.disabled = !canContinue;
    this.newBtn.disabled = false;
    this.loader?.hide();
    this.startBtn.textContent = t('title.continue');
    this.newBtn.textContent = t('title.newGame');
    this.updateStartActions(canContinue);
    const storageUnavailable = this.cb.save.storageUnavailable;
    this.saveStatus.textContent = unreadable ? t('title.unreadableSave') : storageUnavailable ? t('save.unavailable') : '';
    this.saveStatus.classList.toggle('kq-hidden', !unreadable && !storageUnavailable);
    this.settingsBtn.classList.toggle('kq-hidden', !titleHooks.openSettings);
    this.renderExtras(autosave);
    this.focusStart();
  }

  private focusStart(): void {
    if (!this.page.inert && !this.el.inert && (document.activeElement === document.body || this.el.contains(document.activeElement))) {
      (this.startBtn.disabled ? this.newBtn : this.startBtn).focus();
    }
  }

  private get offersSavedGames(): boolean {
    const params = this.cb.params;
    return !params?.has('nosave') && !params?.has('fresh');
  }

  /** Lay out Continue before first paint too, so the buttons do not move under the pointer. */
  private updateStartActions(canContinue: boolean): void {
    this.continueRow.classList.toggle('kq-hidden', !canContinue);
    this.startBtn.classList.toggle('kq-hidden', !canContinue);
    const details = canContinue ? this.cb.continueDetails?.() ?? '' : '';
    this.startDetails.textContent = details;
    this.startDetails.classList.toggle('kq-hidden', !details);
    this.newBtn.classList.toggle('primary', !canContinue);
  }

  private renderExtras(autosave: string | null): void {
    const list = this.offersSavedGames ? this.cb.extraActions?.() ?? [] : [];
    this.extrasEl.replaceChildren(
      ...list.map((a) =>
        h('div', [h('button.kq-btn', {
          disabled: this.newBtn.disabled,
          'data-testid': a.testid,
          ...(a.details ? { 'aria-describedby': `${a.testid}-details` } : {}),
          onclick: async () => {
            if (this.busy || this.newBtn.disabled) return;
            this.busy = true;
            try {
              await this.startAfterSaveCheck('extra', autosave, () => {
                try {
                  return a.run();
                } catch (err) {
                  console.error('[title] action failed', err);
                  return false;
                }
              });
            } finally {
              this.busy = false;
            }
          },
        }, a.label), ...(a.details
          ? [h('small', { id: `${a.testid}-details`, 'data-testid': `${a.testid}-details` }, a.details)]
          : [])]),
      ),
    );
    this.extrasEl.classList.toggle('kq-hidden', !list.length);
  }

  private async newGame(): Promise<void> {
    if (this.busy || this.newBtn.disabled) return;
    this.busy = true;
    try {
      const approved = this.cb.save.enabled ? this.cb.save.readRaw() : null;
      if (approved !== null && !(await this.cb.confirm(t('title.confirmNew')))) {
        this.setReady();
        return;
      }
      let go: boolean | (() => void) = false;
      if (titleHooks.beforeNewGame) {
        this.page.inert = true;
        try {
          go = await titleHooks.beforeNewGame(this.el);
        } catch (err) {
          console.error('[title] new-game flow failed', err);
        } finally {
          this.page.inert = false;
        }
        if (!go) {
          this.setReady();
          return;
        }
      }
      await this.startAfterSaveCheck('new', approved, () => {
        if (typeof go === 'function') go();
        return true;
      });
    } finally {
      this.busy = false;
    }
  }

  private async startAfterSaveCheck(mode: 'new' | 'extra', approved: string | null, prepare: () => boolean): Promise<void> {
    // Another tab can write after the title appears, during setup, or during confirmation.
    while (this.cb.save.enabled) {
      const current = this.cb.save.readRaw();
      if (current === null || current === approved) break;
      if (!(await this.cb.confirm(t(mode === 'new' ? 'title.confirmNew' : 'title.confirmReplay')))) {
        this.setReady();
        return;
      }
      approved = current;
    }
    if (prepare()) this.start(mode);
    else this.setReady();
  }

  private start(mode: TitleStart): void {
    if (this.newBtn.disabled) return;
    if (mode === 'continue') {
      if (this.busy || this.startBtn.disabled) return;
      if (!this.cb.save.load()) {
        this.setReady();
        return;
      }
    }
    this.startBtn.disabled = true;
    this.newBtn.disabled = true;
    this.cb.onStart(mode);
  }

  show(): void {
    this.cancelHide();
    this.el.inert = false;
    this.el.classList.remove('fade-out', 'kq-hidden');
    this.setReady();
  }

  hide(instant = false): void {
    this.cancelHide();
    this.el.inert = true;
    if (instant) this.el.classList.add('kq-hidden');
    else {
      this.el.classList.add('fade-out');
      this.hideTimer = setTimeout(() => {
        this.hideTimer = undefined;
        this.el.classList.add('kq-hidden');
      }, 950);
    }
  }

  private cancelHide(): void {
    clearTimeout(this.hideTimer);
    this.hideTimer = undefined;
  }
}
