import { BAUMAGAZIN_WAVE } from '../src/systems/combat/packs';
import { actionLabel, objectiveInputText } from '../src/ui/actionLabel';
import { expect, vi } from 'vitest';
import { ERAS } from '../src/core/era';
import type { GameEvents } from '../src/core/events';
import { t } from '../src/i18n';
import { enemyDef } from '../src/rpg/enemies';
import { itemDef } from '../src/rpg/items';
import type { QuestDef } from '../src/rpg/types';
import { clueEras, requiredScan } from '../src/systems/chronik/logic';
import { upsertGroup } from '../src/systems/combat/rules';
import { HornBlow } from '../src/systems/hunt/hornBlow';
import { createCombatSlice } from '../src/systems/combat';
import { INSPECT_R } from '../src/systems/court/logic';
import { TALK_R } from '../src/systems/npc';
import { ProgressionCore, createProgressionSlice } from '../src/systems/progression/logic';
import { PICKUP_REACH } from '../src/systems/progression';
import { canFind } from '../src/systems/quelle/layout';
import quests from '../src/systems/quests';
import { loadBundledQuests } from '../src/systems/quests/data';
import { need, turninOf } from '../src/systems/quests/logic';
import { bearingTo } from '../src/systems/quests/wayfinding';
import { Tracker } from '../src/systems/quests/hud';
import { combatRow } from '../src/systems/quests/combatRule';
import story from '../src/systems/story';
import { holdSeconds, substituteName, subtitlePages } from '../src/systems/story/dialogue/presenter';
import { anchorInRange, isReturnHold, shiftAnchor } from '../src/systems/story/shiftAnchor';
import { evaluate } from '../src/systems/story/engine';
import type { Condition, EndingId } from '../src/systems/story/types';
import { loadBundledStories, storiesInPlay } from '../src/systems/story/stories';
import walk from '../src/systems/walk';
import { fight, type Encounter } from './combat-bots';
import { humanFight } from './combat-human';
import type { CampaignGame } from './story-runtime.test';

type Position = { x: number; z: number };
const distance = (a: Position, b: Position) => Math.hypot(a.x - b.x, a.z - b.z);
const dt = 0.25;

export interface CampaignHudLoadout {
  xp: number;
  level: number;
  skills: Record<string, number>;
  consumables: Record<string, number>;
  bussole: boolean;
  lantern: { lit: boolean; oil: number };
  sideQuests: string[];
}

/**
 * One player, following the live QuestRuntime lead on every tick. Story, walking NPCs,
 * quest lifecycle, shifts, save/Continue and reward levels run in their shipped systems.
 * Movement between markers and the remaining feature inputs are modeled at their event
 * boundaries. The collision-backed tests exercise detailed terrain, stairs and doors.
 */
