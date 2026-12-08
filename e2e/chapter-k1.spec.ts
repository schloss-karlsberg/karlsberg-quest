import { logicParams } from './helpers/campaign';
import { expect } from '@playwright/test';
import { drawOnce, logicTest as test } from './helpers/logic-page';
import { waitForFind } from './helpers/cards';
import { ciScale, reviewShots } from './helpers/ci';
import { trackErrors } from './helpers/common';
import { boot, inv, playK1, shiftToPast, shot, story, upd } from './helpers/k1';
import { openPause } from './helpers/pause';
import { qn, qs } from './helpers/prolog';

/**
 * Chapter 1 "Der Hof" as quests (docs/ACTION-RPG.md §11.1), played through headless (`?manual`,
 * driven through window.kq). The playthrough lives in e2e/helpers/k1.ts (shared with
 * e2e/campaign.spec.ts); this spec boots the chapter directly with what the prologue leaves behind.
 * A second test: an empty lantern sends nobody home by day (Teil A has no oil timer), and being
 * caught in Teil A or B loses nothing (the quests keep their counts); you wake in the present at
 * that part's anchor.
 * Screenshots: test-results/screens/ch-k1-*.png, cna-k1-*.png.
 */
test('chapter 1 "Der Hof": the whole chapter as quests, both parts', async ({ page }) => {
  test.setTimeout(ciScale(3_000_000));
  const errors = trackErrors(page);
  await boot(page, undefined, `./?notitle&nosave&fresh&${logicParams}`);
  await playK1(page, { shots: reviewShots });
  await openPause(page);
  await page.getByTestId('pause-chapters').click();
  await page.getByTestId('chapter-k1').click();
  const confirm = page.getByRole('dialog').filter({ hasText: '„Der Hof“ (neu) beginnen?' });
  await confirm.getByRole('button', { name: 'Ja', exact: true }).click();
  await upd(page, 420);
  // a replay starts at the spring in the present; Q there leads back into the summer (no touch)
  expect(await story(page)).toMatchObject({ chapter: 'k1', beat: 'k1_0', era: 'today', objective: { id: 'k1.zurueck-q' } });
  expect(await page.evaluate(() => window.kq!.state().flags['quelle.call'])).toBeUndefined();
  expect(await page.evaluate(() => Object.keys(window.kq!.combat!.groups()))).not.toContain('k1.enge');
  expect(await page.evaluate(() => Object.keys(window.kq!.combat!.groups()))).not.toContain('k1.enge.2');
  expect(await qs(page, 'q.k1.karlslust')).toBe('done');
  expect(errors).toEqual([]);
});

