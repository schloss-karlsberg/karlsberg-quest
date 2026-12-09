/**
 * Review of the round-twenty tour package, from hand play on a production build: what the unit
 * tests of the package did not reach (tests/tour-first-minutes.test.ts has the rest).
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import tourJson from '../content/story/00-tour.story.json';
import '../src/systems/contracts';
import { SHIMMER_FILL } from '../src/systems/fx/stage/tour-shimmer';
import { FIGHT_PROMPT_ACTIONS } from '../src/systems/story';
import type { Action, StoryFile } from '../src/systems/story/types';
import { Hud } from '../src/ui/hud';

const tour = tourJson as unknown as StoryFile;
const ROOT = new URL('../', import.meta.url).pathname;

/** A DOM stub with a working class list (the Hud toggles classes on its prompt). */
class El {
  className = '';
  parent: El | null = null;
  readonly children: El[] = [];
  readonly style = { setProperty: (_key: string, _value: string) => {} };
  readonly dataset: Record<string, string> = {};
  private readonly classes = new Set<string>();
  readonly classList = {
    add: (...c: string[]) => c.forEach((x) => this.classes.add(x)),
    remove: (...c: string[]) => c.forEach((x) => this.classes.delete(x)),
    toggle: (c: string, on?: boolean) => {
      const want = on ?? !this.classes.has(c);
      if (want) this.classes.add(c);
      else this.classes.delete(c);
      return want;
    },
    contains: (c: string) => this.classes.has(c),
  };
  constructor(readonly text = '') {}
  get textContent(): string { return this.text + this.children.map((c) => c.textContent).join(''); }
  get childElementCount(): number { return this.children.length; }
  get firstElementChild(): El | null { return this.children[0] ?? null; }
  get firstChild(): El | null { return this.children[0] ?? null; }
  append(...kids: (El | string)[]): void { for (const k of kids) this.appendChild(typeof k === 'string' ? new El(k) : k); }
  appendChild(kid: El): El {
    kid.remove();
    kid.parent = this;
    this.children.push(kid);
    return kid;
  }
  remove(): void {
    if (!this.parent) return;
    this.parent.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = null;
  }
  replaceChildren(...kids: El[]): void {
    for (const k of [...this.children]) k.remove();
    this.append(...kids);
  }
  setAttribute(): void {}
  removeAttribute(): void {}
  toggleAttribute(): void {}
  hasAttribute(): boolean { return false; }
  addEventListener(): void {}
  querySelector(): null { return null; }
  querySelectorAll(): El[] { return []; }
  find(test: (el: El) => boolean): El | undefined {
    if (test(this)) return this;
    for (const c of this.children) {
      const hit = c.find(test);
      if (hit) return hit;
    }
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('Node', El);
  vi.stubGlobal('document', {
    addEventListener() {},
    querySelector: () => null,
    querySelectorAll: () => [],
    documentElement: new El(),
    createElement: (tag: string) => (tag === 'template' ? { content: { firstElementChild: new El() } } : new El()),
    createTextNode: (text: string) => new El(text),
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the first fight teaches its controls on screen', () => {
  it('marks a fight prompt so the combat HUD keeps it, and only that one', () => {
    const hud = new Hud();
    const prompt = (hud.el as unknown as El).find((el) => el.className === 'kq-prompt')!;
    hud.prompt('Maus links', 'Zuschlagen: den Nebelling treffen', 'story', { fight: true });
    expect(prompt.classList.contains('show')).toBe(true);
    expect(prompt.classList.contains('kq-prompt--fight')).toBe(true);
    hud.prompt('E', 'Mit Liese sprechen', 'story');
    expect(prompt.classList.contains('kq-prompt--fight')).toBe(false);
  });

  it('lets a marked prompt through the in-combat rule that hides the others', () => {
    const css = readFileSync(`${ROOT}src/ui/styles.css`, 'utf8');
    expect(css).toMatch(/body\.kq-in-combat \.kq-prompt\.show \{\s*opacity: 0;/);
    expect(css).toMatch(/body\.kq-in-combat \.kq-prompt\.show\.kq-prompt--fight \{\s*opacity: 1;/);
  });

  it('counts every fighting prompt of the tour as a fight prompt', () => {
    const prompts = tour.beats.flatMap((b) => [...(b.enter ?? []), ...(b.on ?? []).flatMap((r) => r.do)])
      .filter((a): a is Extract<Action, { do: 'prompt' }> => a.do === 'prompt' && (a.action === 'attack' || a.action === 'dodge'));
    expect(prompts.length).toBeGreaterThanOrEqual(2);
    for (const p of prompts) expect(FIGHT_PROMPT_ACTIONS.has(p.action!)).toBe(true);
  });
});

describe('the training floor stays in the tour', () => {
  it('lifts combat.training and the probe group when the tour is left mid-fight', () => {
    const flags = Object.assign({}, ...(tour.leave ?? []).filter((a) => a.do === 'flag').map((a) => (a as { set: Record<string, unknown> }).set));
    expect(flags).toHaveProperty('combat.training', null);
    expect(tour.leave).toContainEqual(expect.objectContaining({ do: 'enemy', op: 'despawn', group: 'tour.probe' }));
  });
});

describe('the station-1 shimmer reads as an outline', () => {
  it('keeps the fill faint under the strokes (it read as three white boxes over the trunks)', () => {
    expect(SHIMMER_FILL).toBeLessThanOrEqual(0.2);
  });
});

describe('the Aktion label rule of the validator', () => {
  it('measures only prompts whose text labels the Aktion button', async () => {
    const { validateStories } = await import('../src/systems/story/validate');
    const long = 'Ausweichen, wenn er sich duckt';
    const warnings = (prompt: Record<string, unknown>) => validateStories([{
      file: 'x.story.json',
      story: { chapter: 'x', title_de: 'X', start: 'a', beats: [{ id: 'a', title_de: 'A', enter: [{ do: 'prompt', text: long, touch: long, ...prompt }], complete: { timer: 1 } }] } as unknown as StoryFile,
    }]).warnings.filter((i) => /Aktion button/.test(i.message));
    expect(warnings({ action: 'dodge' })).toHaveLength(0);
    expect(warnings({ action: 'attack' })).toHaveLength(0);
    expect(warnings({})).toHaveLength(1);
    expect(warnings({ action: 'interact' })).toHaveLength(1);
  });
});

describe('the tour story validates without touch-label warnings', () => {
  it('keeps every Aktion label of the tour within the button', async () => {
    const { validateStories } = await import('../src/systems/story/validate');
    const out = validateStories([{ file: '00-tour.story.json', story: tour }]);
    expect(out.warnings.filter((w) => /Aktion button/.test(w.message)).map((w) => w.message)).toEqual([]);
  });
});
