/**
 * Touch wording for story prompts (kq-mobile phone tests): a prompt whose text names the mouse or
 * keys carries a `touch` text (shown in touch mode, read at render time), short enough for the
 * Aktion button. The validator checks the field.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { storyPromptKey } from '../src/ui/actionLabel';
import { DEFAULT_BINDINGS } from '../src/player/input';
import { touchPromptCopy, touchPromptIcon } from '../src/player/touchMap';
import type { Action, PromptAction, StoryFile } from '../src/systems/story/types';
import { validateStories } from '../src/systems/story/validate';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TOUR = JSON.parse(readFileSync(`${ROOT}content/story/00-tour.story.json`, 'utf8')) as StoryFile;

/** Every action anywhere in a story file (enter / exit / reactions / choice options). */
function actions(f: StoryFile): Action[] {
  const out: Action[] = [];
  const walk = (list: Action[] | undefined) => {
    for (const a of list ?? []) {
      out.push(a);
      if (a.do === 'choice') for (const o of a.options) walk(o.then);
    }
  };
  for (const r of f.on ?? []) walk(r.do);
  for (const b of f.beats) {
    walk(b.enter);
    walk(b.exit);
    for (const r of b.on ?? []) walk(r.do);
  }
  return out;
}

const DESKTOP = /\b(Maus|Maustaste|LMB|RMB|Leertaste|Shift|klicken|Klick)\b|\b[A-Z]: |\(in der Luft: F/;

describe('story prompts on a touch screen', () => {
  const prompts = actions(TOUR).filter((a): a is PromptAction => a.do === 'prompt' && !!a.text);

  it('every tour prompt that names mouse or keys has a short touch text without them', () => {
    const desktop = prompts.filter((p) => p.key || DESKTOP.test(p.text!));
    // Three keyed prompts; the fourth, „E bei Gerold: zuhören“ (t2), became a call to talk
    // (`prompt {npc}`), whose E prompt is the person's own (round-twelve retest F-A3).
    expect(desktop.length).toBeGreaterThanOrEqual(3);
    expect(actions(TOUR).some((a) => a.do === 'prompt' && a.npc === 'imhoff' && !a.text && !a.key)).toBe(true);
    for (const p of desktop) {
      expect(p.touch, p.text!).toBeTruthy();
      expect(p.touch!).not.toMatch(DESKTOP);
      // An interact prompt's text labels the Aktion button (22 characters); a stick prompt has no
      // button and wraps in the phone prompt lane (two short lines at 640×360).
      const onButton = touchPromptIcon(p.key ?? null, p.touch) === 'interact';
      expect(p.touch!.length, p.touch).toBeLessThanOrEqual(onButton ? 22 : 48);
    }
  });

  it('the first prompt teaches walking with the stick and looking by swiping on touch (R13-4)', () => {
    const first = prompts.find((p) => p.key === 'W A S D')!;
    expect(first.touch).toBe('Links ziehen: gehen · Rechts wischen: umsehen');
    // the stick and the swipe, named as the touch controls name them („Umsehen“, the stick hint)
    expect(first.touch).toMatch(/gehen/);
    expect(first.touch).toMatch(/wischen: umsehen/);
    // no button answers it: the line sits in the prompt lane, already capitalised
    expect(touchPromptIcon(first.key!, first.touch)).toBeNull();
    expect(touchPromptCopy(first.touch!)).toBe(first.touch);
    // the keyboard text leaves the mouse to the click-to-look chip above it (round twenty, R20-10:
    // two mouse hints stood on screen at once)
    expect(first.text).toBe('Zum Gehen halten');
    // the swipe is practised at the next stop
    expect(prompts.find((p) => p.key === 'Maus')?.touch).toMatch(/^Wischen/);
  });

  it('tells touch players to move the stick all the way forward to sprint', () => {
    expect(prompts.find((p) => p.key === 'Umschalt')?.touch).toBe('Zum Rennen ganz vor');
  });

  it('uses the active walking and running bindings and keeps the hints off touch buttons', () => {
    const walk = prompts.find((p) => p.action === 'forward')!;
    const sprint = prompts.find((p) => p.action === 'sprint')!;
    const input = {
      touchMode: false,
      bindings: { ...DEFAULT_BINDINGS, forward: ['KeyI'], left: ['KeyJ'], back: ['KeyK'], right: ['KeyL'], sprint: ['KeyR'] },
    };
    expect(storyPromptKey(input, walk)).toBe('I J K L');
    expect(storyPromptKey(input, sprint)).toBe('R');
    input.touchMode = true;
    expect(touchPromptIcon(storyPromptKey(input, walk), walk.touch)).toBeNull();
    expect(touchPromptIcon(storyPromptKey(input, sprint), sprint.touch)).toBeNull();
    expect(walk.until).toEqual({ flag: 'tour.walked' });
    expect(sprint.until).toEqual({ flag: 'tour.ran' });
  });

  it('first sends touch players to the Fotomodus button during the deer encounter', () => {
    // the first photo is the group at the car park (t2b); the deer keep their own cue
    expect(prompts.filter((p) => p.action === 'photo').map((p) => p.touch)).toEqual(['Fotomodus oben tippen', 'Fotomodus öffnen', 'Fotomodus oben tippen']);
  });

  it('validator: touch must be a text, a long one warns', () => {
    const file = (touch: unknown): StoryFile =>
      ({ chapter: 'c', order: 0, title_de: 'C', start: 'b', beats: [{ id: 'b', enter: [{ do: 'prompt', key: 'E', text: 'Lauschen', touch }], complete: { manual: true } }] }) as unknown as StoryFile;
    const ok = validateStories([{ file: 'c.story.json', story: file('Lauschen') }]);
    expect(ok.errors).toEqual([]);
    expect(ok.warnings).toEqual([]);
    expect(validateStories([{ file: 'c.story.json', story: file(3) }]).errors.map((e) => e.message).join()).toMatch(/touch must be a text/);
    expect(validateStories([{ file: 'c.story.json', story: file('Ein viel zu langer Hinweis für den Knopf') }]).warnings.map((e) => e.message).join()).toMatch(/Aktion button/);
    // a stick prompt (no button) may take two lines in the prompt lane, not more
    const stick = (touch: string): StoryFile =>
      ({ chapter: 'c', order: 0, title_de: 'C', start: 'b', beats: [{ id: 'b', enter: [{ do: 'prompt', key: 'W A S D', text: 'Gehen', touch }], complete: { manual: true } }] }) as unknown as StoryFile;
    expect(validateStories([{ file: 'c.story.json', story: stick('Links ziehen: gehen · Rechts wischen: umsehen') }]).warnings).toEqual([]);
    expect(validateStories([{ file: 'c.story.json', story: stick('Links ziehen: gehen · Rechts wischen: umsehen · und noch mehr') }]).warnings.map((e) => e.message).join()).toMatch(/prompt lane/);
  });
});

it('keeps the resting joystick hint out of the phone and short tablet caption bands', () => {
  const css = readFileSync(`${ROOT}src/ui/touch.css`, 'utf8');
  expect(css).toMatch(/@media \(max-height: 650px\)\s*\{\s*html\[data-kq-touch\] \.kq-root:has\(\.kq-subtitles:not\(:empty\)\) \.kq-t-stick-ghost\s*\{\s*display: none;/);
});