export async function runMarkedCampaign(boot: () => Promise<CampaignGame>, dispose: () => void, ending: EndingId, measurement: 'first-hour' | 'campaign' | false = false, onTick?: () => void) {
  const measureFirstHour = measurement === 'first-hour';
  const hudLoadouts: Record<string, CampaignHudLoadout> = {};
  let game = await boot();
  let { ctx, state, events, player, era, save, modalLayer } = game;
  const defs = new Map<string, QuestDef>(loadBundledQuests().filter(({ data }) => !data.test)
    .flatMap(({ data }) => data.quests.map((q) => [q.id, q])));
  const progress = () => state.slice('progression', createProgressionSlice);
  const progression = new ProgressionCore(progress, {
    emit: (name, payload) => events.emit(name, payload), item: itemDef,
    setMembers: () => [], statOptions: () => ({}), setLevelFlag: (level) => { state.mutable.flags['rpg.level'] = level; },
  });
  const groups = new Map<string, GameEvents['enemy:spawn']>();
  const firstBeats: string[] = [];
  const radioLines: { id: string; until?: Condition; beat: string; emit: number; read: number; walked: number; start?: number;
    optional?: boolean; views: { start: number; end?: number; endedBy?: string; action?: string }[] }[] = [];
  let walked = 0;
  let admittedAt = Infinity;
  let action: string | undefined;
  let activeLine: typeof radioLines[number] | undefined;
  let time = 0;
  const quarryHandoffEras = new Set<string>();
  const heard = new Set<string>();
  const cues: GameEvents['story:cue'][] = [];
  let pack: GameEvents['threat:configure'] | null = null;
  let packSpent = false;
  /** The horn Jost hands over (story cue 'hunt:blow'): this harness stands in for the hunt system. */
  const horn: { blow: HornBlow | null; released: number } = { blow: null, released: 0 };
  const configuredPack = () => pack as GameEvents['threat:configure'] | null;
  let at = player.position;
  let marker = vi.mocked(ctx.ui.hud.setMarker);
  const tracker = vi.spyOn(Tracker.prototype, 'render');
  let choose = game.dialogue();
  function bind() {
    if (measurement) {
      game.events.on('dialogue:say', ({ id, text, ms, until }) => {
        const filled = substituteName(text, state.state.systems.story?.name ?? '');
        const read = holdSeconds(filled.slice(subtitlePages(filled).at(-1)![0]), ms);
        radioLines.push({ id: id ?? filled, until: until as Condition | undefined, beat: state.state.systems.story?.beat ?? '', emit: time, read, walked, views: [] });
      });
      game.events.on('photo:good', () => { action = 'photo'; });
      game.events.on('court:admitted', () => {
        action = 'showed the letter';
        admittedAt = time;
      });
      game.events.on('shift:begin', () => { action = 'shifted era'; });
      game.events.on('quelle:touch', () => { action = 'touched the water'; });
      game.events.on('era:change', () => { action ??= 'shifted era'; });
      game.events.on('echo:start', () => { action = 'started listening'; });
      game.events.on('clue:found', () => { action ??= 'examined a clue'; });
    }
    ({ ctx, state, events, player, era, save, modalLayer } = game);
    at = player.position;
    marker = vi.mocked(ctx.ui.hud.setMarker);
    choose = game.dialogue();
    groups.clear();
    const oldPack = pack;
    pack = null;
    const spent = packSpent;
    if (!game.measureLevels) {
      events.on('xp:grant', ({ amount, reason, receipt }) => {
        const received = progression.grantXp(amount, reason);
        if (receipt) receipt.amount = received;
      });
      events.on('item:grant', ({ item, count, receipt }) => {
        const received = progression.grantItem(item, count);
        if (receipt) receipt.amount = received;
      });
      events.on('codex:unlocked', ({ factId }) => progression.codex(factId));
      events.on('loot:place', (p) => progression.place({ ...p, drop: !!p.quest && !p.id.startsWith(`${p.quest}.`) }));
      events.on('enemy:killed', (e) => progression.enemyKilled(e, enemyDef(e.kind)));
      events.on('loot:clear', (p) => progression.clear(p));
    }
    events.on('skill:grant', ({ skill, level }) => { state.mutable.skills[skill] = Math.max(state.mutable.skills[skill] ?? 0, level); });
    events.on('enemy:spawn', (p) => {
      const saved = state.state.systems.combat?.groups[p.group];
      if (!saved || saved.killed < saved.count) groups.set(p.group, p);
    });
    events.on('enemy:despawn', ({ group }) => { groups.delete(group); });
    events.on('story:beat', ({ chapter, beat, resume }) => {
      if (!resume) firstBeats.push(`${chapter}/${beat}`);
      // Start the return from outside the anchor radius to exercise the lead in both eras.
      if (!resume && beat === 'k4_9') player.teleport(1465, -1450);
    });
    events.on('echo:end', ({ id, aborted }) => { if (!aborted) heard.add(id); });
    events.on('era:change', () => room(null));
    events.on('story:cue', (cue) => {
      cues.push(cue);
      // a Continue asks again and the notes start over
      if (cue.id === 'hunt:blow') {
        horn.blow = new HornBlow();
        horn.released = 0;
      }
    });
    events.on('threat:configure', (config) => {
      if (config.kind !== 'pack') return;
      const removed = !!pack && !config.active;
      pack = config.active ? config : null;
      packSpent = config.active && spent && oldPack?.mode === config.mode;
      if (removed) events.emit('hunt:end', { reason: 'configure' });
    });
    events.on('lantern:request', ({ lit }) => { if (lit !== undefined) player.stats.lanternLit = lit; });
    events.on('npc:despawn', ({ npc }) => { delete state.mutable.systems.npc?.placed[npc]; });
    walk.init(ctx);
    game.initQuests();
  }

  const offersListen = new Set<string>();
  let holdTicks = 0;
  function takeOfferedListen(): boolean {
    if (holdTicks > 0) {
      if (--holdTicks === 0) game.holdListen(false);
      else return true;
    }
    const prompt = game.prompt.mock.calls.findLast(([, , owner]) => owner === 'chronik');
    const id = window.kq?.chronik?.target();
    if (prompt?.[0] !== actionLabel(ctx.input, 'listen', 0, 'KeyE') || !id ||
        (prompt[1] !== t('chronik.prompt.listen') && prompt[1] !== t('chronik.prompt.both'))) return false;
    const echo = ctx.content.cluesAt(at.x, at.z, era.current).find((c) => c.kind === 'echo' &&
      window.kq?.chronik?.status(c.id) === 'available' && window.kq?.chronik?.echo().id !== c.id);
    if (!echo) throw new Error(`Dead Lauschen prompt at ${id}`);
    offersListen.add(echo.id);
    game.pressInteract();
    game.holdListen(true);
    holdTicks = Math.ceil(0.9 / dt);
    return true;
  }

  function inspect(id: string) {
    const c = ctx.content.clues.get(id)!;
    if (state.state.inventory.clues.includes(id) || distance(at, c.where) > c.where.radius ||
        !clueEras(c).includes(era.current)) return;
    const lantern = c.requires?.lantern ?? c.needsLantern;
    if (lantern !== undefined) player.stats.lanternLit = lantern;
    ctx.world.setScanMode(requiredScan(c) as typeof ctx.world.scanMode);
    if (c.requires?.skill === 'kartograf:3') {
      const point = { ...c.where, y: at.y };
      events.emit('measure:done', { a: point, b: point, distance: 0, horizontal: 0, rise: 0 });
    } else if (c.kind !== 'echo' && holdTicks === 0) {
      game.pressInteract();
    }
  }

  function room(inside: string | null) {
    const flags = state.mutable.flags;
    if (inside) {
      flags['interior.room'] = inside;
      flags['interior.building'] = 'palace';
    } else {
      delete flags['interior.room'];
      delete flags['interior.building'];
    }
    if (state.state.systems.story?.room !== inside) choose.room(inside);
  }

  function talk(npc: string, topic = 'greet') {
    const p = state.state.systems.npc?.placed[npc];
    if (!p || p.era !== era.current || distance(at, p) >= TALK_R) return false;
    if (p.room) room(p.room);
    const chapter = state.state.systems.story?.chapter ?? '';
    state.mutable.flags[`talked.${chapter}.${npc}`] = true;
    state.mutable.flags[`talked.${chapter}.${npc}.${topic}`] = true;
    events.emit('npc:talk', { npc, chapter, topic });
    events.emit('npc:conversation', { npc, open: false });
    return true;
  }

  const recoveries = new Set<string>();
  const returned = new Set<string>();
  let wake: string | null = null;
  function lose(id: string, cause?: GameEvents['player:caught']) {
    expect(era.current, id).not.toBe('today');
    recoveries.add(id);
    wake = id;
    if (cause) events.emit('player:caught', cause);
    else events.emit('lantern:empty', {});
  }
  const battles = new Set<string>();
  function fightAtMarker(p: GameEvents['enemy:spawn']) {
    const { level, equipped: { weapon } } = progress();
    expect(weapon, p.group).toBeTruthy();
    const remaining = p.count ?? 1;
    const combat = state.slice('combat', createCombatSlice);
    upsertGroup(combat.groups, p);
    const build = { level, weapon: weapon! };
    const enc: Encounter = { group: p.group, kind: p.kind, count: remaining, tier: p.tier ?? 1,
      era: p.era, extra: p, field: { x: p.x, z: p.z, from: { x: at.x, z: at.z },
        wait: p.group === BAUMAGAZIN_WAVE ? 8 : undefined,
        time: p.time === 'dusk' || p.time === 'night' ? p.time : era.current === '1793-02' ? 'night' : 'day' } };
    if (p.boss) {
      const win = Array.from({ length: 24 }, (_, i) => i + 1).some((seed) => humanFight(build, enc, seed, { seconds: 210, profile: { balsam: Math.min(2, progression.count('item.balsam')) } }).won);
      expect(win, `${p.group} at level ${level} with ${weapon}, ${progression.count('item.balsam')} balsam; ${JSON.stringify(enc)}`).toBe(true);
    } else {
      const result = fight(build, enc, 'skilled', { seconds: 180 });
      expect(result.dead || result.killed < remaining ? result : null, `${p.group} at level ${level}`).toBeNull();
    }
    battles.add(p.group);
    groups.delete(p.group);
    for (let i = 0; i < remaining; i++) {
      const id = `${p.group}:${i}`;
      combat.groups[p.group]!.killed++;
      events.emit('enemy:killed', { id, group: p.group, kind: p.kind, era: p.era, x: p.x, z: p.z, boss: p.boss ?? false, by: 'light',
        quest: p.quest, objective: p.objective });
      events.emit('xp:grant', { amount: Math.round(enemyDef(p.kind)?.xp ?? 0), reason: `enemy:${p.kind}` });
    }
    events.emit('enemy:cleared', { group: p.group, kind: p.kind });
  }

  bind();
  const continued = new Set<string>();
  const continuedBeats = new Set<string>();
  const continuedEras = new Set<string>();
  const continuedStates = new Set<string>();
  const trail: string[] = [];
  const seams = new Set([
    'tour/t19', 'tour/t20', 'k1/k1_0', 'k1/k1_0b', 'k1/k1_0c', 'k1/k1_15', 'k1/k1_16', 'k1/k1_17',
    'k3/k3_8b', 'k3/k3_9', 'k3/k3_10', 'k3/k3_11', 'k4/k4_0', 'k4/k4_14', 'k4/k4_15', 'enden/e1',
  ]);
  let silence = 0;
  const blankFor = new Map<string, number>();
  const activity = new Set<string>();
  const confirmedReturns = new Map<string, number>();
  let checkedImhoffText = false;
  try {
    choose.start('Mara');
    for (let step = 0; step < 24000 && !state.state.systems.story?.finished; step++) {
      time += dt;
      game.tick(dt);
      onTick?.();
      quests.frame(dt);
      story.frame(dt);

      const s = state.state.systems.story!;
      const { chapter, beat } = s;
      const key = `${chapter}/${beat}`;
      if (measurement) {
        const line = choose.state().dialogue;
        const id = line?.id ?? line?.text;
        if (id !== activeLine?.id) {
          if (activeLine) Object.assign(activeLine.views.at(-1)!, { end: time, endedBy: id ?? 'cleared', action });
          activeLine = radioLines.findLast((line) => line.id === id);
          if (activeLine) {
            const { until } = activeLine;
            if (measurement === 'campaign' && ['k2', 'k3', 'k4'].includes(chapter ?? '') && until && activeLine.start === undefined) {
              const { flags, inventory } = state.state;
              expect(evaluate(until, {
                era: era.current, x: player.position.x, z: player.position.z, flags, inventory,
                chronik: {}, scan: ctx.world.scanMode, map: false, stance: player.stance,
                lantern: player.stats.lanternLit, caseFacts: () => null, room: s.room,
                chapter, chapterTime: s.chapterTime,
              }, {}, 'radio', 0), `${key} ${id} started after its expiry condition`).toBe(false);
            }
            activeLine.start ??= time;
            activeLine.optional = line?.optional === true;
            activeLine.views.push({ start: time });
          }
        }
        action = undefined;
        if (measureFirstHour && chapter === 'k2') {
          const firstHour = storiesInPlay(loadBundledStories(), ctx.params).slice(0, 2);
          expect(firstBeats.filter((entry) => entry !== key)).toEqual(firstHour.flatMap((file) => file.beats.map((b) => `${file.chapter}/${b.id}`)));
          if (process.env.REPORT_GATE_RADIO === '1') {
            console.info('Chapter opening radio', JSON.stringify(radioLines.filter(({ beat, emit }) => beat.startsWith('k1_') && emit <= admittedAt)));
          }
          return { radioLines, hudLoadouts };
        }
      }
      const lead = window.kq?.quests?.lead();
      const target = ctx.ui.hud.waymark.target;
      const objective = vi.mocked(ctx.ui.hud.stack).mock.calls.find(([, order]) => order === 30)?.[0];
      if (objective?.classList.contains('kqs-show') && objective.style.display !== 'none' && !objective.classList.contains('kqs-dup')) {
        expect(objective.children[1]?.children[0]?.textContent?.trim(), key).toBeTruthy();
      }
      for (const row of tracker.mock.lastCall?.[0] ?? []) {
        if (row.main) expect(row.title.trim(), key).toBeTruthy();
      }
      {
        const rows = tracker.mock.lastCall?.[0] ?? [];
        const shown = !!objective?.classList.contains('kqs-show') && objective.style.display !== 'none' && !objective.classList.contains('kqs-dup') && !!objective.children[1]?.children[0]?.textContent?.trim();
        const blank = s.active && !s.finished && !modalLayer.childElementCount && !choose.state().dialogue && !shown && !rows.some((row) => row.main);
        silence = blank ? silence + dt : 0;
        if (measurement === 'campaign' && (chapter === 'k2' || chapter === 'k3' || seams.has(key))) {
          blankFor.set(key, Math.max(blankFor.get(key) ?? 0, silence));
        }
      }
      const questProgress = s.active ? Object.entries(state.state.systems.quests?.quests ?? {})
        .filter(([id]) => defs.get(id)?.kind === 'main')
        .map(([id, q]) => [id, q.state, Object.entries(q.counts).filter(([objective, count]) =>
          defs.get(id)?.objectives.some((o) => o.id === objective && count >= need(o)))]) : [];
      const echo = window.kq?.chronik?.echo().id;
      const speech = !!choose.state().dialogue;
      const overlay = !!modalLayer.childElementCount;
      const transient = echo ? 'echo' : overlay ? 'overlay' : speech ? 'speech' : null;
      const boundary = JSON.stringify([key, era.current, s.objective?.id, s.room, questProgress,
        echo ?? transient, player.stance, configuredPack()?.mode]);
      if (!measureFirstHour && !game.measureLevels && !continued.has(boundary) && !save.held && !player.frozen && (echo || holdTicks === 0)) {
        continued.add(boundary);
        continuedBeats.add(key);
        continuedEras.add(era.current);
        if (transient) continuedStates.add(transient);
        if (player.stance === 'prone') continuedStates.add('prone');
        // Flush just as the browser does on hide. Recreate the game and its event bus, state,
        // presentation, clocks and runtime systems. Only the bytes in localStorage survive.
        expect(save.flushAutosave('hidden'), key).toBe(true);
        const before = save.peek()!;
        holdTicks = 0;
        dispose();
        game = await boot();
        activeLine = undefined;
        bind();
        const restored = state.state;
        expect(restored.era, key).toBe(before.era);
        expect(restored.player, key).toEqual(before.player);
        expect(restored.systems.story, key).toMatchObject({ chapter, beat, objective: before.systems.story!.objective });
        expect(restored.inventory, key).toEqual(before.inventory);
        expect(restored.codex, key).toEqual(before.codex);
        expect(restored.systems.progression, key).toEqual(before.systems.progression);
        expect(restored.systems.combat, key).toEqual(before.systems.combat);
        expect(restored.systems.npc, key).toEqual(before.systems.npc);
        expect(restored.systems.walk, key).toEqual(before.systems.walk);
        for (const [id, quest] of Object.entries(before.systems.quests?.quests ?? {})) {
          // A closed offer with no earned credit can disappear during quest initialization.
          if (quest.state === 'offered' && defs.get(id)?.kind === 'side' && !restored.systems.quests?.quests[id]) continue;
          expect(restored.systems.quests?.quests[id], key + '/' + id).toMatchObject({ state: quest.state, counts: quest.counts });
        }
        events.emit('game:start', { resumed: true });
        quests.frame(0);
        story.frame(0);
        const nextLead = window.kq?.quests?.lead();
        if (lead?.objective && nextLead?.quest === lead.quest && nextLead.objective === lead.objective) {
          expect(nextLead, key).toMatchObject({ x: lead.x, z: lead.z, label: lead.label });
        }
        // The arrival brief deliberately resumes before handing over the coat objective.
        const brief = key === 'k1/k1_0' ? ['laub.k1.brunnenstube', 'laub.k1.fremde', 'laub.k1.wache-staff'] : [];
        expect(state.state.systems.story?.said, key).toEqual(expect.arrayContaining(before.systems.story!.said.filter((id) => !brief.includes(id))));
        continue;
      }
      const { xp, level } = progress();
      hudLoadouts[key] = {
        xp, level,
        skills: Object.fromEntries(Object.entries(state.state.skills).sort()),
        consumables: Object.fromEntries(['item.balsam', 'item.kastanie', 'item.lampenoel'].map((id) => [id, progression.count(id)])),
        bussole: state.state.inventory.items.includes('item.bussole') || state.state.flags['story.compass'] === true,
        lantern: { lit: player.stats.lanternLit, oil: 1 - (s.meters.oil?.value ?? 0) },
        sideQuests: Object.entries(state.state.systems.quests?.quests ?? {})
          .filter(([id, q]) => defs.get(id)?.kind === 'side' && (q.state === 'active' || q.state === 'ready' || (q.state === 'offered' && id.startsWith(`q.${chapter}.`))))
          .map(([id]) => id).sort().slice(0, 2),
      };
      const anchor = shiftAnchor(state.state.flags);
      const detail = `${key} ${era.current} ${lead?.quest ?? ''} ${lead?.objective ?? ''} ${lead?.label ?? s.objective?.text ?? ''}`;
      if (trail.at(-1) !== detail) trail.push(detail);
      if (beat === 't2' && !checkedImhoffText && s.objective?.text.includes('{listen}')) {
        const objective = vi.mocked(ctx.ui.hud.stack).mock.calls.find(([, order]) => order === 30)?.[0];
        const listen = actionLabel(ctx.input, 'listen', 0, 'KeyE');
        expect(objective?.textContent).toContain(ctx.input.touchMode
          ? `Gerold Imhoff zuhören mit ${listen}`
          : `Gerold Imhoff zuhören (${listen})`);
        expect(target?.label).not.toMatch(/\{[^{}]+\}/);
        checkedImhoffText = true;
      }
      if (beat === 'k4_9') {
        quarryHandoffEras.add(era.current);
        expect(target, detail).not.toBeNull();
        if (era.current !== 'today') {
          expect(ctx.ui.hud.questLead?.shift, detail).toBe(true);
          expect(target, detail).toMatchObject(anchor?.point ?? {});
          expect(lead?.label, detail).toMatch(ctx.input.touchMode ? /Epoche antippen.*ins Heute/ : /Q drücken.*ins Heute/);
        } else expect(lead?.objective, detail).toBe('treiben');
      }
      // Every step the marker leads to reads the same in the tracker: its lead row (a fight row adds
      // its rule after „ · “) or the „→“ line under the quest (R22-6). This walks the shipped chains
      // rather than the scripted-step registry.
      if (lead?.quest && lead.objective) {
        const objectiveView = vi.mocked(ctx.ui.hud.stack).mock.calls.find(([, order]) => order === 30)?.[0];
        const control = actionLabel(ctx.input, 'shift', 0, 'KeyQ');
        expect(objectiveView?.textContent, `${detail} story objective`).toContain(objectiveInputText(lead.label, control, ctx.input));
        const block = (tracker.mock.lastCall?.[0] ?? []).find((b) => b.id === lead.quest);
        const row = block?.objectives.find((o) => o.lead);
        if (block) {
          // a Bannlicht fight row may shorten its goal and put the rule on its own line (`bannFirst`)
          const enemy = defs.get(lead.quest)?.objectives.find((x) => x.id === lead.objective)?.enemy;
          const shortened = row?.bannFirst !== undefined && row.text === combatRow(lead.label, enemy, '', true).text;
          const agrees = row?.text === lead.label || row?.text.startsWith(`${lead.label} · `) || shortened || block.via === lead.label;
          expect(agrees ? null : { row: row?.text, via: block.via }, `${detail} tracker`).toBeNull();
        }
      }
      if (target) {
        expect(lead, detail).toMatchObject({ x: target.x, z: target.z });
        const trackerTarget = (tracker.mock.contexts.at(-1) as Tracker).el.dataset;
        expect(Number(trackerTarget.tx), detail).toBe(Math.round(target.x * 10) / 10);
        expect(Number(trackerTarget.tz), detail).toBe(Math.round(target.z * 10) / 10);
        const strip = marker.mock.calls.findLast(([id]) => id === 'kqq:obj');
        expect(strip?.[1], detail).toBeCloseTo(bearingTo(at.x, at.z, target.x, target.z));
      } else {
        expect(lead?.x ?? null, detail).toBeNull();
      }
      marker.mockClear();

      if (game.measureLevels && ctx.ui.cards.showing?.startsWith('clue:')) {
        ctx.ui.modals.closeAll();
      }
      if (player.frozen || ctx.chronikFullEcho?.()) continue;

      const pick = modalLayer.byTestId(`ending-${ending}`);
      if (pick) {
        const click = pick.listeners.get('click') as ((event: Pick<MouseEvent, 'detail'>) => void);
        const chooserClock = vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 500);
        try {
          click({ detail: 0 });
          await Promise.resolve();
        } finally {
          chooserClock.mockRestore();
        }
        expect(choose.stage().active).toBe(true);
        choose.stageSkip();
        continue;
      }
      const button = modalLayer.byTestId('ending-next') ?? modalLayer.byTestId('ending-credits');
      if (button) { button.listeners.get('click')?.(); continue; }
      if (cues.some(({ id }) => id === 'party:credits')) {
        events.emit('credits:done', { skipped: false });
        continue;
      }

      const q = lead?.quest ? defs.get(lead.quest) : undefined;
      const o = q?.objectives.find(({ id }) => id === lead?.objective);
      if (q?.kind === 'main' && o && !o.noMarker) {
        const clue = o.clue && ctx.content.clues.get(o.clue);
        const destinationEra = o.where?.era ?? o.to?.era ?? (clue && !clueEras(clue).includes(era.current)
          ? clueEras(clue)[0] : null);
        if (destinationEra && destinationEra !== era.current && !target) {
          expect(isReturnHold(s.objective?.text ?? '') || /(?:Q|Epoche) halten/.test(lead?.label ?? ''), detail).toBe(true);
        }
      }
      const near = target && distance(at, target) <= Math.max(target.r, 4.8);
      const atMarker = target && distance(at, target) <= 3.25;
      if (anchor && anchor.to !== era.current && ctx.ui.hud.questLead?.shift && anchorInRange(anchor, at)) {
        expect(target && anchorInRange(anchor, target), detail).toBeTruthy();
        const shiftLabel = actionLabel(ctx.input, 'shift', 0, 'KeyQ');
        expect(game.prompt.mock.calls.findLast(([, , owner]) => owner === 'shift-anchor'), detail)
          .toEqual([shiftLabel, era.current === 'today' ? 'Zurück in die Vergangenheit' : 'Ins Heute wechseln', 'shift-anchor', { objective: true }]);
        if (q) expect(tracker.mock.lastCall?.[0][0]?.objectives, detail).toEqual([
          expect.objectContaining({ text: objectiveInputText(lead?.label ?? '', shiftLabel, ctx.input), lead: true }),
        ]);
        if (wake) {
          returned.add(wake);
          wake = null;
        }
        game.pressShift();
        continue;
      }
      const hold = era.current !== 'today' && /(?:Q|Epoche) halten/.test(lead?.label ?? s.objective?.text ?? '');
      const deadline = game.prompt.mock.calls.findLast(([, , owner]) => owner === 'return-deadline');
      if (hold && deadline?.[1]?.startsWith('Erneut halten') && !confirmedReturns.has(key)) {
        confirmedReturns.set(key, step * dt + 0.5);
      }
      game.holdShift(hold && step * dt >= (confirmedReturns.get(key) ?? 0));
      if (hold || takeOfferedListen()) continue;

      if (beat === 'k3_3' && atMarker && o?.room && s.threats.fire?.active && !state.state.flags['fire.hold'] && !recoveries.has('smoke')) {
        // Entering the room credits the quest immediately. Smoke can fill before the story
        // processes the room event and puts the fire on hold for the Festsaal choice.
        room(o.room);
        lose('smoke', { by: 'fire' });
        continue;
      }
      const oil = s.meters.oil;
      const bossOil = beat === 'k3_2' && o?.type === 'kill';
      const oilLoss = `${chapter}/oil${bossOil ? '/strohmann' : ''}`;
      if (!measureFirstHour && era.current !== 'today' && oil && oil.full !== 'none' && !recoveries.has(oilLoss) &&
          (beat === 'k1_11' || beat === 'k2_2' && state.state.flags['k2.patrol_clear'] || beat === 'k3_6' || bossOil)) {
        lose(oilLoss);
        continue;
      }
      if (beat === 'k4_7' && era.current === '1796' && near && s.threats.oblivion?.active && !recoveries.has('vergessen')) {
        lose('vergessen', { by: 'oblivion' });
        continue;
      }

      if (beat === 't2' && atMarker && !activity.has(beat!) && talk('imhoff')) {
        activity.add(beat!);
      }
      if (beat === 't10' && atMarker && !activity.has(beat!)) {
        events.emit('photo:good', { id: 'reh.ricke', stars: 2, state: 'calm' });
        activity.add(beat!);
      }
      const troughReady = beat === 't16' ? state.state.flags['quelle.find'] : beat === 't17' && state.state.flags['quelle.call'];
      if (troughReady === true) {
        expect(target, detail).not.toBeNull();
        if (canFind(at.x, at.z, era.current)) {
          if (beat === 't16') events.emit('quelle:find', { era: era.current });
          else events.emit('quelle:touch', { era: era.current });
        }
      }

      if (s.objective?.id === 'k2.reagieren') {
        player.stats.lanternLit = false;
        player.setStance('crouch');
      } else if (o?.id === 'rock' || s.objective?.id === 'k2.leise') player.setStance('crouch');
      else if (player.stance === 'crouch') player.setStance('stand');
      if (q && near) {
        const questState = state.state.systems.quests?.quests[q.id]?.state;
        const turnin = turninOf(q);
        if (questState === 'offered' && 'npc' in q.giver && talk(q.giver.npc)) events.emit('quest:accept', { id: q.id, npc: q.giver.npc });
        else if (questState === 'ready' && typeof turnin === 'object' && 'npc' in turnin && talk(turnin.npc)) events.emit('quest:turnin', { id: q.id, npc: turnin.npc });
        if (o?.type === 'talk' && o.npc) talk(o.npc, o.topic);
        if (o?.type === 'room' && o.room && atMarker) room(o.room);
        if (o?.type === 'examine' || o?.type === 'echo') {
          if (o.clue) inspect(o.clue);
        }
        if (o?.event === 'court:admitted' && atMarker && !state.state.flags['court.admitted']) {
          const guard = state.state.systems.npc?.placed['gardist-tor'];
          expect(guard && distance(at, guard), detail).toBeLessThanOrEqual(INSPECT_R);
          expect(state.state.flags['disguise.coat'] && state.state.flags['disguise.letter']).toBe(true);
          state.mutable.flags['court.admitted'] = true;
          events.emit('court:admitted', { watcher: 'gardist-tor' });
        }
      }
      for (const p of progression.pickups()) {
        if (p.era === era.current && distance(at, p) <= PICKUP_REACH) progression.take(p.id);
      }
      if (near) {
        const nearby = [...groups.values()].find((p) => p.era === era.current && distance(at, p) <= 20 &&
          (!p.quest || p.quest === q?.id && (!p.objective || p.objective === o?.id)));
        if (nearby) {
          if (!measureFirstHour && era.current !== 'today' && !recoveries.has(nearby.group)) {
            lose(nearby.group, { by: 'combat', boss: nearby.boss });
          } else fightAtMarker(nearby);
          continue;
        }
      }

      const blow = horn.blow;
      if (blow) {
        // The marker names the horn. Release between completed notes and press again.
        expect(lead?.label ?? s.objective?.text, detail).toBe(`Horn: Ton ${blow.done + 1} von 3`);
        expect(tracker.mock.lastCall?.[0].find((row) => row.main)?.title, detail).toBe(`Horn: Ton ${blow.done + 1} von 3`);
        expect(target, detail).not.toBeNull();
        const down = !!near && horn.released === blow.done;
        if (!down) horn.released = blow.done;
        for (const e of blow.step(dt, down)) events.emit('hunt:blow', { phase: e.type, n: 'n' in e ? e.n : blow.done });
        if (blow.finished) horn.blow = null;
      }
      const activePack = configuredPack();
      if (activePack?.mode === 'finale' && !packSpent && activePack.target &&
          distance(at, activePack.target) <= 20 && o?.event === 'hunt:finale') {
        player.setStance('prone');
        player.stats.lanternLit = true;
        packSpent = true;
        events.emit('hunt:finale', { outcome: 'calmed' });
        events.emit('hunt:finale', { outcome: 'faded' });
        continue;
      }
      if (beat === 'k3_6' && activePack?.center && activePack.radius &&
          distance(at, activePack.center) < activePack.radius && !recoveries.has(key)) {
        lose(key, { by: 'pack' });
        continue;
      }
      if (activePack && target && distance(at, target) < 16 && !packSpent) {
        if (activePack.mode === 'patrol' && beat === 'k2_2' && !recoveries.has(key)) {
          events.emit('hunt:alert', { state: 'chasing', level: 1 });
          events.emit('hunt:catch-start', { mode: 'patrol' });
          lose(key, { by: 'pack' });
          continue;
        }
        if (activePack.mode === 'parforce' && beat === 'k2_10' && !recoveries.has(key)) {
          lose(key, { by: 'pack' });
          continue;
        }
        if (!measureFirstHour && chapter === 'k1' && !recoveries.has(key) && (activePack.mode === 'patrol' || activePack.mode === 'parforce')) {
          lose(key, { by: 'pack' });
          continue;
        }
        if (activePack.mode === 'parforce' && activePack.target && distance(at, activePack.target) <= (activePack.goalRadius ?? 25)) {
          packSpent = true;
          events.emit('hunt:goal', { mode: 'parforce', x: at.x, z: at.z });
        }
        if (activePack.mode === 'drive' && activePack.target && distance(at, activePack.target) <= (activePack.goalRadius ?? 22)) {
          packSpent = true;
          events.emit('hunt:goal', { mode: 'drive', x: at.x, z: at.z });
        }
      }

      if (atMarker) {
        const targetRoom = ctx.ui.hud.questLead?.target?.room;
        if (targetRoom) room(targetRoom);
        // The clue pages with a special interaction (worn, measured, photographed, gate) have
        // their own controllers. Keep their actions behind the authored marker and location.
        const clue = lead?.label.includes('Rock') && beat === 'k1_0b' ? 'clue.k1.rock' : null;
        if (clue && o?.id === 'rock') inspect(clue);
        if (beat === 'k3_5') room(null);
      }
      if (target) {
        const d = distance(at, target);
        if (d > 0.01) {
          const fraction = Math.min(1, 3.2 * dt / d);
          if (measureFirstHour) walked += fraction * d;
          at.x += (target.x - at.x) * fraction;
          at.z += (target.z - at.z) * fraction;
        }
      }
    }

    const final = state.state.systems.story!;
    expect(final.finished, JSON.stringify({ trail: trail.slice(-16), at, era: era.current,
      beatTime: final.beatTime, quests: state.state.systems.quests?.tracked, flags: Object.keys(state.state.flags).filter((key) => key.startsWith('quest.q.k1.kleider')) })).toBe(true);
    const authored = storiesInPlay(loadBundledStories(), ctx.params);
    expect([...new Set(firstBeats)]).toEqual(authored.flatMap((file) => file.beats.map(({ id }) => `${file.chapter}/${id}`)));
    if (!game.measureLevels) {
      expect([...continuedBeats]).toEqual(authored.flatMap((file) => file.beats.map(({ id }) => `${file.chapter}/${id}`)));
      expect([...continuedEras].sort()).toEqual([...ERAS].sort());
      expect([...continuedStates]).toEqual(expect.arrayContaining(['speech', 'overlay', 'echo', 'prone']));
    }
    expect([...blankFor].filter(([, seconds]) => seconds >= 1), 'silent campaign seams without a visible direction').toEqual([]);
    expect(final.ending).toBe(ending);
    expect(checkedImhoffText).toBe(true);
    expect([...quarryHandoffEras]).toEqual(['1796', 'today']);
    expect([...recoveries]).toEqual(expect.arrayContaining(['k1/oil', 'k2/oil', 'k2/k2_2', 'k2/k2_10', 'k3/oil', 'k3/oil/strohmann', 'k3/k3_6', 'smoke', 'vergessen']));
    expect(returned).toEqual(recoveries);
    expect(battles.size).toBeGreaterThan(10);
    expect(offersListen).toContain('clue.k3.kuechenhof');
    expect(heard).toContain('clue.k3.kuechenhof');
  } finally {
    dispose();
    tracker.mockRestore();
  }
  return { radioLines, hudLoadouts };
}
