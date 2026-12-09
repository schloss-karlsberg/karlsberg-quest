import { allOf, isOneOf } from '../../core/saved';
import type { EnemyGroupState } from '../../rpg/types';
import { createStorySlice, DEFAULT_VISITOR_NAME, type StorySlice } from './engine';
import type { GameState, PlayerState } from '../../core/state';
import { createQuestSlice } from '../quests/logic';
import { HOME } from './hub/home';
import { PARTY_ARRIVAL } from '../party/placements';
import type { PartySlice } from '../party/types';
import type { EndingId, FlagValue, LookTime } from './types';
import type { WalkSlice } from '../walk/types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const LOOK_TIMES = allOf<LookTime>()(['day', 'dawn', 'dusk', 'night', 'tour']);
const ENDINGS = allOf<EndingId>()(['museum', 'burn', 'keep']);

/** Fill missing legacy fields and reject malformed values used when restoring the story. */
export function readStorySlice(saved: Record<string, unknown>): StorySlice {
  for (const key of ['fired', 'unlocked', 'completed', 'doneBeats', 'said']) {
    const value = saved[key];
    if (value !== undefined && (!Array.isArray(value) || !value.every((id) => typeof id === 'string'))) {
      throw new Error(`save: story.${key} must be a list of strings`);
    }
  }
  for (const key of ['latched', 'sayCount']) {
    const value = saved[key];
    if (value !== undefined && (!isRecord(value) || !Object.values(value).every(Number.isFinite))) {
      throw new Error(`save: story.${key} must be a record of numbers`);
    }
  }
  for (const key of ['threats', 'meters']) {
    const value = saved[key];
    if (value !== undefined && (!isRecord(value) || !Object.values(value).every(isRecord))) {
      throw new Error(`save: story.${key} must be a record of objects`);
    }
  }
  const { objective, look, lookPast, ending } = saved;
  if (objective != null && (!isRecord(objective) || typeof objective.text !== 'string')) {
    throw new Error('save: invalid story objective');
  }
  if (look !== undefined && !isOneOf(LOOK_TIMES, look)) {
    throw new Error('save: invalid story look');
  }
  if (lookPast != null && (!isRecord(lookPast) || typeof lookPast.era !== 'string'
    || !isOneOf(LOOK_TIMES, lookPast.time))) {
    throw new Error('save: invalid story look for a past era');
  }
  if (ending != null && !isOneOf(ENDINGS, ending)) {
    throw new Error('save: invalid story ending');
  }

  // Discard the temporary branch-only field so a later save uses the regular format.
  const { pendingCompletingDialogue: _pending, ...progress } = saved;
  const story = { ...createStorySlice(), ...progress };
  migrateStorySlice(story);
  return story;
}

const K3_QUEST_MILESTONES = new Map<string, { id: string; objectives: string[] }>([
  ['k3_4', { id: 'q.k3.festsaal', objectives: ['saal'] }],
  ['k3_5', { id: 'q.k3.festsaal', objectives: ['saal', 'wahl'] }],
  ['k3_6', { id: 'q.k3.festsaal', objectives: ['saal', 'wahl', 'hinaus'] }],
  ['k3_8', { id: 'q.k3.hunde', objectives: ['zwinger'] }],
]);

/**
 * Required objectives (id → count) of the quests repaired above. They are data here, not a content
 * import: `src/core/save` loads this module, and e2e specs import it in Node, which refuses JSON
 * modules without an import attribute. tests/chapter-k3-autosave.test.ts checks them against
 * content/quests/03-kapitel-3.quests.json.
 */
export const K3_REQUIRED_OBJECTIVES: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  'q.k3.festsaal': { saal: 1, wahl: 1, hinaus: 1, pforte: 1 },
  'q.k3.hunde': { streuner: 3, zwinger: 1, tueren: 1 },
};

/** Restore quest progress implied by downstream beats whose entry assumes the quest is running. */
function migrateChapter3Quests(story: StorySlice, state: GameState): void {
  if (!story.active || story.chapter !== 'k3' || !story.beat) return;
  const milestone = K3_QUEST_MILESTONES.get(story.beat);
  if (!milestone) return;

  const slice = (state.systems.quests ??= createQuestSlice());
  const quests = (slice.quests ??= {});
  const progress = (quests[milestone.id] ??= { state: 'hidden', counts: {}, t: 0 });
  if (progress.state === 'hidden') {
    progress.state = 'active';
    progress.t = state.meta.playSeconds;
  }
  if (progress.state !== 'active') return;
  const counts = (progress.counts ??= {});
  for (const objective of milestone.objectives) {
    counts[objective] = Math.max(counts[objective] ?? 0, 1);
  }
  const required = Object.entries(K3_REQUIRED_OBJECTIVES[milestone.id] ?? {});
  if (required.length && required.every(([objective, n]) => (counts[objective] ?? 0) >= n)) {
    progress.state = 'ready';
    progress.t = state.meta.playSeconds;
  }
}

