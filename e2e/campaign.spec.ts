import { test } from '@playwright/test';
import { ciScale } from './helpers/ci';
import { runCampaign } from './helpers/campaign-run';

test('campaign: new game → tour → chapters 1–4 → ending → credits', async ({ page }) => {
  test.setTimeout(ciScale(4 * 3_600_000));
  await runCampaign(page, false);
});
