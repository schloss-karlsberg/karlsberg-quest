import { Group, PerspectiveCamera, Scene } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GameContext } from '../src/core/context';
import { EventBus } from '../src/core/events';
import { createInitialState, GameStateStore } from '../src/core/state';
import '../src/systems/quests/strings';
import npc from '../src/systems/npc';
import { RiggedNpc } from '../src/systems/npc/rigged';

const { say, setTopics, setCard } = vi.hoisted(() => ({ say: vi.fn(), setTopics: vi.fn(), setCard: vi.fn() }));
vi.mock('../src/systems/npc/ui', () => ({
  ConversationView: class {
    open = false;
    onClose?: () => void;
    show(_title: string, onClose: () => void) { this.open = true; this.onClose = onClose; }
    close() { if (this.open) { this.open = false; this.onClose?.(); } }
    say = say;
    setTopics = setTopics;
    setCard = setCard;
    tick() {}
  },
}));

afterEach(() => { npc.dispose(); vi.unstubAllGlobals(); say.mockClear(); setTopics.mockClear(); setCard.mockClear(); vi.restoreAllMocks(); });

/** `kq`: a stand-in `window.kq`, where the system installs its debug hooks (`kq.npc.talk`). */
function encounter({ kq }: { kq?: object } = {}) {
  vi.stubGlobal('window', kq ? { kq } : {});
  const events = new EventBus();
  const state = new GameStateStore(createInitialState());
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
    player: { position: { x: 0, y: 10, z: 0 } }, input: { bindings: {}, wasPressed: () => true },
    content: { dialogue: new Map([[line.id, line]]), speakers: new Map(), clues: new Set([clue]) },
    world: { heightAt: (_x: number, _z: number, floor?: number) => floor ?? 10 },
    ui: { layer: () => ({ style: {}, classList: { add() {}, remove() {} } }), cards: { hold }, modals: { count: 0 }, hud: { prompt, el: { querySelector: () => null } } },
    save: { autosave() {} },
  };
  npc.init(ctx as unknown as GameContext);
  return { events, state, clue, hold, grants, prompt, ctx };
}

