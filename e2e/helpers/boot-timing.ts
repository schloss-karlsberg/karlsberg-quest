import type { Page } from '@playwright/test';
import { isCI } from './ci';

/** Record navigation to playable state from the game's existing boot marks. */
export async function recordBootTiming(page: Page): Promise<void> {
  if (!isCI) return;
  page.on('console', (message) => {
    if (message.text().startsWith('[e2e boot] ')) console.log(message.text());
  });
  await page.addInitScript(() => {
    if (window.top !== window) return;
    const timer = setInterval(() => {
      const ready = (window as Window & { __kqReady?: Record<string, number> }).__kqReady;
      if (ready?.ready === undefined) return;
      clearInterval(timer);
      console.debug('[e2e boot] ' + JSON.stringify({
        mode: window.kq!.ctx.params.has('notitle') ? 'direct' : 'title',
        ...ready,
      }));
    }, 20);
  });
}
