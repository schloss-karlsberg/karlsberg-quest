/**
 * The Festsaal choice as a story (round 22, R22-2), on the shipped chapter, quest and pack files
 * and the real story and quest systems: the explanation is spoken before any time limit runs, the
 * limit is a gauge on screen, the timeout says nothing it did not say before, and every later
 * line that speaks of the choice matches it: Hanne's greeting and thanks at the garden gate,
 * Laub's line about the Saarbrücken show-case, the table at home (k3_10) and the epilogue, for
 * the handle, the ducat, the clock, nothing, and nothing by running out of time.
 */
import { Scene, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import chapter3Quests from '../content/quests/03-kapitel-3.quests.json';
import chapter3 from '../content/story/03-kapitel-3.story.json';
import { loadBundledContent } from '../src/content/db';
import type { GameContext } from '../src/core/context';
import { ERA_INFO, type Era } from '../src/core/era';
import { EventBus } from '../src/core/events';
import { createInitialState, GameStateStore } from '../src/core/state';
import type { KqHooks } from '../src/debug/hooks';
import type { QuestTopic } from '../src/rpg/types';
import { GREET, answer, talkLines } from '../src/systems/npc/logic';
import quests from '../src/systems/quests';
import { createQuestSlice } from '../src/systems/quests/logic';
import { festsaalSpots as dressedSpots } from '../src/systems/scenery/worldsets';
import story from '../src/systems/story';
import { createStorySlice } from '../src/systems/story/engine';
import type { Action, Beat } from '../src/systems/story/types';

class Element {
  classList = { add() {}, remove() {}, toggle() {} };
  style = {};
  dataset = {};
  content = { firstElementChild: null };
  append() {}
  appendChild() {}
  prepend() {}
  replaceChildren() {}
  remove() {}
  setAttribute() {}
  addEventListener() {}
  querySelector() { return null; }
}

const DT = 1 / 60;
const HALL = 'B01.2.og-festsaal';
const QUEST = 'q.k3.festsaal';
const EXPLAINING = ['hanne.k3.05', 'laub.k3.festsaal_wahl'];
const k3_4 = (chapter3.beats as unknown as Beat[]).find((beat) => beat.id === 'k3_4')!;

async function game() {
  const initial = createInitialState();
  initial.era = '1793-07';
  initial.systems.story = { ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_4' };
  initial.systems.quests = createQuestSlice();
  // the hall's own line plays once when its clue is found
  initial.inventory.clues.push('clue.k3.fackel');
  const state = new GameStateStore(initial);
  const events = new EventBus();
  const position = new Vector3(1265.7, 351.4, -1130.4);
  const hooks: Partial<KqHooks> = {};
  vi.stubGlobal('window', {
    kq: hooks, setInterval, clearInterval, setTimeout, clearTimeout,
    addEventListener() {}, removeEventListener() {},
  });
  const era = {
    current: initial.era as Era,
    get info() { return ERA_INFO[this.current]; },
    set(to: Era) {
      const from = this.current;
      this.current = to;
      events.emit('era:change', { from, to });
    },
  };
  const toasts: string[] = [];
  const content = loadBundledContent();
  const ctx = {
    state, events, era, scene: new Scene(), params: new URLSearchParams(), content,
    systems: new Map(),
    assets: { licences: async () => null },
    save: { autosave() {}, hold() {} },
    settings: { state: { reducedMotion: true } },
    loop: { manual: true },
    pause: { paused: false, reasons: new Set<string>() },
    input: { wasPressed: () => false, isDown: () => false },
    player: {
      position, stats: { lanternLit: false, speed: 0 }, stance: 'stand',
      teleport: (x: number, z: number) => position.set(x, position.y, z),
    },
    world: { forest: { invalidate() {} }, heightAt: () => 0, applyLook() {} },
    audio: { bindVoiceEmitter: () => () => {}, createSource3D: () => null, bus: () => null },
    ui: {
      layer: () => new Element(),
      modals: { count: 0 },
      cards: { hold() {}, soft() {}, release() {}, claim: () => false, held: false },
      hud: {
        questBannerDock: new Element(),
        stack() {}, dock() {}, prompt() {}, busy() {}, setMarker() {}, setEraLabel() {}, subtitle() {}, acting: () => false,
      },
      toast(text: string, _ms?: number, resolve?: () => string | null) {
        const shown = resolve ? resolve() : text;
        if (shown) toasts.push(shown);
      },
    },
  } as unknown as GameContext;
  await story.init(ctx);
  story.attachDebug(window.kq!);
  quests.init(ctx);
  quests.attachDebug(window.kq!);
  let clock = 0;
  const said: { id: string; at: number }[] = [];
  events.on('dialogue:say', ({ id }) => {
    if (id) said.push({ id, at: clock });
  });
  function step(seconds: number) {
    for (let tick = 0; tick < Math.round(seconds / DT); tick++) {
      story.update(DT);
      quests.update(DT);
      clock += DT;
    }
  }
  const s = () => hooks.story!;
  return {
    state, events, position, era, hooks, step, toasts, said, content,
    get clock() { return clock; },
    beat: () => state.state.systems.story?.beat,
    gauge: () => s().meters()['k3.wahl'],
    speaking: () => s().state().dialogue?.id ?? null,
    waiting: () => s().state().pendingLines,
    enterHall() {
      state.mutable.flags['interior.room'] = HALL;
      state.mutable.flags['interior.building'] = 'KB-B01';
      s().room(HALL);
    },
    leaveHall(room = 'B01.1.eg-prunktreppe') {
      state.mutable.flags['interior.room'] = room;
      s().room(room);
    },
    /** The room's E on a thing: `FestsaalObjects.take` writes this flag. */
    take(key: string) {
      state.update((st) => { st.flags['festsaal.took'] = key; }, 'interiors');
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('Node', Element);
  vi.stubGlobal('document', { body: new Element(), createElement: () => new Element(), createTextNode: () => new Element() });
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('CSS', { escape: (s: string) => s });
  vi.stubGlobal('fetch', undefined);
});

afterEach(() => {
  story.dispose();
  quests.dispose();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Run until the explaining lines have been spoken and the gauge is up; returns the time that took. */
function listen(g: Awaited<ReturnType<typeof game>>): number {
  const from = g.clock;
  for (let i = 0; i < 90 * 4 && !g.gauge(); i++) g.step(0.25);
  expect(g.gauge(), 'the gauge appears once the lines are over').toBeDefined();
  return g.clock - from;
}

describe('the Festsaal beat as written', () => {
  const actions = (list: Action[] | undefined) => list ?? [];
  const all = [...actions(k3_4.enter), ...(k3_4.on ?? []).flatMap((reaction) => reaction.do), ...actions(k3_4.exit)];

  it('places Hanne where the dressed room has her, off the middle of the hall and out of every doorway', () => {
    const spawn = all.find((a) => a.do === 'npc' && 'op' in a && a.op === 'spawn' && a.npc === 'hanne') as { x: number; z: number; room: string };
    const { hanne, griff, tuer } = dressedSpots();
    expect(spawn.room).toBe(HALL);
    expect(Math.hypot(spawn.x - hanne[0], spawn.z - hanne[1])).toBeLessThan(0.02);
    // the handle is in her hand, half a metre in front of her, and she stands beside the door it came from
    expect(Math.hypot(griff[0] - hanne[0], griff[1] - hanne[1])).toBeCloseTo(0.55, 2);
    expect(Math.hypot(tuer[0] - hanne[0], tuer[1] - hanne[1])).toBeLessThan(2);
  });

  it('explains the choice with spoken lines and the objective, and never with a notice the room holds back', () => {
    // Round 22: the tip was a toast, and the room holds the notice slot while its things are out
    // (`cards.hold('festsaal')`), so it came 11 s after the timeout.
    const toasts = all.filter((a) => a.do === 'toast').map((a) => (a as { text: string }).text);
    expect(toasts.filter((text) => /Drei Dinge|Geh hin/.test(text))).toEqual([]);
    // the tracker shows the quest's step while the quest leads, else the story's line: the same words
    const objective = (k3_4.on ?? []).find((reaction) => reaction.id === 'im-festsaal')!.do[0] as { text: string };
    const step = (chapter3Quests.quests.find((quest) => quest.id === QUEST)!.objectives.find((o) => o.id === 'wahl')! as { text_de: string }).text_de;
    expect(step).toBe(objective.text);
    for (const word of ['Türgriff', 'Dukat', 'Uhr', 'Treppentür']) expect(objective.text).toContain(word);
    // no key name in the objective: the prompt at the thing shows the key or the touch button
    expect(objective.text).not.toMatch(/\bE\b|\{/);
  });

  it('starts the gauge after both explaining lines, in the same list, and ends the choice only by it', () => {
    const wahl = (k3_4.on ?? []).find((reaction) => reaction.id === 'wahl')!.do;
    expect(wahl.map((a) => (a.do === 'say' ? `${a.line}${a.wait ? '+wait' : ''}` : a.do))).toEqual(['hanne.k3.05+wait', 'laub.k3.festsaal_wahl+wait', 'meter']);
    const gauge = wahl[2] as Extract<Action, { do: 'meter' }>;
    expect(gauge).toMatchObject({ id: 'k3.wahl', active: true, full: 'none', label: 'Hanne wartet' });
    expect(gauge.seconds).toBeGreaterThanOrEqual(90);
    const arm = (k3_4.on ?? []).find((reaction) => reaction.id === 'arm')!;
    expect(JSON.stringify(arm.when)).not.toContain('timer');
    expect(JSON.stringify(arm.when)).toContain('"meter":{"id":"k3.wahl","full":true}');
  });
});

describe('the Festsaal choice in play', () => {
  it('speaks Hanne and Laub first, shows no gauge while they speak, then gives 90 s on the gauge', async () => {
    const g = await game();
    g.enterHall();
    // The hall's things are placed at once, and the objective says what to do.
    const cues: string[] = [];
    g.events.on('story:cue', ({ id }) => cues.push(id));
    g.step(DT * 2);
    expect(cues).toContain('festsaal:objects');
    g.step(1.5);
    expect(g.state.state.systems.story?.objective).toMatchObject({ id: 'k3.wahl' });
    expect(g.gauge()).toBeUndefined();

    // While a required line is up or waiting, the limit is not running: sample every quarter second.
    let spokenWhileGauge = 0;
    const heard = new Set<string>();
    for (let i = 0; i < 90 * 4 && !g.gauge(); i++) {
      g.step(0.25);
      const now = g.speaking();
      if (now) heard.add(now);
      if (g.gauge() && now && EXPLAINING.includes(now)) spokenWhileGauge++;
    }
    const explained = g.clock;
    expect(g.said.map((line) => line.id).filter((id) => EXPLAINING.includes(id))).toEqual(EXPLAINING);
    for (const id of EXPLAINING) expect(heard, id).toContain(id);
    expect(spokenWhileGauge).toBe(0);
    expect(g.gauge()).toMatchObject({ seconds: 90, label: 'Hanne wartet', full: 'none' });
    expect(g.gauge()!.value).toBeLessThan(0.02);
    // The old limit ended the choice 50 s after entry, lines included.
    expect(explained).toBeGreaterThan(8);
    expect(g.beat()).toBe('k3_4');

    // 60 s on the gauge: two thirds gone, nothing taken, no word about a timeout.
    g.step(60);
    expect(g.gauge()!.value).toBeCloseTo(60 / 90, 1);
    expect(g.state.state.flags['festsaal.took']).toBeUndefined();
    expect(g.toasts).toEqual([]);

    // The gauge fills: Hanne takes the player by the arm. One notice, the outcome, nothing else.
    g.step(31);
    expect(g.state.state.flags).toMatchObject({ 'festsaal.took': 'nichts', 'flag.k3_objekt': 'nichts', 'choice.k3.objekt': 'nichts' });
    expect(g.beat()).toBe('k3_5');
    expect(g.gauge()).toBeUndefined();
    expect(g.toasts).toEqual(['Du nimmst nichts. Hanne nimmt dich am Arm.']);
    g.step(20);
    expect(g.toasts).toEqual(['Du nimmst nichts. Hanne nimmt dich am Arm.']);
    expect(g.clock - explained).toBeGreaterThanOrEqual(90);
  });

  it('gives more time in gentle mode and stops the gauge outside the hall', async () => {
    const g = await game();
    g.enterHall();
    listen(g);
    g.step(30);
    const before = g.gauge()!.value;
    expect(before).toBeCloseTo(30 / 90, 1);
    // Out on the stair: the gauge is gone, and time there does not count.
    g.leaveHall();
    g.step(1);
    expect(g.gauge()).toBeUndefined();
    g.step(120);
    expect(g.beat()).toBe('k3_4');
    expect(g.state.state.flags['festsaal.took']).toBeUndefined();
    // Back in: the lines are not repeated, the gauge starts again from empty.
    const lines = g.said.length;
    g.enterHall();
    g.step(3);
    expect(g.said.slice(lines).map((line) => line.id).filter((id) => EXPLAINING.includes(id))).toEqual([]);
    expect(g.gauge()!.value).toBeLessThan(0.05);
  });

  it('takes a thing at once, also while the lines are still spoken, and drops the rest of the explanation', async () => {
    const g = await game();
    g.enterHall();
    g.step(2.5);
    expect(g.gauge()).toBeUndefined();
    g.take('dukat');
    g.step(DT * 2);
    expect(g.beat()).toBe('k3_5');
    expect(g.state.state.flags).toMatchObject({ 'flag.k3_objekt': 'dukat', 'choice.k3.objekt': 'dukat' });
    expect(g.toasts).toEqual(['Der Dukat. Auf einer Seite das Schloss, das gerade brennt.']);
    const lines = g.said.length;
    g.step(40);
    // no gauge after the choice, and Laub does not say „Eins. Nur eins.“ to someone who has chosen
    expect(g.gauge()).toBeUndefined();
    expect(g.said.slice(lines).map((line) => line.id)).not.toContain('laub.k3.festsaal_wahl');
    expect(g.state.state.flags['festsaal.took']).toBe('dukat');
  });
});

describe('every later line matches what was carried out of the hall', () => {
  const NOTHING = /nichts|Nichts|leer|Leere|keines/;
  const cases = [
    { outcome: 'tuergriff', how: 'taken', word: /Türgriff|Den behalten Sie/ },
    { outcome: 'dukat', how: 'taken', word: /Dukat/ },
    { outcome: 'uhr', how: 'taken', word: /Uhr/ },
    { outcome: 'nichts', how: 'taken', word: NOTHING },
    { outcome: 'nichts', how: 'timeout', word: NOTHING },
  ] as const;

  it.each(cases)('$outcome ($how): Hanne, the show-case, the table at home and the epilogue', async ({ outcome, how, word }) => {
    const g = await game();
    let hanneTopics: QuestTopic[] = [];
    g.events.on('npc:topics', ({ npc, topics }) => { if (npc === 'hanne') hanneTopics = topics; });
    g.events.emit('quest:command', { op: 'complete', id: 'q.k3.strohmann' });
    g.events.emit('quest:command', { op: 'start', id: QUEST });
    g.enterHall();
    listen(g);
    if (how === 'timeout') g.step(91);
    else {
      g.take(outcome);
      g.step(DT * 2);
    }
    expect(g.state.state.flags['flag.k3_objekt']).toBe(outcome);
    const carries = outcome !== 'nichts';

    // 1. Out to the garden gate: Hanne's greeting there is the pack line for this outcome.
    const flags = g.state.state.flags;
    const trigger = { era: '1793-07', flags, chapter: 'k3g', beat: null, clues: g.state.state.inventory.clues };
    const greeting = answer(talkLines(g.content.dialogue.values(), 'hanne', 'k3g'), 'hanne', 'k3g', GREET, trigger, new Set());
    expect(greeting).toHaveLength(1);
    expect(greeting[0]!.text_de).toMatch(word);

    // 2. The hand-in at the gate: her thanks and Laub's line about the show-case in Saarbrücken.
    delete g.state.mutable.flags['interior.room'];
    delete g.state.mutable.flags['interior.building'];
    g.position.set(1284, 345, -1229);
    g.step(DT * 2);
    g.position.set(1270, 345, -1293);
    g.step(12);
    const turnin = hanneTopics.find((topic) => topic.kind === 'turnin' && topic.quest === QUEST);
    expect(turnin, 'Hanne takes the quest back at the gate').toBeDefined();
    const thanks = turnin!.lines.map((line) => line.text).join(' ');
    const showcase = turnin!.history!.map((line) => line.text).join(' ');
    expect(turnin!.history).toHaveLength(1);
    expect(showcase).toContain('Im Winter 2018 lagen in Saarbrücken in einer Vitrine');
    if (carries) {
      expect(thanks).toContain('Was Sie da tragen, behalten Sie.');
      expect(showcase).toContain('Ob einer davon Ihrer ist');
    } else {
      // Round 22: with empty hands she said „Was Sie da tragen, behalten Sie“ and Laub wondered
      // „Ob einer davon Ihrer ist“.
      expect(thanks).not.toMatch(/tragen/);
      expect(thanks).toContain('Leere Hände.');
      expect(showcase).not.toContain('Ihrer ist');
      expect(showcase).toContain('Von Ihnen ist keines davon.');
    }
    g.events.emit('quest:turnin', { id: QUEST, npc: 'hanne' });
    g.step(DT * 2);
    expect(g.state.state.systems.quests?.quests[QUEST]?.state).toBe('done');
    // both variants teach the same codex card, once
    expect(g.state.state.codex.facts.filter((fact) => fact === 'cx.27')).toHaveLength(1);

    // 3. At home (k3_10): what lies on the table beside the Bussole, and what Laub says to it.
    const before = g.said.length;
    const toastsBefore = g.toasts.length;
    g.hooks.story!.goto('k3', 'k3_10');
    g.era.set('today');
    g.step(6);
    const home = g.said.slice(before).map((line) => line.id).filter((id) => id.startsWith('laub.k3.heute.'));
    expect(home).toEqual([`laub.k3.heute.${outcome}`]);
    expect(g.content.dialogue.get(`laub.k3.heute.${outcome}`)!.text_de).toMatch(word);
    const table = g.toasts.slice(toastsBefore).join(' ');
    if (carries) expect(table).toMatch(word);
    else expect(table).toContain('Der Tisch neben der Bussole ist leer.');

    // 4. The epilogue, in all three endings.
    for (const ending of ['museum', 'burn', 'keep'] as const) {
      const epilogue = g.hooks.story!.epilogue(ending);
      const text = JSON.stringify(epilogue);
      expect(text, ending).toMatch(carries ? word : /nichts|nicht genommen/);
      for (const other of ['Türgriff', 'Dukat', 'Uhr']) {
        if (carries && word.test(other)) continue;
        // none of the other things is told as saved
        expect(text.includes(`Daneben: ein ${other}`) || text.includes(`Daneben: eine vergoldete ${other}`), `${ending} ${other}`).toBe(false);
      }
    }
  });
});
