import { expect } from '@playwright/test';
import { drawOnce, logicTest as test } from './helpers/logic-page';
import { openPause, waitForHooks } from './helpers/pause';

test.use({ reducedMotion: 'reduce' });

test('going to the title during fast travel keeps the departure autosave', async ({ page }) => {
  await page.goto('./?notitle&fresh');
  await waitForHooks(page, ['travel']);
  await drawOnce(page);
  await openPause(page);
  await page.getByTestId('pause-karte').click();
  await drawOnce(page);
  const journey = page.getByTestId('travel-go-karlsbergquelle');
  await expect(journey).toBeEnabled();

  const result = await journey.evaluate((go: HTMLButtonElement) => {
    const k = window.kq!;
    const { x, z } = k.ctx.state.state.player;
    const title = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-testid="pause-menu"] button'))
      .find(button => button.textContent?.trim() === 'Zum Titelbild');
    if (!title) throw new Error('Missing return-to-title button');
    go.click();
    const pending = k.ctx.pause.reasons.has('travel');
    let curtainAtSave: boolean | undefined;
    const stop = k.ctx.events.on('save:written', ({ reason }) => {
      if (reason === 'title') curtainAtSave = document.querySelector('[data-testid="travel-curtain"]') !== null;
    });
    // Keep the title button reference after the map closes both modals.
    // Use the same browser task so the arrival timer cannot win.
    title.click();
    stop();
    return { pending, curtainAtSave, departure: { x, z }, pauses: [...k.ctx.pause.reasons] };
  });
  expect(result).toMatchObject({ pending: true, curtainAtSave: false, pauses: ['title'] });
  await drawOnce(page);
  await expect(page.getByTestId('title')).toBeVisible();
  await expect(page.getByTestId('travel-curtain')).toHaveCount(0);

  // Let the arrival deadline pass before checking the autosave.
  const saved = await page.evaluate(async () => {
    await new Promise<void>(resolve => setTimeout(resolve, 1200));
    return window.kq!.ctx.save.peek()?.player;
  });
  expect(saved).toMatchObject(result.departure);
});
