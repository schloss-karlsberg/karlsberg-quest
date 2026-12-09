/**
 * The horn at the Zwinger (playtest round 22, R22-18): Jost says „Abblasen musst du“ and the player
 * does it. The hold's state machine (src/systems/hunt/hornBlow.ts) and the shipped chapter-4 beats
 * around it, run by the real story engine. The real hunt and story systems play the same scene in
 * tests/hunt-session.test.ts.
 */
import { describe, expect, it } from 'vitest';
import chapter from '../content/story/04-kapitel-4.story.json';
import chapterPack from '../content/packs/kapitel-4.pack.json';
import { t } from '../src/i18n';
import { DEFAULT_BINDINGS } from '../src/player/input';
import { touchPromptCopy, touchPromptIcon } from '../src/player/touchMap';
import { HORN_BLOW, HornBlow, type HornBlowEvent, hornSettle } from '../src/systems/hunt/hornBlow';
import '../src/systems/hunt/strings';
import { createStorySlice, runsOnResume, StoryEngine } from '../src/systems/story/engine';
import { holdSeconds } from '../src/systems/story/dialogue/presenter';
import type { Action, StoryFile } from '../src/systems/story/types';
import { actionLabel } from '../src/ui/actionLabel';

const DT = 1 / 60;

/** Step the machine for `seconds` with the key held or not; returns what it reported. */
function run(blow: HornBlow, seconds: number, down: boolean, spoken = false): string[] {
  const out: HornBlowEvent[] = [];
  for (let t = 0; t < seconds - 1e-9; t += DT) out.push(...blow.step(DT, down, spoken));
  return out.map((e) => ('n' in e ? `${e.type}${e.n}` : e.type));
}

describe('the hold: three long notes', () => {
  it('counts exactly one note while the listen key remains down', () => {
    const blow = new HornBlow();
    expect(run(blow, 8, true)).toEqual(['start1', 'end1']);
    expect(blow).toMatchObject({ done: 1, sounding: false, finished: false });
    expect(run(blow, 0.1, false)).toEqual([]);
    expect(run(blow, HORN_BLOW.note + 0.05, true)).toEqual(['start2', 'end2']);
  });

  it('a press per note works as well', () => {
    const blow = new HornBlow();
    for (let n = 1; n <= 3; n++) {
      expect(run(blow, HORN_BLOW.note, true)).toEqual([`start${n}`, `end${n}`, ...(n === 3 ? ['done'] : [])]);
      if (n < 3) expect(run(blow, 1.5, false)).toEqual([]);
    }
    expect(blow.finished).toBe(true);
  });

  it('letting go early breaks that note off: it is blown again and the finished ones stay', () => {
    const blow = new HornBlow();
    expect(run(blow, HORN_BLOW.note + 0.05, true)).toEqual(['start1', 'end1']);
    // the second note, let go after 2 of its 2.2 s
    expect(run(blow, HORN_BLOW.breath + 0.1, false)).toEqual([]);
    expect(run(blow, 2, true)).toEqual(['start2']);
    expect(blow.noteProgress).toBeGreaterThan(0.85);
    expect(run(blow, 0.1, false)).toEqual(['broken2']);
    expect(blow).toMatchObject({ done: 1, sounding: false, noteProgress: 0, finished: false });
    // a tap does not count either
    expect(run(blow, 0.2, true)).toEqual(['start2']);
    expect(run(blow, 0.1, false)).toEqual(['broken2']);
    expect(blow.done).toBe(1);
    // held to the end it is the second note, not the third
    expect(run(blow, HORN_BLOW.note + 0.05, true)).toEqual(['start2', 'end2']);
    expect(blow.progress).toBeCloseTo(2 / 3, 5);
  });
});

