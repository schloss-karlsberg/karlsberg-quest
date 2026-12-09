import { applyCampaignHud } from './helpers/campaign-hud';
import { expectHudLayout } from './helpers/hud-layout';
import { expect, test } from '@playwright/test';
import { layoutIssues, longestShippedHudText } from '../tests/fixtures/phone-layout';
import { dismissRadio, drawOnce, logicPage } from './helpers/logic-page';
import { openPause, waitForHooks } from './helpers/pause';

test('compact keyboard HUD boxes fit at 640×360 and 800×450', async ({ page }, info) => {
  const sizes = [{ width: 640, height: 360 }, { width: 800, height: 450 }];
  await page.setViewportSize(sizes[0]!);
  await logicPage(page);
  await page.goto('./?notitle&nosave&fresh&manual&holdvisuals&q=low&placeholder');
  await waitForHooks(page, ['story', 'combat', 'travel', 'progression']);
  await page.evaluate(() => {
    const k = window.kq!;
    k.ctx.settings.update((s) => (s.touchControls = 'off'), 'touchControls');
    k.ctx.settings.update((s) => (s.reducedMotion = true), 'reducedMotion');
    k.setEra('1789');
    k.teleport(1059.3, -833.1);
    k.ctx.ui.hud.setBulletTime(false);
  });
  await expect(page.locator('html[data-kq-touch]')).toHaveCount(0);

  await applyCampaignHud(page, 'k4/k4_2');
  const hud = '.kq-compass-clip, .kq-era-label, .kq-dock-vitals, .kq-minimap';
  const fit = async (state: string, required: string[], others = hud) => {
    for (const size of sizes) {
      await page.setViewportSize(size);
      await drawOnce(page);
      await page.evaluate(() => new Promise<void>((ready) => requestAnimationFrame(() => requestAnimationFrame(() => ready()))));
      await expectHudLayout(page, `${state} at ${size.width}×${size.height}`);
      if (state === 'walking with a quest tracker' || state === 'dialogue with controls and sound captions') {
        await info.attach(`${state} ${size.width}x${size.height}`, { body: await page.screenshot(), contentType: 'image/png' });
      }
      for (const box of required) await expect(page.locator(box).first(), state).toBeVisible();
      const selectors = [others, ...required].filter(Boolean).join(', ');
      const issues = await page.evaluate(layoutIssues, {
        selectors,
        geometryOnly: true,
        inset: { top: 0, right: 0, bottom: 0, left: 0 },
      });
      const boxes = issues.length ? await page.locator(selectors).evaluateAll((elements) => elements
        .filter((element) => element.checkVisibility())
        .map((element) => {
          const { left, top, right, bottom } = element.getBoundingClientRect();
          return [element.getAttribute('data-testid') ?? element.className, ...[left, top, right, bottom].map(Math.round)];
        })) : [];
      expect.soft(issues,
        `${state} at ${size.width}×${size.height} ${boxes.length ? JSON.stringify(boxes) : ''}`.trim()).toEqual([]);
    }
  };

  const text = longestShippedHudText();
  await page.evaluate(({ objective }) => {
    const { hud } = window.kq!.ctx.ui;
    const goal = document.createElement('div');
    goal.className = 'kqs-objective kqs-show layout-goal';
    goal.textContent = objective;
    hud.stack(goal, 30);
    const tracker = document.createElement('div');
    tracker.className = 'kqq-tracker layout-tracker';
    tracker.innerHTML = '<div class="kqq-tq kqq-main"><div class="kqq-tq-title">Der Steinbruch</div><div class="kqq-to"><span class="kqq-box"></span>Am Nordende der Orangerie nach Westen den Hang hinab</div></div>';
    tracker.style.display = 'none';
    hud.stack(tracker, 35);
  }, text);
  await fit('walking with a story objective', ['.layout-goal']);
  await page.evaluate(() => {
    document.querySelector('.layout-goal')!.remove();
    const tracker = document.querySelector<HTMLElement>('.layout-tracker')!;
    tracker.style.display = '';
  });
  await fit('walking with a quest tracker', ['.layout-tracker']);

  const clearCaptions = await page.evaluateHandle(({ radio }) => {
    const k = window.kq!;
    const { events, ui } = k.ctx;
    events.emit('dialogue:say', { speaker: 'laub', text: radio, priority: 'now', ms: 600_000 });
    k.story!.finishTyping();
    ui.hud.prompt('E', 'Hinter der zweiten Wäscheleine nachsehen', 'desktop-layout');
    ui.hud.showClickToPlay(true);
    const ambient = ui.hud.ambientCaption('[Wind rauscht in den Baumwipfeln.]', 600_000);
    const sound = ui.hud.subtitle(null, '[Ein hoher, reiner Ton aus der Bussole.]', 600_000);
    return () => { ambient(); sound(); };
  }, text);
  await fit('dialogue with controls and sound captions',
    ['.kqs-dlg.kqs-show', '.kq-prompt.show', '.kq-click-to-play', '.kq-subtitles']);
  await page.evaluate(() => window.kq!.ctx.ui.hud.setBulletTime(true));
  await fit('dialogue, Bullet-Time and sound captions', ['.kqs-dlg.kqs-show', '.kq-bullet-time', '.kq-subtitles']);
  await page.evaluate(() => {
    const k = window.kq!;
    k.story!.finishTyping();
    document.querySelector<HTMLButtonElement>('.kqs-skip')!.click();
    k.ctx.ui.hud.prompt(null, undefined, 'desktop-layout');
    k.ctx.ui.hud.setBulletTime(false);
    k.ctx.ui.hud.showClickToPlay(false);
    document.querySelector('.layout-tracker')!.remove();
    k.ctx.ui.feedback('Heimkehr ist hier gerade nicht möglich.', 600_000);
  });
  await fit('notice and sound captions', ['.kq-action-notice', '.kq-subtitles']);
  await page.evaluate(() => {
    window.kq!.ctx.ui.actionNotices.clear();
    window.kq!.ctx.ui.hud.setBulletTime(true);
  });
  await fit('Bullet-Time and sound captions', ['.kq-bullet-time', '.kq-subtitles']);
  await clearCaptions.evaluate((clear) => clear());
  await clearCaptions.dispose();

  const clearSmoke = await page.evaluateHandle(() => {
    const { ui, events } = window.kq!.ctx;
    events.emit('dialogue:say', { speaker: 'laub', text: 'Der Rauch füllt den ganzen Saal.', priority: 'now', ms: 600_000 });
    ui.hud.prompt('E', 'Die Tür öffnen', 'desktop-smoke');
    const gauge = document.querySelector('.kq-fx-gauge.smoke')!;
    gauge.classList.remove('off');
    const caption = ui.hud.subtitle(null, 'Rauch steigt auf. Geh an die frische Luft und geh in die Hocke, um im Rauch länger durchzuhalten.', 600_000);
    return () => {
      gauge.classList.add('off');
      caption();
      ui.hud.prompt(null, undefined, 'desktop-smoke');
      window.kq!.story!.finishTyping();
      document.querySelector<HTMLButtonElement>('.kqs-skip')!.click();
    };
  });
  await fit('smoke gauge and full caption', ['.kq-fx-gauge.smoke .kq-fx-gauge-tube', '.kq-fx-gauge.smoke .kq-fx-gauge-label', '.kq-subtitles .line']);
  await clearSmoke.evaluate((clear) => clear());
  await clearSmoke.dispose();

  await page.evaluate(() => window.kq!.travel!.map(true));
  await expect(page.getByTestId('minimap')).toBeHidden();
  await fit('map', ['.kqt-map-modal', '[data-testid="travel-map-canvas"]', '.kqt-map-side'], '');
  await page.evaluate(() => window.kq!.travel!.map(false));
  await openPause(page);
  await fit('Pause', ['[data-testid="pause-menu"]', '.kq-pause .kq-menu button', '.kq-pause .close'], '');
  await page.evaluate(() => window.kq!.ctx.ui.modals.closeAll());

  await page.evaluate(() => {
    const k = window.kq!;
    k.ctx.ui.hud.setBulletTime(false);
    k.setEra('1793-02');
    k.teleport(1452, -640, 330, -7);
    k.combat!.god(true);
    k.combat!.spawn('pikeur', { boss: true, dist: 13, group: 'desktop-layout' });
    k.combat!.freeze(true);
    k.step(30);
    k.ctx.ui.hud.subtitle(null, '[Der Pikeur reißt das Pferd herum.]', 600_000);
    const telegraph = document.createElement('span');
    telegraph.textContent = 'Der Pikeur reißt das Pferd herum – Anritt!';
    telegraph.className = 'boss';
    document.querySelector('.kqc-tell')!.append(telegraph);
  });
  await fit('fight with a boss band and captions',
    ['[data-testid="combat-boss"]', '.kqc-tell', '.kq-subtitles']);

  // Review of PR #205: with a radio line up, the telegraph and two sound captions overlapped.
  await dismissRadio(page);
  await page.evaluate(() => {
    const k = window.kq!;
    k.ctx.ui.hud.subtitle(null, '[Ein hoher, reiner Ton aus der Bussole.]', 600_000);
    k.ctx.events.emit('dialogue:say', {
      speaker: 'laub', priority: 'now', ms: 600_000,
      text: 'Angeblich heißt dort heute sogar eine Straße nach ihm. Nachgeguckt habe ich es nicht, aber das wird schon stimmen.',
    });
    k.step(1);
    k.story!.finishTyping();
  });
  await fit('fight with a radio line, a telegraph and two sound captions',
    ['[data-testid="combat-boss"]', '.kqc-tell', '.kqs-dlg.kqs-show', '.kq-subtitles']);

  await page.evaluate(() => {
    const k = window.kq!;
    const band = document.querySelector('.kqc-tell')!;
    const telegraph = band.querySelector('span')!;
    telegraph.remove();
    k.ctx.ui.feedback('Heimkehr ist hier gerade nicht möglich.', 600_000);
    k.ctx.ui.hud.showClickToPlay(true);
    k.ctx.ui.hud.subtitle('Laub', 'Der Anritt beginnt. Weicht seitlich aus und haltet Abstand!', 600_000);
    telegraph.replaceChildren(
      'Der Pikeur reißt das Pferd herum',
      document.createElement('br'),
      'Gleich setzt er zum Anritt an!',
    );
    band.append(telegraph);
  });
  await fit('fight with radio, a two-line telegraph, a caption, a notice and the mouse hint',
    ['[data-testid="combat-boss"]', '.kqc-tell', '.kqs-dlg.kqs-show', '.kq-subtitles > div:not(.kq-sub-sound) .line', '.kq-action-notice', '.kq-click-to-play']);
  // Review of PR #209: the one-row radio card shows a whole line of its text, not the speaker head
  // over half a line.
  const row = await page.evaluate(() => {
    const body = document.querySelector('.kqs-dlg.kqs-show .kqs-dlg-body')!.getBoundingClientRect();
    const text = document.querySelector('.kqs-dlg.kqs-show .kqs-dlg-text')!;
    const range = document.createRange();
    range.selectNodeContents(text);
    const first = range.getClientRects()[0]!;
    return { top: first.top - body.top, bottom: body.bottom - first.bottom };
  });
  expect(row.top).toBeGreaterThanOrEqual(0);
  expect(row.bottom).toBeGreaterThanOrEqual(0);
});

