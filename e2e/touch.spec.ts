import { readFileSync } from 'node:fs';
import { type CDPSession, type Page, devices, expect, test } from '@playwright/test';
import { layoutIssues, longestShippedHudText } from '../tests/fixtures/phone-layout';
import { topicLabel } from '../src/systems/npc/roster';
import { ciScale } from './helpers/ci';
import { SCREENS, trackErrors } from './helpers/common';
import { run } from './helpers/k4';
import { waitForHooks } from './helpers/pause';
import { QUELLE_STAND } from './helpers/prolog';

/**
 * Touch controls (src/ui/touch.ts, phase 1 of docs/PERF-MOBILE-RESEARCH.md §B) on emulated
 * phones and a tablet in landscape: walk with the stick, look by dragging, hit, and navigate
 * Pause, all with real touch events (CDP `Input.dispatchTouchEvent`, so the browser
 * makes the pointer events itself). Plus the title and the settings by tap.
 */

/** A meadow south of the Apfelallee, far from the field station and from NPCs (as e2e/pilot.spec.ts). */
const FIELD = { x: 1452, z: -640, yaw: 330 };

const strip = <T extends { defaultBrowserType?: unknown }>(d: T) => {
  const { defaultBrowserType: _ignored, ...rest } = d;
  return rest;
};
const DEVICES = {
  'iphone-13': strip(devices['iPhone 13 landscape']),
  'pixel-7': strip(devices['Pixel 7 landscape']),
  'ipad-pro-11': strip(devices['iPad Pro 11 landscape']),
} as const;

/** Real touch: start, moves, end, for one finger id (CDP keeps the other fingers as given). */
class Finger {
  constructor(
    private readonly cdp: CDPSession,
    readonly id: number,
  ) {}
  private static down = new Map<number, { x: number; y: number }>();
  /**
   * The fingers' own clock (ms since the epoch), sent as each event's timestamp. A touch screen stamps
   * a contact when it happens. Without a timestamp, CDP stamps an event when it dispatches it, after
   * the renderer acknowledged the previous one. On a hosted runner a software-rendered frame holds
   * that acknowledgement for up to a second, so a 60 ms tap lasted over two seconds and missed the
   * 450 ms tap window (src/ui/pointerTap.ts). Each event advances the clock by one 60 Hz frame and a
   * tap by its hold; a contact that starts with no finger down catches up with the wall clock.
   */
  private static clock = 0;
  private static stamp(ms: number): number {
    Finger.clock = Math.max(Finger.clock + ms, Finger.down.size === 0 ? Date.now() : 0);
    return Finger.clock / 1000;
  }
  private points(): { x: number; y: number; id: number }[] {
    return [...Finger.down.entries()].map(([id, p]) => ({ ...p, id }));
  }
  async start(x: number, y: number): Promise<void> {
    const timestamp = Finger.stamp(16);
    Finger.down.set(this.id, { x, y });
    await this.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: this.points(), timestamp });
  }
  async move(x: number, y: number, steps = 6): Promise<void> {
    const from = Finger.down.get(this.id)!;
    for (let i = 1; i <= steps; i++) {
      Finger.down.set(this.id, { x: from.x + ((x - from.x) * i) / steps, y: from.y + ((y - from.y) * i) / steps });
      await this.cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: this.points(), timestamp: Finger.stamp(16) });
    }
  }
  async end(holdMs = 16): Promise<void> {
    const timestamp = Finger.stamp(holdMs);
    Finger.down.delete(this.id);
    await this.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: this.points(), timestamp });
  }
  async tap(x: number, y: number, holdMs = 60): Promise<void> {
    await this.start(x, y);
    await new Promise((r) => setTimeout(r, holdMs));
    await this.end(holdMs);
  }
}

