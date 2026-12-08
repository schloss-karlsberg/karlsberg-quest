import { expect, it } from 'vitest';
import tour from '../content/story/00-tour.story.json';
import { evaluate, type StoryEnv } from '../src/systems/story/engine';
import type { Beat, StoryFile } from '../src/systems/story/types';
import { FAUNA_SPECS } from '../src/systems/fauna/specs';

const env = (photoClosedFor: number, flags: Record<string, unknown> = {}): StoryEnv => ({
  era: 'today', x: 727, z: -751, flags: flags as StoryEnv['flags'],
  inventory: { clues: [], nouns: [], items: [] }, chronik: {}, scan: 0, map: false, stance: 'stand', lantern: false,
  caseFacts: () => null, photoClosedFor,
});

it('a photo condition holds while photo mode is open and for its grace after it closes', () => {
  const cond = { photo: { within: 25 } };
  expect(evaluate(cond, env(0), {}, 'p', 0)).toBe(true);
  expect(evaluate(cond, env(24.9), {}, 'p', 0)).toBe(true);
  expect(evaluate(cond, env(25.1), {}, 'p', 0)).toBe(false);
  expect(evaluate(cond, env(Infinity), {}, 'p', 0)).toBe(false);
  expect(evaluate({ photo: {} }, env(0), {}, 'p', 0)).toBe(true);
  expect(evaluate({ photo: {} }, env(0.1), {}, 'p', 0)).toBe(false);
});

it('the deer stop never times out under the lens and gives a fair time after it (round thirteen R13-7)', () => {
  const t10 = (tour as StoryFile).beats.find((b) => b.id === 't10') as Beat;
  // the beat clock stands still while the viewfinder is up and for 25 s after
  expect(evaluate(t10.timerWhile!, env(0), {}, 't', 0)).toBe(false);
  expect(evaluate(t10.timerWhile!, env(10), {}, 't', 0)).toBe(false);
  expect(evaluate(t10.timerWhile!, env(30), {}, 't', 0)).toBe(true);
  // even with the timers run out, no completion (and no move to the group) while the lens is up
  expect(evaluate(t10.complete, env(0), {}, 'c', 300)).toBe(false);
  expect(evaluate(t10.complete, env(5, { 'tour.reh.aus': true }), {}, 'c', 300)).toBe(false);
  expect(evaluate(t10.complete, env(30), {}, 'c', 300)).toBe(true);
  // a photo taken still ends it at once
  expect(evaluate(t10.complete, env(0, { 'tour.reh.done': true }), {}, 'c', 0)).toBe(true);
});

it('the roe coat is darker than the November haze, with a pale rump patch for contrast', () => {
  const lum = (c: number) => 0.2126 * ((c >> 16) & 255) + 0.7152 * ((c >> 8) & 255) + 0.0722 * (c & 255);
  for (const id of ['reh.ricke', 'reh.kitz']) {
    const spec = FAUNA_SPECS.find((s) => s.id === id)!;
    const coat = spec.palette!.Main!;
    expect(lum(coat), id).toBeLessThan(90);
    const rump = spec.paint!.find((p) => p.rump)!.colour;
    expect(lum(rump) - lum(coat), id).toBeGreaterThan(120);
  }
});

it('without a photo Gerold waits a minute before his last call, and the stop moves on twenty seconds later (R14-2, R20-6)', () => {
  const t10 = (tour as StoryFile).beats.find((b) => b.id === 't10') as Beat;
  const briefed = { 'tour.reh.briefed': true };
  expect(evaluate(t10.complete, env(Infinity), {}, 'c', 79)).toBe(false);
  expect(evaluate(t10.complete, env(Infinity), {}, 'c', 80)).toBe(true);
  const tip = t10.on!.find((r) => r.id === 'zweiter-tipp')!;
  // round twenty: at 38 s the call came while the visitor was still 25 m out
  expect(evaluate(tip.when, env(Infinity, briefed), {}, 'w', 59)).toBe(false);
  expect(evaluate(tip.when, env(Infinity, briefed), {}, 'w', 60)).toBe(true);
  expect(evaluate(tip.when, env(Infinity, { ...briefed, 'tour.reh.photo': true }), {}, 'w', 40)).toBe(false);
  // The last call leaves the current instruction intact. The close-approach cue owns the button hint.
  expect(tip.do.some((a) => a.do === 'prompt')).toBe(false);
  const close = t10.on!.find((reaction) => reaction.id === 'handy')!;
  expect(close.do).toContainEqual(expect.objectContaining({ do: 'prompt', action: 'photo', touch: 'Fotomodus öffnen' }));
});
