import { clockParams } from './helpers/campaign';
import { expect } from '@playwright/test';
import { logicTest as test } from './helpers/logic-page';
import { ciScale } from './helpers/ci';
import { SAVE_KEY } from '../src/core/save';
import { createInitialState } from '../src/core/state';
import { createQuestSlice } from '../src/systems/quests/logic';
import { createStorySlice } from '../src/systems/story/engine';
import { trackErrors } from './helpers/common';
import { install, killGroup } from './helpers/k3';
import { beat, boot, events, examineHere, playK4, run, settleShift, shot, story, walk } from './helpers/k4';
import { waitForHooks } from './helpers/pause';

/**
 * Chapter 4 „Der Steinbruch" + the endings as a quest chain, played headless through window.kq
 * (`?manual`). The playthrough lives in e2e/helpers/k4.ts (shared with e2e/campaign.spec.ts).
 * Screenshots: test-results/screens/cnb-k4-*.png
 */
// software WebGL on a busy machine: the full chapter takes 13–20 min headless
test.describe.configure({ timeout: ciScale(1_800_000) });

test('Continue recovers a kennel save with a remembered echo and no well credit', async ({ page }) => {
  const errors = trackErrors(page);
  const state = createInitialState();
  Object.assign(state.player, { x: 1216, z: -1571 });
  state.meta.savedAt = new Date().toISOString();
  state.inventory.clues.push('clue.k4.laub_1840');
  state.systems.story = { ...createStorySlice(), active: true, chapter: 'k4', beat: 'k4_10' };
  state.systems.quests = createQuestSlice();
  state.systems.quests.quests['q.k4.standpunkt'] = { state: 'active', counts: { echo: 1, treiben: 1 }, t: 0 };
  await page.addInitScript(({ key, save }) => localStorage.setItem(key, save), { key: SAVE_KEY('auto'), save: JSON.stringify(state) });

  await page.goto('./?manual&q=low');
  await waitForHooks(page, ['story', 'quests']);
  await page.getByTestId('title-continue').click();
  await expect(page.getByTestId('title')).toBeHidden();
  await run(page, 2);

  expect(await page.evaluate(() => window.kq!.quests!.state().quests['q.k4.standpunkt'])).toMatchObject({
    state: 'done', counts: { brunnen: 1, echo: 1, treiben: 1 },
  });
  expect(await beat(page)).toMatch(/^k4_1[12]$/);
  expect(errors).toEqual([]);
});

test('chapter 4: Der Steinbruch, from the station to the kennel, and the endings', async ({ page }) => {
  const errors = trackErrors(page);
  await boot(page, `./?notitle&nosave&fresh&${clockParams}`);
  await page.evaluate(() => {
    const k = window.kq!;
    // a player arriving at chapter 4 has the survey skills of the earlier chapters
    k.skills!.all(true);
    k.story!.start('Alex');
    k.story!.goto('k4');
  });
  await run(page, 1);
  await playK4(page, { shots: true });
  expect(errors).toEqual([]);
});

