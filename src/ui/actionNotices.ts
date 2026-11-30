import { h } from './dom';

interface Notice {
  text: string;
  left: number;
}

/** A short response to input, or an award that needs to be read during play. */
export class ActionNotices {
  readonly el = h('div.kq-action-notice', { role: 'status' });
  private response: Notice | null = null;
  private readonly awards: Notice[] = [];
  private shown: Notice | null = null;

  constructor(
    private readonly covered: () => boolean,
    private readonly titleUp: () => boolean,
  ) {
    this.el.hidden = true;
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
    const next = this.covered() ? null : this.response ?? (this.titleUp() ? null : this.awards[0] ?? null);
    if (this.shown === next) return;
    this.shown = next;
    this.el.hidden = !next;
    this.el.textContent = next?.text ?? '';
  }
}