describe('nobody is stuck with the horn', () => {
  it('the horn sounds by itself 12 idle seconds after Jost finishes his reminder', () => {
    const blow = new HornBlow();
    expect(run(blow, HORN_BLOW.nudge - 0.1, false)).toEqual([]);
    expect(blow.step(0.11, false)).toEqual([{ type: 'nudge' }]);
    const prompt = chapterPack.dialogue.find((line) => line.id === 'jost.k4.09')!;
    expect(run(blow, holdSeconds(prompt.text_de), false, true)).toEqual([]);
    expect(blow.idle).toBe(0);
    expect(run(blow, HORN_BLOW.auto - 0.3, false)).toEqual([]);
    expect(run(blow, 0.3, false)).toEqual(['auto', 'start1']);
    expect(blow.auto).toBe(true);
    // from here it needs no key, and a key changes nothing
    expect(run(blow, 5.1, false)).toEqual(['end1', 'start2', 'end2']);
    expect(run(blow, 3, true)).toEqual(['start3', 'end3', 'done']);
    expect(blow.finished).toBe(true);
    // The idle and note clocks together, excluding speech.
    expect(HORN_BLOW.nudge + HORN_BLOW.auto + 7.8).toBeLessThan(46);
  });

  it('a player who tries keeps the horn: the idle clock restarts with every press', () => {
    const blow = new HornBlow();
    expect(run(blow, 20, false)).toEqual([]);
    expect(run(blow, 0.5, true)).toEqual(['start1']);
    expect(run(blow, 0.1, false)).toEqual(['broken1']);
    expect(run(blow, 24.5, false)).toEqual([]);
    expect(run(blow, 0.6, false)).toEqual(['nudge']);
    // after his prompt a press buys another 12 s, and he does not say it twice
    expect(run(blow, 11, false)).toEqual([]);
    expect(run(blow, 0.3, true)).toEqual(['start1']);
    expect(run(blow, 0.1, false)).toEqual(['broken1']);
    expect(run(blow, 11.5, false)).toEqual([]);
    expect(run(blow, 0.6, false)).toEqual(['auto', 'start1']);
  });

  it('the idle clock waits while a line is spoken', () => {
    const blow = new HornBlow();
    expect(run(blow, 60, false, true)).toEqual([]);
    expect(blow.idle).toBe(0);
    expect(run(blow, HORN_BLOW.nudge + 0.1, false)).toEqual(['nudge']);
  });
});

describe('the prompt: one key, one touch button', () => {
  it('E on the keyboard, the Aktion button on touch, and words short enough for that button', () => {
    expect(actionLabel({ touchMode: false, bindings: DEFAULT_BINDINGS }, 'listen', 0, 'KeyE')).toBe('E');
    const touchKey = actionLabel({ touchMode: true, bindings: DEFAULT_BINDINGS }, 'listen', 0, 'KeyE');
    expect(touchKey).toBe('Aktion');
    expect(touchPromptIcon(touchKey, t('hunt.blow.prompt'))).toBe('interact');
    // touch shows no key cap: the words open the line; about 20 characters fit the button
    expect(touchPromptCopy(t('hunt.blow.prompt'))).toBe('Halten – Horn blasen');
    expect(t('hunt.blow.prompt').length).toBeLessThanOrEqual(20);
    // every note is told in a caption for players without sound
    expect(t('hunt.blow.note', { n: 2, of: 3 })).toBe('[Horn: lang – Ton 2 von 3]');
    expect(t('hunt.blow.done')).toMatch(/drei lange Töne/);
  });
});

describe('the hounds settle with the notes', () => {
  const at = (p: number, reduced = false) => Array.from({ length: 5 }, (_, k) => hornSettle(k, 5, p, reduced));

  it('propped up and watching when the horn is raised, down and dark after the third note', () => {
    for (const h of at(0)) {
      expect(h.lie).toBeLessThan(0.7);
      expect(h.dim).toBeLessThan(0.5);
    }
    for (const h of at(1)) expect(h).toEqual({ lie: 1, dim: 1 });
  });

  it('one after another: the first note lays one down, the last hound lies with the last note', () => {
    const first = at(1 / 3);
    expect(first[0]).toEqual({ lie: 1, dim: 1 });
    expect(first[1]!.lie).toBeGreaterThan(0.62);
    expect(first[1]!.lie).toBeLessThan(1);
    expect(first[4]!.lie).toBeCloseTo(0.62, 5);
    const second = at(2 / 3);
    expect(second.filter((h) => h.lie === 1)).toHaveLength(3);
    expect(at(0.95)[4]!.lie).toBeLessThan(1);
    // never back up: every hound only goes down as the notes go
    for (let k = 0; k < 5; k++) {
      let last = 0;
      for (let p = 0; p <= 1.0001; p += 0.05) {
        const lie = hornSettle(k, 5, p, false).lie;
        expect(lie).toBeGreaterThanOrEqual(last);
        last = lie;
      }
    }
  });

  it('reduced motion: nobody moves, the eyes go out one pair at a time', () => {
    for (const p of [0, 0.3, 0.6, 1]) for (const h of at(p, true)) expect(h.lie).toBe(1);
    expect(at(0, true).map((h) => h.dim)).toEqual([0.35, 0.35, 0.35, 0.35, 0.35]);
    expect(at(0.5, true).map((h) => h.dim)).toEqual([1, 1, 0.35, 0.35, 0.35]);
    expect(at(1, true).map((h) => h.dim)).toEqual([1, 1, 1, 1, 1]);
  });
});

