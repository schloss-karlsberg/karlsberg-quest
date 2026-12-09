import { applyCampaignHud } from './helpers/campaign-hud';
import { expectHudLayout } from './helpers/hud-layout';
import { type Page, type TestInfo, expect, test } from '@playwright/test';
import { stepToCard } from './helpers/cards';
import { ciScale } from './helpers/ci';
import { drawOnce, logicPage } from './helpers/logic-page';
import { waitForHooks } from './helpers/pause';

/**
 * The patrol alert meter (src/systems/hunt/alertMeter.ts) in the real game, keyboard and touch:
 * hidden while calm, the growl's window running out, the eye half shut in the settle, the chase.
 * Each state is forced through `kq.hunt` and checked against the HUD it must not cover (touch
 * controls, stick, minimap, tracker, captions, notice dock, compass, vitals). Frames on request:
 * every checked view draws one real frame. One screenshot per state is attached to the report
 * (the JSON report is uploaded with every hosted run).
 */

/** The February Apfelallee; the pack patrols 200 m off, so nothing notices the player by itself. */
const ALLEE = { x: 1452, z: -640, yaw: 330 };

async function boot(page: Page, touch: boolean): Promise<void> {
  await logicPage(page);
  await page.goto('./?notitle&nosave&fresh&manual&holdvisuals&q=low&placeholder');
  await waitForHooks(page, ['hunt', 'quests', 'story']);
  // Measure the settled dialogue at each device size while retaining the meter's motion cues.
  await page.addStyleTag({ content: '.kqs-dlg { transition: none !important; }' });
  await page.evaluate(({ a, touch }) => {
    const k = window.kq!;
    k.ctx.settings.update((s) => { s.touchControls = touch ? 'on' : 'off'; }, 'touchControls');
    // touch runs with reduced motion: no pulse, the states still read
    k.ctx.settings.update((s) => { s.reducedMotion = touch; }, 'reducedMotion');
    k.ctx.ui.modals.closeAll();
    k.ctx.ui.cards.clearToasts();
    // Count hint emissions as well as captions, since the text stays in the HUD for seven game seconds.
    const hud = k.ctx.ui.hud;
    const subtitle = hud.subtitle.bind(hud);
    const w = window as unknown as { kqHints: number; kqClearCaptions: () => void };
    w.kqHints = 0;
    const dismissCaptions: (() => void)[] = [];
    w.kqClearCaptions = () => {
      for (const dismiss of dismissCaptions.splice(0)) dismiss();
    };
    hud.subtitle = (...args) => {
      if (args[1].includes('bis das Auge zu ist')) w.kqHints++;
      const dismiss = subtitle(...args);
      dismissCaptions.push(dismiss);
      return dismiss;
    };
    k.setEra('1793-02');
    k.teleport(a.x, a.z, a.yaw);
    k.quests!.accept('q.k1.lohn');
    k.hunt!.start({ x: a.x + 150, z: a.z - 140, radius: 30, intensity: 0.3, hounds: 3, pikeur: false, seed: 4 });
    k.step(30);
  }, { a: ALLEE, touch });
  await applyCampaignHud(page, 'k1/k1_5');
  await page.evaluate(() => window.kq!.lantern!.toggle(true));
  if (touch) await expect(page.locator('html[data-kq-touch]')).toHaveCount(1);
  else await expect(page.locator('html[data-kq-touch]')).toHaveCount(0);
}

/** The meter's state as the DOM shows it. */
const meterState = (page: Page) => page.getByTestId('hunt-meter').evaluate((el) => ({
  cue: el.dataset.cue,
  eye: Number(el.dataset.eye ?? -1),
  label: el.querySelector('.kq-court-label')?.textContent ?? '',
  bar: parseFloat((el.querySelector('.kq-court-fill') as HTMLElement).style.width || '0'),
  pulse: el.hasAttribute('data-pulse'),
  hidden: el.classList.contains('kq-court-off'),
}));

async function check(page: Page, info: TestInfo, state: string, sizes: { width: number; height: number; shot?: boolean }[], visible: boolean): Promise<void> {
  for (const size of sizes) {
    await page.setViewportSize(size);
    await page.evaluate(() => new Promise<void>((ready) => requestAnimationFrame(() => requestAnimationFrame(() => ready()))));
    await drawOnce(page);
    const meter = page.getByTestId('hunt-meter');
    if (visible) await expect(meter, state).toBeVisible();
    else await expect(meter, state).toBeHidden();
    // the small top-centre threat eye stays shut while the chip shows its own
    if (visible) expect(await page.locator('.kq-threat').evaluate((el) => getComputedStyle(el).opacity), state).toBe('0');
    if (visible && await page.locator('html[data-kq-touch]').count()) {
      await expect(page.locator('.kq-t-btn.throw'), 'the touring player still carries chestnuts').toBeVisible();
    }
    await expectHudLayout(page, `${state} at ${size.width}×${size.height}`);
    if (size.shot || (state === 'growl' || state === 'sniff')) {
      await info.attach(`hunt-meter-${state}-${size.width}x${size.height}`, {
        body: await page.screenshot({ timeout: ciScale(60_000) }),
        contentType: 'image/png',
      });
    }
  }
}

