import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { type StoryHost, StoryEngine, createStorySlice } from '../src/systems/story/engine';
import type { Action, AnchorAction, Beat, ObjectiveAction, StoryFile } from '../src/systems/story/types';
import { loadStoryFiles } from '../src/systems/story/validate-cli';

// Round-ten playtest (F-Y1): „Zum Ehrenhof. Dort Q …“ while Q answered „Die Bussole hat hier keinen
// Ankerpunkt.“ Rule: wherever an objective tells the player to press Q at a place, Q works at that
// place in the state the story is in at that beat (normal play and Continue at the checkpoint).

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const stories = loadStoryFiles(ROOT).files.map((f) => f.story).filter((f) => f.beats?.length && !f.dev);

/** An objective that asks for a Q tap at a place (not „Q halten“, the hold home). */
const asksForQ = (a: Action): a is ObjectiveAction & { x: number; z: number; text: string } =>
  a.do === 'objective' && typeof a.text === 'string' && /\bQ\b/.test(a.text) && !/Q halten/.test(a.text) &&
  typeof a.x === 'number' && typeof a.z === 'number';
const anchorsIn = (actions: readonly Action[] | undefined) => (actions ?? []).filter((a): a is AnchorAction => a.do === 'anchor');
const last = <T>(xs: T[]): T | undefined => xs[xs.length - 1];

interface Ask {
  chapter: string;
  beat: string;
  where: string;
  text: string;
  x: number;
  z: number;
  /** The era the reaction asks in (its `when: {era}`), when it names one. */
  era?: string;
  /** An anchor set by the same action list, or by the list that sets a flag the reaction requires. */
  own?: AnchorAction;
}

/** Flags that action lists set together with an anchor („k2.anker_b“: the anchor moves to the Ehrenhof). */
function flagAnchors(f: StoryFile): Map<string, AnchorAction> {
  const out = new Map<string, AnchorAction>();
  const lists = [...(f.on ?? []).map((r) => r.do as Action[]), ...f.beats.flatMap((b) => [b.enter, b.exit, ...(b.on ?? []).map((r) => r.do as Action[])])];
  for (const actions of lists) {
    const anchor = last(anchorsIn(actions));
    if (!anchor) continue;
    for (const a of actions ?? []) {
      if (a.do !== 'flag') continue;
      for (const [k, v] of Object.entries((a as { set?: Record<string, unknown> }).set ?? {})) if (v === true) out.set(k, anchor);
    }
  }
  return out;
}

/** Flags a condition requires to be set (`flag` at the top or inside `all`). */
function requiredFlags(when: unknown): string[] {
  if (!when || typeof when !== 'object') return [];
  const w = when as { flag?: unknown; all?: unknown[] };
  return [...(typeof w.flag === 'string' ? [w.flag] : []), ...(w.all ?? []).flatMap(requiredFlags)];
}

/** The era a condition asks for (`era` at the top or inside `all`). */
function eraOf(when: unknown): string | undefined {
  if (!when || typeof when !== 'object') return undefined;
  const w = when as { era?: unknown; all?: unknown[] };
  if (typeof w.era === 'string') return w.era;
  for (const c of w.all ?? []) {
    const e = eraOf(c);
    if (e) return e;
  }
  return undefined;
}

function asks(f: StoryFile, b: Beat): Ask[] {
  const out: Ask[] = [];
  const byFlag = flagAnchors(f);
  const take = (where: string, actions: readonly Action[] | undefined, era?: string, when?: unknown) => {
    const own = last(anchorsIn(actions)) ?? last(requiredFlags(when).flatMap((k) => byFlag.get(k) ?? []));
    for (const a of actions ?? []) if (asksForQ(a)) out.push({ chapter: f.chapter, beat: b.id, where, text: a.text, x: a.x, z: a.z, era, own });
  };
  take('enter', b.enter);
  for (const r of b.on ?? []) {
    take(`on:${r.id}`, r.do as Action[], eraOf(r.when), r.when);
  }
  return out;
}

/** The anchor in effect at each beat when the chapter is played in order (enter, then exit into the next). */
function linearAnchors(f: StoryFile): Map<string, AnchorAction | undefined> {
  const at = new Map<string, AnchorAction | undefined>();
  let cur: AnchorAction | undefined;
  for (const b of f.beats) {
    cur = last(anchorsIn(b.enter)) ?? cur;
    at.set(b.id, cur);
    cur = last(anchorsIn(b.exit)) ?? cur;
  }
  return at;
}

function works(anchor: AnchorAction | undefined, ask: Ask): string | null {
  if (!anchor || anchor.to === null) return 'no anchor';
  if (ask.era && anchor.to === ask.era) return `anchor leads to ${anchor.to}, the era the player is already in`;
  if (typeof anchor.x === 'number' && typeof anchor.z === 'number') {
    const d = Math.hypot(anchor.x - ask.x, anchor.z - ask.z);
    if (d > (anchor.r ?? 30)) return `anchor at (${anchor.x}, ${anchor.z}) r ${anchor.r ?? 30} is ${d.toFixed(0)} m from the goal`;
  }
  return null;
}

describe('Q objectives have a working anchor', () => {
  const all = stories.flatMap((f) => f.beats.flatMap((b) => asks(f, b)));
  it('finds the Q objectives of every chapter', () => expect(all.length).toBeGreaterThanOrEqual(8));

  for (const f of stories) {
    const linear = linearAnchors(f);
    for (const b of f.beats) {
      for (const ask of asks(f, b)) {
        it(`${f.chapter}/${b.id} ${ask.where}: „${ask.text}“`, () => {
          // in order: the anchor this beat inherits (or its own reaction sets)
          expect(works(ask.own ?? linear.get(b.id), ask)).toBeNull();
          // Continue / a knockout re-enters at the checkpoint: its enter runs again on top of the saved flags
          const cp = b.checkpoint ? f.beats.find((x) => x.id === b.checkpoint) : undefined;
          if (cp) expect(works(ask.own ?? last(anchorsIn(cp.enter)) ?? linear.get(b.id), ask)).toBeNull();
        });
      }
    }
  }
});

describe('kq.story.goto to a later beat', () => {
  it('carries the anchor an earlier beat of the chapter set (k4_6 at the Ehrenhof)', () => {
    const k4 = stories.find((f) => f.chapter === 'k4')!;
    const slice = createStorySlice();
    const anchors: AnchorAction[] = [];
    const host: StoryHost = {
      run: (actions) => anchors.push(...anchorsIn(actions)),
      chapterEntered: () => {},
      beatEntered: () => {},
      chapterCompleted: () => {},
    };
    const engine = new StoryEngine([k4], () => slice, host);
    engine.goto('k4', 'k4_6');
    expect(last(anchors)).toMatchObject({ to: '1796', x: 1216, z: -1114 });
    // the chapter start and a beat that sets its own anchor need nothing carried
    anchors.length = 0;
    engine.goto('k4', 'k4_0');
    expect(anchors.filter((a) => a.x === 1216)).toEqual([]);
  });
});
