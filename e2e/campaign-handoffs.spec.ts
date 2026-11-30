import { test } from '@playwright/test';
import { runCampaign } from './helpers/campaign-run';

test.describe.configure({ retries: 0 });

test('campaign: each chapter continues the preceding chapter’s autosave through to credits', async ({ page }) => {
  test.setTimeout(34 * 60_000);
  await runCampaign(page, true);
});
