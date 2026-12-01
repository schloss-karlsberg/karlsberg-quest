import { h } from './dom';

interface Notice {
  text: string;
  left: number;
  /** An award came up: it stays until its time is up (a caption or title no longer hides it). */
  started?: boolean;
}

/**
 * A short response to input, or an award that needs to be read during play.
 *
 * An award does not come up until it can stay, and once it is up it is shown whole for its full
 * time, once (round-twelve retest F-A2: „Wegvorrat eingepackt“ showed in five slices between the
 * Strohmann's telegraph captions). It waits while a boss title, a story card or a combat caption
 * holds the band (`titleUp`); while it waits or shows (`awardPending`) the combat system keeps the
 * boss from starting a new attack and holds back new captions, so the first moment the band is
 * free is long enough. A response to the player's input goes in front of an award; it too waits
 * while a combat caption has the band and then shows whole. A full-screen cover (a page, the pause
 * menu, a curtain) stops the clocks.
 */
export class ActionNotices {
  readonly el = h('div.kq-action-notice', { role: 'status' });
  private response: Notice | null = null;
  private readonly awards: Notice[] = [];
  private shown: Notice | null = null;

  constructor(
    private readonly covered: () => boolean,
    private readonly titleUp: () => boolean,
    /** A combat caption holds the band: a response waits for it too, then shows whole. */
    private readonly captionUp: () => boolean = () => false,
  ) {
    this.el.hidden = true;
  }

  /** An award waits for the band or is on screen. */
  get awardPending(): boolean {
    return this.awards.length > 0;
  }

  feedback(text: string, ms: number): void {
    if (this.response?.text === text) return;
    this.response = { text, left: ms / 1000 };
    this.render();
  }

  award(text: string, ms: number): void {
    this.awards.push({ text, left: ms / 1000 });
    // The same update that grants the reward can still create the boss title.
    // Let the next frame decide whether there is room.
  }

  tick(dt: number, suspended: boolean): void {
    const previous = this.shown;
    this.render();
    if (suspended || !previous || previous !== this.shown) return;
    previous.left -= dt;
    if (previous.left > 0) return;
    if (previous === this.response) this.response = null;
    else this.awards.shift();
    this.render();
  }

  clear(): void {
    this.response = null;
    this.awards.length = 0;
    this.render();
  }

  private render(): void {
    if (!this.shown && !this.response && this.awards.length === 0) return;
    const head = this.awards[0] ?? null;
    // a started award keeps its place; a new one starts only while nothing holds the band
    const award = head && (head.started || !this.titleUp()) ? head : null;
    const response = this.response && (this.response.started || !this.captionUp()) ? this.response : null;
    if (response) response.started = true;
    const next = this.covered() ? null : response ?? award;
    if (next === head && head) head.started = true;
    if (this.shown === next) return;
    this.shown = next;
    this.el.hidden = !next;
    this.el.textContent = next?.text ?? '';
  }
}