async function states(page: Page, info: TestInfo, touch: boolean, sizes: { width: number; height: number; shot?: boolean }[]): Promise<void> {
  // calm, the pack far away: nothing on screen
  await check(page, info, 'calm-hidden', sizes, false);
  expect((await meterState(page)).cue).toBe('hidden');

  // the growl: the window runs out on the bar and in the word; the first growl teaches the answer
  await page.evaluate(() => {
    const k = window.kq!;
    k.hunt!.setState('suspicious');
    k.step(1);
  });
  expect(await meterState(page)).toMatchObject({ cue: 'growl', label: 'Knurren · 3' });
  await check(page, info, 'growl', sizes, true);
  await page.evaluate(() => window.kq!.step(59));
  const growl = await meterState(page);
  expect(growl).toMatchObject({ cue: 'growl', eye: 1, label: 'Knurren · 2', pulse: !touch, hidden: false });
  expect(growl.bar).toBeGreaterThan(55);
  expect(growl.bar).toBeLessThan(75);
  // with the lantern lit, putting it out comes first („Laterne löschen (L), dann stehen bleiben …“)
  const hint = touch ? /^\[Knurren\] .*Ducken antippen\. .*bis das Auge zu ist\.$/
    : /^\[Knurren\] .*ducken \(C\)\. .*bis das Auge zu ist\.$/;
  await drawOnce(page);
  await expect(page.locator('.kq-subtitles .line').filter({ hasText: hint })).toHaveCount(1);
  expect(await page.evaluate(() => (window as unknown as { kqHints: number }).kqHints)).toBe(1);
  // Queue a routine tip while the patrol has the screen.
  await page.evaluate(() => window.kq!.ctx.ui.toast('Das Öl geht zur Neige.', 600_000));
  if (!touch) {
    await page.setViewportSize({ width: 1512, height: 900 });
    await drawOnce(page);
    const drawn = await page.evaluate(() => {
      const k = window.kq!;
      const { camera, player, ui } = k.ctx;
      const waymark = ui.hud.waymark;
      const original = waymark.target;
      const chip = document.querySelector('[data-testid="hunt-meter"]')!.getBoundingClientRect();
      camera.updateMatrixWorld(true);
      const projectOnChip = (screenY: number) => {
        const point = camera.position.clone().set(0, 1 - 2 * screenY / innerHeight, 0.99).unproject(camera);
        const d = Math.hypot(point.x - player.position.x, point.z - player.position.z);
        waymark.set({ x: point.x, y: point.y - 2.2 - Math.min(10, d * 0.06), z: point.z,
          kind: 'zone', main: true, label: 'Zur Apfelallee', r: 0 });
        waymark.frame(1, camera, player.position.x, player.position.z, innerWidth, innerHeight);
        return getComputedStyle(waymark.el).visibility;
      };
      return { original, clear: projectOnChip(chip.bottom + 90), blocked: projectOnChip((chip.top + chip.bottom) / 2) };
    });
    expect.soft({ clear: drawn.clear, blocked: drawn.blocked }).toEqual({ clear: 'visible', blocked: 'hidden' });
    await expectHudLayout(page, 'wide patrol with projected waypoint');
    await info.attach('hunt-waymark-1512x900', { body: await page.screenshot(), contentType: 'image/png' });
    // The projected probe is local to this view. The patrol resumes with the real quest lead.
    await page.evaluate((target) => window.kq!.ctx.ui.hud.waymark.set(target), drawn.original);
  }


  // a calm answer: the eye closes over the six-second settle; half way it is half open. The radio
  // line is dismissed and a two-line caption is up, so the chip meets the captions on their own.
  await page.evaluate(() => {
    const k = window.kq!;
    k.hunt!.setState('calm');
    k.step(180);
    const advance = document.querySelector<HTMLButtonElement>('.kqs-skip');
    for (let line = 0; advance && line < 20 && k.story!.state().dialogue; line++) {
      k.story!.finishTyping();
      advance.click();
    }
    k.ctx.ui.hud.subtitle(null, '[Pfoten im Raureif] Die Hunde drehen ab, einer schaut noch einmal zurück in den Nebel.', 600_000);
    k.step(1);
  });
  const settle = await meterState(page);
  expect(settle).toMatchObject({ cue: 'settle', label: 'Warten', pulse: false });
  expect(settle.eye).toBeGreaterThan(0.4);
  expect(settle.eye).toBeLessThan(0.6);
  await check(page, info, 'settle-half', sizes, true);

  if (!touch) {
    // a key prompt at the same time on the short keyboard screen: the chip goes above the prompt
    // and the captions above the chip (they shared the bottom band before)
    await page.setViewportSize({ width: 640, height: 360 });
    await page.evaluate(() => window.kq!.ctx.ui.hud.prompt('E', 'Lauschen', 'hunt-meter-spec'));
    await drawOnce(page);
    await expect(page.locator('.kq-prompt.show')).toBeVisible();
    await expect(page.getByTestId('hunt-meter')).toBeVisible();
    await expectHudLayout(page, 'prompt and patrol chip at 640×360');
    await page.evaluate(() => window.kq!.ctx.ui.hud.prompt(null, undefined, 'hunt-meter-spec'));
  }

  // The go signal is a separate visible state and still owns the reading window.
  await page.evaluate(() => window.kq!.step(181));
  expect(await meterState(page)).toMatchObject({ cue: 'clear', eye: 0, label: 'Weiter' });
  await check(page, info, 'clear', sizes, true);
  await expect(page.locator('.kq-toasts')).not.toContainText('Das Öl geht zur Neige.');

  // the chase
  await page.evaluate(() => {
    const k = window.kq!;
    k.hunt!.setState('chasing');
    k.step(2);
  });
  expect(await meterState(page)).toMatchObject({ cue: 'chase', eye: 1, label: 'Hetzt!', bar: 100, pulse: !touch });
  await check(page, info, 'chase', sizes, true);

  // a growl of the next patrol in the same session teaches nothing new
  await page.evaluate((a) => {
    const k = window.kq!;
    k.hunt!.stop();
    k.step(10);
    k.hunt!.start({ x: a.x + 150, z: a.z - 140, radius: 30, intensity: 0.3, hounds: 3, pikeur: false, seed: 5 });
    k.step(10);
    k.hunt!.setState('suspicious');
    k.step(10);
  }, ALLEE);
  expect((await meterState(page)).cue).toBe('growl');
  expect(await page.evaluate(() => (window as unknown as { kqHints: number }).kqHints)).toBe(1);

  await page.evaluate((a) => {
    const k = window.kq!;
    k.hunt!.stop();
    // Start the announcement after the deliberately long captions from the forced states.
    (window as unknown as { kqClearCaptions: () => void }).kqClearCaptions();
    // The first sniff is taught only into a free caption box: let Laub's horn remark finish.
    const advance = document.querySelector<HTMLButtonElement>('.kqs-skip');
    for (let line = 0; advance && line < 20 && k.story!.state().dialogue; line++) {
      k.story!.finishTyping();
      advance.click();
    }
    k.step(1);
    k.hunt!.start({ x: a.x, z: a.z, radius: 30, hounds: 3, pikeur: false, seed: 4 });
    const pack = k.hunt!.sim()!;
    pack.opt.nose = { hound: 0 };
    pack.frozen = true;
    k.lantern!.toggle(false);
    k.ctx.player.setStance('crouch');
    k.hunt!.placeInView(0, 10, 125);
    // the announcement comes within 0.6 s once the caption box has room for its teaching line
    for (let i = 0; i < 40 && !k.hunt!.sim()!.sniffLeft; i++) k.step(15);
    k.step(15);
  }, ALLEE);
  await drawOnce(page);
  const box = await page.evaluate(() => {
    const k = window.kq!;
    const hud = k.ctx.ui.hud;
    return {
      lines: [...document.querySelectorAll('.kq-subtitles .line')].map((el) => el.textContent),
      shown: hud.subtitleLines, sounds: hud.captionLines, dialogue: k.ctx.ui.cards.dialogueOpen?.(), time: k.hunt!.sim()!.time,
    };
  });
  expect(await meterState(page), JSON.stringify(box)).toMatchObject({ cue: 'sniff', label: 'Schnüffelt · still', pulse: false });
  await expect(page.locator('.kq-hunt-nose')).toBeVisible();
  await expect(page.locator('.kq-subtitles .line').filter({ hasText: '[Schnüffeln]' })).toHaveCount(1);
  await check(page, info, 'sniff', sizes, true);
  if (touch) {
    // the sound markers („[Schnüffeln]“, „Horn“) keep clear of the touch buttons (round 22 review)
    for (const size of sizes) {
      await page.setViewportSize(size);
      await page.evaluate(() => new Promise<void>((ready) => requestAnimationFrame(() => requestAnimationFrame(() => ready()))));
      await drawOnce(page);
      const over = await page.evaluate(() => {
        const buttons = [...document.querySelectorAll('.kq-touch .kq-t-btn')].filter((el) => el.checkVisibility())
          .map((el) => el.getBoundingClientRect());
        const out: string[] = [];
        let shown = 0;
        for (const arrow of document.querySelectorAll<HTMLElement>('.kq-hunt-arrow')) {
          if (Number(arrow.style.opacity || 0) <= 0.05) continue;
          shown++;
          for (const part of arrow.querySelectorAll('svg, span')) {
            const a = part.getBoundingClientRect();
            if (a.width === 0 || a.height === 0) continue;
            for (const b of buttons) {
              if (a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1)
                out.push(`${part.textContent || 'icon'} over a button at ${Math.round(b.left)},${Math.round(b.top)}`);
            }
          }
        }
        return { shown, out };
      });
      expect(over.shown, `markers at ${size.width}×${size.height}`).toBeGreaterThan(0);
      expect.soft(over.out, `markers at ${size.width}×${size.height}`).toEqual([]);
    }
  }
}

