import { Group, PerspectiveCamera, Scene } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GameContext } from '../src/core/context';
import { EventBus } from '../src/core/events';
import { loadBundledContent } from '../src/content/db';
import type { DialogueLine } from '../src/content/types';
import { MemoryStorage, SaveManager } from '../src/core/save';
import type { TalkLine } from '../src/systems/npc/ui';
import { createInitialState, GameStateStore } from '../src/core/state';
import '../src/systems/quests/strings';
import npc from '../src/systems/npc';
import { loadBundledStories } from '../src/systems/story/stories';
import { loadBundledQuests } from '../src/systems/quests/data';
import { turninOf } from '../src/systems/quests/logic';
import { RiggedNpc } from '../src/systems/npc/rigged';

const { say, setTopics, setCard } = vi.hoisted(() => ({ say: vi.fn(), setTopics: vi.fn(), setCard: vi.fn() }));
vi.mock('../src/systems/npc/ui', () => ({
  ConversationView: class {
    open = false;
    onClose?: () => void;
    show(_title: string, onClose: () => void) { this.open = true; this.onClose = onClose; }
    close() { if (this.open) { this.open = false; this.onClose?.(); } }
    say(lines: TalkLine[], then?: () => void) {
      // The view shows the first line synchronously and waits for input before showing the rest.
      lines[0]?.onShown?.();
      say(lines, then);
    }
    setTopics = setTopics;
    setCard = setCard;
    tick() {}
  },
}));

afterEach(() => { npc.dispose(); vi.unstubAllGlobals(); say.mockClear(); setTopics.mockClear(); setCard.mockClear(); vi.restoreAllMocks(); });

/** `kq`: a stand-in `window.kq`, where the system installs its debug hooks (`kq.npc.talk`). */
function encounter({ kq, storage = new MemoryStorage() }: { kq?: object; storage?: MemoryStorage } = {}) {
  vi.stubGlobal('window', kq ? { kq } : {});
  const events = new EventBus();
  const state = new GameStateStore(createInitialState());
  const save = new SaveManager(state, storage, events);
  save.load();
  const clue = 'clue.k1.soll';
  const line = { id: 'test.greet', speaker: 'soll', text_de: 'Guten Tag.', once: true, trigger: { event: 'npc:talk', npc: 'soll', chapter: 'k1', topic: 'greet' } };
  const hold = vi.fn();
  const grants = vi.fn();
  const prompt = vi.fn();
  events.on('clue:grant', grants);
  const ctx = {
    assets: { peek: () => ({ scene: new Group(), animations: [] }) },
    loop: { time: 0, requestRender: vi.fn() },
    camera: new PerspectiveCamera(), renderer: { domElement: { height: 360 } },
    settings: { state: { reducedMotion: true } },
    events, state, scene: new Scene(), era: { current: '1789' }, quality: { level: 'low', listeners: [] },
    player: { yaw: -Math.PI / 2, position: { x: 0, y: 10, z: 0 } }, input: { bindings: {}, wasPressed: () => true },
    content: { dialogue: new Map<string, DialogueLine>([[line.id, line]]), speakers: new Map(), clues: new Set([clue]) },
    world: { heightAt: (_x: number, _z: number, floor?: number) => floor ?? 10 },
    ui: { layer: () => ({ style: {}, classList: { add() {}, remove() {} } }), cards: { hold }, modals: { count: 0 }, hud: { prompt, el: { querySelector: () => null } } },
    save,
  };
  npc.init(ctx as unknown as GameContext);
  return { events, state, save, clue, hold, grants, prompt, ctx };
}

const stepNpc = (dt: number) => {
  npc.update(dt);
  npc.lateUpdate(dt);
};

const campaignCast = (() => {
  const cast = new Set<string>(['peter']);
  const collect = (node: unknown): void => {
    if (!node || typeof node !== 'object') return;
    const a = node as { do?: string; npc?: string; members?: string[] };
    if (a.do === 'npc') {
      if (a.npc) cast.add(a.npc);
      for (const id of a.members ?? []) cast.add(id);
    }
    for (const part of Object.values(node)) collect(part);
  };
  for (const { story } of loadBundledStories()) {
    if (/^(tour|k[1-4])$/.test(story.chapter)) collect(story);
  }
  cast.delete('*');
  return cast;
})();