// ---- the shipped beats, run by the real story engine -------------------------------------------

const story = chapter as StoryFile;
const lines = new Map(chapterPack.dialogue.map((line) => [line.id, line]));

/** The story engine over the shipped chapter, with a small scheduler for delays, lines and `wait`. */
function play(slice = createStorySlice()) {
  const flags: Record<string, string | number | boolean> = {};
  const said: string[] = [];
  const cues: { id: string; resume: boolean }[] = [];
  const pending: { at: number; fn: () => void }[] = [];
  let time = 0;
  const execute = (action: Action, resume: boolean) => {
    if (action.do === 'flag') for (const [key, value] of Object.entries(action.set)) {
      if (value === null) delete flags[key];
      else flags[key] = value;
    }
    if (action.do === 'objective') slice.objective = action.text ? { text: action.text } : null;
    if (action.do === 'say') said.push(action.id ?? action.line ?? '');
    if (action.do === 'cue') cues.push({ id: action.id, resume });
  };
  const engine = new StoryEngine([story], () => slice, {
    run: (actions, { resume }) => {
      let at = time;
      for (const action of actions) {
        if (resume && !runsOnResume(action)) continue;
        at += action.delay ?? 0;
        if (at === time) execute(action, resume);
        else pending.push({ at, fn: () => execute(action, resume) });
        // a line takes its reading time; with `wait` the rest follows it, as in the game
        const text = action.do === 'say' ? action.text ?? lines.get(action.id ?? action.line ?? '')?.text_de : undefined;
        if (text) at += text.length / 42 + holdSeconds(text, action.do === 'say' ? action.ms : undefined) + 0.4;
      }
    },
    chapterEntered: () => {},
    beatEntered: () => {},
    chapterCompleted: () => {},
  });
  const tick = (seconds = DT) => {
    for (let t = 0; t < seconds - 1e-9; t += DT) {
      time += DT;
      for (const due of pending.filter((p) => p.at <= time)) {
        pending.splice(pending.indexOf(due), 1);
        due.fn();
      }
      engine.tick(DT, {
        era: 'today', x: 1216, z: -1571, flags, inventory: { clues: [], nouns: [], items: [] }, chronik: {},
        scan: 0, map: false, stance: 'stand', lantern: false, caseFacts: () => null,
      });
    }
  };
  return { cues, engine, flags, said, slice, tick };
}

/** Drive the real state machine against the engine: its events are the story's events. */
function blowInto(game: ReturnType<typeof play>, blow: HornBlow, seconds: number, down: boolean): void {
  for (let t = 0; t < seconds - 1e-9; t += DT) {
    for (const e of blow.step(DT, down)) game.engine.onEvent('hunt:blow', { phase: e.type, n: 'n' in e ? e.n : blow.done });
    game.tick();
  }
}