test('hunt meter: keyboard states fit at 640×360 and 1280×720', async ({ page }, info) => {
  test.setTimeout(ciScale(180_000));
  await page.setViewportSize({ width: 640, height: 360 });
  await boot(page, false);
  await states(page, info, false, [{ width: 640, height: 360, shot: true }, { width: 1280, height: 720 }]);
});

test.describe('touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 667, height: 375 } });

  test('hunt meter: touch states fit at 667×375, 844×390 and 842×596', async ({ page }, info) => {
    test.setTimeout(ciScale(180_000));
    await boot(page, true);
    await states(page, info, true, [{ width: 667, height: 375, shot: true }, { width: 844, height: 390, shot: true }, { width: 842, height: 596 }]);
  });
});


test('short keyboard HUD keeps a payout and rear sound cues clear', async ({ page }, info) => {
  await page.setViewportSize({ width: 640, height: 360 });
  await boot(page, false);
  await page.evaluate(() => {
    const k = window.kq!;
    k.ctx.settings.update((s) => { s.reducedMotion = true; }, 'reducedMotion');
    k.quests!.accept('q.k1.kleider');
    k.quests!.complete('q.k1.kleider');
  });
  await stepToCard(page, '[data-testid="quest-reward"]', 'present');
  const payout = page.getByTestId('quest-reward');
  await drawOnce(page);
  await expect(payout).toBeVisible();
  await expectHudLayout(page, 'payout at 640×360');
  await info.attach('payout-compass-640x360', { body: await page.screenshot(), contentType: 'image/png' });

  await page.evaluate(() => {
    const k = window.kq!;
    k.step(310); // Let the five-second payout finish before inspecting the sound captions.
    // The Bussole (bottom right, once the player carries it) is part of the short HUD too.
    // Reverse the viewing direction so the pack is behind on the left.
    k.teleport(1452, -640, 200);
    k.hunt!.horn('search');
    // Use the opposite rear edge for the hound. Each cue keeps its bearing if the HUD crowds
    // its preferred edge.
    for (let i = 0; i < 3; i++) k.hunt!.placeInView(i, 18 + i, 130);
    k.hunt!.setState('suspicious');
    k.step(1);
    // Inspect the directional cues between radio lines, with the sound captions still on screen.
    const advance = document.querySelector<HTMLButtonElement>('.kqs-skip');
    for (let line = 0; advance && line < 20 && k.story!.state().dialogue; line++) {
      k.story!.finishTyping();
      advance.click();
    }
  });
  await drawOnce(page);
  const arrows = page.locator('.kq-hunt-arrow');
  for (const label of ['Horn', 'Hund']) {
    await expect.poll(() => arrows.filter({ hasText: label }).evaluateAll((markers) =>
      markers.some((marker) => Number(getComputedStyle(marker).opacity) >= 0.99)), { timeout: ciScale(5_000) }).toBe(true);
  }
  await expectHudLayout(page, 'rear sound cues at 640×360');
  await info.attach('rear-sound-cues-640x360', { body: await page.screenshot(), contentType: 'image/png' });
});

