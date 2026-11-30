import { expect, test } from '@playwright/test';
import { expectFinished, keepEndingChecks, logicParams, shot as campaignShot } from './helpers/campaign';
import { startFromHandoff } from './helpers/campaign-handoff';
import { finishKeepEnding } from './helpers/k4';
import { ciScale, reviewShots } from './helpers/ci';
import { throughParty, trackErrors } from './helpers/common';
import { waitForHooks } from './helpers/pause';

const ENDINGS = [
  { id: 'museum', flag: 'museum' },
  { id: 'burn', flag: 'verbrennen' },
  { id: 'keep', flag: 'behalten' },
] as const;

for (const e of ENDINGS) {
  test(`campaign: the ${e.id} ending renders its scene, epilogue and credits`, async ({ page }) => {
    test.setTimeout(ciScale(180_000));
    const errors = trackErrors(page);
    await page.goto(`./?notitle&nosave&fresh&${logicParams}`);
    await waitForHooks(page, ['story', 'chronik']);
    await page.evaluate(() => {
      const k = window.kq!;
      k.ctx.state.mutable.flags['barks.quiet'] = true;
      k.story!.start('Mara');
      // deeds of a played game (the epilogue is told from them)
      k.ctx.state.update((s) => {
        s.flags['quest.q.k1.hundenamen'] = 'done';
        s.flags['quest.q.k3.lehnstuhl'] = 'done';
        s.flags['flag.k2_tor'] = 'leuchten';
        s.flags['flag.k3_objekt'] = 'uhr';
      });
      k.story!.goto('enden');
      k.step(2);
      k.story!.flush();
      k.step(2);
    });
    // Laub's line, then the choice (game time)
    await page.evaluate(() => {
      const k = window.kq!;
      for (let i = 0; i < 40 && !document.querySelector('[data-testid="ending"]'); i++) k.step(30);
    });
    await expect(page.getByTestId('ending')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId(`ending-${e.id}`)).toBeVisible();
    // from the finale through the endings the staff stays down
    expect(await page.evaluate(() => window.kq!.state().flags['combat.disabled'])).toBe(true);
    await page.getByTestId(`ending-${e.id}`).click();
    await page.getByRole('button', { name: 'Ja', exact: true }).click();
    // the ending is staged in the engine first (endings/stage.ts): skip it
    await page.getByTestId('ending-stage-skip').click();
    await expect(page.getByTestId('ending-next')).toBeVisible();
    const scene = await page.getByTestId('ending').innerText();
    expect(scene, `${e.id}: scene text`).toContain('Laub');
    expect(scene).toContain('Marlene');
    await campaignShot(page, `end-${e.id}-scene`);
    await page.getByTestId('ending-next').click();
    const epi = page.getByTestId('epilogue');
    await expect(epi).toBeVisible();
    const parts = await page.evaluate(() => ({
      intro: document.querySelector('.kqs-epi-intro')?.textContent?.trim() ?? '',
      lines: [...document.querySelectorAll('.kqs-epi-line')].map((n) => n.textContent?.trim() ?? '').filter(Boolean).length,
      outro: document.querySelector('.kqs-epi-outro')?.textContent?.trim() ?? '',
      object: document.querySelector('.kqs-epi-object')?.textContent?.trim() ?? '',
    }));
    expect(parts.intro, `${e.id}: epilogue intro`).not.toBe('');
    expect(parts.lines, `${e.id}: epilogue lines`).toBeGreaterThanOrEqual(3);
    expect(parts.outro, `${e.id}: epilogue outro`).not.toBe('');
    // no unreplaced placeholders anywhere in the ending pages
    expect(await epi.innerText()).not.toMatch(/\{[A-Za-z_]+\}|undefined|null/);
    await campaignShot(page, `end-${e.id}-epilogue`);
    await page.getByTestId('ending-credits').click();
    await throughParty(page);
    await page.evaluate(() => window.kq!.step(4));
    const st = await page.evaluate(() => ({ story: window.kq!.story!.state(), flags: window.kq!.state().flags }));
    expect(st.story.ending).toBe(e.id);
    expect(st.story.finished).toBe(true);
    expect(st.flags['flag.end']).toBe(e.flag);
    if (e.id === 'keep') {
      expect(st.flags['shift.allowed']).toBe(true);
      expect(st.flags['shift.target']).toBe('1789');
    }
    expect(errors).toEqual([]);
  });
}

test('campaign: the earned Keep choice reaches the epilogue and credits', async ({ page }) => {
  test.setTimeout(ciScale(180_000));
  const errors = trackErrors(page);
  await startFromHandoff(page, 'enden');
  await page.evaluate(() => window.kq!.step(180));
  await expect(page.getByTestId('ending')).toBeVisible();
  await keepEndingChecks(page, 'ending:choice', ['tour', 'k1', 'k2', 'k3', 'k4']);
  await finishKeepEnding(page, { shots: reviewShots, at: (label) => keepEndingChecks(page, label, []) });
  await expectFinished(page);
  expect(errors).toEqual([]);
});