describe('Kapitel 4: Jost hands over the horn and the player blows it', () => {
  const ids = story.beats.map((beat) => beat.id);
  const beat = story.beats.find((b) => b.id === 'k4_13b')!;

  it('the horn beat sits between Jost and the dawn and asks the hunt system for the hold', () => {
    expect(ids.slice(ids.indexOf('k4_13'), ids.indexOf('k4_13') + 3)).toEqual(['k4_13', 'k4_13b', 'k4_14']);
    const cue = beat.enter!.find((a) => a.do === 'cue' && a.id === 'hunt:blow');
    // a Continue in the middle asks again (the notes start over) and restages the resting hounds
    expect(cue).toMatchObject({ onResume: true, data: { tableau: { kind: 'rest', n: 5 } } });
    // the horn is in the bag before it is blown: the hand-over pays it, the beat before ends on it
    expect(story.beats.find((b) => b.id === 'k4_13')!.complete).toEqual({ quest: { id: 'q.k4.stellen', state: 'done' } });
    expect(lines.get('jost.k4.07')!.text_de).toContain('Abblasen musst du');
    expect(lines.get('jost.k4.09')).toMatchObject({ speaker: 'jost', once: true });
    // Jost and the resting hounds stay until the horn has been blown
    const before = story.beats.find((b) => b.id === 'k4_13')!;
    expect(JSON.stringify(before.exit)).not.toMatch(/despawn|hunt:tableau/);
    expect(JSON.stringify(beat.exit)).toMatch(/despawn.*hunt:tableau/);
  });

  function atJost() {
    const game = play();
    game.engine.goto('k4', 'k4_13');
    game.tick();
    expect(game.slice.beat).toBe('k4_13');
    // the hand-over in the conversation: the quests system mirrors the state into this flag
    game.flags['quest.q.k4.stellen'] = 'done';
    game.tick();
    expect(game.slice.beat).toBe('k4_13b');
    expect(game.flags['flag.horn']).toBe(true);
    expect(game.cues.filter((c) => c.id === 'hunt:blow')).toHaveLength(1);
    return game;
  }

  it('the story waits for the notes: nothing moves on until the third one ends', () => {
    const game = atJost();
    const blow = new HornBlow();
    blowInto(game, blow, 5, false);
    blowInto(game, blow, HORN_BLOW.note + 0.05, true);
    blowInto(game, blow, HORN_BLOW.breath + 1, true);
    blowInto(game, blow, 3, false);
    expect(blow.done).toBe(1);
    expect(game.slice.beat).toBe('k4_13b');
    expect(game.said).not.toContain('jost.k4.08');
    // two fresh presses for the remaining notes
    blowInto(game, blow, 2.3, true);
    blowInto(game, blow, 0.7, false);
    blowInto(game, blow, 2.3, true);
    expect(blow.finished).toBe(true);
    expect(game.slice.objective?.text).toBe('Jost zuhören.');
    expect(game.slice.beat).toBe('k4_13b');
    // Jost's last line is heard out, then the dawn
    blowInto(game, blow, 1.3, false);
    expect(game.said).toContain('jost.k4.08');
    expect(game.flags['k4.abgeblasen']).toBeUndefined();
    blowInto(game, blow, 12, false);
    expect(game.flags['k4.abgeblasen']).toBe(true);
    expect(game.slice.beat).toBe('k4_14');
    expect(game.said).not.toContain('jost.k4.09');
  });

  it('a player who does nothing is helped: Jost once, then the horn by itself, then the dawn', () => {
    const game = atJost();
    const blow = new HornBlow();
    blowInto(game, blow, HORN_BLOW.nudge + 0.1, false);
    expect(game.said).toEqual(['jost.k4.09']);
    blowInto(game, blow, HORN_BLOW.auto + 8, false);
    expect(blow).toMatchObject({ auto: true, finished: true });
    expect(game.said.filter((id) => id === 'jost.k4.09')).toHaveLength(1);
    blowInto(game, blow, 14, false);
    expect(game.slice.beat).toBe('k4_14');
    // from the prompt to the dawn in under a minute and a quarter without a single key
    expect(HORN_BLOW.nudge + HORN_BLOW.auto + 8 + 14).toBeLessThan(75);
  });

  it('a Continue in the middle asks for the horn again and still reaches the dawn', () => {
    const game = atJost();
    const blow = new HornBlow();
    blowInto(game, blow, HORN_BLOW.note + 0.05, true);
    expect(blow.done).toBe(1);
    // the save holds the beat, not the notes
    const resumed = play(structuredClone(game.slice));
    Object.assign(resumed.flags, game.flags);
    resumed.engine.resume();
    resumed.tick();
    expect(resumed.slice.beat).toBe('k4_13b');
    expect(resumed.cues).toEqual([{ id: 'hunt:blow', resume: true }]);
    const again = new HornBlow();
    for (let note = 0; note < 3; note++) {
      blowInto(resumed, again, 2.3, true);
      blowInto(resumed, again, 0.7, false);
    }
    blowInto(resumed, again, 14, false);
    expect(resumed.slice.beat).toBe('k4_14');
  });
});