test('chapter 1: no oil timer by day; caught in Teil A or by the pack in Teil B costs nothing, you wake at the anchor', async ({ page }) => {
  test.setTimeout(ciScale(600_000));
  const errors = trackErrors(page);
  await boot(page);
  await page.evaluate(() => {
    const k = window.kq!;
    k.story!.goto('k1', 'k1_3');
    // the chapter opens in the prelude now (`k1.vorspiel`: the lantern is out until the gate). The
    // jump skips the gate, so end the prelude the way the gate beat (k1_1) does
    delete k.ctx.state.mutable.flags['k1.vorspiel'];
    k.step(4);
  });
  expect(await qs(page, 'q.k1.lohn')).toBe('offered');
  await page.evaluate(() => window.kq!.quests!.accept('q.k1.lohn'));
  // Teil A: an empty lantern in 1789 sends nobody home; caught → the Ehrenhof today (beat `wake`), same beat
  await page.evaluate(() => {
    window.kq!.teleport(1224, -1117, 80, 0);
    window.kq!.step(2);
  });
  await shiftToPast(page);
  await page.evaluate(() => window.kq!.chronik!.examine('clue.k1.zeichen'));
  // The shared card slot can defer a page (the first find opens one; a later mark is a receipt).
  // Read it before resuming the day and night checks.
  await waitForFind(page, 'clue.k1.zeichen');
  await page.evaluate(() => {
    window.kq!.ctx.ui.modals.closeAll();
    window.kq!.lantern!.setOil(0.002);
    window.kq!.ctx.events.emit('lantern:request', { lit: true });
  });
  await upd(page, 240);
  let s = await story(page);
  expect(s).toMatchObject({ era: '1789', beat: 'k1_3' });
  expect(!!s.meters.oil, 'no oil timer by day').toBe(false);
  await expect(page.getByTestId('story-curtain')).not.toHaveClass(/kqs-down/);
  await page.evaluate(() => window.kq!.story!.caught('pack'));
  await expect(page.getByTestId('story-curtain')).toBeVisible();
  await upd(page, 400);
  s = await story(page);
  expect(s).toMatchObject({ era: 'today', beat: 'k1_3' });
  expect(s.objective?.id).toBe('k1.zurueck-a');
  expect((await inv(page)).clues).toContain('clue.k1.zeichen');
  expect(await qn(page, 'q.k1.lohn', 'zeichen')).toBe(1); // the quest keeps it
  const at = () => page.evaluate(() => ({ x: window.kq!.ctx.player.position.x, z: window.kq!.ctx.player.position.z }));
  let p = await at();
  expect(Math.hypot(p.x - 1222, p.z + 1119)).toBeLessThan(20);
  await (reviewShots ? shot(page, 'x1-oel-leer') : drawOnce(page));

  // Teil B: caught by the patrol → "heimgebracht", finds kept, awake at the Tschifflik terrace today
  await page.evaluate(() => {
    const k = window.kq!;
    k.story!.goto('k1', 'k1_7');
    k.step(4);
    k.story!.goto('k1', 'k1_11');
    k.step(10);
    // the lights over the water are already out: the patrol walks
    k.quests!.progress('q.k1.karlslust', 'lichter', 5);
    k.step(4);
    k.teleport(1822, 70, 175, 0);
    k.step(2);
  });
  await shiftToPast(page);
  const returnToPatrol = async () => {
    await page.evaluate(() => window.kq!.step(2));
    expect((await story(page)).objective).toMatchObject({ id: 'k1.karlslust-retry', x: 1852, z: 248 });
    expect(await page.evaluate(() => window.kq!.hunt!.state())).toBeNull();
    await page.evaluate(() => {
      const k = window.kq!;
      const goal = k.story!.state().objective!;
      k.teleport(goal.x!, goal.z!, 175, 0);
      k.step(2);
    });
  };
  const patrol = () =>
    page.evaluate(() => {
      const k = window.kq!;
      (window as unknown as { __cna: { until(f: () => boolean, s: number): boolean } }).__cna.until(() => k.hunt!.state()?.mode === 'patrol', 60);
      return k.hunt!.state()?.mode;
    });
  await returnToPatrol();
  expect(await patrol()).toBe('patrol');
  await page.evaluate(() => window.kq!.chronik!.caught());
  await upd(page, 60);
  await expect(page.getByTestId('story-curtain')).toContainText('heimgebracht');
  await upd(page, 400);
  s = await story(page);
  expect(s).toMatchObject({ era: 'today', beat: 'k1_11' });
  expect(s.objective?.id).toBe('k1.zurueck-b');
  p = await at();
  expect(Math.hypot(p.x - 1822, p.z - 70)).toBeLessThan(20);
  expect((await inv(page)).clues).toContain('clue.k1.zeichen');
  expect(await qn(page, 'q.k1.karlslust', 'lichter')).toBe(5);
  expect(await page.evaluate(() => window.kq!.hunt!.state())).toBeNull();
  await page.evaluate(() => {
    window.kq!.teleport(1822, 70, 175, 0);
    window.kq!.step(2);
  });
  await shiftToPast(page);
  await returnToPatrol();
  expect(await patrol()).toBe('patrol');
  expect(errors).toEqual([]);
});