test('chapter 4: the threats are fair (Steinfraß catch, soft homecoming, the empty lantern)', async ({ page }) => {
  const errors = trackErrors(page);
  await boot(page);
  await page.evaluate(() => {
    const k = window.kq!;
    k.skills!.all(true);
    k.story!.start('Alex');
    k.story!.goto('k4', 'k4_5');
  });
  await run(page, 1);

  // ---- the Steinfraß fills → back at the station, resume at the Ehrenhof (anchor B) -------------
  await page.evaluate(() => window.kq!.teleport(1216, -1105));
  await run(page, 1);
  await page.evaluate(() => window.kq!.press('KeyQ', 2));
  await run(page, 0.5);
  await settleShift(page);
  await run(page, 2);
  let s = await story(page);
  expect(s.era).toBe('1796');
  expect(s.beat).toBe('k4_6');
  // the notice, then Der Steinbrecher; when it falls, the Steinfraß starts
  await examineHere(page, 'clue.k4.anschlag', 1195, -1110.5);
  await install(page);
  await page.evaluate(() => (window.kq as unknown as { combat: { god(on: boolean): void } }).combat.god(true));
  await killGroup(page, 'q.k4.steinplatz.brecher', 1);
  await run(page, 3);
  for (let i = 0; i < 30 && !(await page.evaluate(() => window.kq!.fx!.state().oblivion.active)); i++) await run(page, 1);
  expect((await page.evaluate(() => window.kq!.fx!.state())).oblivion.active).toBe(true);
  // the player stood still for too long
  await page.evaluate(() => window.kq!.fx!.oblivionT(0.995));
  await run(page, 3);
  expect(await events(page, 'player:caught')).toEqual([expect.objectContaining({ by: 'oblivion' })]);
  await run(page, 3);
  await settleShift(page);
  await run(page, 1);
  s = await story(page);
  expect(s.era).toBe('today');
  expect(s.beat).toBe('k4_7'); // The unfinished trenches survive the catch.
  // you wake beside the Ehrenhof anchor, not at the station half a kilometre away (playtest
  // 2026-11-16): Q takes you straight back
  const p = await page.evaluate(() => window.kq!.ctx.player.position);
  const a = await page.evaluate(() => ({ x: window.kq!.state().flags['shift.x'] as number, z: window.kq!.state().flags['shift.z'] as number }));
  expect(Math.hypot(p.x - a.x, p.z - a.z)).toBeLessThan(10);
  // the boss stays beaten: the quest kept its count
  expect(await page.evaluate(() => window.kq!.state().flags['quest.q.k4.steinplatz.brecher'])).toBe(1);
  expect(await page.evaluate(() => window.kq!.state().flags['shift.x'])).toBe(1216);
  await shot(page, '20-vergessen-station');

  // ---- the drive: pushing past the hounds brings you home, nothing lost -----------------------------
  await page.evaluate(() => {
    const k = window.kq!;
    k.ctx.state.update((st) => {
      st.flags['chronik.noLoss'] = true;
    });
    k.story!.goto('k4', 'k4_9');
    k.teleport(1380, -1474, 270);
  });
  await run(page, 3);
  expect((await page.evaluate(() => window.kq!.hunt!.mode()))?.mode).toBe('drive');
  const before = await page.evaluate(() => window.kq!.state().inventory.clues.length);
  await walk(page, 1470, -1440, 4); // away from the kennel, past the pack
  await run(page, 6);
  const caught = (await events(page, 'player:caught')) as { soft?: boolean }[];
  expect(caught.at(-1)?.soft).toBe(true);
  await expect(page.getByTestId('story-curtain')).toContainText('Wieder am Brunnen');
  await run(page, 4);
  const wake = await page.evaluate(() => window.kq!.ctx.player.position);
  expect(Math.hypot(wake.x - 1216, wake.z + 1571)).toBeLessThanOrEqual(Math.hypot(1386 - 1216, -1477 + 1571));
  expect(await page.evaluate(() => window.kq!.state().inventory.clues.length)).toBe(before);
  expect(await beat(page)).toBe('k4_9');

  // ---- the finale with an empty lantern: Laub lends his light ---------------------------------------
  await page.evaluate(() => {
    const k = window.kq!;
    k.lantern!.toggle(false);
    k.lantern!.setOil(0);
    k.story!.goto('k4', 'k4_12');
    k.teleport(1214, -1569, 30);
  });
  await run(page, 16);
  await page.evaluate(() => window.kq!.press('KeyX', 2));
  expect(await page.evaluate(() => window.kq!.lantern!.toggle(true))).toBe(false);
  await run(page, 32);
  expect((await story(page)).said).toContain('laub.k4.x.licht');
  expect(await page.evaluate(() => window.kq!.lantern!.state().lit)).toBe(true);
  await run(page, 30);
  expect((await events(page, 'hunt:finale')).map((x) => (x as { outcome: string }).outcome)).toEqual(expect.arrayContaining(['calmed', 'faded']));
  expect(await beat(page)).toBe('k4_13');
  expect(errors).toEqual([]);
});

