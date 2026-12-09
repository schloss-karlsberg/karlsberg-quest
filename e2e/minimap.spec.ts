import { applyCampaignHud } from './helpers/campaign-hud';
import { expectHudLayout } from './helpers/hud-layout';
import { type Page, expect, test } from '@playwright/test';
import { PLAYER_RADIUS } from '../src/world/crowd';
import { stepToCard } from './helpers/cards';
import { drawOnce, logicPage } from './helpers/logic-page';
import { openPause, waitForHooks } from './helpers/pause';

const PLAY = './?notitle&nosave&fresh&manual';
const NOTICE = 'Codex ergänzt: Die Aufzeichnungen der Vermessungskommission';
const PROMPT = 'Die Aufzeichnungen am Pult untersuchen';
const DIALOGUE = 'Wir treffen uns an der Quelle. Bleib auf dem Weg und geh den Hang hinunter.';

async function sampleMinimap(page: Page, frames: number, shiftToPast = false) {
  return page.getByTestId('minimap').evaluate((node, { frames, shiftToPast }) => {
    const g = (node as HTMLCanvasElement).getContext('2d')!;
    const methods = [
      'fillRect', 'strokeRect', 'drawImage', 'beginPath', 'closePath', 'moveTo', 'lineTo',
      'arc', 'fill', 'stroke', 'save', 'restore', 'translate', 'rotate', 'strokeText', 'fillText',
    ] as const;
    const calls = Object.fromEntries(methods.map((method) => [method, 0])) as Record<typeof methods[number], number>;
    let ms = 0;
    let start = -1;
    for (const method of methods) {
      const original = g[method];
      Object.defineProperty(g, method, {
        configurable: true,
        value(...args: unknown[]) {
          if (method === 'fillRect' && start < 0) start = performance.now();
          calls[method]++;
          Reflect.apply(original, g, args);
          if (method === 'fillText' && args[1] === 8) {
            ms += performance.now() - start;
            start = -1;
          }
        },
      });
    }
    const kq = window.kq!;
    let shiftMs = 0;
    let frameMs: number;
    try {
      if (shiftToPast) {
        const shiftStart = performance.now();
        kq.setEra('1789');
        shiftMs = performance.now() - shiftStart;
      }
      const frameStart = performance.now();
      for (let i = 0; i < frames; i++) kq.ctx.loop.renderOnce(0.1);
      frameMs = performance.now() - frameStart;
    } finally {
      for (const method of methods) Reflect.deleteProperty(g, method);
    }
    return { calls, ms, shiftMs, frameMs };
  }, { frames, shiftToPast });
}

test('minimap hides in other views and remembers the German setting', async ({ page }) => {
  await page.goto('./?notitle&fresh&manual');
  await waitForHooks(page, ['travel', 'photo']);
  const minimap = page.getByTestId('minimap');
  await expect(minimap).toBeVisible();
  await expect(minimap).toHaveAccessibleName('Minikarte');

  await page.evaluate(() => window.kq!.travel!.map(true));
  await expect(page.getByTestId('travel-map')).toBeVisible();
  await expect(minimap).toBeHidden();
  await page.evaluate(() => window.kq!.travel!.map(false));
  await expect(minimap).toBeVisible();

  expect(await page.evaluate(() => window.kq!.photo!.open())).toBe(true);
  await expect(minimap).toBeHidden();
  await page.evaluate(() => window.kq!.photo!.close());
  await expect(minimap).toBeVisible();

  await openPause(page);
  await expect(minimap).toBeHidden();
  await page.getByTestId('pause-settings').click();
  const toggle = page.getByRole('checkbox', { name: 'Minikarte' });
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  await page.evaluate(() => window.kq!.ctx.ui.modals.closeAll());
  await expect(minimap).toBeHidden();
  await page.goto(PLAY);
  await waitForHooks(page, ['travel']);
  await expect(minimap).toHaveCount(1);
  await expect(minimap).toBeHidden();
});

