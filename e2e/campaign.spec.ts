import { expect, test } from '@playwright/test';
import { ciScale } from './helpers/ci';
import { runCampaign } from './helpers/campaign-run';

test('campaign: new game → tour → chapters 1–4 → ending → credits', async ({ page }) => {
  test.setTimeout(ciScale(4 * 3_600_000));
  const navigations: string[] = [];
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) navigations.push(frame.url());
  });
  await runCampaign(page, false);
  if (!process.env.CAMPAIGN_FROM || process.env.CAMPAIGN_FROM === 'tour') {
    expect(navigations).toHaveLength(1);
  }
});