for (const touch of [false, true]) {
  test.describe(touch ? 'touch notices' : 'keyboard notices', () => {
    test.use({ hasTouch: touch });
    for (const size of [{ width: 640, height: 360 }, { width: 844, height: 390 }]) {
      test(`shows the drive refusal beside the radio and the supplies after the reveal at ${size.width}×${size.height}`, async ({ page }) => {
        await page.setViewportSize(size);
        await boot(page);
        await page.evaluate(() => {
          const k = window.kq!;
          k.story!.goto('k4', 'k4_9');
          k.teleport(1387, -1479, 270);
        });
        await run(page, 8);
        expect(await page.evaluate(() => window.kq!.hunt!.mode()?.mode)).toBe('drive');
        // Stage the real supply event and boss title alongside the drive to exercise contention.
        await page.evaluate(() => {
          const k = window.kq!;
          k.ctx.events.emit('dialogue:say', { speaker: 'laub', text: 'Die Meute treibt uns zum Zwinger.', priority: 'now', ms: 25000 });
          k.story!.finishTyping();
          k.combat!.god(true);
          k.combat!.spawn('steinbrecher', { dist: 8, group: 'q.k4.steinplatz.brecher' });
          k.step(30);
        });
        const radio = page.locator('.kqs-dlg.kqs-show');
        const title = page.getByTestId('combat-title');
        const notice = page.locator('.kq-action-notice');
        const compass = page.locator('.kq-compass');
        await expect(radio).toBeVisible();
        await expect(title).toHaveClass(/\bshow\b/);
        expect(await page.evaluate(() => window.kq!.state().systems.progression?.inventory['item.balsam'])).toBe(4);
        await expect(notice).toBeHidden();

        if (touch) await page.getByTestId('touch-shift').tap();
        else await page.keyboard.press('q');
        await run(page, 0.1);
        await expect(notice).toHaveText('Die Meute ist zu nah. Erst entkommen, dann reisen.');
        await expect(radio).toBeVisible();
        await expect(title).toBeVisible();
        const clearOfHud = async () => {
          const [n, r, c] = await Promise.all([notice.boundingBox(), radio.boundingBox(), compass.boundingBox()]);
          expect(n).not.toBeNull();
          expect(r).not.toBeNull();
          expect(n!.x).toBeGreaterThanOrEqual(0);
          expect(n!.y).toBeGreaterThanOrEqual(0);
          expect(n!.x + n!.width).toBeLessThanOrEqual(size.width);
          expect(n!.y + n!.height).toBeLessThanOrEqual(size.height);
          expect(n!.y + n!.height <= r!.y || r!.x + r!.width <= n!.x ||
            n!.x + n!.width <= r!.x || r!.y + r!.height <= n!.y).toBe(true);
          expect(c).not.toBeNull();
          expect(n!.y).toBeGreaterThanOrEqual(c!.y + c!.height);
        };
        await clearOfHud();
        // In manual mode the combat title uses at most 1/60 s per presentation frame.
        await page.evaluate(() => {
          const k = window.kq!;
          for (let i = 0; i < 160; i++) k.step(1, { draw: false });
        });
        await expect(title).toHaveCount(0, { timeout: ciScale(8000) });
        await run(page, 0.1);
        await expect(notice).toHaveText('Wegvorrat eingepackt (+4 Kräuterbalsam).');
        await expect(radio).toBeVisible();
        await clearOfHud();
      });
    }
  });
}

test('the cart echo keeps its prompt while queued clue pages wait and an open page shows Esc', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => {
    const k = window.kq!;
    k.story!.goto('k4', 'k4_2');
    k.setEra('1796');
    k.teleport(497, -900);
    k.lantern!.toggle(true);
    k.ctx.ui.cards.hold('test-delivery', true);
    for (const id of ['clue.k4.marlene', 'clue.k3.marlene']) k.ctx.events.emit('clue:grant', { id, card: true });
  });
  await run(page, 8);
  const prompt = page.locator('.kq-prompt.show');
  await expect(prompt).toContainText('Laterne löschen');
  await page.evaluate(() => window.kq!.ctx.ui.cards.hold('test-delivery', false));
  await page.keyboard.press('l');
  await run(page, 0.3);
  await expect(prompt).toContainText('Lauschen');
  await expect(page.getByTestId('chronik-card')).toHaveCount(0);
  await page.keyboard.down('e');
  await run(page, 1);
  await page.keyboard.up('e');
  expect(await page.evaluate(() => window.kq!.chronik!.echo().id)).toBe('clue.k4.karren');

  await page.evaluate(() => {
    const k = window.kq!;
    k.teleport(460, -850);
    k.step(120);
  });
  await expect(page.getByTestId('chronik-card')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Notiert' })).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.ck-card-modal .kq-modal-key')).toHaveText('Esc');
  await expect(prompt).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('chronik-card')).toHaveCount(0);
});
