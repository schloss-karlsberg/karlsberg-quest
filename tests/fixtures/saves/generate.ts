// Run in an archive of the release, as described in README.md.
import { writeFileSync } from 'node:fs';
import { MemoryStorage, SaveManager, SAVE_KEY } from '../../../src/core/save';
import { type GameState, createInitialState, GameStateStore } from '../../../src/core/state';
import { createProgressionSlice } from '../../../src/systems/progression/logic';
import { createQuestSlice } from '../../../src/systems/quests/logic';
import { type StorySlice, createStorySlice } from '../../../src/systems/story/engine';

export function generateReleaseSlot(tag: string, output: string): void {
  if (!['v0.6.0', 'v0.7.0', 'v0.8.0'].includes(tag)) throw new Error(`Unexpected tag: ${tag}`);
  const state = createInitialState();
  const story = createStorySlice();
  const quests = createQuestSlice();
  const progression = createProgressionSlice();
  Object.assign(state.systems, { story, quests, progression });
  Object.assign(story, { active: true, chapter: 'prolog', beat: 'p1', name: 'Mara', unlocked: ['prolog'] });
  Object.assign(state.player, { x: 760, z: -902, yaw: 0 });

  if (tag !== 'v0.6.0') {
    Object.assign(story, {
      beat: 'p2', beatTime: 14, chapterTime: 83, doneBeats: ['p1'], said: ['marlene.p.01b'],
      objective: { id: 'damm', text: 'Zum Damm des Karlsbergweihers', x: 819, z: -875 },
    });
    Object.assign(state.player, { x: 819, z: -875 });
    state.meta.playSeconds = 83;
    state.inventory.items.push('item.bussole');
    state.codex.facts.push('cx.34', 'cx.35');
    Object.assign(state.flags, { 'story.compass': true, 'laub.silent': true, 'rpg.level': 2, 'quest.q.p.feldstation': 'done' });
    state.skills.kartograf = 1;
    Object.assign(progression, {
      xp: 173, level: 2, points: 0, talents: { 'stab.wucht': 1 },
      inventory: { 'item.stab.esche': 1, 'item.balsam': 2 },
      equipped: { weapon: 'item.stab.esche', charms: [] }, codexXp: ['cx.34', 'cx.35'],
    });
    quests.quests['q.p.feldstation'] = { state: 'done', counts: { stab: 1, nebel: 3 }, t: 69 };
    quests.quests['q.p.relief'] = { state: 'active', counts: { damm: 1, mauer: 1, nebel: 0, stufe: 0 }, t: 69 };
    quests.tracked.push('q.p.relief');
  }

  if (tag === 'v0.8.0') {
    const quest = 'q.p.relief';
    const group = `${quest}.nebel`;
    state.systems.combat = {
      hp: 61, stamina: 92, bann: 2, deaths: 1,
      groups: { [group]: { group, quest, objective: 'nebel', kind: 'nebelling', era: 'today', x: 820, z: -875, count: 1, killed: 0 } },
    };
    state.systems.photo = { album: [], good: ['test-photo'], granted: [], cards: [], best: {}, near: {} };
    progression.placed = {
      'drop.0.0': { id: 'drop.0.0', item: 'item.balsam', x: 820, z: -875, era: 'today', drop: true },
    };
  }

  writeSlot(state, Date.UTC(2026, 10, 24, 12), output);
}

/** Set up the Heimweg beat as it ran before the hub moved to the spring. */
export function generateStationSlot(output: string): void {
  const state = createInitialState();
  Object.assign(state.player, { x: 812, z: -875 });
  state.meta.playSeconds = 12450;
  state.flags['quest.q.p.feldstation'] = 'done';
  const story: StorySlice = {
    ...createStorySlice(), active: true, chapter: 'k3', beat: 'k3_9', beatTime: 8,
    name: 'Vermesser*in', look: 'dusk', unlocked: ['prolog', 'k1', 'k2', 'k3'],
    completed: ['prolog', 'k1', 'k2'],
    objective: { id: 'k3.station', text: 'Zur Feldstation', x: 760.6, z: -910.4 },
  };
  const travel = {
    activated: ['feldstation', 'ehrenhof'], announced: ['zwinger', 'feldstation'],
    seen: ['poi.p-hang.0'], done: ['poi.p-hang.0'], shrineT: {}, tips: [],
  };
  const quests = createQuestSlice();
  quests.quests['q.p.feldstation'] = { state: 'done', counts: { stab: 1, nebel: 3 }, t: 69 };
  const progression = Object.assign(createProgressionSlice(), {
    xp: 3200, level: 8, talents: { 'feldbuch.atem': 1 },
    inventory: { 'item.stab.esche': 1, 'item.balsam': 3 }, equipped: { weapon: 'item.stab.esche', charms: [] },
  });
  Object.assign(state.systems, { story, travel, quests, progression });
  writeSlot(state, Date.UTC(2026, 10, 20, 14), output);
}

