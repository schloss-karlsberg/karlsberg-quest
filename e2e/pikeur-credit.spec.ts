import { expect } from '@playwright/test';
import { logicTest as test } from './helpers/logic-page';
import { trackErrors } from './helpers/common';
import { boot, endEcho, payloads, settle, story } from './helpers/k2';
import { setupPikeurCredit } from './helpers/pikeur-credit';
import { qn, qs } from './helpers/prolog';

test('chapter 2 restores a missed chase echo, credits the early Pikeur kill and repairs a stalled save', async ({ page }) => {
  const errors = trackErrors(page);
  const quest = 'q.k2.parforce';
  const group = 'k2.pikeur';
  await boot(page);
  await page.evaluate(setupPikeurCredit, quest);
  await page.evaluate(() => {
    // The departure was interrupted after the lantern choice had already become available.
    const inventory = window.kq!.ctx.state.mutable.inventory;
    inventory.clues = inventory.clues.filter((id) => id !== 'clue.k2.fackeln');
  });
  await settle(page, 8);
  expect(await page.evaluate((group) => window.kq!.combat!.kill(group), group)).toBe(1);
  await settle(page, 8);
  expect(await page.evaluate((group) => window.kq!.combat!.groups()[group]?.killed, group)).toBe(1);
  expect(await qn(page, quest, 'kalk')).toBe(0);
  expect(await qn(page, quest, 'pikeur')).toBe(0);

  await page.evaluate(() => {
    const k = window.kq!;
    k.teleport(1275, -960);
    k.step(30);
  });
  expect(await page.evaluate(() => window.kq!.chronik!.echo().id)).toBe('clue.k2.landremont');
  await endEcho(page);
  expect(await qn(page, quest, 'kalk')).toBe(1);
  expect(await qn(page, quest, 'pikeur')).toBe(1);

  // Save the old stalled state and load it through the game's normal save path.
  expect(await page.evaluate((quest) => {
    const { save, state } = window.kq!.ctx;
    state.mutable.systems.quests!.quests[quest]!.counts.pikeur = 0;
    state.mutable.flags[`quest.${quest}.pikeur`] = 0;
    save.enabled = true;
    const written = save.save('pikeur-regression');
    save.enabled = false;
    return written && save.load('pikeur-regression');
  }, quest)).toBe(true);
  expect(await qn(page, quest, 'pikeur')).toBe(1);
  expect((await payloads(page, 'xp:grant')).filter((p) => (p as { reason: string }).reason === 'enemy:pikeur')).toHaveLength(1);
  await page.evaluate(() => {
    const k = window.kq!;
    k.setEra('today');
    k.step(10);
  });
  expect(await qs(page, quest)).toBe('done');
  expect((await story(page)).beat).toBe('k2_12');
  expect(errors).toEqual([]);
});