test('minimap measures local Canvas 2D draws, routes the Registratur lead and yields to staged HUD', async ({ page }) => {
  await page.goto(PLAY);
  await waitForHooks(page, ['story', 'quests']);
  await page.evaluate(() => window.kq!.teleport(524, -770));
  await expect.poll(async () => (await sampleMinimap(page, 1)).calls.drawImage).toBe(1);
  const frames = 10;
  const { calls, ms } = await sampleMinimap(page, frames);
  const total = Object.values(calls).reduce((sum, count) => sum + count, 0);
  console.log(`[minimap] tour car park, ${frames} redraws, ${total / frames} Canvas 2D calls/redraw, ${(ms / frames).toFixed(3)} ms/redraw`);
  expect(calls.drawImage).toBe(frames);
  expect(calls.closePath).toBe(2 * frames); // one visible footprint and the player arrow
  expect(calls.lineTo).toBe(42 * frames); // 36 path edges, three footprint edges and three arrow edges
  expect(calls.fillText).toBe(frames);

  const approach = await page.evaluate((radius) => {
    const k = window.kq!;
    k.story!.goto('k1', 'k1_2');
    k.setEra('1789');
    k.teleport(1212, -1166);
    k.step(12);
    k.ctx.loop.renderOnce(0.1);
    const { x, y, z } = k.ctx.player.position;
    const hud = k.ctx.ui.hud;
    const goal = hud.objectiveTarget;
    const lead = k.quests!.lead();
    const world = k.ctx.world;
    const goalX = goal?.x;
    const goalZ = goal?.z;
    let clear = false;
    if (goalX !== undefined && goalZ !== undefined) {
      clear = true;
      const steps = Math.ceil(Math.hypot(goalX - x, goalZ - z) / 0.22);
      for (let index = 1; index <= steps; index++) {
        const px = x + (goalX - x) * index / steps;
        const pz = z + (goalZ - z) * index / steps;
        const feet = world.heightAt(px, pz, world.heightfield.heightAt(px, pz) + 0.6);
        if (world.collider.resolve(px, pz, radius, feet).hit) clear = false;
      }
    }
    return {
      story: k.story!.state().objective,
      quest: lead?.quest,
      lead: lead && { x: lead.x, z: lead.z },
      clear,
      interior: !!k.ctx.state.state.flags['interior.room'],
      door: k.ctx.world.routeTo?.(1202, -1153, x, z, y),
      goal: goal && { x: goal.x, z: goal.z },
    };
  }, PLAYER_RADIUS);
  expect(approach.story).toMatchObject({ id: 'k1.registratur', x: 1202, z: -1153 });
  expect(approach.quest).toBeNull();
  expect(approach.interior).toBe(false);
  expect(approach.door).toMatchObject({ door: true });
  // The goal can be a corner before the door. The minimap must show the same reachable leg
  // as the quest guidance, including when the player comes from the kitchen side.
  expect(approach.goal).toEqual(approach.lead);
  expect(approach.clear).toBe(true);
  expect(approach.goal).not.toEqual({ x: 1202, z: -1153 });
  const past = await sampleMinimap(page, 1);
  expect(past.calls.drawImage).toBe(2); // survey sheet and terrain paths
  expect(past.calls.strokeRect).toBe(1); // goal diamond
  expect(past.calls.fillText).toBe(2); // nearby place and north

  const minimap = page.getByTestId('minimap');
  await page.evaluate(() => window.kq!.ctx.ui.hud.busy('stage-door-crack', true));
  expect((await sampleMinimap(page, 1)).calls.fillText).toBe(0);
  await expect(page.locator('.kq-hud')).toHaveAttribute('data-kq-mode', 'staged');
  await expect(minimap).toBeHidden();
  await page.evaluate(() => {
    const hud = window.kq!.ctx.ui.hud;
    hud.busy('stage-door-crack', false, 0);
    hud.tickCalm(0);
  });
  expect((await sampleMinimap(page, 1)).calls.fillText).toBe(past.calls.fillText);
  await expect(minimap).toBeVisible();
});

/** Isolate the map beside radio, notices and controls. The phone sweep also covers
 * the map yielding to ambient captions. */
async function clearAmbientCaptions(page: Page): Promise<void> {
  await page.evaluate(() => {
    const k = window.kq!;
    k.ctx.settings.update((s) => { s.subtitles = false; }, 'subtitles');
    for (let i = 0; i < 20 && k.ctx.ui.hud.subtitleLines; i++) k.step(60);
  });
}