describe('campaign NPC encounters', () => {
  it('awards a first-talk clue and greeting once, including after reloading and replacing the placement', () => {
    const { events, state, clue, hold, grants } = encounter();
    events.emit('npc:spawn', { npc: 'soll', chapter: 'k1', x: 1, z: 0 });
    expect(state.state.flags[`npc.owns.${clue}`]).toBe(true);
    npc.update(1 / 60);
    expect(grants.mock.calls).toEqual([[{ id: clue }]]);
    expect(state.state.flags['talked.k1.soll']).toBe(true);
    expect(state.state.systems.npc?.said).toEqual(['test.greet']);
    expect(hold).toHaveBeenLastCalledWith('talk', true);
    events.emit('player:caught', { by: 'pack' });
    expect(hold).toHaveBeenLastCalledWith('talk', false);
    const snapshot = state.toJSON();
    events.emit('npc:despawn', { npc: 'soll' });
    expect(state.state.systems.npc?.placed).toEqual({});
    npc.update(1 / 60);
    expect(hold.mock.calls).toEqual([['talk', true], ['talk', false]]);

    state.replace(JSON.parse(snapshot));
    events.emit('save:loaded', { slot: 'auto' });
    npc.update(1 / 60);
    // the greeting is said and there is no topic: no new conversation, not an empty one (TASK-076)
    expect(hold.mock.calls).toEqual([['talk', true], ['talk', false]]);
    expect(grants).toHaveBeenCalledTimes(1);
    expect(say).toHaveBeenCalledTimes(1);
    events.emit('npc:spawn', { npc: 'soll', chapter: 'k2', x: 1, z: 0 });
    expect(state.state.flags[`npc.owns.${clue}`]).toBeUndefined();
    events.emit('npc:despawn', { npc: '*' });
    expect(state.state.systems.npc?.placed).toEqual({});
  });

  it('shows Liese’s interaction from 4.7 m during a radio line', () => {
    const { ctx, events, prompt, state } = encounter();
    Object.assign(ctx.input, { wasPressed: () => false });
    ctx.content.speakers.set('liese', { id: 'liese', name_de: 'Liese', fiction: true });
    events.emit('npc:spawn', { npc: 'liese', chapter: 'k1', x: 4.7, z: 0 });
    events.emit('dialogue:active', { speaker: 'laub' });
    npc.update(1 / 60);
    expect(prompt).toHaveBeenLastCalledWith('E', expect.stringContaining('Liese'), 'npc');
    expect(state.state.flags['npc.near']).toBe('liese');
    Object.assign(ctx.input, { bindings: { listen: ['KeyR'] } });
    npc.update(1 / 60);
    expect(prompt).toHaveBeenLastCalledWith('R', expect.stringContaining('Liese'), 'npc');
    Object.assign(ctx.input, { touchMode: true });
    npc.update(1 / 60);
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
    npc.update(1 / 60);
    expect(state.state.flags['npc.near']).toBeUndefined();

    documentNear = false;
    npc.update(1 / 60);
    expect(prompt).toHaveBeenLastCalledWith('E', expect.any(String), 'npc');
    expect(state.state.flags['npc.near']).toBe('soll');

    ctx.player.position.x = 2;
    hits.mockReturnValue(true);
    npc.update(1 / 60);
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
    npc.update(1 / 60);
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
    npc.update(1 / 60);
    expect(say).not.toHaveBeenCalled();
    const [topics, choose] = setTopics.mock.lastCall!;
    expect(topics[0]).toMatchObject({ id: 'qt:q.ready', label: expect.stringContaining('Übergeben') });
    expect(turnedIn).not.toHaveBeenCalled();
    choose(topics[0].id);
    expect(turnedIn).toHaveBeenCalledExactlyOnceWith({ id: 'q.ready', npc: id });
    expect(say.mock.lastCall?.[0][0]).toMatchObject({ text: 'Danke.' });
  });

  it('a thrown chestnut bounces off a placed person, where it stands now (TASK-095)', () => {
    const kq: { npc?: { list(): { npc: string; x: number; z: number }[] } } = {};
    const { events, state } = encounter({ kq });
    events.emit('npc:spawn', { npc: 'soll', chapter: 'k1', x: 6, z: 0 });
    npc.update(1 / 60);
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
    npc.update(1 / 60);
    expect(say).toHaveBeenCalledTimes(1);
    expect(say.mock.calls[0][0].map((l: { id: string }) => l.id)).toEqual(['test.greet']);
    events.emit('player:caught', { by: 'pack' });
    prompt.mockClear();
    // still standing next to him, E held: the greeting was all he had, so no prompt and no conversation
    for (let i = 0; i < 3; i++) npc.update(1 / 60);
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
    events.emit('npc:spawn', { npc: 'soll', chapter: 'k1', era: '1793-02', x: 0, y: 10, z: 0 });
    npc.update(1 / 60);
    expect(grants).not.toHaveBeenCalled();
    ctx.era.current = '1793-02';
    ctx.player.position.y = 15;
    events.emit('era:change', { from: '1789', to: '1793-02' });
    npc.update(1 / 60);
    expect(grants).not.toHaveBeenCalled();
    ctx.player.position.y = 10;
    npc.update(1 / 60);
    expect(grants).toHaveBeenCalledTimes(1);
  });

  it('the talk prompt puts a name with an article in the dative; other names stay as they are (TASK-078)', () => {
    const named = encounter();
    const prompt = vi.fn();
    named.ctx.ui.hud.prompt = prompt;
    named.ctx.content.speakers.set('soll', { id: 'soll', name_de: 'Der Kanzlist', dative_de: 'dem Kanzlisten', historical: false });
    named.events.emit('npc:spawn', { npc: 'soll', chapter: 'k1', x: 1, z: 0 });
    npc.update(1 / 60);
    expect(prompt).toHaveBeenCalledWith('E', 'Mit dem Kanzlisten sprechen', 'npc');
    npc.dispose();

    const plain = encounter();
    plain.ctx.ui.hud.prompt = prompt;
    prompt.mockClear();
    plain.events.emit('npc:spawn', { npc: 'soll', chapter: 'k1', x: 1, z: 0 });
    npc.update(1 / 60);
    expect(prompt).toHaveBeenCalledWith('E', 'Mit Kanzlist Gottlob Soll sprechen', 'npc');
  });
});