test('vestibule room name fits before the compass at 900×520', async ({ page }, info) => {
  await page.setViewportSize({ width: 900, height: 520 });
  await logicPage(page);
  await page.goto('./?notitle&nosave&fresh&manual&holdvisuals&q=low&placeholder');
  await waitForHooks(page, ['interiors', 'skills']);
  const entered = await page.evaluate(() => {
    const k = window.kq!;
    k.ctx.settings.update((s) => (s.touchControls = 'off'), 'touchControls');
    k.ctx.settings.update((s) => (s.reducedMotion = true), 'reducedMotion');
    k.setEra('1793-07');
    k.skills!.grant('baumeister', 1, true);
    const entered = k.interiors!.enter('B01.1.eg-vestibuel');
    k.step(2);
    // The room label samples player position on a presentation clock.
    k.ctx.loop.prepareOnce(0.25);
    k.ctx.loop.prepareOnce(0.25);
    return entered;
  });
  expect(entered).toBe(true);
  await drawOnce(page);
  const room = page.getByTestId('room-tag');
  await info.attach('vestibule-room-name-900x520', { body: await page.screenshot(), contentType: 'image/png' });
  await expect(room).toBeVisible();
  await expect(room).toHaveAttribute('data-room', 'B01.1.eg-vestibuel');
  await expect(room).toContainText('Durchgang Hof');
  const roomText = await room.locator('.kqt-room-full').evaluate((el) => {
    const style = getComputedStyle(el);
    return { ellipsis: style.textOverflow, wraps: style.whiteSpace !== 'nowrap' };
  });
  expect(roomText).toEqual({ ellipsis: 'ellipsis', wraps: false });
  const [roomBox, compassBox] = await Promise.all([room.boundingBox(), page.locator('.kq-compass-clip').boundingBox()]);
  expect(roomBox!.x + roomBox!.width).toBeLessThanOrEqual(compassBox!.x);
  await expectHudLayout(page, 'vestibule room name at 900×520');
});
