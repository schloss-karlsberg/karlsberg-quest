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

/** A fresh context per test, with the same presentation-only setup on reload. */
export const logicTest = base.extend({
  page: async ({ page }, use) => {
    await logicPage(page);
    await use(page);
  },
});