function writeSlot(state: GameState, savedAt: number, output: string): void {
  const storage = new MemoryStorage();
  const save = new SaveManager(new GameStateStore(state), storage, undefined, () => savedAt);
  if (!save.save('auto')) throw new Error('Release slot could not be saved');
  writeFileSync(output, storage.getItem(SAVE_KEY('auto'))!);
}

/** Capture campaign-specific meaning changes through the historical SaveManager. */
export function generateCampaignSlot(kind: string, output: string): void {
  const state = createInitialState();
  const story = Object.assign(createStorySlice(), { active: true, name: 'Mara', unlocked: ['tour', 'k1', 'k2', 'k3', 'k4', 'enden'] });
  const quests = createQuestSlice();
  const progression = Object.assign(createProgressionSlice(), {
    xp: 2100, level: 6, points: 2, talents: { 'stab.wucht': 1 },
    inventory: { 'item.stab.esche': 1, 'item.balsam': 2 }, equipped: { weapon: 'item.stab.esche', charms: [] },
  });
  Object.assign(state.systems, { story, quests, progression });
  state.inventory.items.push('item.bussole');
  state.codex.facts.push('cx.34');
  Object.assign(state.flags, { 'story.compass': true, 'rpg.level': 6 });
  switch (kind) {
    case 'v0.9.0':
      Object.assign(story, { chapter: 'k1', beat: 'k1_0', objective: { id: 'k1.quelle', text: 'An der Quelle: E – das Wasser berühren', x: 1059.3, z: -833.1 } });
      Object.assign(state.player, { x: 1059.3, z: -833.1 });
      state.flags['quelle.call'] = true;
      break;
    case 'train-5c-stones':
      Object.assign(story, { chapter: 'k4', beat: 'k4_15', said: ['laub.k4.nur_steine'] });
      Object.assign(state.player, { x: 1062, z: -835 });
      state.inventory.clues.push('clue.k4.nur_steine');
      break;
    case 'train-5c':
      Object.assign(story, { chapter: 'tour', beat: 't11' });
      Object.assign(state.player, { x: 831.5, z: -839 });
      state.flags['tour.weiher.fade'] = true;
      break;
    case 'train-6':
      state.era = '1789';
      Object.assign(story, { chapter: 'k1', beat: 'k1_0c' });
      Object.assign(state.player, { x: 1230, z: -1115 });
      quests.quests['q.k1.ankunft'] = { state: 'ready', counts: { quelle: 1, wechsel: 1, wache: 1, fluegel: 1 }, t: 38 };
      quests.tracked.push('q.k1.ankunft');
      state.inventory.clues.push('clue.k1.wache');
      state.flags['disguise.coat'] = state.flags['disguise.letter'] = true;
      break;
    case 'train-7':
      state.era = '1793-02';
      Object.assign(story, { chapter: 'k2', beat: 'k2_10', beatTime: 9 });
      Object.assign(state.player, { x: 1231, z: -1325 });
      state.flags['k2.jagd_laeuft'] = true;
      state.inventory.clues.push('clue.k2.fackeln');
      break;
    case 'train-8':
      state.era = '1793-02';
      Object.assign(story, { chapter: 'k2', beat: 'k2_4' });
      Object.assign(state.player, { x: 1180, z: -1125 });
      Object.assign(state.systems, { combat: { hp: 70, stamina: 50, bann: 1, deaths: 0, groups: {
        'k2.wache': { group: 'k2.wache', kind: 'irrlicht', era: '1793-02', x: 1182, z: -1122, count: 4, killed: 1, quest: 'q.k2.wachbuch', objective: 'lichter' },
      } } });
      quests.quests['q.k2.wachbuch'] = { state: 'active', counts: { wachhaus: 1, lichter: 1 }, t: 49 };
      quests.tracked.push('q.k2.wachbuch');
      state.flags['combat.defeated.k2.wache'] = 'escort:0:nebelling';
      break;
    case 'train-9':
    case 'train-10':
    case 'train-11': {
      const group = 'q.k3.strohmann.strohmann';
      state.era = '1793-07';
      Object.assign(story, { chapter: 'k3', beat: 'k3_2' });
      Object.assign(state.player, { x: 1214, z: -1110 });
      Object.assign(state.systems, { combat: { hp: 70, stamina: 50, bann: 1, deaths: 0, groups: {
        [group]: { group, kind: 'strohmann', era: state.era, x: 1222, z: -1114, count: 1, killed: 0, boss: true, bossPhase: 2, quest: 'q.k3.strohmann', objective: 'strohmann' },
      } } });
      quests.quests['q.k3.strohmann'] = { state: 'active', counts: { hof: 1 }, t: 52 };
      quests.tracked.push('q.k3.strohmann');
      if (kind === 'train-11') {
        state.flags[`combat.bossSupply.${group}`] = true;
        state.flags[`combat.bossReveal.${group}`] = true;
      }
      break;
    }
    default: throw new Error(`Unexpected campaign fixture: ${kind}`);
  }
  writeSlot(state, Date.UTC(2026, 10, 30, 12), output);
}
