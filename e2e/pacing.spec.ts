import { expect, test } from '@playwright/test';
import { ciScale, reviewShots } from './helpers/ci';
import { stepToCard } from './helpers/cards';
import { SCREENS, trackErrors } from './helpers/common';
import { logicPage } from './helpers/logic-page';
import { openPause, waitForHooks } from './helpers/pause';
import { newGame } from './helpers/prolog';

// Tour onboarding, queued clue pages and the order in which Escape dismisses UI.
test.beforeEach(async ({ page }) => logicPage(page));
test.describe.configure({ timeout: ciScale(600_000) });

async function shot(page: import('@playwright/test').Page, name: string): Promise<void> {
  if (!reviewShots) return;
  await page.evaluate(() => window.kq!.screenshotReady()).catch(() => undefined);
  await page.screenshot({ path: `${SCREENS}/s5-pacing-${name}.png`, timeout: ciScale(90_000) }).catch(() => undefined);
}

type OpeningMovement = { moved: number; seconds: number; combat: boolean; chapter: string | null };
type OpeningProbe = Window & { kqTestOpeningMovement?: OpeningMovement };

test('the tour gives the player movement during its opening card', async ({ page }) => {
  const errors = trackErrors(page);
  // Press W when the browser shows the card. A separate Playwright round trip can run
  // before the class is applied or after the card expires on a slow renderer.
  await page.addInitScript(() => {
    const observer = new MutationObserver((records) => {
      const shown = records.some(({ target }) => target instanceof HTMLElement &&
        target.matches('[data-testid="story-card"].kqs-show') &&
        target.textContent?.includes('Die Führung'));
      if (!shown) return;
      observer.disconnect();
      const k = window.kq!;
      const p = k.ctx.player.position.clone();
      const t = k.ctx.loop.time;
      k.press('KeyW', 60);
      (window as OpeningProbe).kqTestOpeningMovement = {
        moved: Math.hypot(k.ctx.player.position.x - p.x, k.ctx.player.position.z - p.z),
        seconds: k.ctx.loop.time - t,
        combat: k.combat!.state().inCombat,
        chapter: k.story!.state().chapter,
      };
    });
    observer.observe(document, { subtree: true, attributes: true, attributeFilter: ['class'] });
  });
  await newGame(page, 'Mara', false, './?nosave&fresh&manual&idle');
  const result = await page.waitForFunction(() => (window as OpeningProbe).kqTestOpeningMovement, null, { timeout: ciScale(30_000) });
  const opening = await result.jsonValue();
  expect(opening).toMatchObject({ chapter: 'tour', combat: false });
  expect(opening?.seconds).toBeLessThanOrEqual(1.1);
  expect(opening?.moved).toBeGreaterThan(0.5);
  await shot(page, '01-tour-control');
  expect(errors).toEqual([]);
});

test('the test quest holds its payout during combat and shares the notice slot', async ({ page }) => {
  const errors = trackErrors(page);
  await newGame(page, 'Mara', false, './?nosave&fresh&manual&storytest');
  await waitForHooks(page, ['skills']);
  const quest = 'q.test.lohnzettel';
  // Turning in the test quest removes its own enemies. Keep a separate fight active.
  const group = 'pacing.mahnbrief';
  await page.evaluate(({ quest, group }) => {
    const k = window.kq!;
    k.story!.goto('test', 'q1');
    k.setEra('1789');
    k.teleport(1270, -1215, 0);
    k.step(420);
    k.quests!.accept(quest);
    k.combat!.god(true);
    k.combat!.spawn('mahnbrief', { group, x: 1270, z: -1217, radius: 0 });
    k.combat!.windup(group);
    k.step(2);
  }, { quest, group });
  expect(await page.evaluate(() => window.kq!.combat!.state().inCombat)).toBe(true);
  const during = await page.evaluate((id) => {
    const k = window.kq!;
    k.quests!.complete(id);
    k.skills!.grant('relief', 1);
    k.step(1);
    return {
      inCombat: k.combat!.state().inCombat,
      rewardOpen: k.quests!.reward(),
      rewardPending: k.quests!.rewardPending(),
    };
  }, quest);
  expect(during).toEqual({ inCombat: true, rewardOpen: false, rewardPending: 1 });
  await page.evaluate((id) => window.kq!.combat!.kill(id), group);
  await page.evaluate(() => window.kq!.story!.finishTyping());
  await stepToCard(page, '[data-testid="quest-reward"]', 'present');
  expect(await page.evaluate(() => window.kq!.combat!.state().inCombat)).toBe(false);
  expect(await page.evaluate(() => window.kq!.ctx.ui.cards.showing)).toBe('reward');
  expect(await page.evaluate(() => window.kq!.skills!.card())).toBeNull();
  expect(await page.evaluate((id) => window.kq!.quests!.state().quests[id]?.state, quest)).toBe('done');
  expect(errors).toEqual([]);
});

