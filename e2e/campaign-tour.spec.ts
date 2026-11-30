import { expect, test } from '@playwright/test';
import { logicParams, playTour } from './helpers/campaign';
import { expectHandoffFixture } from './helpers/campaign-handoff';
import { trackErrors } from './helpers/common';

test('campaign: new game through the Tour to Der Hof', async ({ page }) => {
  const errors = trackErrors(page);
  await playTour(page, logicParams);
  await expectHandoffFixture(page, 'k1');
  expect(errors).toEqual([]);
});
