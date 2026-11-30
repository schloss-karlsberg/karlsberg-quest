import { readFileSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';
import type { GameState } from '../../src/core/state';
import { logicParams, story } from './campaign';
import { watchChapterCards } from './cards';
import { waitForHooks } from './pause';

const FIXTURES = {
  k1: new URL('../fixtures/campaign/k1.json', import.meta.url),
  k2: new URL('../fixtures/campaign/k2.json', import.meta.url),
  k3: new URL('../fixtures/campaign/k3.json', import.meta.url),
  k4: new URL('../fixtures/campaign/k4.json', import.meta.url),
  enden: new URL('../fixtures/campaign/enden.json', import.meta.url),
};
export type Handoff = keyof typeof FIXTURES;

const sorted = (items: readonly string[]) => [...items].sort();

/** Progress carried across a chapter boundary. Positions and clocks are exercised by the
 * chapter's own arrival checks; elapsed time, transient effects, and incidental loot vary. */
export function handoffProgress(state: GameState) {
  const story = state.systems.story!;
  const quests = Object.fromEntries(Object.entries(state.systems.quests?.quests ?? {}).flatMap(([id, quest]) =>
    ['active', 'ready', 'done'].includes(quest.state) ? [[id, { state: quest.state, counts: quest.counts }]] : []));
  const progression = state.systems.progression;
  return {
    era: state.era,
    stance: state.player.stance,
    story: {
      active: story.active, chapter: story.chapter, beat: story.beat, completed: story.completed,
      name: story.name, unlocked: story.unlocked, doneBeats: story.doneBeats, look: story.look,
    },
    clues: sorted(state.inventory.clues),
    nouns: sorted(state.inventory.nouns),
    items: sorted(state.inventory.items),
    skills: state.skills,
    quests,
    level: progression?.level,
    equipped: progression?.equipped,
    choices: Object.fromEntries(Object.entries(state.flags).filter(([key]) => key.startsWith('flag.'))),
  };
}

function fixture(chapter: Handoff): string {
  return readFileSync(FIXTURES[chapter], 'utf8');
}

/** Compare what this leg really produced with what the next leg will read. */
export async function expectHandoffFixture(page: Page, chapter: Handoff): Promise<void> {
  const state = await page.evaluate(() => window.kq!.state());
  const expected = JSON.parse(fixture(chapter)) as GameState;
  expect(handoffProgress(state), `Stale ${chapter} handoff. Refresh with the uninterrupted campaign.`)
    .toEqual(handoffProgress(expected));
}

/** Use the player's Continue entry point. K2/K3 replay just their opening beat so that their
 * opening-only dialogue and clues are exercised even when the saved beat has already entered. */
export async function startFromHandoff(page: Page, chapter: Handoff, params = logicParams): Promise<void> {
  const raw = fixture(chapter);
  const expected = JSON.parse(raw) as GameState;
  await page.addInitScript((save) => {
    if (!sessionStorage.getItem('kq.campaign.seeded')) {
      localStorage.setItem('kq.save.v1.auto', save);
      sessionStorage.setItem('kq.campaign.seeded', '1');
    }
  }, raw);
  await page.goto(`./?${params}`);
  await waitForHooks(page, ['story']);
  await watchChapterCards(page);
  await page.getByTestId('title-continue').click({ timeout: 60_000 });
  await expect(page.getByTestId('title')).toBeHidden();
  expect(await story(page)).toMatchObject({
    chapter, beat: expected.systems.story!.beat, name: expected.systems.story!.name,
    completed: expected.systems.story!.completed, era: expected.era,
  });
  // The title can load in the present without the palace systems. Continue starts their load.
  await waitForHooks(page, ['chronik', 'npc', 'hunt', 'menagerie', 'quests', 'combat', 'quelle', 'skills', 'fx', 'court', 'interiors', 'tools']);
  if (chapter === 'k2' || chapter === 'k3') {
    await page.evaluate((chapter) => {
      window.kq!.story!.goto(chapter);
      window.kq!.step(4);
    }, chapter);
  }
}
