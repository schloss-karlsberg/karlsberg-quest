import { logicParams } from './helpers/campaign';
import { expect, test } from '@playwright/test';
import { logicPage } from './helpers/logic-page';
import { ciScale, reviewShots } from './helpers/ci';
import { stepToCard } from './helpers/cards';
import { trackErrors } from './helpers/common';
import { boot, clues, payloads, playK2, settle, shiftAt, story } from './helpers/k2';
import { putAwayPages, qs } from './helpers/prolog';

/**
 * Chapter 2 "Die Flucht" (content/story/02-kapitel-2.story.json, bible 03-kapitel-2), played
 * headless through window.kq with the real content packs. The playthrough lives in
 * e2e/helpers/k2.ts (shared with e2e/campaign.spec.ts).
 *
 * A second test: caught by the hunt → the present at anchor B; nothing is lost (finds and the
 * quest stay), anchor B leads straight back and the horn sounds again.
 *
 * Screenshots: test-results/screens/ch-k2-*.png.
 */
test('chapter 2: Die Flucht, played through', async ({ page }) => {
  test.setTimeout(ciScale(2_700_000)); // headless software GL: the 1280×720 pictures take a while
  const errors = trackErrors(page);
  await boot(page, `./?notitle&nosave&fresh&${logicParams}`);
  await playK2(page, { shots: reviewShots });
  expect(errors).toEqual([]);
});

test('chapter 2: leaving during the departure opens the gate choice without discovering the echo', async ({ page }) => {
  await logicPage(page);
  await boot(page);
  const departure = 'clue.k2.fackeln';
  await page.evaluate(() => {
    const k = window.kq!;
    k.story!.goto('k2', 'k2_8');
    k.setEra('1793-02');
    k.teleport(1222, -1118, 270, 0);
    k.step(4);
    k.story!.flush();
    // arriving in 1793 starts the chapter's oil meter, which lights the lantern (k2-oel): put it
    // out only now, so the departure is left standing in the dark
    k.lantern!.toggle(false);
  });
  expect(await page.evaluate(() => window.kq!.state().flags['lanternLit'])).toBe(false);
  expect(await page.evaluate(() => window.kq!.chronik!.echo().id)).toBe(departure);
  expect(await page.evaluate(() => window.kq!.story!.choice())).toBeNull();
  expect(await payloads(page, 'story:choice')).toEqual([]);

  await page.evaluate(() => {
    const k = window.kq!;
    k.setEra('today');
    k.step(4);
  });
  expect(await payloads(page, 'echo:end')).toContainEqual({ id: departure, aborted: true });
  expect(await page.evaluate(() => window.kq!.story!.choice())).toBe('k2.tor');
  expect(await payloads(page, 'story:choice')).toEqual([]);
  await page.evaluate(() => {
    const k = window.kq!;
    k.story!.choose(1);
    k.step(4);
  });
  expect(await payloads(page, 'story:choice')).toContainEqual({ id: 'k2.tor', option: 'dunkel' });
  expect((await story(page)).beat).toBe('k2_9');
  expect(await clues(page)).not.toContain(departure);
});

test('chapter 2: caught in the hunt → home, nothing lost, anchor B back into the hunt', async ({ page }) => {
  await logicPage(page);
  test.setTimeout(ciScale(600_000));
  const errors = trackErrors(page);
  await boot(page);
  await page.evaluate(() => {
    const k = window.kq!;
    k.story!.goto('k2', 'k2_10');
    k.step(4);
  });
  await stepToCard(page, '[data-testid="story-card"]', 'absent');
  await page.evaluate(() => {
    const k = window.kq!;
    // as if played: the Wachbuch read → anchor B free; Jost's quest taken
    k.chronik!.examine('clue.k2.wachbuch');
    k.ctx.ui.modals.closeAll();
    k.quests!.offer('q.k2.parforce');
    k.quests!.accept('q.k2.parforce');
    k.step(10);
  });
  expect(await page.evaluate(() => window.kq!.state().flags['k2.anker_b'])).toBe(true);
  await shiftAt(page, 1222, -1118, 270);
  expect((await story(page)).era).toBe('1793-02');
  await page.evaluate(() => {
    const k = window.kq!;
    for (let i = 0; i < 160 && !k.hunt!.state(); i++) {
      k.step(15);
      k.story!.finishTyping();
    }
  });
  expect(await page.evaluate(() => window.kq!.hunt!.mode()?.mode)).toBe('parforce');
  // out on the terrace, standing still: they get you
  await page.evaluate(() => {
    const k = window.kq!;
    k.teleport(1225, -1068, 270, 0);
    for (let i = 0; i < 200 && !k.hunt!.state()?.caught; i++) k.step(15);
  });
  expect(await page.evaluate(() => window.kq!.hunt!.state()?.caught)).toBeTruthy();
  await page.evaluate(() => {
    const k = window.kq!;
    for (let i = 0; i < 60 && k.story!.state().era !== 'today'; i++) k.step(10);
    k.step(200);
  });
  const s = await story(page);
  expect(s.era).toBe('today');
  expect(s.beat).toBe('k2_10');
  expect(await clues(page)).toContain('clue.k2.wachbuch'); // nothing is lost any more
  expect(await qs(page, 'q.k2.parforce')).toBe('active');
  expect(s.objective).toMatchObject({ id: 'k2.heim', x: 1222, z: -1118 });
  // The return restores the chase at the parterre without another conversation or a walk.
  await page.evaluate(() => window.kq!.ctx.ui.modals.closeAll());
  await shiftAt(page, 1222, -1118, 270);
  const retry = await page.evaluate(() => {
    const k = window.kq!;
    k.step(120);
    const { x, z } = k.ctx.player.position;
    return { x, z, mode: k.hunt!.mode()?.mode, objective: k.story!.state().objective, lead: k.quests!.lead() };
  });
  expect(Math.hypot(retry.x - 1272, retry.z + 968)).toBeLessThan(8);
  expect(retry.mode).toBe('parforce');
  expect(retry.objective?.id).toBe('k2.parterre');
  expect(retry.lead?.label).toBe(retry.objective?.text);
  expect((await payloads(page, 'hunt:start')).length).toBe(2);
  expect(errors).toEqual([]);
});

