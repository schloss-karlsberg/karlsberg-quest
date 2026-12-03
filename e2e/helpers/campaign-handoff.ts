import { expect, type Page } from '@playwright/test';
import type { GameState } from '../../src/core/state';
import { watchChapterCards } from './cards';
import { waitForHooks } from './pause';

/** Durable progress at the boundary. Presentation, incidental drops and elapsed time can change. */
export function handoffProgress(state: GameState) {
  const story = state.systems.story!;
  const quests = Object.fromEntries(Object.entries(state.systems.quests?.quests ?? {}).map(([id, quest]) =>
    [id, { state: quest.state, counts: quest.counts }]));
  const progression = state.systems.progression;
  return {
    version: state.version,
    era: state.era,
    player: {
      x: state.player.x, z: state.player.z, yaw: state.player.yaw, pitch: state.player.pitch,
      stance: state.player.stance, flying: state.player.flying,
    },
    story: {
      active: story.active, chapter: story.chapter, beat: story.beat, completed: story.completed,
      name: story.name, unlocked: story.unlocked, doneBeats: story.doneBeats, said: story.said,
      look: story.look, ending: story.ending, finished: story.finished,
    },
    inventory: state.inventory,
    codex: state.codex,
    chronik: state.chronik,
    skills: state.skills,
    quests,
    progression: progression && {
      level: progression.level, xp: progression.xp, points: progression.points, talents: progression.talents,
      equipped: progression.equipped, inventory: progression.inventory, quick: progression.quick,
      taken: progression.taken, completedSets: progression.completedSets, codexXp: progression.codexXp,
    },
    choices: Object.fromEntries(Object.entries(state.flags).filter(([key]) => /^(flag|choice)\./.test(key))),
  };
}

/** Load the preceding leg's actual autosave and check progress before resume actions run. */
export async function continueHandoff(page: Page, chapter: string, params: string): Promise<void> {
  const raw = await page.evaluate(() => window.kq!.ctx.save.readRaw());
  expect(raw, `${chapter}: previous leg wrote an autosave`).not.toBeNull();
  const previous = JSON.parse(raw!) as GameState;
  expect(previous.systems.story).toMatchObject({ chapter });
  // The player can leave between autosaves. Exercise the same forced flush used on tab hide.
  const { live, flushed } = await page.evaluate(() => {
    const k = window.kq!;
    const save = k.ctx.save;
    // A save writes the player's live pose (#184), which can be ahead of the store's copy from the
    // last fixed update (a turn applied between steps). Compare against that same pose.
    const live = structuredClone(k.state());
    save.capturePlayer?.(live.player);
    return { flushed: save.flushAutosave('hidden') && save.readRaw(), live };
  });
  expect(flushed, `${chapter}: the current autosave was flushed`).toBeTruthy();
  const saved = JSON.parse(flushed as string) as GameState;
  expect(handoffProgress(saved), `${chapter}: autosave carries the preceding leg's progress`)
    .toEqual(handoffProgress(live));

  // A new document has no prior story or UI state. Use the normal title for Continue.
  await page.goto(`./?${params}`);
  await waitForHooks(page, ['story']);
  await watchChapterCards(page);
  await page.evaluate(() => {
    const stop = window.kq!.ctx.state.subscribe((state, reason) => {
      if (reason !== 'load') return;
      stop();
      Object.assign(window, { kqLoadedHandoff: structuredClone(state) });
    });
  });
  // Leaving the page writes the terminal pagehide checkpoint with the live pose. A look turn
  // applied in a render frame after the flush above can change the facing, nothing else.
  const storedRaw = await page.evaluate(() => window.kq!.ctx.save.readRaw());
  expect(storedRaw, `${chapter}: the autosave survived the reload`).not.toBeNull();
  const stored = JSON.parse(storedRaw!) as GameState;
  const facingFree = (state: GameState) => {
    const progress = handoffProgress(state);
    return { ...progress, player: { ...progress.player, yaw: 0, pitch: 0 } };
  };
  expect(facingFree(stored), `${chapter}: the pagehide checkpoint kept the preceding leg's progress`)
    .toEqual(facingFree(saved));
  await page.getByTestId('title-continue').click({ timeout: 60_000 });
  const loaded = await page.evaluate(() => (window as Window & { kqLoadedHandoff?: GameState }).kqLoadedHandoff);
  expect(loaded, `${chapter}: Continue read the autosave`).toBeDefined();
  expect(handoffProgress(loaded!), `${chapter}: Continue loaded the preceding leg's autosave`)
    .toEqual(handoffProgress(stored));
  await expect(page.getByTestId('title')).toBeHidden();
  expect(await page.evaluate(() => window.kq!.story!.state())).toMatchObject({
    chapter, beat: saved.systems.story!.beat, name: saved.systems.story!.name,
    completed: saved.systems.story!.completed, era: saved.era,
  });
  await waitForHooks(page, ['chronik', 'npc', 'hunt', 'menagerie', 'quests', 'combat', 'quelle', 'skills', 'fx', 'court', 'interiors', 'tools']);
}