describe('campaign NPC encounters', () => {
  it('prioritises every campaign quest hand-in over every nearby speaker or escort', () => {
    const { ctx, events, state } = encounter();
    Object.assign(ctx.input, { wasPressed: () => false });
    for (const { data } of loadBundledQuests()) {
      if (data.test || !/^k[1-4]$/.test(data.chapter)) continue;
      for (const q of data.quests) {
        const handIn = turninOf(q);
        if (handIn === 'auto' || !('npc' in handIn)) continue;
        const giver = handIn.npc;
        events.emit('npc:spawn', { npc: giver, chapter: data.chapter, x: 2, z: 0 });
        events.emit('npc:topics', { npc: giver, topics: [{ quest: q.id, kind: 'turnin', label: q.title_de, main: q.kind === 'main', lines: [] }] });
        for (const id of campaignCast) {
          if (id === giver) continue;
          events.emit('npc:spawn', { npc: id, x: 1, z: 0 });
          if (id === 'peter') events.emit('npc:follow', { npc: id, follow: true });
          stepNpc(1 / 60);
          expect(state.state.flags['npc.near'], `${q.id} vs ${id}`).toBe(giver);
          events.emit('npc:despawn', { npc: id });
        }
        events.emit('npc:topics', { npc: giver, topics: [] });
        events.emit('npc:despawn', { npc: giver });
      }
    }
  });

  // Keep the cross-product of shipped objectives and nearby actors.
  it('leaves every authored campaign clue or echo objective to Chronik with any nearby actor', { timeout: 15_000 }, () => {
    const { ctx, events, state, prompt, hold } = encounter();
    const content = loadBundledContent();
    const cast = campaignCast;
    const objectives = loadBundledQuests().filter(({ data }) => !data.test).flatMap(({ data }) =>
      data.quests.flatMap((quest) => quest.objectives.filter((o) => o.type === 'examine' || o.type === 'echo')));
    for (const { clue: id } of objectives) {
      const clue = content.clues.get(id!)!;
      if (clue.where.anchor === 'portable') continue;
      const { x, z } = clue.where;
      ctx.era.current = Array.isArray(clue.where.era) ? clue.where.era[0]! : clue.where.era;
      Object.assign(ctx.player.position, { x, z });
      Object.assign(ctx, { chronikClaimsListen: () => true });
      for (const actor of cast) {
        events.emit('npc:spawn', { npc: actor, x: x + 2, z });
        if (actor === 'peter') events.emit('npc:follow', { npc: actor, follow: true });
        stepNpc(1 / 60);
        expect(state.state.flags['npc.near'], `${id} vs ${actor}`).toBeUndefined();
        expect(prompt).not.toHaveBeenCalled();
        expect(hold).not.toHaveBeenCalled();
        events.emit('npc:despawn', { npc: actor });
      }
    }
  });

  it.each(['court inspection', 'kennel gate', 'Quelle', 'Festsaal choice', 'Q anchor'])(
    'leaves an available %s prompt and its input to the objective with any actor in talk range',
    () => {
      const { ctx, events, state, prompt, hold } = encounter();
      Object.assign(ctx.ui.hud, { objectivePrompt: () => true });
      for (const actor of campaignCast) {
        events.emit('npc:spawn', { npc: actor, x: 2.4, z: 0 });
        if (actor === 'peter') events.emit('npc:follow', { npc: actor, follow: true });
        stepNpc(1 / 60);
        expect(state.state.flags['npc.near'], actor).toBeUndefined();
        expect(prompt).not.toHaveBeenCalled();
        expect(hold).not.toHaveBeenCalled();
        events.emit('npc:despawn', { npc: actor });
      }
    },
  );

  it('offers a conversation only while facing the speaker, and requires a fresh press after closing', () => {
    const { ctx, events, state, hold } = encounter();
    const press = vi.fn(() => true);
    Object.assign(ctx.input, { wasPressed: press });
    events.emit('npc:spawn', { npc: 'peter', x: 1, z: 0 });

    ctx.player.yaw = Math.PI / 2;
    stepNpc(1 / 60);
    expect(state.state.flags['npc.near']).toBeUndefined();
    expect(hold).not.toHaveBeenCalled();
    ctx.player.yaw = -Math.PI / 2;
    stepNpc(1 / 60);
    expect(hold).toHaveBeenCalledOnce();
    events.emit('player:caught', { by: 'pack' });
    press.mockReturnValue(false);
    stepNpc(1 / 60);
    stepNpc(1 / 60);
    expect(hold.mock.calls).toEqual([['talk', true], ['talk', false]]);
    press.mockReturnValue(true);
    stepNpc(1 / 60);
    expect(hold.mock.calls).toEqual([['talk', true], ['talk', false], ['talk', true]]);
  });

  it('takes E for the person the story calls from the wider range without facing (F-A3)', () => {
    const { ctx, events, state, hold } = encounter();
    events.emit('npc:spawn', { npc: 'peter', x: 2.2, z: 0 });
    // Looking past the person: no conversation on offer without the story's call.
    ctx.player.yaw = Math.PI / 2;
    stepNpc(1 / 60);
    expect(state.state.flags['npc.near']).toBeUndefined();
    expect(hold).not.toHaveBeenCalled();
    // The story's prompt calls the player to Peter: one E press opens the talk, still looking past him.
    Object.assign(ctx, { storyTalkNpc: () => 'peter' });
    stepNpc(1 / 60);
    expect(state.state.flags['npc.near']).toBe('peter');
    expect(hold).toHaveBeenCalledWith('talk', true);
  });

  it("does not take the story's call through a wall, even close by", () => {
    const { ctx, events, state, hold } = encounter();
    Object.assign(ctx, { storyTalkNpc: () => 'peter' });
    // a wall between the player at the origin and Peter 2 m east
    Object.assign(ctx.world, { collider: { hits: (x: number) => x > 0.9 && x < 1.1 } });
    events.emit('npc:spawn', { npc: 'peter', x: 2, z: 0 });
    ctx.player.yaw = Math.PI / 2;
    stepNpc(1 / 60);
    expect(state.state.flags['npc.near']).toBeUndefined();
    expect(hold).not.toHaveBeenCalled();
  });

  it("keeps the story's call to the talk range", () => {
    const { ctx, events, state, hold } = encounter();
    Object.assign(ctx, { storyTalkNpc: () => 'peter' });
    events.emit('npc:spawn', { npc: 'peter', x: 6, z: 0 });
    stepNpc(1 / 60);
    expect(state.state.flags['npc.near']).toBeUndefined();
    expect(hold).not.toHaveBeenCalled();
  });

  it('keeps Peter at his outdoor position through indoor travel, era changes, a knockout and Continue', () => {
    const { ctx, events, state } = encounter();
    Object.assign(ctx.input, { wasPressed: () => false });
    Object.assign(ctx.world, { spaceAt: (x: number) => x >= 1208 ? 0 : -1 });
    ctx.era.current = '1793-07';
    const player = ctx.player.position;
    Object.assign(player, { x: 1206, z: -1104 });
    events.emit('npc:spawn', { npc: 'peter', chapter: 'k3', x: 1202, z: -1104, era: '1793-07' });
    events.emit('npc:follow', { npc: 'peter', follow: true });
    stepNpc(0.5);
    const placement = () => state.state.systems.npc!.placed.peter!;
    const waiting = { ...placement() };
    expect(waiting.x).toBeCloseTo(1203.6);

    player.x = 1209;
    stepNpc(1);
    expect(placement()).toEqual(waiting);
    ctx.era.current = 'today';
    events.emit('era:change', { from: '1793-07', to: 'today' });
    player.x = 1059;
    events.emit('player:caught', { by: 'combat' });
    stepNpc(1);
    expect(placement()).toEqual(waiting);
    state.replace(JSON.parse(state.toJSON()));
    events.emit('save:loaded', { slot: 'auto' });
    stepNpc(1);
    expect(placement()).toEqual(waiting);

    ctx.era.current = '1793-07';
    events.emit('era:change', { from: 'today', to: '1793-07' });
    Object.assign(player, { x: 1202, z: -1109 });
    stepNpc(0.5);
    expect(placement().z).toBeLessThan(waiting.z);
    expect(placement().era).toBe('1793-07');
  });

  it('awards a first-talk clue and greeting once, including after reloading and replacing the placement', () => {
    const { events, state, clue, hold, grants } = encounter();
    events.emit('npc:spawn', { npc: 'soll', chapter: 'k1', x: 1, z: 0 });
    expect(state.state.flags[`npc.owns.${clue}`]).toBe(true);
    stepNpc(1 / 60);
    expect(grants.mock.calls).toEqual([[{ id: clue }]]);
    expect(state.state.flags['talked.k1.soll']).toBe(true);
    expect(state.state.systems.npc?.said).toEqual(['test.greet']);
    expect(hold).toHaveBeenLastCalledWith('talk', true);
    events.emit('player:caught', { by: 'pack' });
    expect(hold).toHaveBeenLastCalledWith('talk', false);
    const snapshot = state.toJSON();
    events.emit('npc:despawn', { npc: 'soll' });
    expect(state.state.systems.npc?.placed).toEqual({});
    stepNpc(1 / 60);
    expect(hold.mock.calls).toEqual([['talk', true], ['talk', false]]);

    state.replace(JSON.parse(snapshot));
    events.emit('save:loaded', { slot: 'auto' });
    stepNpc(1 / 60);
    // the greeting is said and there is no topic: no new conversation, not an empty one (TASK-076)
    expect(hold.mock.calls).toEqual([['talk', true], ['talk', false]]);
    expect(grants).toHaveBeenCalledTimes(1);
    expect(say).toHaveBeenCalledTimes(1);
    events.emit('npc:spawn', { npc: 'soll', chapter: 'k2', x: 1, z: 0 });
    expect(state.state.flags[`npc.owns.${clue}`]).toBeUndefined();
    events.emit('npc:despawn', { npc: '*' });
    expect(state.state.systems.npc?.placed).toEqual({});
  });

  it('keeps Imhoff’s queued greeting lines available after a fresh Continue', () => {
    const storage = new MemoryStorage();
    const lines = ['imhoff.t.station1', 'imhoff.t.station1a', 'imhoff.t.station1b'];
    const content = loadBundledContent();
    const installLines = ({ ctx, state }: ReturnType<typeof encounter>) => {
      ctx.era.current = 'today';
      state.mutable.flags['tour.station1.ready'] = true;
      for (const id of lines) ctx.content.dialogue.set(id, content.dialogue.get(id)!);
    };

    const first = encounter({ storage });
    installLines(first);
    first.events.emit('npc:spawn', { npc: 'imhoff', chapter: 'tour', x: 1, z: 0, era: 'today' });
    stepNpc(1 / 60);
    expect(say.mock.lastCall?.[0].map((line: TalkLine) => line.id)).toEqual(lines);
    expect(first.save.flushAutosave('hidden')).toBe(true);
    expect(first.save.peek()?.systems.npc?.said).toEqual(lines.slice(0, 1));
    npc.dispose();

    const after = encounter({ storage });
    installLines(after);
    stepNpc(1 / 60);
    expect(say.mock.lastCall?.[0].map((line: TalkLine) => line.id)).toEqual(lines.slice(1));
    expect(after.state.state.systems.npc?.said).toEqual(lines.slice(0, 2));
  });

  it('shows Liese’s interaction from 4.7 m during a radio line', () => {
    const { ctx, events, prompt, state } = encounter();
    Object.assign(ctx.input, { wasPressed: () => false });
    ctx.content.speakers.set('liese', { id: 'liese', name_de: 'Liese', fiction: true });
    events.emit('npc:spawn', { npc: 'liese', chapter: 'k1', x: 4.7, z: 0 });
    events.emit('dialogue:active', { speaker: 'laub' });
    stepNpc(1 / 60);
    expect(prompt).toHaveBeenLastCalledWith('E', expect.stringContaining('Liese'), 'npc');
    expect(state.state.flags['npc.near']).toBe('liese');
    Object.assign(ctx.input, { bindings: { listen: ['KeyR'] } });
    stepNpc(1 / 60);
    expect(prompt).toHaveBeenLastCalledWith('R', expect.stringContaining('Liese'), 'npc');
    Object.assign(ctx.input, { touchMode: true });
    stepNpc(1 / 60);
    expect(prompt).toHaveBeenLastCalledWith('Aktion', expect.stringContaining('Liese'), 'npc');
  });

  it('leaves a document available, reaches Soll on a clear indoor approach, and stops at walls', () => {
    const { ctx, events, prompt, state } = encounter();
    const hits = vi.fn(() => false);
    let documentNear = true;
    Object.assign(ctx, { chronikTapAvailable: () => documentNear });
    Object.assign(ctx.world, { collider: { hits } });
    Object.assign(ctx.input, { wasPressed: () => false });
    events.emit('npc:spawn', { npc: 'soll', chapter: 'k1', x: 4.3, y: 10, z: 0, room: 'B03.1.eg-registratur' });
    events.emit('npc:topics', { npc: 'soll', topics: [{ quest: 'q.k1.registratur', kind: 'progress', label: 'Der Kanzlist zählt', main: true, lines: [] }] });
    stepNpc(1 / 60);
    expect(state.state.flags['npc.near']).toBeUndefined();

    documentNear = false;
    stepNpc(1 / 60);
    expect(prompt).toHaveBeenLastCalledWith('E', expect.any(String), 'npc');
    expect(state.state.flags['npc.near']).toBe('soll');

    ctx.player.position.x = 2;
    hits.mockReturnValue(true);
    stepNpc(1 / 60);
    expect(state.state.flags['npc.near']).toBeUndefined();
  });

  it('marks Soll’s Matthes question while it advances the quest and keeps the dialogue topic ID', () => {
    const { events, ctx } = encounter();
    const asked = vi.fn();
    events.on('npc:talk', ({ topic }) => asked(topic));
    const line = { id: 'test.matthes', speaker: 'soll', text_de: 'Angewiesen.', once: false,
      trigger: { event: 'npc:talk', npc: 'soll', chapter: 'k1', topic: 'matthes' } };
    ctx.content.dialogue.set(line.id, line);
    events.emit('npc:spawn', { npc: 'soll', chapter: 'k1', x: 1, z: 0 });
    events.emit('npc:topics', { npc: 'soll', topics: [], objectives: [{ chapter: 'k1', topic: 'matthes' }] });
    stepNpc(1 / 60);
    say.mock.lastCall![1]();
    const [topics, choose] = setTopics.mock.lastCall!;
    expect(topics).toContainEqual({ id: 'matthes', label: 'Nach Matthes fragen', asked: false, mark: 'offer' });
    choose('matthes');
    expect(asked).toHaveBeenLastCalledWith('matthes');
    events.emit('npc:topics', { npc: 'soll', topics: [] });
    say.mock.lastCall![1]();
    expect(setTopics.mock.lastCall![0]).toContainEqual({ id: 'matthes', label: 'Nach Matthes fragen', asked: true });
  });

  it.each(['soll', 'hanne', 'jost'])('offers %s’s ready hand-in immediately on E, before any greeting', (id) => {
    const { ctx, events } = encounter();
    const turnedIn = vi.fn();
    events.on('quest:turnin', turnedIn);
    events.emit('npc:spawn', { npc: id, chapter: 'k1', x: 4.3, y: 10, z: 0, room: 'B03.1.eg-registratur' });
    events.emit('npc:topics', { npc: id, topics: [
      { quest: 'q.offer', kind: 'offer', label: 'Eine Aufgabe', main: true, lines: [] },
      { quest: 'q.ready', kind: 'turnin', label: 'Die Zahlen', main: true, lines: [{ speaker: id, text: 'Danke.' }] },
    ] });
    Object.assign(ctx, { chronikTapAvailable: () => true });
    stepNpc(1 / 60);
    expect(say).not.toHaveBeenCalled();
    const [topics, choose] = setTopics.mock.lastCall!;
    expect(topics[0]).toMatchObject({ id: 'qt:q.ready', label: expect.stringContaining('Übergeben') });
    expect(turnedIn).not.toHaveBeenCalled();
    choose(topics[0].id);
    expect(turnedIn).toHaveBeenCalledExactlyOnceWith({ id: 'q.ready', npc: id });
    expect(say.mock.lastCall?.[0][0]).toMatchObject({ text: 'Danke.' });
  });

  it.each([
    ['jost', 'k2', 'q.k2.parforce'], ['hanne', 'k3g', 'q.k3.jaguar'],
  ])('closes %s’s conversation on accepting %s/%s', (giver, chapter, id) => {
    const quest = loadBundledQuests().flatMap(({ data }) => data.quests).find((q) => q.id === id)!;
    const { events, hold } = encounter();
    const accepted = vi.fn();
    events.on('quest:accept', accepted);
    events.emit('npc:spawn', { npc: giver, chapter, x: 2, y: 10, z: 0 });
    events.emit('npc:topics', { npc: giver, topics: [
      { quest: quest.id, kind: 'offer', label: quest.title_de, main: quest.kind === 'main', lines: quest.offer ?? [] },
    ] });
    stepNpc(1 / 60);
    setTopics.mock.lastCall![1](`q:${quest.id}`);
    say.mock.lastCall![1]();
    setTopics.mock.lastCall![1](`qa:${quest.id}`);
    expect(accepted).toHaveBeenCalledExactlyOnceWith({ id: quest.id, npc: giver });
    expect(hold).toHaveBeenLastCalledWith('talk', false);
  });

  it('offers the shipped jaguar errand in the Festsaal hand-in conversation', () => {
    const defs = loadBundledQuests().flatMap(({ data }) => data.quests);
    const festsaal = defs.find((quest) => quest.id === 'q.k3.festsaal')!;
    const jaguar = defs.find((quest) => quest.id === 'q.k3.jaguar')!;
    const { events } = encounter();
    events.emit('npc:spawn', { npc: 'hanne', chapter: 'k3', x: 2, y: 10, z: 0 });
    events.emit('npc:topics', { npc: 'hanne', topics: [
      { quest: festsaal.id, kind: 'turnin', label: festsaal.title_de, main: true, lines: festsaal.turnin_lines ?? [] },
    ] });
    events.on('quest:turnin', () => {
      expect(festsaal.next).toBe(jaguar.id);
      events.emit('npc:topics', { npc: 'hanne', topics: [
        { quest: jaguar.id, kind: 'offer', label: jaguar.title_de, main: false, lines: jaguar.offer ?? [] },
      ] });
    });
    stepNpc(1 / 60);
    setTopics.mock.lastCall![1](`qt:${festsaal.id}`);
    say.mock.lastCall![1]();
    expect(say.mock.lastCall![0].map((line: { text: string }) => line.text)).toContain(jaguar.offer?.[0]?.text);
  });

  it.each([
    ['jost', 'k1', 'q.k1.zwinger', 'q.k1.hundenamen'], ['soll', 'k4', 'q.k4.baumagazin', 'q.k4.pacht'],
  ])('leads %s’s hand-in of %s/%s into the errand it unlocks', (giver, chapter, done, next) => {
    // Review of PR #241: closing every hand-in hid the follow-up offer that the menu used to show.
    const defs = loadBundledQuests().flatMap(({ data }) => data.quests);
    const handed = defs.find((quest) => quest.id === done)!;
    const unlocked = defs.find((quest) => quest.id === next)!;
    expect(unlocked.giver).toEqual({ npc: giver });
    expect(unlocked.available?.after).toContain(done);
    const { events, hold } = encounter();
    events.emit('npc:spawn', { npc: giver, chapter, x: 2, y: 10, z: 0 });
    const older = { quest: 'q.older', kind: 'offer' as const, label: 'Eine Aufgabe', main: false, lines: [{ speaker: giver, text: 'Schon gehört?' }] };
    events.emit('npc:topics', { npc: giver, topics: [
      older,
      { quest: handed.id, kind: 'turnin', label: handed.title_de, main: true, lines: [{ speaker: giver, text: 'Danke.' }] },
    ] });
    events.on('quest:turnin', () => events.emit('npc:topics', { npc: giver, topics: [
      older, { quest: unlocked.id, kind: 'offer', label: unlocked.title_de, main: false, lines: unlocked.offer ?? [] },
    ] }));
    stepNpc(1 / 60);
    setTopics.mock.lastCall![1](`qt:${handed.id}`);
    say.mock.lastCall![1]();
    // the new errand, not the offer the giver already had before the hand-in
    expect(say.mock.lastCall![0].map((line: { text: string }) => line.text)).toEqual((unlocked.offer ?? []).map((line) => line.text));
    expect(hold).not.toHaveBeenLastCalledWith('talk', false);
  });

  it('closes a hand-in that unlocks nothing new with the giver', () => {
    const { events, hold } = encounter();
    events.emit('npc:spawn', { npc: 'soll', chapter: 'k3', x: 2, y: 10, z: 0 });
    const topics = [
      { quest: 'q.older', kind: 'offer' as const, label: 'Eine Aufgabe', main: false, lines: [{ speaker: 'soll', text: 'Schon gehört?' }] },
      { quest: 'q.ready', kind: 'turnin' as const, label: 'Die Etiketten', main: false, lines: [{ speaker: 'soll', text: 'Danke.' }] },
    ];
    events.emit('npc:topics', { npc: 'soll', topics });
    events.on('quest:turnin', () => events.emit('npc:topics', { npc: 'soll', topics: [topics[0]!] }));
    stepNpc(1 / 60);
    setTopics.mock.lastCall![1]('qt:q.ready');
    say.mock.lastCall![1]();
    expect(hold).toHaveBeenLastCalledWith('talk', false);
  });

  it('in a climax beat Jost takes „Sich stellen“ in his own words: no turn-in card before his first line (R22-12)', () => {
    const quest = loadBundledQuests().flatMap(({ data }) => data.quests).find((q) => q.id === 'q.k4.stellen')!;
    expect(turninOf(quest)).toEqual({ npc: 'pikeur' });
    const { ctx, events, hold } = encounter();
    const farewell = [...loadBundledContent().dialogue.values()].find((line) => line.text_de.includes('Abblasen musst du'))!;
    ctx.content.dialogue.set(farewell.id, farewell);
    Object.assign(ctx.ui.cards, { climax: true });
    const turnedIn = vi.fn();
    events.on('quest:turnin', turnedIn);
    events.emit('npc:spawn', { npc: 'pikeur', chapter: 'k4', x: 2, y: 10, z: 0 });
    events.emit('npc:topics', { npc: 'pikeur', topics: [
      { quest: quest.id, kind: 'turnin', label: quest.title_de, main: true, lines: quest.turnin_lines ?? [] },
    ] });
    Object.assign(ctx, { chronikTapAvailable: () => true });
    stepNpc(1 / 60);
    expect(setCard).not.toHaveBeenCalled();
    expect(setTopics).not.toHaveBeenCalled();
    expect(turnedIn).toHaveBeenCalledExactlyOnceWith({ id: quest.id, npc: 'pikeur' });
    const [lines, done] = say.mock.lastCall!;
    expect(lines.map((line: { text: string }) => line.text)).toEqual([
      expect.stringMatching(/^Ich bin’s\. Jost\./), expect.stringMatching(/^Nimm das Horn\./),
    ]);
    done();
    expect(say.mock.lastCall![0].map((line: TalkLine) => line.text)).toContain(farewell.text_de);
    say.mock.lastCall![1]();
    expect(hold).toHaveBeenLastCalledWith('talk', false);
    expect(setTopics).not.toHaveBeenCalled();
  });

  it('a thrown chestnut bounces off a placed person, where it stands now (TASK-095)', () => {
    const kq: { npc?: { list(): { npc: string; x: number; z: number }[] } } = {};
    const { events, state } = encounter({ kq });
    events.emit('npc:spawn', { npc: 'soll', chapter: 'k1', x: 6, z: 0 });
    stepNpc(1 / 60);
    events.emit('player:caught', { by: 'pack' });
    npc.frame(0.1);
    const pelt = (x: number) => {
      const q = { ax: x, ay: 11.2, az: -1, bx: x, by: 11.1, bz: 1, receipt: { hit: false } };
      events.emit('world:pelt', q);
      return q.receipt;
    };
    expect(pelt(6)).toEqual({ hit: true, npc: 'soll', at: expect.closeTo(0.285), x: 6, z: 0 });
    expect(pelt(8).hit).toBe(false);
    // over his head: no hit
    const high = { ax: 6, ay: 13.5, az: -1, bx: 6, by: 13.4, bz: 1, receipt: { hit: false } };
    events.emit('world:pelt', high);
    expect(high.receipt.hit).toBe(false);
    // he walks off his placement for a while (a watcher going to a noise): the body is there now
    events.emit('npc:offset', { npc: 'soll', dx: 2, dz: 0 });
    expect(pelt(6).hit).toBe(false);
    expect(pelt(8)).toMatchObject({ hit: true, npc: 'soll', x: 8 });
    expect(kq.npc!.list().find((n) => n.npc === 'soll')).toMatchObject({ x: 8, z: 0 });
    // the placement (what is saved) is still his post
    expect(state.state.systems.npc?.placed.soll).toMatchObject({ x: 6, z: 0 });
    events.emit('npc:offset', { npc: 'soll', dx: 0, dz: 0 });
    expect(pelt(6).hit).toBe(true);
    // another era: nobody there
    events.emit('npc:spawn', { npc: 'soll', chapter: 'k1', x: 6, z: 0, era: 'today' });
    expect(pelt(6).hit).toBe(false);
  });

  it('makes a loading watcher drawable and hittable in the same step and keeps it during a pending replacement', async () => {
    const { events, ctx } = encounter();
    const asCtx = ctx as unknown as GameContext;
    let finishLoad!: (model: { scene: Group; animations: [] }) => void;
    asCtx.assets.peek = () => null;
    asCtx.assets.model = () => new Promise((resolve) => { finishLoad = resolve; });
    const pelt = (x: number) => {
      const q = { ax: x, ay: 11.2, az: -1, bx: x, by: 11.1, bz: 1, receipt: { hit: false } };
      events.emit('world:pelt', q);
      return q.receipt.hit;
    };
    events.emit('npc:spawn', { npc: 'soll', x: 6, z: 0, watch: { fov: 70, range: 14 } });
    npc.frame(1 / 60);
    expect(asCtx.npcWatcherBody?.('soll')).toBeNull();
    expect(pelt(6)).toBe(false);

    finishLoad({ scene: new Group(), animations: [] });
    await Promise.resolve();
    const placed = ctx.scene.getObjectByName('npc-soll')!;
    expect(placed.position.x).toBe(6);
    expect(placed.visible).toBe(true);
    expect(asCtx.npcWatcherBody?.('soll')).toMatchObject({ x: 6, z: 0, bound: false });
    expect(pelt(6)).toBe(true);

    const root = new Group();
    root.position.set(8, 10, 0);
    root.visible = false;
    let person = { root, info: { height: 1.7 } };
    asCtx.people = { bySpeaker: () => person } as unknown as GameContext['people'];
    npc.frame(1 / 60);
    expect(pelt(6)).toBe(true);
    expect(pelt(8)).toBe(false);
    root.visible = true;
    expect(pelt(6)).toBe(true);
    expect(pelt(8)).toBe(false);
    npc.frame(1 / 60);
    expect(placed.visible).toBe(false);
    expect(pelt(6)).toBe(false);
    expect(pelt(8)).toBe(true);

    const replacement = new Group();
    replacement.position.set(10, 10, 0);
    replacement.visible = false;
    person = { root: replacement, info: { height: 1.7 } };
    npc.frame(1 / 60);
    expect(asCtx.npcWatcherBody?.('soll')).toMatchObject({ x: 8, bound: true });
    expect(pelt(8)).toBe(true);
    expect(pelt(10)).toBe(false);
    root.visible = false;
    replacement.visible = true;
    npc.frame(1 / 60);
    expect(asCtx.npcWatcherBody?.('soll')).toMatchObject({ x: 10, bound: true });
    expect(pelt(10)).toBe(true);
    replacement.visible = false;
    npc.frame(1 / 60);
    expect(pelt(6)).toBe(true);
  });

  it('does not give a nearby player the rig gaze while a watcher has a court heading', () => {
    const { events, ctx } = encounter();
    const frame = vi.spyOn(RiggedNpc.prototype, 'frame');
    events.emit('npc:spawn', { npc: 'soll', chapter: 'k1', x: 6, z: 0, watch: { fov: 70, range: 14 } });
    npc.frame(1 / 60);
    expect(frame).toHaveBeenLastCalledWith(expect.objectContaining({ lookAt: ctx.camera.position }));
    events.emit('npc:yaw', { npc: 'soll', yaw: 0 });
    npc.frame(1 / 60);
    expect(frame).toHaveBeenLastCalledWith(expect.objectContaining({ lookAt: null }));
    events.emit('npc:yaw', { npc: 'soll', yaw: null });
    npc.frame(1 / 60);
    expect(frame).toHaveBeenLastCalledWith(expect.objectContaining({ lookAt: ctx.camera.position }));
  });

  it('once everything is said, the person no longer takes E; a forced open shows a line, never an empty box (TASK-076)', () => {
    const kq: { npc?: { talk(npc: string): boolean; state(): { open: boolean } } } = {};
    const { events, state, hold, prompt } = encounter({ kq });
    events.emit('npc:spawn', { npc: 'soll', chapter: 'k1', x: 1, z: 0 });
    stepNpc(1 / 60);
    expect(say).toHaveBeenCalledTimes(1);
    expect(say.mock.calls[0][0].map((l: { id: string }) => l.id)).toEqual(['test.greet']);
    events.emit('player:caught', { by: 'pack' });
    prompt.mockClear();
    // still standing next to him, E held: the greeting was all he had, so no prompt and no conversation
    for (let i = 0; i < 3; i++) stepNpc(1 / 60);
    expect(hold.mock.calls).toEqual([['talk', true], ['talk', false]]);
    expect(prompt.mock.calls.filter(([key]) => key !== null)).toEqual([]);
    expect(state.state.flags['npc.near']).toBeUndefined();
    // a forced open (debug hook) says the silent line instead of opening an empty box
    expect(kq.npc!.talk('soll')).toBe(true);
    expect(say).toHaveBeenCalledTimes(2);
    expect(say.mock.calls[1][0].map((l: { id: string }) => l.id)).toEqual(['npc.silent']);
  });

  it('a placement in another era or on another floor cannot be talked to from here', () => {
    const { events, ctx, grants } = encounter();
    events.emit('npc:spawn', { npc: 'soll', chapter: 'k1', era: '1793-02', x: 1, y: 10, z: 0 });
    stepNpc(1 / 60);
    expect(grants).not.toHaveBeenCalled();
    ctx.era.current = '1793-02';
    ctx.player.position.y = 15;
    events.emit('era:change', { from: '1789', to: '1793-02' });
    stepNpc(1 / 60);
    expect(grants).not.toHaveBeenCalled();
    ctx.player.position.y = 10;
    stepNpc(1 / 60);
    expect(grants).toHaveBeenCalledTimes(1);
  });

  it('the talk prompt puts a name with an article in the dative; other names stay as they are (TASK-078)', () => {
    const named = encounter();
    const prompt = vi.fn();
    named.ctx.ui.hud.prompt = prompt;
    named.ctx.content.speakers.set('soll', { id: 'soll', name_de: 'Der Kanzlist', dative_de: 'dem Kanzlisten', historical: false });
    named.events.emit('npc:spawn', { npc: 'soll', chapter: 'k1', x: 1, z: 0 });
    stepNpc(1 / 60);
    expect(prompt).toHaveBeenCalledWith('E', 'Mit dem Kanzlisten sprechen', 'npc');
    npc.dispose();

    const plain = encounter();
    plain.ctx.ui.hud.prompt = prompt;
    prompt.mockClear();
    plain.events.emit('npc:spawn', { npc: 'soll', chapter: 'k1', x: 1, z: 0 });
    stepNpc(1 / 60);
    expect(prompt).toHaveBeenCalledWith('E', 'Mit Kanzlist Gottlob Soll sprechen', 'npc');
  });
});

