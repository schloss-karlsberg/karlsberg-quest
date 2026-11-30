import type { Page } from '@playwright/test';
import { reviewShots } from './ci';

/** Keep fixed updates, frame-driven state and real browser input in cases without 3D assertions. */
export async function logicPage(page: Page): Promise<void> {
  if (reviewShots) return;
  await page.addInitScript(() => {
    Object.assign(window, { __kqTestPrepareOnly: true });
  });
}