test.describe('tall landscape touch layout', () => {
  test.use({ viewport: { width: 1024, height: 550 }, isMobile: true, hasTouch: true });

  test('fits a wrapped toast below the minimap and clear of the unlocked skills', async ({ page }) => {
    await logicPage(page);
    await page.goto(PLAY);
    await applyCampaignHud(page, 'k3/k3_4');
    const notice = `${NOTICE}. Die Unterlagen sind jetzt in der Chronik unter Vermessung verzeichnet.`;
    await page.evaluate((notice) => {
      const k = window.kq!;
      // Place the notice in the live dock independently of the queued level-up cards.
      k.ctx.ui.hud.showToast(notice);
    }, notice);

    const minimap = page.getByTestId('minimap');
    const toast = page.locator('.kq-toast', { hasText: notice });
    await expect(minimap).toBeVisible();
    await expect(toast).toBeVisible();
    await drawOnce(page);
    await expectHudLayout(page, 'minimap with wrapped notice');
    const mapBox = (await minimap.boundingBox())!;
    const toastBox = (await toast.boundingBox())!;
    expect(toastBox.height).toBeGreaterThan(40);
    expect(toastBox.y - (mapBox.y + mapBox.height)).toBeGreaterThanOrEqual(8);
    expect(toastBox.y - (mapBox.y + mapBox.height)).toBeLessThan(24);
    for (const n of [1, 2, 3]) {
      const skill = page.getByTestId(`touch-skill${n}`);
      await expect(skill).toBeVisible();
      const skillBox = (await skill.boundingBox())!;
      expect(toastBox.x + toastBox.width).toBeLessThanOrEqual(skillBox.x - 4);
    }
  });
});