async function center(page: Page, testid: string): Promise<{ x: number; y: number }> {
  const box = (await page.getByTestId(testid).boundingBox())!;
  expect(box, testid).not.toBeNull();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function bootField(page: Page): Promise<void> {
  await page.goto('./?notitle&nosave&fresh');
  await page.waitForFunction(() => window.kq?.combat !== undefined && window.kq?.ctx.loop !== undefined, null, { timeout: 90_000 });
  await page.evaluate(async (at) => {
    const k = window.kq!;
    k.progression!.grant('item.stab.esche', 1, true);
    k.progression!.equip('item.stab.esche');
    k.setEra('1789');
    k.teleport(at.x, at.z, at.yaw, -7);
    k.combat!.kill();
    k.ctx.ui.modals.closeAll();
    await k.screenshotReady();
  }, FIELD);
  await expect(page.getByTestId('touch')).toBeVisible();
}

for (const [name, device] of Object.entries(DEVICES)) {
  test.describe(`touch on ${name}`, () => {
    test.use({ ...device });

    test('walk, look, hit and navigate Pause', async ({ page }) => {
      test.setTimeout(ciScale(240_000));
      const errors = trackErrors(page);
      await bootField(page);
      const cdp = await page.context().newCDPSession(page);
      const vp = page.viewportSize()!;

      // touch mode is on by itself (coarse pointer), no pointer-lock chip, touch icons in prompts
      expect(await page.evaluate(() => document.documentElement.hasAttribute('data-kq-touch'))).toBe(true);
      await expect(page.getByTestId('click-to-look')).toBeHidden();
      expect(await page.evaluate(() => window.kq!.ctx.input.touchMode)).toBe(true);
      await page.screenshot({ path: `${SCREENS}/touch-${name}-hud.png` });

      // walk: push the stick forward for a moment
      const p0 = await page.evaluate(() => ({ x: window.kq!.ctx.player.position.x, z: window.kq!.ctx.player.position.z }));
      const stick = new Finger(cdp, 1);
      const sx = vp.width * 0.18;
      const sy = vp.height * 0.7;
      await stick.start(sx, sy);
      await stick.move(sx, sy - 45);
      expect(await page.evaluate(() => window.kq!.ctx.input.isDown('forward'))).toBe(true);
      await expect(page.locator('.kq-t-stick')).toBeVisible();
      await page.screenshot({ path: `${SCREENS}/touch-${name}-stick.png` });
      await page.waitForTimeout(1500);
      await stick.end();
      expect(await page.evaluate(() => window.kq!.ctx.input.isDown('forward'))).toBe(false);
      const p1 = await page.evaluate(() => ({ x: window.kq!.ctx.player.position.x, z: window.kq!.ctx.player.position.z }));
      expect(Math.hypot(p1.x - p0.x, p1.z - p0.z), 'walked with the stick').toBeGreaterThan(0.5);

      // look: drag on the right half turns the view
      const yaw0 = await page.evaluate(() => window.kq!.ctx.player.yaw);
      const look = new Finger(cdp, 2);
      await look.start(vp.width * 0.55, vp.height * 0.4);
      await look.move(vp.width * 0.55 + 120, vp.height * 0.4, 8);
      await look.end();
      await page.waitForTimeout(300);
      const yaw1 = await page.evaluate(() => window.kq!.ctx.player.yaw);
      expect(Math.abs(yaw1 - yaw0), 'drag turned the view').toBeGreaterThan(0.1);

      // walk and look at once (two fingers)
      await stick.start(sx, sy);
      await stick.move(sx + 40, sy - 30);
      await look.start(vp.width * 0.55, vp.height * 0.35);
      await look.move(vp.width * 0.55 - 60, vp.height * 0.35, 4);
      expect(await page.evaluate(() => window.kq!.ctx.input.isDown('forward') && window.kq!.ctx.input.isDown('right'))).toBe(true);
      await look.end();
      await stick.end();

      // hit: a tap on the Hieb button swings the staff
      await page.evaluate(() => {
        const w = window as unknown as { __swings: number };
        w.__swings = 0;
        window.kq!.ctx.events.on('combat:swing' as never, () => w.__swings++);
      });
      const atk = await center(page, 'touch-attack');
      const strike = new Finger(cdp, 3);
      await stick.start(sx, sy);
      await stick.move(sx, sy - 45);
      const beforeStrike = await page.evaluate(() => window.kq!.ctx.player.yaw);
      await strike.start(atk.x, atk.y);
      await strike.move(atk.x + 7, atk.y - 5, 1);
      expect(await page.evaluate(() => window.kq!.ctx.input.isDown('attack') && window.kq!.ctx.input.isDown('forward'))).toBe(true);
      await strike.end();
      await stick.end();
      const afterStrike = await page.evaluate(() => window.kq!.ctx.player.yaw);
      expect(afterStrike).toBeCloseTo(beforeStrike, 2);
      await expect.poll(() => page.evaluate(() => (window as unknown as { __swings: number }).__swings), { timeout: 10_000 }).toBeGreaterThan(0);

      await page.evaluate(() => window.kq!.ctx.settings.update((s) => (s.reducedMotion = true), 'reducedMotion'));
      const pz = await center(page, 'touch-pause');
      const menuFinger = new Finger(cdp, 4);
      await menuFinger.tap(pz.x, pz.y);
      const pause = page.getByTestId('pause-menu');
      await expect(pause).toBeVisible();
      await expect(page.getByTestId('touch')).toBeHidden();
      expect(await page.evaluate(() => window.kq!.ctx.pause.paused)).toBe(true);
      await page.screenshot({ path: `${SCREENS}/touch-${name}-pause.png` });
      const destinations = ['quests', 'codex', 'sets', 'gear', 'karte', 'album', 'chapters'];
      await expect(pause.locator('.kq-pause-destinations button')).toHaveCount(destinations.length);
      for (const id of destinations) {
        await pause.getByTestId(`pause-${id}`).tap();
        const view = page.getByTestId(`page-${id}`);
        await expect(view).toBeVisible();
        if (id === 'sets') await expect(view.getByRole('region', { name: 'Funde', exact: true })).toBeVisible();
        if (id === 'gear') {
          await expect(view.getByRole('heading', { name: 'Ausrüstung', exact: true })).toBeVisible();
          await view.getByRole('button', { name: 'Zu den Talenten', exact: true }).tap();
          await expect(view.getByRole('heading', { name: 'Talente', exact: true })).toBeInViewport();
        }
        await expect(view.locator('xpath=..')).toHaveCSS('animation-name', 'none');
        await view.getByRole('button', { name: 'Zurück', exact: true }).tap();
        await expect(view).toBeHidden();
        await expect(pause).toBeVisible();
      }
      await page.getByTestId('resume').tap();
      await expect(page.getByTestId('resume')).toBeHidden();
      await expect.poll(() => page.evaluate(() => window.kq!.ctx.pause.paused)).toBe(false);
      await expect(page.getByTestId('touch')).toBeVisible();
      expect(errors).toEqual([]);
    });
  });
}

test.describe('survey tools on a landscape phone', () => {
  test.use({ ...DEVICES['iphone-13'] });

  test('the Rondell highlights the lantern while standing in the light', async ({ page }) => {
    await page.goto('./?notitle&nosave&fresh&manual&q=low');
    await waitForHooks(page, ['story', 'hunt', 'lantern', 'chronik']);
    await page.evaluate(() => {
      const k = window.kq!;
      k.story!.goto('k1', 'k1_12');
      k.setEra('1789');
      k.teleport(1815, 348);
      k.ctx.events.emit('lantern:request', { lit: true, refill: true });
      k.step(12);
    });
    const lantern = page.getByRole('button', { name: 'Laterne', exact: true });
    await expect(page.locator('.kq-prompt.show')).toContainText('Laterne löschen');
    await expect(lantern).toHaveClass(/\bcue\b/);
    await lantern.tap();
    await page.evaluate(() => window.kq!.step(15));
    expect(await page.evaluate(() => window.kq!.lantern!.state().lit)).toBe(false);
    await expect(page.getByTestId('touch-interact')).toContainText('Lauschen');
    const action = await center(page, 'touch-interact');
    const finger = new Finger(await page.context().newCDPSession(page), 1);
    await finger.start(action.x, action.y);
    await page.evaluate(() => window.kq!.step(30));
    const progress = await page.getByTestId('touch-interact').evaluate((el) => parseFloat(el.style.getPropertyValue('--kq-action-progress')));
    expect(progress).toBeGreaterThan(25);
    expect(progress).toBeLessThan(100);
    await finger.move(action.x + 8, action.y + 5);
    await page.evaluate(() => window.kq!.step(30));
    await finger.end();
    expect(await page.evaluate(() => window.kq!.chronik!.echo().id)).toBe('clue.k1.feuerwerk');
  });

  test('opens one survey menu and uses relief, measurement and spirit view by touch', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await bootField(page);
    await page.evaluate(() => {
      const k = window.kq!;
      k.setEra('today');
      k.teleport(1452, -640, 330, -25);
    });

    const survey = page.getByTestId('touch-survey');
    const menu = page.getByTestId('touch-survey-pop');
    await expect(page.locator('.kq-t-top button')).toHaveCount(2);
    await expect(menu).toBeHidden();
    await survey.tap();
    await expect(survey).toHaveAttribute('aria-expanded', 'true');
    for (const id of ['fly', 'relief', 'measure', 'xray', 'plans', 'map']) {
      await expect(menu.getByTestId(`touch-${id}`)).toBeVisible();
    }
    await menu.getByTestId('touch-relief').tap();
    await menu.getByTestId('touch-scan2').tap();
    await expect(menu).toBeHidden();
    await expect.poll(() => page.evaluate(() => window.kq!.survey!.state().scan)).toBe(2);
    await survey.tap();
    await menu.getByTestId('touch-relief').tap();
    await menu.getByTestId('touch-scan0').tap();
    await expect.poll(() => page.evaluate(() => window.kq!.survey!.state().scan)).toBe(0);

    await survey.tap();
    await menu.getByTestId('touch-measure').tap();
    await expect.poll(() => page.evaluate(() => window.kq!.tools!.measure.state().mode)).toBe('a');
    await page.touchscreen.tap(460, 174);
    await expect.poll(() => page.evaluate(() => window.kq!.tools!.measure.state().mode)).toBe('b');
    await survey.tap();
    await menu.getByTestId('touch-measure').tap();
    await expect.poll(() => page.evaluate(() => window.kq!.tools!.measure.state().mode)).toBe('off');

    await survey.tap();
    await menu.getByTestId('touch-fly').tap();
    await expect.poll(() => page.evaluate(() => window.kq!.ctx.player.flying)).toBe(true);
    await expect(page.getByTestId('touch-crouch')).toHaveAccessibleName('Sinken');
    await expect(page.getByTestId('touch-prone')).toBeHidden();
    await survey.tap();
    await expect(menu.getByTestId('touch-fly')).toHaveText('Landen');
    await menu.getByTestId('touch-fly').tap();
    await expect.poll(() => page.evaluate(() => window.kq!.ctx.player.flying)).toBe(false);
  });

  test('replaying an ending from Pause refreshes the controls after landing', async ({ page }) => {
    await page.goto('./?notitle&fresh&manual&q=low');
    await waitForHooks(page, ['story']);
    expect(await page.evaluate(() => {
      const { ctx } = window.kq!;
      ctx.player.setStance('prone');
      ctx.player.writeState(ctx.state.mutable.player);
      const saved = ctx.save.save('ending', 'test');
      // Offer the genuine Pause action using a minimal ending-slot fixture.
      ctx.state.mutable.systems.story!.finished = true;
      return saved;
    })).toBe(true);

    const prone = page.getByTestId('touch-prone');
    await expect(prone).toBeVisible();
    await page.getByTestId('touch-survey').tap();
    await page.getByTestId('touch-fly').tap();
    await run(page, 1);
    await expect(page.getByTestId('touch-crouch')).toHaveAccessibleName('Sinken');
    await expect(prone).toBeHidden();

    await page.getByTestId('touch-pause').tap();
    await page.getByTestId('pause-ending-again').tap();
    await expect(prone).toBeVisible();
    await expect(prone).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('touch-crouch')).toHaveAccessibleName('Ducken (Schleichen)');
  });
});

