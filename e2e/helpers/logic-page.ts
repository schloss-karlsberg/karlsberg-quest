import { test as base, type Page } from '@playwright/test';
import { recordBootTiming } from './boot-timing';
import { reviewShots } from './ci';

/** Keep fixed updates, frame-driven state and real browser input in cases without 3D assertions. */
export async function logicPage(page: Page): Promise<void> {
  await recordBootTiming(page);
  if (reviewShots) return;
  await page.addInitScript(() => {
    Object.assign(window, { __kqTestPrepareOnly: true });
  });
}

/** One real frame of the current view: shaders compile and draw, render errors surface. */
export async function drawOnce(page: Page): Promise<void> {
  await page.evaluate(() => window.kq!.screenshotReady(1));
}

/** Dismiss outgoing radio before a layout fixture supplies its own caption. */
export async function dismissRadio(page: Page): Promise<void> {
  await page.evaluate(() => {
    const story = window.kq!.story!;
    const skip = document.querySelector<HTMLButtonElement>('.kqs-skip')!;
    for (let i = 0; i < 20 && story.state().dialogue; i++) {
      story.finishTyping();
      skip.click();
    }
  });
}

/** A fresh context per test, with the same presentation-only setup on reload. */
export const logicTest = base.extend({
  page: async ({ page }, use) => {
    await logicPage(page);
    await use(page);
  },
});
