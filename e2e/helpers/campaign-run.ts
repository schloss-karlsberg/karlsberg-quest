import { expect, type Page } from '@playwright/test';
import { chapterStart, clockParams, expectCompletedBeats, expectFinished, keepEndingChecks, keepSave, logicParams, playTour, reloadAndContinue, resumeFrom, startShot } from './campaign';
import { continueHandoff } from './campaign-handoff';
import { expectChapterCard } from './cards';
import { trackErrors } from './common';
import { playK1 } from './k1';
import { playK2 } from './k2';
import { playK3 } from './k3';
import { logicPage } from './logic-page';
import { finishKeepEnding, playK4 } from './k4';

const ORDER = ['tour', 'k1', 'k2', 'k3', 'k4'] as const;

export async function runCampaign(page: Page, handoffs: boolean): Promise<void> {
  if (handoffs) await logicPage(page);
  const errors = trackErrors(page);
  const t0 = Date.now();
  const lap = (what: string) => console.log(`[campaign] ${what} after ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const params = handoffs ? logicParams : clockParams;
  const from = (handoffs ? 'tour' : process.env.CAMPAIGN_FROM ?? 'tour') as (typeof ORDER)[number];
  expect(ORDER).toContain(from);
  const play = (c: (typeof ORDER)[number]) => ORDER.indexOf(c) >= ORDER.indexOf(from);

  if (from === 'tour') {
    await playTour(page, params, !handoffs);
    lap('tour');
    if (!handoffs && process.env.CAMPAIGN_TO === 'k1') {
      expect(errors).toEqual([]);
      return;
    }
  } else await resumeFrom(page, from);

  // ---- chapter 1, with a reload in the handoff suite --------------------------------------------------
  if (play('k1')) {
    if (handoffs) {
      // the live handover shows the arrival card; Continue from its autosave does not repeat it
      await expectChapterCard(page, 'Der Hof');
      await continueHandoff(page, 'k1', params);
    } else await keepSave(page, 'k1');
    let reloaded = false;
    await playK1(page, {
      shots: false,
      continued: handoffs,
      at: async (label) => {
        await startShot(page, 'k1:start', '01-k1-start')(label);
        if (!handoffs || label !== 'k1:teil-a-done') return;
        await reloadAndContinue(page, params);
        reloaded = true;
      },
    });
    expect(reloaded).toBe(handoffs);
    await expectCompletedBeats(page, 'k1');
    lap('chapter 1');
    await chapterStart(page, 'k1', 'k2', 'k2_0');
  }

  // ---- chapter 2 ------------------------------------------------------------------------------------
  if (play('k2')) {
    if (handoffs) await continueHandoff(page, 'k2', params);
    else await keepSave(page, 'k2');
    await playK2(page, { shots: false, keepViewport: !handoffs, at: startShot(page, 'k2:start', '03-k2-start') });
    await expectCompletedBeats(page, 'k2');
    lap('chapter 2');
    await chapterStart(page, 'k2', 'k3', 'k3_0');
  }

  // ---- chapter 3 ------------------------------------------------------------------------------------
  if (play('k3')) {
    if (handoffs) await continueHandoff(page, 'k3', params);
    else await keepSave(page, 'k3');
    await playK3(page, { shots: false, at: startShot(page, 'k3:start', '04-k3-start') });
    if (handoffs || process.env.K3_FROM !== 'strohmann') await expectCompletedBeats(page, 'k3');
    lap('chapter 3');
    await chapterStart(page, 'k3', 'k4', 'k4_0');
  }

  // ---- chapter 4, the ending, the credits -----------------------------------------------------------
  if (handoffs) await continueHandoff(page, 'k4', clockParams);
  else await keepSave(page, 'k4');
  await playK4(page, {
    shots: false,
    stopAtChoice: handoffs,
    profile: lap,
    at: async (label) => {
      await startShot(page, 'k4:start', '05-k4-start')(label);
      if (!handoffs && label === 'ending:choice') await keepSave(page, 'enden');
      await keepEndingChecks(page, label, from === 'tour' ? ['tour', 'k1', 'k2', 'k3', 'k4'] : ['k4']);
    },
  });
  await expectCompletedBeats(page, 'k4');
  if (handoffs) {
    await continueHandoff(page, 'enden', params);
    await page.evaluate(() => window.kq!.step(180));
    await expect(page.getByTestId('ending')).toBeVisible();
    await finishKeepEnding(page, { shots: false, at: (label) => keepEndingChecks(page, label, []) });
  }
  await expectFinished(page);
  lap('chapter 4 and the ending');
  const playMinutes = Math.round((await page.evaluate(() => window.kq!.state().meta.playSeconds)) / 60);
  console.log(`[campaign] game time over the whole campaign: ${playMinutes} min (headless: walks are partly flown, reading is skipped)`);
  expect(errors).toEqual([]);
}