/** Repair quest progress and interrupted transfers implied by the saved story position. */
export function migrateStoryQuests(story: StorySlice, state: GameState): void {
  migrateCourtArrival(story, state);
  migrateChapter3Quests(story, state);
  migrateTourTransfer(story, state);
  migrateChapter4Dawn(story, state);
}

/** Remove arrival progress an older build could grant from inside the courtyard before inspection. */
function migrateCourtArrival(story: StorySlice, state: GameState): void {
  if (!story.active || story.chapter !== 'k1' || state.flags['court.admitted'] === true ||
      (story.beat !== 'k1_0' && story.beat !== 'k1_0b' && story.beat !== 'k1_0c')) return;
  const id = 'q.k1.ankunft';
  const quests = state.systems.quests;
  const progress = quests?.replay?.quests?.[id] ?? quests?.quests?.[id];
  if (!progress || progress.state === 'done') return; // A paid quest must not pay again.
  if (progress.state === 'ready') {
    progress.state = 'active';
    state.flags[`quest.${id}`] = 'active';
  }
  // The story credits existing journal entries once it records admission.
  for (const step of ['wechsel', 'wache', 'fluegel']) {
    if (progress.counts?.[step]) delete progress.counts[step];
    const flag = `quest.${id}.${step}`;
    if (state.flags[flag] !== undefined) state.flags[flag] = 0;
  }
}

/** An older mid-transfer save can already have the player on the far side of the cut. */
function migrateTourTransfer(story: StorySlice, state: GameState): void {
  if (!story.active || story.chapter !== 'tour') return;
  const transfer = story.beat === 't4'
    ? { complete: 'tour.abkuerzung', arrived: 'tour.abkuerzung.arrived', x: 622.4, z: -479 }
    : story.beat === 't11'
      ? { complete: 'tour.weiher.fade', arrived: 'tour.weiher.arrived', x: 829.5, z: -838.7 }
      : null;
  if (!transfer || state.flags[transfer.arrived] !== undefined) return;
  const nearLanding = Math.hypot(state.player.x - transfer.x, state.player.z - transfer.z) < 25;
  if (state.flags[transfer.complete] === true || nearLanding) state.flags[transfer.arrived] = true;
}

/** Older dawn saves have no arrival flag: the spring dialogue or the photo means the teleport already ran. */
function migrateChapter4Dawn(story: StorySlice, state: GameState): void {
  if (story.chapter !== 'k4' || story.beat !== 'k4_14' || state.flags['k4.dawn.arrived'] !== undefined) return;
  if (story.said?.includes('marlene.end.morgen') || state.inventory.clues.includes('clue.k4.foto')) {
    state.flags['k4.dawn.arrived'] = true;
  }
}

/**
 * Repair persisted flags and the transient room from older or mid-chapter saves (TASK-043). Needs
 * the flags, so deserializeState calls it after readStorySlice.
 */
export function migrateStoryFlags(story: StorySlice, flags: Record<string, boolean | number | string>): void {
  // A checkpoint retry used to clear the committed Festsaal choice; the choice flag still has it.
  const chosen = flags['choice.k3.objekt'];
  if (chosen === 'tuergriff' || chosen === 'dukat' || chosen === 'uhr' || chosen === 'nichts') flags['festsaal.took'] = chosen;
  // The Festsaal props are restaged after a load, so their saved interaction owner and Hanne's hush are stale.
  if (flags['e.owner'] === 'festsaal') delete flags['e.owner'];
  if (flags['npc.hush'] === 'hanne') delete flags['npc.hush'];

  // The old marker was set before the tip appeared. Give these saves one confirmed display.
  if (story.chapter === 'k1') {
    story.fired = story.fired.filter((id) => id !== 'c:lauf-zurueck');
    // Hunt can empty a lit lantern before Story's first tick runs the daytime stop reaction.
    if (!flags['k1.b']) delete story.meters.oil;
  }

  // The room is only known again once interiors have located the restored player.
  story.room = null;
  delete flags['interior.room'];
  delete flags['interior.building'];
}

