/** Pure rules of the „Etwas sagen“ key: the shuffle and when a press does nothing. */

/**
 * Random order without repeats: every item once, then a new shuffle that never starts with the
 * item just drawn.
 */
export class ShuffleBag<T> {
  private left: T[] = [];
  private last: T | undefined;

  constructor(private readonly items: readonly T[], private readonly random: () => number = Math.random) {}

  next(): T | undefined {
    if (!this.left.length) this.refill();
    const item = this.left.shift();
    this.last = item;
    return item;
  }

  private refill(): void {
    const bag = [...this.items];
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [bag[i], bag[j]] = [bag[j]!, bag[i]!];
    }
    if (bag.length > 1 && bag[0] === this.last) bag.push(bag.shift()!);
    this.left = bag;
  }
}

export interface SayState {
  /** Touch mode: the extra is desktop only. */
  touch: boolean;
  paused: boolean;
  /** A menu or page is open, or gameplay input is off. */
  menu: boolean;
  /** A story line or bark is on screen or waiting. */
  dialogue: boolean;
  /** Any other voice is audible (an echo, a murmur). */
  voice: boolean;
  /** Cinematic, ending, inline choice, staged controls or a quiet world. */
  scene: boolean;
  echo: boolean;
  conversation: boolean;
  photo: boolean;
  /** A memorial place, where nobody jokes (docs/design/tour/player-voice.md). */
  memorial: boolean;
}

/** Why the key does nothing now (and why a running line stops), or null. */
export function sayBlocked(s: SayState): keyof SayState | null {
  return (Object.keys(s) as (keyof SayState)[]).find((key) => s[key]) ?? null;
}