test.describe('small landscape phone', () => {
  test.use({ viewport: { width: 667, height: 375 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });

  test('minimap fits beside the controls and dialogue inside the safe area', async ({ page }, info) => {
    await logicPage(page);
    await page.goto(PLAY);
    await applyCampaignHud(page, 'k3/k3_4');
    await waitForHooks(page, ['story']);
    await page.addStyleTag({ content: ':root { --kq-safe-t: 0px; --kq-safe-r: 47px; --kq-safe-b: 21px; --kq-safe-l: 47px; }' });
    await clearAmbientCaptions(page);
    await expect(page.getByTestId('touch')).toBeVisible();
    const minimap = page.getByTestId('minimap');
    await expect(minimap).toBeVisible();

    await page.evaluate(({ notice, prompt }) => {
      const k = window.kq!;
      k.ctx.ui.hud.prompt('E', prompt, 'minimap-test');
      k.ctx.ui.toast(notice, 30_000);
    }, { notice: NOTICE, prompt: PROMPT });
    // the card slot runs on game time: step until the toast has the slot
    await stepToCard(page, '.kq-toast:not([hidden])', 'present');
    const toast = page.locator('.kq-toast', { hasText: NOTICE });
    const action = page.getByTestId('touch-interact');
    await expect(toast).toBeVisible();
    await expect(action).toBeVisible();
    await expect(action).toHaveClass(/\blit\b/);
    await expect(action).toContainText(PROMPT);
    await drawOnce(page);
    await expectHudLayout(page, 'minimap with notice and touch controls at 667×375');
    await info.attach('minimap with notice 667x375', { body: await page.screenshot(), contentType: 'image/png' });
    const toastBox = (await toast.boundingBox())!;
    const actionBox = (await action.boundingBox())!;
    expect(actionBox.width).toBeGreaterThan(160);
    expect(toastBox.x).toBeGreaterThanOrEqual(47);
    expect(Math.max(actionBox.x - (toastBox.x + toastBox.width),
      toastBox.y - (actionBox.y + actionBox.height))).toBeGreaterThanOrEqual(2);

    await page.evaluate(() => {
      const ui = window.kq!.ctx.ui;
      ui.hud.prompt(null, undefined, 'minimap-test');
      ui.cards.clearToasts();
    });
    const survey = page.getByTestId('touch-survey');
    await survey.tap();
    await drawOnce(page);
    await expect(survey).toHaveAttribute('aria-expanded', 'true');
    await expect(minimap).toBeHidden();
    expect((await sampleMinimap(page, 1)).calls.fillText).toBe(0);
    await survey.tap();
    await drawOnce(page);
    await expect(minimap).toBeVisible();
    expect((await sampleMinimap(page, 1)).calls.fillText).toBe(1);

    await page.evaluate((line) => {
      const k = window.kq!;
      k.story!.say('laub', line);
      k.step();
    }, DIALOGUE);
    const dialogue = page.getByTestId('dialogue');
    await expect(dialogue).toHaveClass(/kqs-show/);
    await drawOnce(page);
    await expectHudLayout(page, 'minimap and radio at 667×375');
    const box = (await minimap.boundingBox())!;
    expect(box.width).toBeLessThanOrEqual(80);
    expect(box.x).toBeGreaterThanOrEqual(47);
    expect(box.x + box.width).toBeLessThanOrEqual(667 - 47);
    for (const target of [dialogue, ...await page.locator('.kq-t-btn:visible').all()]) {
      const other = await target.boundingBox();
      if (!other) continue;
      const overlaps = box.x < other.x + other.width && box.x + box.width > other.x &&
        box.y < other.y + other.height && box.y + box.height > other.y;
      expect(overlaps, `minimap overlaps ${await target.getAttribute('data-testid')}`).toBe(false);
    }
  });

  test('draws the prepared terrain layer on the first historical frame', async ({ page }) => {
    await page.goto(`${PLAY}&era=today&q=low`);
    await waitForHooks(page, ['story']);
    await expect(page.getByTestId('minimap')).toBeVisible();
    await page.evaluate(() => window.kq!.teleport(524, -770));
    await expect.poll(async () => (await sampleMinimap(page, 1)).calls.drawImage).toBe(1);

    const { calls, ms, shiftMs, frameMs } = await sampleMinimap(page, 1, true);
    expect(calls.drawImage).toBe(2); // survey sheet and prepared paths on the first historical frame
    expect(calls.fillText).toBe(1);
    console.log(`[minimap] 667 × 375 touch, cold era change ${shiftMs.toFixed(3)} ms, first frame ${frameMs.toFixed(3)} ms including ${ms.toFixed(3)} ms of minimap Canvas 2D submission`);
  });
});

test.describe('shortest landscape phone', () => {
  test.use({ viewport: { width: 568, height: 320 }, isMobile: true, hasTouch: true });

  test('a lit action hides the map and returns its space to dialogue and notices', async ({ page }, info) => {
    await logicPage(page);
    await page.goto(PLAY);
    await applyCampaignHud(page, 'k3/k3_4');
    await waitForHooks(page, ['story']);
    await clearAmbientCaptions(page);
    await page.evaluate(({ line, notice }) => {
      const k = window.kq!;
      k.story!.say('laub', line);
      k.ctx.ui.hud.prompt('Q', 'Epoche wechseln', 'minimap-test');
      k.ctx.ui.hud.showToast(notice);
    }, { line: DIALOGUE, notice: NOTICE });

    const minimap = page.getByTestId('minimap');
    const dialogue = page.getByTestId('dialogue');
    const toast = page.locator('.kq-toast', { hasText: NOTICE });
    const action = page.getByTestId('touch-interact');
    await expect(minimap).toBeVisible();
    await expect(dialogue).toHaveClass(/kqs-show/);
    await expect(toast).toBeVisible();
    await drawOnce(page);
    await expectHudLayout(page, 'minimap before Aktion');
    const withMap = { dialogue: (await dialogue.boundingBox())!, toast: (await toast.boundingBox())! };

    await page.evaluate((prompt) => window.kq!.ctx.ui.hud.prompt('E', prompt, 'minimap-test'), PROMPT);
    await expect(action).toHaveClass(/\blit\b/);
    await expect(minimap).toBeHidden();
    expect((await sampleMinimap(page, 1)).calls.fillText).toBe(0);
    await drawOnce(page);
    await expectHudLayout(page, 'Aktion with minimap hidden at 568×320');
    await info.attach('Aktion 568x320', { body: await page.screenshot(), contentType: 'image/png' });
    const wider = (await dialogue.boundingBox())!;
    const raised = (await toast.boundingBox())!;
    const pill = (await action.boundingBox())!;
    expect(wider.x).toBeCloseTo(withMap.dialogue.x);
    expect(wider.width - withMap.dialogue.width).toBeCloseTo(84);
    expect(raised.y).toBeLessThan(withMap.toast.y - 24);
    expect(pill.height).toBeGreaterThanOrEqual(44);
    expect(Math.max(pill.x - (raised.x + raised.width),
      raised.y - (pill.y + pill.height))).toBeGreaterThanOrEqual(2);

    await page.evaluate(() => window.kq!.ctx.ui.hud.prompt('Q', 'Epoche wechseln', 'minimap-test'));
    await expect(minimap).toBeVisible();
    expect((await dialogue.boundingBox())!.width).toBeCloseTo(withMap.dialogue.width);
    expect((await toast.boundingBox())!.y).toBeCloseTo(withMap.toast.y);
  });
});