describe('standing people are solid (round 14, R14-14)', () => {
  it('pushes the player out of a standing person, but never into a wall', () => {
    const { events, ctx } = encounter();
    Object.assign(ctx.input, { wasPressed: () => false });
    events.emit('npc:spawn', { npc: 'soll', chapter: 'k1', era: '1789', x: 0.2, y: 10, z: 0 });
    stepNpc(1 / 60);
    expect(Math.hypot(ctx.player.position.x - 0.2, ctx.player.position.z)).toBeCloseTo(0.6, 3);
    // a wall right behind the player: the push is skipped instead of moving the player into it
    Object.assign(ctx.player.position, { x: 0, z: 0 });
    Object.assign(ctx.world, { collider: { hits: (x: number) => x < -0.1 } });
    stepNpc(1 / 60);
    expect(ctx.player.position).toMatchObject({ x: 0, z: 0 });
    // in another era the person is not there
    Object.assign(ctx.world, { collider: undefined });
    ctx.era.current = '1793-02';
    stepNpc(1 / 60);
    expect(ctx.player.position).toMatchObject({ x: 0, z: 0 });
  });

  it('does not bounce the player between two people standing close together', () => {
    const { events, ctx } = encounter();
    Object.assign(ctx.input, { wasPressed: () => false });
    events.emit('npc:spawn', { npc: 'soll', chapter: 'k1', era: '1789', x: 0.5, y: 10, z: 0 });
    events.emit('npc:spawn', { npc: 'hanne', chapter: 'k1', era: '1789', x: -0.5, y: 10, z: 0 });
    Object.assign(ctx.player.position, { x: 0.05, z: 0.1 });
    const seen: number[] = [];
    for (let i = 0; i < 6; i++) {
      stepNpc(1 / 60);
      seen.push(ctx.player.position.x);
    }
    // the player slides out between them and settles: no flip-flop from one side to the other
    for (const x of seen) expect(x).toBeGreaterThanOrEqual(-1e-6);
    expect(Math.abs(seen[5]! - seen[4]!)).toBeLessThan(1e-3);
    const p = ctx.player.position;
    expect(Math.hypot(p.x - 0.5, p.z)).toBeGreaterThan(0.58);
    expect(Math.hypot(p.x + 0.5, p.z)).toBeGreaterThan(0.58);
  });
});
