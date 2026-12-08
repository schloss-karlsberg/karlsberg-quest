import { expect, type Page } from '@playwright/test';

/** Subscribe before the action that opens a chapter. Its title also expires on wall time in
 * manual mode, so a slow browser can show and remove it between two Playwright commands. */
export async function watchChapterCards(page: Page): Promise<void> {
  await page.evaluate(() => {
    const shown: string[] = [];
    Object.assign(window, { kqTestChapterCards: shown });
    new MutationObserver((records) => {
      for (const { target } of records) {
        if (target instanceof HTMLElement && target.matches('[data-testid="story-card"].kqs-show')) {
          shown.push(target.textContent ?? '');
        }
      }
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] });
  });
}

export async function expectChapterCard(page: Page, text: string): Promise<void> {
  await expect.poll(() => page.evaluate(() => (
    window as unknown as { kqTestChapterCards: string[] }
  ).kqTestChapterCards)).toEqual(expect.arrayContaining([expect.stringContaining(text)]));
}

type CardTarget = { selector: string; state: 'present' | 'absent' } | 'skills idle';

/** Fixed updates age skill and level cards. An explicit presentation frame ages the shared
 * slot's gap and soft holds. Return to the browser between batches so input and DOM callbacks run. */
async function advanceTo(page: Page, target: CardTarget): Promise<void> {
  const batch = 15;
  const budget = 60 * 30; // chapter title, dialogue hold and a multi-unlock card
  for (let ticks = 0; ticks <= budget; ticks += batch) {
    const reached = await page.evaluate(({ target, steps }) => {
      const { loop, pause } = window.kq!.ctx;
      for (let i = 0; i < steps && !pause.paused; i++) loop.advance(1);
      if (steps && loop.prepareSteps) loop.prepareOnce(steps * loop.dt);
      else if (steps) loop.renderOnce(steps * loop.dt);
      if (target === 'skills idle') return !window.kq!.skills!.cardsBusy();
      return !!document.querySelector(target.selector) === (target.state === 'present');
    }, { target, steps: ticks ? batch : 0 });
    if (reached) return;
  }
  const blocking = await page.evaluate(() => {
    const { ui, pause } = window.kq!.ctx;
    return { slot: ui.cards.showing, queuedPages: ui.cards.pending, holds: ui.cards.holdReasons(), pause: [...pause.reasons] };
  });
  throw new Error(`Expected ${JSON.stringify(target)} within ${budget} ticks. ${JSON.stringify(blocking)}`);
}

export function stepToCard(page: Page, selector: string, state: 'present' | 'absent'): Promise<void> {
  return advanceTo(page, { selector, state });
}

export async function waitForCluePage(page: Page, id: string): Promise<void> {
  const selector = `[data-testid="chronik-card"][data-clue="${id}"]`;
  await stepToCard(page, selector, 'present');
  await expect(page.locator(selector)).toBeVisible();
}

/**
 * A find is filed (step until it is): reading matter, the first thing examined and the first
 * memory heard open their page, which is then on screen; everything else leaves a receipt.
 */
export async function waitForFind(page: Page, id: string): Promise<'page' | 'note'> {
  for (let ticks = 0; ticks < 60 * 10; ticks += 15) {
    const found = await page.evaluate(({ id, steps }) => {
      const k = window.kq!;
      for (let i = 0; i < steps && !k.ctx.pause.paused; i++) k.ctx.loop.advance(1);
      return k.state().inventory.clues.includes(id);
    }, { id, steps: ticks ? 15 : 0 });
    if (found) break;
  }
  expect(await page.evaluate((id) => window.kq!.state().inventory.clues.includes(id), id), `${id} is filed`).toBe(true);
  if (!(await page.evaluate((id) => window.kq!.ctx.ui.cards.hasModal(`clue:${id}`), id))) return 'note';
  await waitForCluePage(page, id);
  return 'page';
}

export function stepPastSkillCards(page: Page): Promise<void> {
  return advanceTo(page, 'skills idle');
}