/** Restore an unfinished first tour departure (needs the saved walk slice). */
export function migrateTourDeparture(story: StorySlice, walk?: WalkSlice): void {
  if (story.chapter !== 'tour' || story.beat !== 't3' || !Array.isArray(story.said)) return;
  // The autosave can mark the line as said while it is still playing. Only its continuation
  // sets Gerold's saved destination to Abzweig, so that destination records completion.
  const departed = Array.isArray(walk?.walkers) && walk.walkers.some((w) => w?.npc === 'imhoff' && w.route === 'p-fuehrung' && w.to === 'abzweig');
  if (!departed) story.said = story.said.filter((id) => id !== 'imhoff.t.los');
}

/** Update persisted labels and the return objective from before the spring became home. */
function migrateStorySlice(story: StorySlice): void {
  const { name } = story;
  if (typeof name !== 'string' || !name.trim() || name === 'Vermesser*in' || name === 'story.name.suggest') {
    story.name = DEFAULT_VISITOR_NAME;
  }

  const objective = story.objective;
  if (!objective) return;
  if (objective.id === 'k3.station') {
    Object.assign(objective, { id: 'k3.quelle', text: 'Zur Quelle', x: HOME.spawn.x, z: HOME.spawn.z });
  } else if (objective.id === 'k2.heim' && objective.text === 'Q halten: zurück in die Feldstation') {
    objective.text = 'Q halten: zurück zur Quelle';
  } else if (objective.id === 'k2.ende' && objective.text === 'Feldstation. Die Nacht ist vorbei.') {
    objective.text = 'An der Quelle. Die Nacht ist vorbei.';
  } else if (objective.id === 'end.frei' && typeof objective.text === 'string') {
    objective.text = objective.text.replace('Sammlungen und Codex unter Pause', 'Pause → Sammlungen und Codex').replace(' · Esc → ', ' · ');
  }
}

/**
 * The first touch of the spring is the journey (TASK-089). Before, the tour's look at 1789 faded
 * back to the present and „Der Hof“ opened at dawn with a second touch (`k1_0`, `quelle.call`). A
 * save waiting for that touch continues where the touch would have taken it: in 1789 at the
 * spring, where `k1_0` plays Laub's arrival lines and hands on as for a new arrival. Needs the
 * era, the player and the flags, so deserializeState calls it after readStorySlice.
 *
 * Only that old save is moved. Today's `k1_0` can also stand in the present (the chapter chosen
 * from Pause → Kapitel, or a player who held Q during the arrival): there the spring is the Q
 * anchor and the player decides when to cross, so such a save loads as it was written. The old
 * beat is told by what only it left behind: the spring's call (`quelle.call`, which today's
 * `k1_0` clears on entry) or its objective „An der Quelle: E – das Wasser berühren“ (`k1.quelle`).
 */
export function migrateFirstJump(story: StorySlice, state: GameState): void {
  if (!story.active || story.chapter !== 'k1' || story.beat !== 'k1_0' || state.era !== 'today') return;
  if (state.flags['quelle.call'] !== true && story.objective?.id !== 'k1.quelle') return;
  state.era = '1789';
  const { x, z, yaw } = HOME.spawn;
  Object.assign(state.player, { x, y: 0, z, yaw: -yaw * Math.PI / 180, pitch: 0, stance: 'stand', flying: false });
  for (const key of ['quelle.call', 'quelle.guide', 'shift.allowed', 'shift.target', 'shift.x', 'shift.z', 'shift.r']) delete state.flags[key];
  // „An der Quelle: E – das Wasser berühren“ is no longer asked for
  story.objective = null;
}

/** Restore the frost patrol's clear before re-entering the beat, and rearm a lost parforce start. */
export function migrateInterruptedHunt(story: StorySlice, state: GameState): void {
  if (story.chapter !== 'k2' || !isRecord(state.flags)) return;
  if (story.beat === 'k2_2' && (story.fired.includes('b:k2_2-sicher') || story.objective?.id === 'k2.orangerie')) {
    state.flags['k2.patrol_clear'] = true;
  }
  // The horn lead-in sets the start flag before the pack appears. The pending spawn is lost on load.
  if (story.beat !== 'k2_10') return;
  const hunt: unknown = state.systems.hunt;
  const pack = isRecord(hunt) ? hunt.pack : undefined;
  if (isRecord(pack) && pack.era === state.era && isRecord(pack.opts) && pack.opts.mode === 'parforce') {
    state.flags['k2.jagd_active'] = true;
    return;
  }
  delete state.flags['k2.jagd_active'];
  delete state.flags['k2.jagd_laeuft'];
  delete state.flags['k2.w4'];
  delete state.flags['k2.jagd_arm'];
}

