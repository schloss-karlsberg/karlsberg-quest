import { expect, test } from '@playwright/test';
import { recordBootTiming } from './helpers/boot-timing';
import { trackErrors } from './helpers/common';
import { waitForHooks } from './helpers/pause';
import { newGame } from './helpers/prolog';
import { throughTour } from './helpers/tour';

test('quick: start from the title, hear Laub, cross eras, fight, then Continue', async ({ page }) => {
  test.setTimeout(150_000);
  await recordBootTiming(page);
  const errors = trackErrors(page);
  const url = './?manual&faststep&idle';
  await newGame(page, 'Mara', false, url);
  const ready = await page.evaluate(async () => {
    const k = window.kq!;
    await k.screenshotReady();
    return { story: k.story!.state(), draws: k.ctx.renderer.info.render.calls };
  });
  expect(ready.story).toMatchObject({ chapter: 'tour', beat: 't1', name: 'Mara', era: 'today' });
  expect(ready.draws).toBeGreaterThan(0);
  await waitForHooks(page, ['quelle', 'progression']);
  await throughTour(page);
  expect(await page.evaluate(() => window.kq!.story!.shown())).toEqual(expect.arrayContaining([expect.stringMatching(/^laub\./)]));

  const fight = await page.evaluate(() => {
    const k = window.kq!;
    const combat = k.combat!;
    k.teleport(1452, -640, 330, -4);
    k.ctx.ui.modals.closeAll();
    combat.spawn('nebelling', { dist: 2.1, group: 'test.quick' });
    combat.freeze(true);
    k.step(2);
    combat.hit(1);
    const enemy = combat.enemies().find(({ kind }) => kind === 'nebelling');
    return enemy && { hp: enemy.hp, max: enemy.max };
  });
  expect(fight?.hp).toBeLessThan(fight?.max ?? 0);
  const saved = await page.evaluate(() => window.kq!.ctx.save.has());
  expect(saved).toBe(true);
  await page.goto(url);
  await page.getByTestId('title-continue').click();
  await expect(page.getByTestId('title')).toBeHidden();
  expect(await page.evaluate(() => window.kq!.story!.state())).toMatchObject({ chapter: 'k1', era: '1789', name: 'Mara' });
  expect(errors).toEqual([]);
});

test.describe('quick on a landscape phone', () => {
  test.use({ viewport: { width: 667, height: 375 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });

  test('boots with the touch controls and reduced motion', async ({ page }) => {
    test.setTimeout(70_000);
    await recordBootTiming(page);
    const errors = trackErrors(page);
    await page.goto('./?notitle&nosave&fresh&manual&faststep&idle');
    await waitForHooks(page, ['story']);
    await expect(page.getByTestId('touch')).toBeVisible();
    expect(await page.evaluate(() => window.kq!.ctx.settings.state.reducedMotion)).toBe(true);
    expect(errors).toEqual([]);
  });
});