test('frost patrol: the catch is explained and every indicator leads back to the Parkzaun', async ({ page }) => {
  await logicPage(page);
  test.setTimeout(ciScale(300_000));
  const errors = trackErrors(page);
  const wakeLine = 'laub.k2.patrouille-gestellt';
  await page.addInitScript(() => {
    window.AudioContext = class extends AudioContext {
      constructor(options?: AudioContextOptions) {
        const silentOptions = { ...options, sinkId: { type: 'none' } };
        super(silentOptions);
      }
    };
  });
  await boot(page);
  await page.evaluate(() => window.kq!.ctx.audio.unlock());
  const voice = () => page.evaluate(() => window.kq!.story!.voice.stats());
  await expect.poll(async () => (await voice()).ctx).toBe('running');
  await settle(page, 30);
  await shiftAt(page, 1680, -400, 270);
  await page.evaluate(() => {
    const k = window.kq!;
    k.teleport(1674, -405.5);
    k.chronik!.examine('clue.k2.zaun');
    k.ctx.ui.modals.closeAll();
    k.teleport(1500, -542);
    k.step(15);
    k.story!.flush();
    k.step(15);
  });
  // The fence page queued by examine opens once the player has moved on. Put it away now: a page
  // that opened during the catch would pause the game (and Laub's recording) under the curtain.
  await putAwayPages(page);
  await page.evaluate((id) => window.kq!.story!.voice.preload([id]), wakeLine);
  await expect.poll(() => page.evaluate((id) => window.kq!.story!.voice.cached(id), wakeLine),
    { timeout: ciScale(30_000) }).toBe(true);
  await page.evaluate(() => {
    const k = window.kq!;
    k.hunt!.catch();
    for (let i = 0; i < 20 && !document.querySelector('.kqs-curtain.kqs-down'); i++) k.step(10);
  });
  await expect(page.getByTestId('story-curtain')).toContainText('Die Hunde haben dich gestellt.');
  await page.evaluate(() => {
    const k = window.kq!;
    for (let i = 0; i < 30 && k.ctx.era.current !== 'today'; i++) k.step(10);
    k.teleport(1647, -404);
    k.step(12);
  });
  expect(await payloads(page, 'dialogue:say')).toContainEqual(expect.objectContaining({ id: wakeLine }));
  await expect.poll(() => page.evaluate(() => window.kq!.story!.shown())).toContain(wakeLine);
  // The clip starts in the same step as the line (or when a pause lifts): read the state, with
  // what explains a miss (a page or menu pausing the game, a murmured line, the audio context).
  const heard = await page.evaluate(() => {
    const k = window.kq!;
    const { lastClip, clips, murmured, playing, ctx } = k.story!.voice.stats();
    return { lastClip, clips, murmured, playing, ctx, modals: k.ctx.ui.modals.count, pause: [...k.ctx.pause.reasons],
      line: k.story!.state().dialogue?.id ?? null };
  });
  expect(heard.lastClip, JSON.stringify(heard)).toBe(wakeLine);
  await expect(page.getByTestId('objective')).toContainText('Parkzaun');
  const lead = await page.evaluate(() => {
    const k = window.kq!;
    const { objectiveTarget, waymark } = k.ctx.ui.hud;
    const t = document.querySelector<HTMLElement>('[data-testid="quest-tracker"]')!.dataset;
    return { objectiveTarget, map: k.travel!.state().goal, world: waymark.target, tracker: { x: Number(t.tx), z: Number(t.tz) },
      player: { x: k.ctx.player.position.x, z: k.ctx.player.position.z },
      compass: k.quests!.markers().filter(({ id }) => id === 'kqq:obj') };
  });
  expect(lead.objectiveTarget).toMatchObject({ x: lead.world?.x, z: lead.world?.z });
  expect(lead.map).toEqual(lead.objectiveTarget);
  expect(lead.world?.x).toBeCloseTo(lead.tracker.x, 1);
  expect(lead.world?.z).toBeCloseTo(lead.tracker.z, 1);
  expect(lead.compass).toHaveLength(1);
  const bearing = Math.atan2(lead.world!.x - lead.player.x, lead.player.z - lead.world!.z) * 180 / Math.PI;
  expect(lead.compass[0]?.bearing).toBe(Math.round((bearing + 360) % 360));
  await shiftAt(page, 1680, -400, 270);
  expect((await story(page)).era).toBe('1793-02');
  await expect(page.locator('[data-testid="dialogue"].kqs-show').filter({ hasText: 'Die Hunde haben Sie gestellt' })).toHaveCount(0);
  expect(errors).toEqual([]);
});
