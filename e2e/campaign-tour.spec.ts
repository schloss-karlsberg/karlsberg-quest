import { expect, test } from '@playwright/test';
import { logicParams, playTour } from './helpers/campaign';
import { trackErrors } from './helpers/common';

test('campaign: new game through the Tour to Der Hof', async ({ page }) => {
  const errors = trackErrors(page);
  await playTour(page, logicParams);
  expect(errors).toEqual([]);
});