test.describe('notices on a small landscape phone', () => {
  test.use({ ...DEVICES['iphone-13'], viewport: { width: 667, height: 375 } });

  test('outside taps dismiss, while drags, action buttons and modal scrolling still work', async ({ page }) => {
    test.setTimeout(ciScale(240_000));
    await bootField(page);
    const finger = new Finger(await page.context().newCDPSession(page), 1);
    const text = 'Codex ergänzt: Wasser, das sich erinnert – die Aufzeichnungen der Vermessungskommission';
    await page.evaluate((message) => {
      const k = window.kq!;
      k.ctx.settings.update((s) => (s.reducedMotion = true), 'reducedMotion');
      k.ctx.ui.toast(message, 30000);
    }, text);
    const toast = page.locator('.kq-toast', { hasText: text });
    await expect(toast).toBeVisible();
    await expect(toast).toHaveCSS('animation-name', 'none');
    const bounds = (await toast.boundingBox())!;
    expect(bounds.x).toBeGreaterThan(0);
    expect(bounds.x + bounds.width).toBeLessThan(667);
    const topButtons = (await page.locator('.kq-t-top').boundingBox())!;
    expect(bounds.y).toBeGreaterThan(topButtons.y + topButtons.height);
    const survey = await center(page, 'touch-survey');
    const handy = await center(page, 'touch-photo');
    const pause = await center(page, 'touch-pause');
    expect(survey.y).toBe(handy.y);
    expect(handy.y).toBe(pause.y);
    expect(survey.x).toBeLessThan(handy.x);
    expect(handy.x).toBeLessThan(pause.x);

    await finger.tap(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    await expect(toast).toBeVisible();

    const yaw = await page.evaluate(() => window.kq!.ctx.player.yaw);
    await finger.start(350, 195);
    await finger.move(436, 195);
    await finger.end();
    await expect.poll(() => page.evaluate((startYaw) => Math.abs(window.kq!.ctx.player.yaw - startYaw), yaw)).toBeGreaterThan(0.1);
    await expect(toast).toBeVisible();

    await finger.start(90, 250);
    await finger.move(90, 200);
    expect(await page.evaluate(() => window.kq!.ctx.input.isDown('forward'))).toBe(true);
    await finger.end();
    await expect(toast).toBeVisible();

    const action = await center(page, 'touch-interact');
    await finger.start(action.x, action.y);
    expect(await page.evaluate(() => window.kq!.ctx.input.isDown('listen'))).toBe(true);
    await finger.end();
    await expect(toast).toBeVisible();

    await page.evaluate(() => {
      const body = document.createElement('div');
      body.style.height = '1100px';
      window.kq!.ctx.ui.modals.open({ title: 'Codex', body });
    });
    const modal = page.getByRole('dialog');
    await expect(modal).toBeVisible();
    await expect(toast).toBeHidden();
    await finger.start(334, 255);
    await finger.move(334, 115);
    await finger.end();
    await expect.poll(() => modal.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    await expect(modal).toBeVisible();

    // A short drag on the backdrop preserves the modal. A subsequent tap dismisses that layer.
    await finger.start(4, 140);
    await finger.move(4, 215);
    await finger.end();
    await expect(modal).toBeVisible();
    await finger.tap(4, 140);
    await expect(modal).toBeHidden();
    await expect(toast).toBeVisible();

    await finger.start(360, 195);
    await expect(toast).toBeVisible();
    await finger.end();
    await expect(toast).toHaveCount(0); // reduced motion removes the element without an exit fade
  });
});

test.describe('touch at the Karlsbergquelle', () => {
  test.use({ ...DEVICES['iphone-13'], reducedMotion: 'reduce' });

  test('uses Pause for chapters and Aktion for the water', async ({ page }) => {
    test.setTimeout(ciScale(240_000));
    await page.goto('./?notitle&nosave&fresh&manual&q=low');
    await waitForHooks(page, ['story', 'quelle']);
    await page.evaluate(({ x, z, yaw }) => {
      const k = window.kq!;
      k.ctx.settings.update((s) => { s.reducedMotion = true; }, 'reducedMotion');
      k.teleport(x, z, yaw, -14);
      k.step(6);
    }, QUELLE_STAND);

    const interact = page.getByTestId('touch-interact');
    await expect(interact).toHaveText('Aktion');
    await interact.tap();
    await page.evaluate(() => window.kq!.step(2));
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.getByTestId('touch-pause').tap();
    await page.getByTestId('pause-chapters').tap();
    const chapters = page.getByTestId('page-chapters');
    await expect(chapters.getByTestId('chapter-tour')).toBeEnabled();
    await expect(chapters.getByTestId('chapter-k1')).toBeDisabled();
    await chapters.getByRole('button', { name: 'Zurück', exact: true }).tap();
    await page.getByTestId('resume').tap();

    await page.evaluate(() => {
      const k = window.kq!;
      k.ctx.state.mutable.flags['quelle.call'] = true;
      k.step(3);
    });
    await expect(interact).toHaveText('Wasser berühren');
    await interact.tap();
    await page.evaluate(() => window.kq!.step(2));
    expect(await page.evaluate(() => window.kq!.quelle!.info().scene)).not.toBeNull();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});

test.describe('touch at the Chapter 4 kennel', () => {
  test.use({ ...DEVICES['iphone-13'], viewport: { width: 667, height: 375 }, reducedMotion: 'reduce' });

  for (const oneKey of [false, true]) {
    test(oneKey ? 'one Hinlegen tap settles the gathered pack' : 'a stranded save finishes with Hinlegen then Laterne', async ({ page }) => {
      test.setTimeout(240_000);
      await page.goto('./?notitle&fresh&manual&q=low');
      await waitForHooks(page, ['story', 'hunt', 'lantern']);
      await page.evaluate((oneKey) => {
        const k = window.kq!;
        k.ctx.settings.update((s) => {
          s.oneKey = oneKey;
          s.gentleMode = false;
        }, 'oneKey');
        k.story!.goto('k4', 'k4_12');
        k.teleport(1214, -1569, 30);
        k.lantern!.toggle(false);
      }, oneKey);
      await run(page, 23);
      const stance = () => page.evaluate(() => window.kq!.ctx.player.stance);
      const lit = () => page.evaluate(() => window.kq!.lantern!.state().lit);
      const phase = () => page.evaluate(() => window.kq!.hunt!.mode()?.phase);
      expect(await stance()).toBe('stand');
      expect(await lit()).toBe(false);
      expect(await phase()).toBe('wait');

      const crouch = page.getByTestId('touch-crouch');
      const prone = page.getByRole('button', { name: 'Hinlegen', exact: true });
      const lantern = page.getByRole('button', { name: 'Laterne', exact: true });
      const prompt = page.locator('.kq-prompt.show');
      const cue = /\bcue\b/;
      if (!oneKey) {
        await crouch.tap();
        await run(page, 1);
        expect(await stance()).toBe('crouch');
        expect(await phase()).toBe('wait');
        expect(await page.evaluate(() => window.kq!.ctx.save.save())).toBe(true);
        await page.goto('./?manual&q=low');
        await page.getByTestId('title-continue').tap({ timeout: 90_000 });
        await waitForHooks(page, ['story', 'hunt', 'lantern']);
        await run(page, 23);
        expect(await stance()).toBe('crouch');
        expect(await phase()).toBe('wait');
        await expect(prompt).toHaveText('Hinlegen');
        await expect(prone).toHaveClass(cue);

        const survey = page.getByTestId('touch-survey');
        const fly = page.getByTestId('touch-fly');
        await survey.tap();
        await fly.tap();
        await run(page, 1);
        await expect(prone).toBeHidden();
        await expect(prompt).toHaveText('Landen');
        await expect(survey).toHaveClass(cue);
        await survey.tap();
        await expect(fly).toHaveText('Landen');
        await expect(fly).toHaveClass(cue);
        await fly.tap();
        await run(page, 1);
        expect(await stance()).toBe('stand');
        await expect(prompt).toHaveText('Hinlegen');
      }

      await expect(prone).toHaveClass(cue);
      await prone.tap();
      await run(page, 1);
      expect(await stance()).toBe('prone');
      if (!oneKey) {
        expect(await phase()).toBe('wait');
        expect(await lit()).toBe(false);
        await expect(prompt).toHaveText('Laterne an');
        await expect(prone).not.toHaveClass(cue);
        await expect(lantern).toHaveClass(cue);
        await lantern.tap();
        await run(page, 1);
        expect(await stance()).toBe('prone');
      }
      expect(await phase()).toBe('calm');
      expect(await lit()).toBe(true);
      await expect(lantern).not.toHaveClass(cue);
      await run(page, 35);
      expect(await page.evaluate(() => window.kq!.story!.state().beat)).toBe('k4_13');
    });
  }
});

test.describe('touch: title and settings by tap', () => {
  test.use({ ...DEVICES['iphone-13'] });

  test('new game by taps; Touch-Steuerung Aus hides the controls', async ({ page }) => {
    test.setTimeout(ciScale(240_000));
    const errors = trackErrors(page);
    await page.goto('./?nosave&fresh');
    const start = page.getByTestId('title-new');
    await expect(start).toBeEnabled({ timeout: 90_000 });
    await expect(start).toHaveAccessibleName('Neues Spiel');
    await page.screenshot({ path: `${SCREENS}/touch-title.png` });
    await start.tap();
    await page.getByTestId('warning-accept').tap();
    await page.getByTestId('name-confirm').tap();
    const map = page.getByTestId('tour-map');
    await expect(map).toBeInViewport({ ratio: 1 });
    await expect(map.getByTestId('start-tour')).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: `${SCREENS}/touch-tour-map.png` });
    await map.getByTestId('start-tour').tap();
    await expect(page.getByTestId('title')).toBeHidden({ timeout: 30_000 });
    await expect.poll(() => page.evaluate(() => window.kq!.ctx.audio.unlocked)).toBe(true);
    await page.evaluate(() => window.kq!.ctx.ui.modals.closeAll());
    await expect(page.getByTestId('touch')).toBeVisible();

    // settings from the pause menu: the touch row is there; Aus hides the controls
    await page.getByTestId('touch-pause').tap();
    await page.getByTestId('pause-settings').tap();
    const row = page.getByTestId('set-touch');
    await row.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SCREENS}/touch-settings.png` });
    await row.getByLabel('Aus').tap();
    expect(await page.evaluate(() => window.kq!.ctx.settings.state.touchControls)).toBe('off');
    expect(await page.evaluate(() => document.documentElement.hasAttribute('data-kq-touch'))).toBe(false);
    await row.getByLabel('Auto').tap();
    expect(await page.evaluate(() => document.documentElement.hasAttribute('data-kq-touch'))).toBe(true);
    await page.evaluate(() => window.kq!.ctx.ui.modals.closeAll());
    await expect(page.getByTestId('touch')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('portrait keeps title menus usable and shows the rotate overlay during play', async ({ page }) => {
    test.setTimeout(ciScale(240_000));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('./?nosave&fresh');
    const start = page.getByTestId('title-new');
    const rotate = page.getByTestId('rotate');
    await expect(start).toBeEnabled({ timeout: 90_000 });
    await expect(rotate).toBeHidden();
    await page.getByTestId('title-settings').tap();
    await expect(page.getByTestId('settings')).toBeVisible();
    await expect(rotate).toBeHidden();
    await page.locator('.kq-modal button.close').tap();
    await start.tap();
    await expect(page.getByTestId('content-warning')).toHaveCSS('animation-name', 'none');
    await page.getByTestId('warning-accept').tap();
    await page.getByTestId('name-confirm').tap();
    const map = page.getByTestId('tour-map');
    await expect(map).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: `${SCREENS}/touch-tour-map-portrait.png` });
    await map.getByTestId('start-tour').tap();
    await expect(page.getByTestId('title')).toBeHidden();
    await expect(page.getByTestId('title')).not.toHaveClass(/fade-out/);
    await expect(rotate).toBeVisible();
    await expect(rotate).toContainText('Bitte das Gerät quer halten.');
    expect(await page.evaluate(() => window.kq!.ctx.pause.reasons.has('portrait'))).toBe(true);
    await page.setViewportSize({ width: 667, height: 375 });
    await expect(rotate).toBeHidden();
    await expect(page.getByTestId('touch')).toBeVisible();
    expect(await page.evaluate(() => window.kq!.ctx.pause.reasons.has('portrait'))).toBe(false);

    const hidden = await page.evaluate(() => {
      const k = window.kq!;
      k.ctx.input.press('listen', true);
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange'));
      return { paused: k.ctx.pause.reasons.has('hidden'), holding: k.ctx.input.isDown('listen'), tick: k.ctx.loop.tick };
    });
    expect(hidden).toMatchObject({ paused: true, holding: false });
    await expect(page.getByTestId('touch')).toBeHidden();
    expect(await page.evaluate(() => window.kq!.ctx.loop.tick)).toBe(hidden.tick);
    await page.evaluate(() => {
      Reflect.deleteProperty(document, 'hidden');
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(page.getByTestId('touch')).toBeVisible();
    expect(await page.evaluate(() => window.kq!.ctx.pause.reasons.has('hidden'))).toBe(false);
  });
});

test('HUD stays in the safe area with the full touch arc and a viewfinder result', async ({ page }) => {
  await page.setContent(`
    <div class="kq-root">
      <div class="kq-hud">
        <div class="kq-compass"><div class="kq-compass-clip"><div class="kq-compass-strip">W</div></div></div>
        <div class="kq-bullet-time">Bullet-Time</div>
        <div class="kq-dock kq-dock-vitals"><div style="height:228px">Lebenskraft</div></div>
        <div class="kq-oil kq-hidden"></div>
        <div class="kq-dock kq-dock-boss">
          <div class="kq-court-meter"><span class="kq-court-eye"><svg></svg></span>
            <span class="kq-court-bar"></span><span>Aufmerksamkeit</span>
          </div>
        </div>
        <div class="kq-caption-stack">
          <div class="kqq-layer"></div>
          <div class="kq-subtitles">
            <div><span class="line">Vögel zwitschern.</span></div>
            <div class="kq-finder-caption"><span class="line">[Die Rehe springen ab]</span></div>
          </div>
        </div>
      </div>
      <div class="kqs-dlg kqs-dlg-raised kqs-show">
        <div class="kqs-portrait"></div>
        <div class="kqs-dlg-body"><div class="kqs-dlg-head"><span class="kqs-who">Quirin Laub</span><span class="kqs-tag">Fiktion</span></div><div class="kqs-dlg-text">
          Die Bleiche. Die Wäscherin schaut zum Weg. Hinter der zweiten Leine sieht sie Sie nicht.
          Der Herzog lässt keine Fremden auf den Berg. Wir brauchen zwei Dinge.
        </div><div class="kqs-dlg-foot">
          <span class="kqs-dlg-goal">◆ Liese hat dich gesehen. Verlass die Bleiche.</span>
          <span class="kqs-src"></span>
          <button class="kqs-skip">Tippen: weiter</button>
        </div></div>
      </div>
      <div class="kqs-card kqs-show" hidden>
        <div class="kqs-card-sub">Kapitel 2 · Sommer 1789</div>
        <div class="kqs-card-title">Der Hof</div>
        <div class="kqs-card-rule"></div>
      </div>
      <div class="kq-touch kq-hidden">
        <div class="kq-t-top"><button class="kq-t-btn photo"></button><button class="kq-t-btn pause"></button></div>
        <div class="kq-t-survey"><button class="kq-t-btn survey"></button></div>
        <div class="kq-t-skills"><button class="kq-t-btn"></button><button class="kq-t-btn"></button><button class="kq-t-btn"></button></div>
        <div class="kq-t-arc">
          ${['attack', 'dodge', 'bannlicht', 'lock', 'balm', 'shift', 'crouch', 'prone', 'lantern', 'throw']
            .map((action) => `<button class="kq-t-btn ${action}"></button>`).join('')}
          <button class="kq-t-btn interact lit"><svg></svg><span class="kq-t-label">Hinter der zweiten Wäscheleine nachsehen</span></button>
        </div>
      </div>
      <div class="kq-photo"><div class="kq-photo-body"><div class="kq-photo-status"><span>14:32</span><span class="kq-photo-batt"></span></div></div></div>
      <div class="kq-photo-zoom"><button>1×</button><button>2×</button><button>Galerie</button></div>
      <div class="kq-photo-card"><img alt=""><span class="kq-photo-stars">★☆☆</span>
        <div>Verdeckt</div><div class="kq-photo-tip">Etwas steht davor. Such dir eine freie Sicht.</div>
      </div>
    </div>`);
  for (const file of [
    new URL('../src/ui/styles.css', import.meta.url),
    new URL('../src/ui/hud-restyle.css', import.meta.url),
    new URL('../src/ui/touch.css', import.meta.url),
    new URL('../src/systems/story/story.css', import.meta.url),
    new URL('../src/systems/court/court.css', import.meta.url),
    new URL('../src/systems/quests/quests.css', import.meta.url),
    new URL('../src/systems/photo/photo.css', import.meta.url),
  ]) {
    await page.addStyleTag({ content: readFileSync(file, 'utf8') });
  }
  const box = async (s: string) => (await page.locator(s).first().boundingBox())!;
  await page.setViewportSize({ width: 1280, height: 720 });
  expect((await box('.kqs-dlg')).y).toBeGreaterThan((await box('.kq-court-meter')).y + (await box('.kq-court-meter')).height);

  await page.evaluate(() => {
    const root = document.documentElement;
    root.setAttribute('data-kq-touch', '');
    root.setAttribute('data-kq-reduced-motion', '');
    document.querySelector('.kq-touch')!.classList.remove('kq-hidden');
  });
  for (const [width, height] of [[932, 430], [844, 390], [667, 375], [640, 360]] as const) {
    await page.setViewportSize({ width, height });
    for (const side of ['none', 'left', 'right'] as const) {
      const inset = { left: side === 'left' ? 47 : 0, right: side === 'right' ? 47 : 0, top: side === 'none' ? 0 : 10, bottom: side === 'none' ? 0 : 21 };
      await page.evaluate((safe) => {
        const root = document.documentElement;
        root.style.setProperty('--kq-safe-l', `${safe.left}px`);
        root.style.setProperty('--kq-safe-r', `${safe.right}px`);
        root.style.setProperty('--kq-safe-t', `${safe.top}px`);
        root.style.setProperty('--kq-safe-b', `${safe.bottom}px`);
        root.style.setProperty('--kq-minimap-slot', '1');
      }, inset);
      for (const photo of [false, true]) {
        await page.evaluate((up) => {
          document.documentElement.toggleAttribute('data-kq-photo', up);
          for (const el of document.querySelectorAll('.kq-photo, .kq-photo-zoom, .kq-photo-card')) {
            el.classList.toggle('kq-hidden', !up);
          }
          if (!up) {
            const vitals = document.querySelector('.kq-dock-vitals')!;
            document.documentElement.style.setProperty('--kq-bl-top', `${Math.round(vitals.getBoundingClientRect().top)}px`);
          }
        }, photo);
        const buttons = await page.locator('button:visible').evaluateAll((elements) =>
          elements.map((el) => el.getBoundingClientRect().toJSON() as DOMRect),
        );
        expect(buttons).toHaveLength(photo ? 6 : 18);
        for (const [i, b] of buttons.entries()) {
          expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44);
          expect(b.left).toBeGreaterThanOrEqual(inset.left);
          expect(b.right).toBeLessThanOrEqual(width - inset.right);
          expect(b.top).toBeGreaterThanOrEqual(inset.top);
          expect(b.bottom).toBeLessThanOrEqual(height - inset.bottom);
          expect(buttons.slice(i + 1).every((c) =>
            b.right <= c.left || b.left >= c.right || b.bottom <= c.top || b.top >= c.bottom,
          )).toBe(true);
        }
        if (photo) {
          const card = await box('.kq-photo-card');
          const battery = await box('.kq-photo-batt');
          expect(battery.x + battery.width).toBeLessThan((await box('.kq-t-top .photo')).x);
          const shutter = await box('.attack');
          const zoom = await box('.kq-photo-zoom');
          expect(card.x + card.width).toBeLessThan(shutter.x);
          expect(card.y + card.height).toBeLessThan(zoom.y);
          await expect(page.locator('.kq-finder-caption')).toBeVisible();
          await expect(page.locator('.kq-photo-card')).toHaveCSS('animation-name', 'none');
        } else {
          const label = page.locator('.kq-t-label');
          expect(await label.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);
          await expect(page.locator('.kq-court-meter')).toHaveCSS('animation-name', 'none');
          await expect(page.locator('.kq-court-meter')).toHaveCSS('transition-duration', '0s');
          const dialogue = await box('.kqs-dlg-body');
          expect(dialogue.y + dialogue.height).toBeLessThan((await box('.kq-dock-vitals')).y);
          expect(dialogue.x + dialogue.width).toBeLessThan((await box('.kq-compass')).x);
          const goal = page.getByText('◆ Liese hat dich gesehen. Verlass die Bleiche.', { exact: true });
          expect(await goal.evaluate((el) => {
            const range = document.createRange();
            range.selectNodeContents(el);
            const text = range.getBoundingClientRect();
            const paper = el.closest('.kqs-dlg-body')!.getBoundingClientRect();
            const next = el.parentElement!.querySelector('.kqs-skip')!.getBoundingClientRect();
            return text.top >= paper.top && text.bottom <= paper.bottom
              && text.left >= paper.left && text.right <= next.left && next.bottom <= paper.bottom;
          })).toBe(true);
          expect((await box('.kqs-dlg-text')).height).toBeGreaterThan(0);
          await page.locator('.kqq-layer').evaluate((el) => {
            el.innerHTML = '<div class="kqq-banner"><div class="kqq-b-kick">Neue Aufgabe</div><div class="kqq-b-title">Kleider machen Leute</div><div class="kqq-b-rule"></div><div class="kqq-b-sub">Ein Rock, der nicht leuchtet: Kaspars Rock hinter der zweiten Leine · +60 EP</div></div>';
          });
          const banner = await box('.kqq-banner');
          expect(banner.y + banner.height).toBeLessThan((await box('.kq-subtitles .line')).y);
          await page.locator('.kqq-banner').evaluate((el: HTMLElement) => { el.hidden = true; });
          await expect(page.locator('.kqq-banner')).toBeHidden();
          await expect(page.locator('.kq-subtitles')).toHaveCSS('position', 'absolute');
          await page.locator('.kqq-layer').evaluate((el) => el.replaceChildren());
        }
      }
    }
  }

  // The compact radio can share the screen with a full vitals dock and two ambient captions.
  for (const [width, height] of [[844, 390], [640, 360]] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => {
      const root = document.documentElement;
      root.removeAttribute('data-kq-photo');
      for (const edge of ['l', 'r', 't', 'b']) root.style.setProperty(`--kq-safe-${edge}`, '0px');
      const vitals = document.querySelector<HTMLElement>('.kq-dock-vitals > div')!;
      vitals.style.height = '300px';
      const top = vitals.parentElement!.getBoundingClientRect().top;
      root.style.setProperty('--kq-bl-top', `${Math.round(top)}px`);
      document.querySelector<HTMLElement>('.kqs-card')!.hidden = false;
      const captions = document.querySelector('.kq-subtitles')!;
      captions.innerHTML = '<div><span class="line">[Wind rauscht.]</span></div><div><span class="line">[Ein Bach plätschert.]</span></div>';
      document.querySelector('.kqs-dlg-text')!.textContent = 'Sommer 1789. ' + 'Kies unter den Schuhen. '.repeat(15);
    });
    await page.locator('.kqs-dlg-text').evaluate((el, text) => { el.textContent = text; }, longestShippedHudText().radio);
    for (const raised of [false, true]) {
      await page.locator('.kqs-dlg').evaluate((el, on) => el.classList.toggle('kqs-dlg-raised', on), raised);
      const radio = await box('.kqs-dlg-body');
      const vitals = await box('.kq-dock-vitals');
      const compass = await box('.kq-compass-clip');
      const bulletTime = await box('.kq-bullet-time');
      const chapter = await box('.kqs-card');
      const caption = await box('.kq-subtitles .line');
      const layout = `${width}×${height}, raised=${raised}`;
      expect(compass.x - radio.x - radio.width, `radio and compass at ${layout}`).toBeGreaterThanOrEqual(7);
      expect(bulletTime.x - radio.x - radio.width, `radio and Bullet-Time at ${layout}`).toBeGreaterThanOrEqual(7);
      expect(vitals.y - radio.y - radio.height, `radio and vitals at ${layout}`).toBeGreaterThanOrEqual(7);
      expect(caption.y - chapter.y - chapter.height, `chapter and caption at ${layout}`).toBeGreaterThanOrEqual(8);
    }
  }

  // The live minimap selector must reserve a band for the debug chip, with or without radio.
  await page.addStyleTag({ content: readFileSync(new URL('../src/systems/minimap/minimap.css', import.meta.url), 'utf8') });
  await page.evaluate(() => {
    const root = document.querySelector('.kq-root')!;
    root.insertAdjacentHTML('beforeend', '<canvas class="kq-minimap"></canvas>');
    document.documentElement.style.removeProperty('--kq-minimap-slot');
    document.querySelector<HTMLElement>('.kqs-card')!.hidden = true;
    document.querySelector('.kq-t-btn.interact')!.classList.remove('lit');
  });
  for (const [width, height] of [[844, 390], [640, 360]] as const) {
    await page.setViewportSize({ width, height });
    for (const radio of [false, true]) {
      await page.locator('.kqs-dlg').evaluate((el, show) => el.classList.toggle('kqs-show', show), radio);
      const protectedAreas = ['.kq-bullet-time', '.kq-compass-clip', '.kq-dock-vitals'];
      const otherAreas = ['.kq-minimap', '.kq-court-meter', '.kq-subtitles .line', ...(radio ? ['.kqs-dlg-body'] : [])];
      for (const [i, selector] of protectedAreas.entries()) {
        const a = await box(selector);
        for (const other of [...protectedAreas.slice(i + 1), ...otherAreas]) {
          const b = await box(other);
          expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y,
            `${selector} and ${other} at ${width}×${height} (radio=${radio})`).toBe(true);
        }
      }
    }
  }

  // On the narrowest layout, hiding the minimap returns its full slot to the dialogue.
  await page.setViewportSize({ width: 568, height: 320 });
  await page.evaluate(() => {
    const root = document.documentElement;
    root.removeAttribute('data-kq-photo');
    for (const edge of ['l', 'r', 't', 'b']) root.style.setProperty(`--kq-safe-${edge}`, '0px');
  });
  const withMap = await box('.kqs-dlg');
  await page.locator('.kq-minimap').evaluate((canvas: HTMLCanvasElement) => { canvas.hidden = true; });
  expect((await box('.kqs-dlg')).width - withMap.width).toBe(84);
});

test('compact HUD and paper pages fit campaign text and asymmetric safe areas', async ({ page }) => {
  test.setTimeout(ciScale(90_000));
  const shipped = longestShippedHudText();
  const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const topicButtons = shipped.topics.map((id) => `<button class="kqn-topic">${escape(topicLabel(id))}</button>`).join('');
  const button = (text: string) => `<button class="kq-btn">${text}</button>`;
  const modal = (name: string, body: string, className = '') =>
    `<div class="kq-modal-layer"><section class="kq-modal kq-paper wide ${className}"><h2>${name}</h2><button class="close">×</button><div class="kq-modal-body">${body}</div></section></div>`;
  const root = (content: string) => `<div class="kq-root">${content}</div>`;
  const pages = {
    clue: modal('Eine Seite aus dem Schuldbuch', `<p>${escape(shipped.objective)}</p><div class="actions">${button('Schließen')}</div>`, 'ck-clue-modal'),
    dialogue: modal('Peter', `<div class="kqn-talk"><div class="kqn-who">Peter</div><div class="kqn-text">Was willst du wissen?</div><div class="kqn-topics">${topicButtons}</div></div>`, 'kqn-modal'),
    journal: modal('Aufgabenbuch', `<div class="kqq-tq-title">Entkomm dem Feuer</div><p>${escape(shipped.objective)}</p>${button('Verfolgen')}`, 'kq-pause-page'),
    map: modal('Karte', `<div class="kqt-map kqt-map-wrap"><div class="kqt-map-pane"><canvas class="kqt-map-canvas" width="280" height="120"></canvas><div class="kqt-map-zoom">${button('+')}${button('−')}</div></div><div class="kqt-map-side">${button('Taleingang')}</div></div>`, 'kq-pause-page kqt-map-modal'),
    inventory: modal('Ausrüstung', `<section class="kqp-g-sec"><h3>Vorräte</h3><p>Kräuterbalsam</p>${button('Benutzen')}</section>`, 'kq-pause-page'),
    talents: modal('Talente', `<section class="kqp-g-sec"><h3>Laterne</h3><p>Eine Ladung Bannlicht mehr</p>${button('Lernen')}</section>`, 'kq-pause-page'),
    pause: modal('Pause', `<div class="kq-menu">${button('Weiterspielen')}<div class="kq-pause-destinations">${['Aufgabenbuch', 'Karte', 'Ausrüstung und Talente', 'Album'].map(button).join('')}</div>${button('Einstellungen')}</div>`, 'kq-pause'),
    settings: modal('Einstellungen', `<div class="kq-settings"><nav class="kq-set-nav"><button class="kq-chip">Steuerung</button><button class="kq-chip">Grafik</button></nav><div class="kq-form"><label for="quality">Grafikqualität</label><select id="quality"><option>Niedrig</option></select></div></div>`),
    ending: modal('Was bleibt?', `<div class="kqs-end-choices">${['Ins Museum geben', 'Verbrennen', 'Behalten'].map((text) => `<button class="kqs-end-choice">${text}</button>`).join('')}</div>`, 'kqs-ending'),
    title: `<div class="kq-title"><div class="kq-title-page kq-paper"><h1>Karlsberg Quest</h1><p class="note">Mit Kopfhörern spielen</p><div class="actions">${button('Weiterspielen')}${button('Neues Spiel')}${button('Einstellungen')}</div><div class="kq-title-links"><button class="kq-link">Neuigkeiten</button></div></div></div>`,
    credits: `<div class="kq-party-strip"><ul class="kq-party-track"><li>Karlsberg Quest</li></ul></div><div class="kq-party-bar"><button class="kq-party-skip">Überspringen</button></div>`,
  };
  const vitals = '<div class="kq-dock kq-dock-vitals"><div class="kqc-vitals"><div class="kqc-row"><span class="lbl">Lebenskraft</span><span class="num">100 / 100</span></div><div class="kqc-track"></div></div></div>';
  const hud = (extra: string) => root(`
    <div class="kq-hud">
      <div class="kq-tl"><div class="kq-era-label">1793 · Karlsberg</div><div class="kqq-tracker"><div class="kqq-tq kqq-main">
        <div class="kqq-tq-title"><span class="kqq-tq-name">Entkomm dem Feuer</span></div>
        <div class="kqq-to kqq-lead"><span class="kqq-box"></span><span>${escape(shipped.objective)}</span></div>
      </div></div></div>
      <div class="kq-compass"><div class="kq-compass-clip"><div class="kq-compass-strip"><span style="left:76px">N</span></div></div></div>
      ${vitals}
      <div class="kq-caption-stack"><div class="kq-subtitles"><div><span class="line">[Wind rauscht.]</span></div><div><span class="line">[Vögel zwitschern.]</span></div></div></div>
      ${extra}
    </div>
    <canvas class="kq-minimap"></canvas>
  `);
  const css = [
    'ui/styles.css', 'ui/hud-restyle.css', 'ui/touch.css',
    'systems/quests/quests.css', 'systems/story/story.css', 'systems/npc/npc.css',
    'systems/minimap/minimap.css', 'systems/party/party.css', 'systems/progression/progression.css',
  ].map((path) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8')).join('\n');
  const systemStyles = ['combat/hud.ts', 'travel/map.ts'].map((file) =>
    readFileSync(new URL(`../src/systems/${file}`, import.meta.url), 'utf8').split('const CSS = `')[1]!.split('`;')[0]).join('\n');
  await page.setContent(`<style>${css}\n${systemStyles}</style><div id="fixture"></div>`);
  await page.evaluate(() => {
    document.documentElement.setAttribute('data-kq-touch', '');
    document.documentElement.setAttribute('data-kq-reduced-motion', '');
  });

  const hudStates = {
    exploring: hud(''),
    boss: hud('<div class="kq-dock kq-dock-boss"><div class="kqc-boss"><div class="name">Der Pikeur</div><div class="kqc-track"></div><div class="sub">Zweite Phase · Warte auf seine Öffnung</div></div></div>'),
    notice: hud('<div class="kq-toasts"><div class="kq-notice">Die Meute sieht dich. Such Deckung und versuch es erneut.</div></div>'),
    hold: hud('<div class="kq-prompt show"><span class="kq-touch-key">◈</span><span class="kq-prompt-copy"><strong class="kq-touch-name">Epoche · </strong>zur Quelle im Heute zurückkehren</span></div>'),
    level: root('<div class="kqp-cards"><div class="kqp-card kqp-in kqp-reduced"><div class="kqp-card-medal"></div><div class="kqp-card-body"><div class="kqp-card-kicker">Stufe VIII</div><div class="kqp-card-title">Du wirst stärker</div><div class="kqp-card-points">Ein Talentpunkt frei</div></div></div></div>'),
  };
  for (const [width, height] of [[640, 360], [667, 375], [844, 390], [932, 430], [390, 844]]) {
    await page.setViewportSize({ width, height });
    for (const side of ['none', 'left', 'right']) {
      const inset = { left: side === 'left' ? 47 : 0, top: side === 'none' ? 0 : 10, right: side === 'right' ? 47 : 0, bottom: side === 'none' ? 0 : 21 };
      const states = width < height ? { title: pages.title, settings: pages.settings } : { ...hudStates, ...pages };
      for (const [state, html] of Object.entries(states)) {
        await page.evaluate(({ inset, state, html }) => {
          const root = document.documentElement;
          for (const [edge, amount] of Object.entries(inset)) root.style.setProperty(`--kq-safe-${edge[0]}`, `${amount}px`);
          if (state === 'credits') root.setAttribute('data-kq-credits', 'static');
          else root.removeAttribute('data-kq-credits');
          document.getElementById('fixture')!.innerHTML = html.includes('kq-root') ? html : `<div class="kq-root">${html}</div>`;
        }, { inset, state, html });
        const isHud = Object.hasOwn(hudStates, state);
        const selectors = isHud
          ? '.kq-tl, .kq-compass, .kq-minimap, .kq-dock-vitals, .kqc-boss, .kq-subtitles .line, .kq-notice, .kq-prompt.show, .kqp-card'
          : '.kq-modal, .kq-title-page, .kq-party-strip, button:not(:disabled), select';
        expect(await page.evaluate(layoutIssues, { selectors, inset, hitTargets: !isHud }), `${state} ${width}×${height}, notch ${side}`).toEqual([]);
      }
    }
  }
});

test('first paint explains loading even when the entry script stalls', async ({ page }) => {
  let unblock!: () => void;
  const pending = new Promise<void>((resolve) => { unblock = resolve; });
  await page.route('**/app/*.js', async (route) => {
    await pending;
    await route.abort();
  });
  try {
    await page.goto('./', { waitUntil: 'commit' });
    await expect(page.getByRole('progressbar', { name: 'Lädt …' })).toBeVisible();
  } finally {
    unblock();
  }
  await expect(page.getByRole('alert')).toContainText('lade die Seite neu');
});