test('queued clue pages open one at a time above Pause', async ({ page }) => {
  const errors = trackErrors(page);
  await newGame(page, 'Alex', false, './?nosave&fresh&manual&placeholder');
  await waitForHooks(page, ['chronik']);
  // Pause freezes the opening chapter card, and clue pages wait for it to leave.
  await stepToCard(page, '[data-testid="story-card"]', 'absent');
  await openPause(page);
  const pause = page.getByTestId('pause-menu');
  await page.evaluate(() => {
    const k = window.kq!;
    k.chronik!.examine('ct.clue.hohlweg');
    k.chronik!.examine('ct.clue.orangeriemauer');
    k.step(2);
  });
  const card = page.getByTestId('chronik-card');
  await expect(card).toHaveCount(1);
  await expect(card).toHaveAttribute('data-clue', 'ct.clue.hohlweg');
  await shot(page, '04-one-card');

  await page.keyboard.press('Escape');
  await stepToCard(page, '[data-testid="chronik-card"][data-clue="ct.clue.orangeriemauer"]', 'present');
  await expect(card).toHaveAttribute('data-clue', 'ct.clue.orangeriemauer');
  await page.keyboard.press('Escape');
  await expect(pause).toBeVisible();
  await expect(card).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Escape handles the top panel, then the visible toast, then pause', async ({ page }) => {
  await page.goto('./?notitle&nosave&fresh&manual&idle&x=1452&z=-640');
  await waitForHooks(page, ['travel', 'notes']);
  await page.evaluate(() => {
    const k = window.kq!;
    k.ctx.ui.toast('Karte ergänzt', 30000);
    k.ctx.ui.toast('Aufgabe erfüllt', 30000);
    k.step(1);
  });
  const activeToast = page.locator('.kq-toast:not(.kq-notice-out)');
  await expect(activeToast).toHaveText('Karte ergänzt');

  await page.keyboard.press('e');
  await page.keyboard.press('Space');
  const bindingsReached = await page.evaluate(() => {
    const { input } = window.kq!.ctx;
    return input.wasPressed('listen') && input.wasPressed('dodge');
  });
  expect(bindingsReached).toBe(true);
  await expect(activeToast).toHaveText('Karte ergänzt');

  await page.evaluate(() => window.kq!.travel!.map(true));
  const map = page.getByTestId('travel-map');
  await expect(map).toBeVisible();
  await expect(activeToast).toBeHidden();
  await page.keyboard.down('Escape');
  await expect(map).toBeHidden();
  await expect(activeToast).toBeVisible();
  await page.keyboard.down('Escape'); // held key, delivered as a repeat
  await page.keyboard.up('Escape');
  await expect(activeToast).toHaveText('Karte ergänzt');
  await expect(page.getByTestId('resume')).toBeHidden();

  await page.keyboard.press('F8');
  const notesText = page.getByTestId('notes-text');
  await expect(notesText).toBeFocused();
  await notesText.fill('Eintrag');
  await page.keyboard.press('Space');
  await expect(notesText).toHaveValue('Eintrag ');
  await expect(activeToast).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(notesText).toBeHidden();
  await expect(activeToast).toHaveText('Karte ergänzt');

  await page.evaluate(() => {
    window.kq!.ctx.ui.modals.open({
      title: 'Eine Wahl treffen',
      closable: false,
      actions: [{ label: 'Auswählen' }],
    });
  });
  const choice = page.getByRole('button', { name: 'Auswählen' });
  await expect(choice).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(choice).toBeFocused();
  await expect(activeToast).toBeHidden();
  await page.keyboard.press('Enter');
  await expect(choice).toBeHidden();
  await expect(activeToast).toBeVisible();

  await page.keyboard.down('Escape');
  await expect(activeToast).toHaveCount(0);
  await page.evaluate(() => {
    for (let i = 0; i < 24; i++) window.kq!.step(1);
  });
  await expect(activeToast).toHaveText('Aufgabe erfüllt');
  await page.keyboard.down('Escape');
  await page.keyboard.up('Escape');
  await expect(activeToast).toHaveText('Aufgabe erfüllt');

  await page.keyboard.press('Enter');
  await expect(activeToast).toHaveCount(0);
  const resume = page.getByTestId('resume');
  await expect(resume).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(resume).toBeVisible();
});

test('a hidden tab gives the current toast its remaining reading time on return', async ({ page }) => {
  await page.goto('./?notitle&nosave&fresh&manual&idle&x=1452&z=-640');
  await waitForHooks(page, ['travel', 'notes']);
  const toast = await page.evaluate(async () => {
    const { ui } = window.kq!.ctx;
    const active = () => document.querySelector('.kq-toast:not(.kq-notice-out)')?.textContent ?? null;
    // The toast counts game time (fixed updates, src/ui/cards.ts): a hidden tab runs none.
    const ticks = (n: number) => { for (let i = 0; i < n; i++) ui.cards.tick(1 / 60); };
    ui.toast('Karte ergänzt', 250);
    ticks(1);
    ticks(6);
    const before = active();
    try {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange'));
      await new Promise((done) => setTimeout(done, 500));
    } finally {
      Reflect.deleteProperty(document, 'hidden');
      document.dispatchEvent(new Event('visibilitychange'));
    }
    ticks(6);
    const after = active();
    ticks(6);
    return { before, after, expired: active() };
  });
  expect(toast).toEqual({ before: 'Karte ergänzt', after: 'Karte ergänzt', expired: null });
});