test('667×375 touch patrol chip clears the resting stick ring', async ({ page }, info) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await boot(page, true);
  await page.evaluate(() => {
    const k = window.kq!;
    k.hunt!.setState('suspicious');
    k.step(1);
    // Inspect the resting ring in a gap between captions, when the ring is shown.
    document.querySelector('.kq-subtitles')!.replaceChildren();
  });
  await drawOnce(page);
  const stick = page.getByTestId('touch-stick-ghost');
  const chip = page.getByTestId('hunt-meter');
  await expect(stick).toBeVisible();
  await expect(chip).toBeVisible();
  await expectHudLayout(page, 'patrol with resting stick at 667×375');
  await info.attach('patrol-stick-667x375', { body: await page.screenshot(), contentType: 'image/png' });
});

test.describe('touch, widest chip', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 667, height: 375 } });

  test('the widest growl chip stays clear of Kastanie, the stick and the touch buttons', async ({ page }, info) => {
    test.setTimeout(ciScale(180_000));
    await boot(page, true);
    await page.evaluate(() => {
      const k = window.kq!;
      k.hunt!.setState('suspicious');
      k.step(1);
    });
    expect(await meterState(page)).toMatchObject({ cue: 'growl', label: 'Knurren · 3' });
    // The crouch growl („Knurren · ducken · {s}“, hunt.meter.growl.crouch) comes with the chapter
    // patrols on main and is not part of this branch's strings, so the state API cannot produce it
    // here: the label is set in the DOM. It is about 50 px wider than „Knurren · 3“ (train 34, the
    // Zwinger patrol at 667×375: the chip ran 13 px under Kastanie).
    const widest = 'Knurren · ducken · 3';
    const sizes = [
      { width: 568, height: 320 }, { width: 667, height: 375 }, { width: 710, height: 400 },
      { width: 740, height: 360 }, { width: 844, height: 390 },
    ];
    // With the growl's caption up (the stick hint steps back, the chip takes the bottom band) and
    // with the captions cleared (the resting stick hint is back, the chip goes above it).
    for (const captions of [true, false]) {
      if (!captions) await page.evaluate(() => document.querySelector('.kq-subtitles')!.replaceChildren());
      for (const size of sizes) {
        await page.setViewportSize(size);
        await page.evaluate(() => new Promise<void>((ready) => requestAnimationFrame(() => requestAnimationFrame(() => ready()))));
        await drawOnce(page);
        const where = `${size.width}×${size.height}, captions=${captions}`;
        await expect(page.locator('.kq-t-btn.throw'), `the touring player carries chestnuts at ${where}`).toBeVisible();
        const geometry = await page.evaluate((text) => {
          const chip = document.querySelector<HTMLElement>('[data-testid="hunt-meter"]')!;
          chip.querySelector('.kq-court-label')!.textContent = text;
          const rect = (el: Element) => {
            const r = el.getBoundingClientRect();
            return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom) };
          };
          const a = chip.getBoundingClientRect();
          const over: string[] = [];
          // the touch controls, plus the vitals, captions, radio band and map the chip shares the screen with
          for (const el of document.querySelectorAll(['.kq-touch .kq-t-btn', '.kq-t-stick', '.kq-t-stick-ghost',
            '.kq-dock-vitals > *', '.kq-oil', '.kq-stance', '.kq-subtitles .line', '.kqs-dlg.kqs-show .kqs-dlg-body',
            '.kq-minimap', '.kq-compass-clip'].join(', '))) {
            if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
            const b = el.getBoundingClientRect();
            if (b.width === 0 || b.height === 0) continue;
            if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top)
              over.push(`${el.getAttribute('class')} ${JSON.stringify(rect(el))}`);
          }
          return { label: chip.querySelector('.kq-court-label')!.textContent, chip: rect(chip),
            throw: rect(document.querySelector('.kq-t-btn.throw')!), over };
        }, widest);
        await info.attach(`widest-growl-chip-${size.width}x${size.height}-captions-${captions}.json`, {
          body: JSON.stringify(geometry), contentType: 'application/json',
        });
        expect(geometry.label).toBe(widest);
        expect.soft(geometry.over, `chip ${JSON.stringify(geometry.chip)} at ${where}`).toEqual([]);
        // 568×320 has overlaps of its own in this staged scene (radio band, compass, minimap and the
        // growl caption), independent of the chip; there the chip is checked by the list above only.
        if (size.width > 600) await expectHudLayout(page, `widest growl chip at ${where}`);
        if (size.width === 667 || size.width === 710) {
          await info.attach(`widest-growl-chip-${size.width}x${size.height}-captions-${captions}`, {
            body: await page.screenshot({ timeout: ciScale(60_000) }), contentType: 'image/png',
          });
        }
      }
    }
  });
});
