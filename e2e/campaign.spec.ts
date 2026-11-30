import { expect, test } from '@playwright/test';
import { chapterStart, expectCompletedBeats, expectFinished, keepEndingChecks, keepSave, playTour, reloadAndContinue, resumeFrom, startShot } from './helpers/campaign';
import { ciScale } from './helpers/ci';
import { trackErrors } from './helpers/common';
import { playK1 } from './helpers/k1';
import { playK2 } from './helpers/k2';
import { playK3 } from './helpers/k3';
import { playK4 } from './helpers/k4';

/** The slow lane follows one save from a new game through all five chapters to the credits. */
test.describe.configure({ timeout: ciScale(4 * 3_600_000) });

const ORDER = ['tour', 'k1', 'k2', 'k3', 'k4'] as const;

test('campaign: new game → tour → chapters 1–4 → ending → credits', async ({ page }) => {
  const errors = trackErrors(page);
  const t0 = Date.now();
  const lap = (what: string) => console.log(`[campaign] ${what} after ${Math.round((Date.now() - t0) / 60_000)} min`);
  const from = (process.env.CAMPAIGN_FROM ?? 'tour') as (typeof ORDER)[number];
  expect(ORDER).toContain(from);
  const play = (c: (typeof ORDER)[number]) => ORDER.indexOf(c) >= ORDER.indexOf(from);

  if (from === 'tour') {
    await playTour(page);
    lap('tour');
    if (process.env.CAMPAIGN_TO === 'k1') {
      expect(errors).toEqual([]);
      return;
    }
  } else await resumeFrom(page, from);

  // ---- chapter 1, with a reload in the middle ------------------------------------------------------
  if (play('k1')) {
    await keepSave(page, 'k1');
    let reloaded = false;
    await playK1(page, {
      shots: false,
      at: async (label) => {
        await startShot(page, 'k1:start', '01-k1-start')(label);
        if (label !== 'k1:teil-a-done') return;
        await reloadAndContinue(page);
        reloaded = true;
      },
    });
    expect(reloaded).toBe(true);
    await expectCompletedBeats(page, 'k1');
    lap('chapter 1');
    await chapterStart(page, 'k1', 'k2', 'k2_0');
  }

  // ---- chapter 2 ------------------------------------------------------------------------------------
  if (play('k2')) {
    await keepSave(page, 'k2');
    await playK2(page, { shots: false, at: startShot(page, 'k2:start', '03-k2-start') });
    await expectCompletedBeats(page, 'k2');
    lap('chapter 2');
    await chapterStart(page, 'k2', 'k3', 'k3_0');
  }

  // ---- chapter 3 ------------------------------------------------------------------------------------
  if (play('k3')) {
    await keepSave(page, 'k3');
    await playK3(page, { shots: false, at: startShot(page, 'k3:start', '04-k3-start') });
    if (process.env.K3_FROM !== 'strohmann') await expectCompletedBeats(page, 'k3');
    lap('chapter 3');
    await chapterStart(page, 'k3', 'k4', 'k4_0');
  }

  // ---- chapter 4, the ending, the credits -----------------------------------------------------------
  await keepSave(page, 'k4');
  await playK4(page, {
    shots: false,
    at: async (label) => {
      await startShot(page, 'k4:start', '05-k4-start')(label);
      if (label === 'ending:choice') await keepSave(page, 'enden');
      await keepEndingChecks(page, label, from === 'tour' ? ['tour', 'k1', 'k2', 'k3', 'k4'] : ['k4']);
    },
  });
  await expectCompletedBeats(page, 'k4');
  await expectFinished(page);
  lap('chapter 4 and the ending');
  const playMinutes = Math.round((await page.evaluate(() => window.kq!.state().meta.playSeconds)) / 60);
  console.log(`[campaign] game time over the whole campaign: ${playMinutes} min (headless: walks are partly flown, reading is skipped)`);
  expect(errors).toEqual([]);
});