// Neither pack can belong to the current run until k1_14b starts.
const BEFORE_DIE_ENGE = /^k1_(?:0[bc]?|[1-9]|1[0-4])$/;

/** Discard Die Enge packs left from an earlier chapter run (Pause → Kapitel replay of K1). */
export function migrateDieEngeReplay(story: StorySlice, groups: Record<string, EnemyGroupState> | undefined): void {
  if (!isRecord(groups) || story.chapter !== 'k1') return;
  const first = groups['k1.enge'];
  const second = groups['k1.enge.2'];
  const stalledReplay = story.beat === 'k1_14b' && isRecord(first) && isRecord(second) && first.killed >= first.count && second.killed >= second.count &&
    story.doneBeats.includes('k1/k1_14b') && !story.fired.includes('b:k1_14b.welle');
  if (BEFORE_DIE_ENGE.test(story.beat ?? '') || stalledReplay) {
    delete groups['k1.enge'];
    delete groups['k1.enge.2'];
  }
}

/**
 * Repair ending progress from older saves (a stale credits strip finished the story outside e3, a
 * resume lost e3's arrival teleport, e2 kept another run's party flag). Needs the save's flags,
 * player and party slice, so it runs after `readStorySlice` in `deserializeState`.
 */
export function migrateEndingProgress(story: StorySlice, flags: Record<string, FlagValue>, player: PlayerState, party?: PartySlice): void {
  if (!story.active || story.chapter !== 'enden') return;
  const { beat } = story;
  // v0.5.0 closed its credits page with `finished` + `story.credits` and autosaved while e2 was
  // still active; e2's exit (combat back on, free-play hint) ran a tick later. e2 now ends on
  // `story.party`, so that save stayed in e2 with combat off (TASK-069). That version had no
  // party, hence no party slice: hand it to today's credits-done e3, whose resume finishes the
  // story through e3's exit without replaying the ending.
  if (beat === 'e2' && story.finished && story.ending && flags['story.credits'] === true && party === undefined) {
    story.beat = 'e3';
    story.beatTime = 0;
    flags['story.party'] = story.ending;
    flags['story.party.arrived'] = true;
    return;
  }
  // e1 can autosave before party:clear runs under the title card. In e3 an existing party's
  // completed credits can belong to this run, so only repair that beat if the party was cleared.
  const legacyReplay = story.completed?.includes('enden') && story.finished && flags['story.credits'] === true &&
    (beat === 'e1' || beat === 'e2' || (beat === 'e3' && party?.credits === 'done' && party.variant === null));
  if (legacyReplay) {
    story.finished = false;
    if (party) {
      party.variant = null;
      party.credits = 'none';
    }
    story.fired = story.fired.filter((id) => id !== 'c:behalten-q');
    for (const id of ['story.credits', 'shift.allowed', 'shift.target', 'shift.x', 'shift.z', 'shift.r']) delete flags[id];
    if (beat === 'e1') {
      delete flags['story.party'];
      // The old completion latch distinguishes a new choice from the previous run's choice.
      if (!story.latched?.['b:e1']) {
        story.ending = null;
        delete flags['flag.end'];
      }
    }
  }

  if (beat === 'e2' && flags['story.party'] !== story.ending) delete flags['story.party'];

  // The old teleport ran after 0.4 s. A save still at the spring can come from a resume that
  // lost that action. The spring's 30 m chapter-entry radius covers its starting positions.
  const atSpring = Math.hypot(player.x - HOME.spawn.x, player.z - HOME.spawn.z) <= 30;
  if (beat === 'e3' && flags['story.party.arrived'] === undefined && story.beatTime >= 0.4 && !atSpring) {
    flags['story.party.arrived'] = true;
  }
  // Credits playing at save time mean the arrival ran in that session; a save still at the spring
  // lost its teleport (TASK-067). The party skips saved credits on load, which ends e3 before the
  // arrival could run again, so restore the arrival pose (e3 `fest-ankunft*`, placements.ts PARTY_ARRIVAL).
  if (beat === 'e3' && flags['story.party.arrived'] === undefined && party?.credits === 'playing' && atSpring) {
    const arrival = PARTY_ARRIVAL[story.ending ?? 'museum'];
    Object.assign(player, { x: arrival.x, z: arrival.z, yaw: -arrival.yaw * Math.PI / 180 });
    flags['story.party.arrived'] = true;
  }
}
