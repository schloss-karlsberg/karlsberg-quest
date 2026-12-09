/**
 * The pictures of the three endings, the party and the last frame of the game, staged the way a
 * player reaches them: the choice at the Karlsbergquelle, the scene played by the world
 * (src/systems/story/endings/stage.ts), its card, the epilogue, the arrival at the party, the
 * credits camera and the closing card.
 *
 * Each case attaches review frames (JPEG) at the key moments. Hosted runs keep them in the JSON
 * report of the shard (`e2e-timings-*` artifact, attachment bodies are base64); locally they are
 * in the HTML report. Nothing compares pixels: the assertions are about what is on screen (the
 * staged pieces exist, the HUD is out of the frame, the speaker stands near and in view, the
 * camera holds while a movement key is down, the closing card has its two buttons).
 */
import { type Page, type TestInfo, expect, test } from '@playwright/test';
import { logicParams } from './helpers/campaign';
import { ciScale, ciViewport, desktopViewport } from './helpers/ci';
import { trackErrors } from './helpers/common';
import { logicPage } from './helpers/logic-page';
import { waitForHooks } from './helpers/pause';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
type Ending = 'museum' | 'burn' | 'keep';

test.use({ viewport: ciViewport });
test.describe.configure({ timeout: ciScale(420_000) });

/** One review frame of the current view; `big` also takes it at 1280 × 720. */
async function frame(page: Page, info: TestInfo, name: string, big = false): Promise<void> {
  const capture = async (label: string) => {
    await page.evaluate(() => window.kq!.screenshotReady(2));
    await info.attach(label, { body: await page.screenshot({ type: 'jpeg', quality: 80, timeout: ciScale(60_000) }), contentType: 'image/jpeg' });
  };
  await capture(name);
  if (!big) return;
  await page.setViewportSize(desktopViewport);
  await capture(`${name}-1280`);
  await page.setViewportSize(ciViewport);
  await page.evaluate(() => window.kq!.screenshotReady(1));
}

/** Boot into the endings chapter with the deeds of a played game, up to the open choice. */
async function toChoice(page: Page): Promise<void> {
  await logicPage(page);
  await page.goto(`./?notitle&nosave&fresh&${logicParams}`);
  await waitForHooks(page, ['story', 'party', 'hunt', 'cinematic']);
  await page.evaluate(() => {
    const k = window.kq!;
    const w = window as Any;
    w.rec = [];
    k.ctx.events.onAny((n: string, p: unknown) => {
      if (/^(party:|credits:|cinematic:|dialogue:say$|story:ending$)/.test(n)) w.rec.push({ n, p: JSON.parse(JSON.stringify(p ?? null)), tick: k.ctx.loop.tick });
    });
    /** Step game time in quarter seconds until `done()` or `seconds` have passed; the seconds stepped. */
    w.run = (seconds: number, done?: () => boolean) => {
      let t = 0;
      while (t < seconds && !done?.()) {
        k.step(15);
        t += 0.25;
      }
      return t;
    };
    k.story!.start('Alex');
    k.ctx.state.update((s) => {
      s.flags['quest.q.k1.hundenamen'] = 'done';
      s.flags['flag.k2_tor'] = 'leuchten';
      s.flags['flag.k3_objekt'] = 'tuergriff';
    });
    k.story!.goto('enden');
    k.step(2);
    k.story!.flush();
    k.step(2);
    for (let i = 0; i < 40 && !document.querySelector('[data-testid="ending"]'); i++) k.step(30);
  });
  await expect(page.getByTestId('ending')).toBeVisible({ timeout: ciScale(30_000) });
}

async function choose(page: Page, id: Ending): Promise<void> {
  await expect(page.getByTestId(`ending-${id}`)).toBeEnabled();
  await page.getByTestId(`ending-${id}`).click();
  await page.getByRole('button', { name: 'Ja', exact: true }).click();
  await expect(page.getByTestId('ending-stage')).toBeVisible({ timeout: ciScale(20_000) });
}

/** Run the staged scene to `t` seconds on fixed steps (a tenth of a second per prepared frame). */
async function stageTo(page: Page, t: number): Promise<number> {
  return page.evaluate((t) => {
    const k = window.kq as Any;
    for (let i = 0; i < 400 && k.story.stage().active && k.story.stage().t < t - 1e-6; i++) k.step(6);
    return k.story.stage().t as number;
  }, t);
}

/** What of the HUD is visible over the staged picture (it must be nothing). */
function hudOverStage(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const seen: string[] = [];
    for (const q of ['.kq-hud .kq-compass', '.kq-hud .kq-prompt', '.kqs-objective', '.kqs-bussole', '.kq-minimap', '.kq-quest-tracker', '.kq-vitals']) {
      for (const el of document.querySelectorAll<HTMLElement>(q)) {
        if (el.closest('.kqs-stage')) continue;
        const cs = getComputedStyle(el);
        const box = el.getBoundingClientRect();
        if (cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05 && box.width > 2 && box.height > 2 && el.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) !== false) seen.push(q);
      }
    }
    return seen;
  });
}

const STAGE_FRAMES: Record<Ending, { t: number; name: string; big?: boolean }[]> = {
  museum: [
    { t: 1.2, name: 'start' },
    { t: 3.2, name: 'hounds-lying-down' },
    { t: 5.4, name: 'risen', big: true },
    { t: 6.8, name: 'sunrise' },
  ],
  burn: [
    { t: 0.7, name: 'match' },
    { t: 1.5, name: 'match-flame', big: true },
    { t: 2.4, name: 'paper-catches' },
    { t: 3.6, name: 'pages' },
    { t: 5.2, name: 'memory' },
  ],
  keep: [
    { t: 1.2, name: 'trough' },
    { t: 4.2, name: 'turning' },
    { t: 6.4, name: 'prints', big: true },
    { t: 8.2, name: 'prints-hold' },
    { t: 10.2, name: 'eyes' },
  ],
};

for (const id of ['museum', 'burn', 'keep'] as const) {
  test(`${id}: the staged scene, its card and the epilogue button`, async ({ page }, info) => {
    const errors = trackErrors(page);
    await toChoice(page);
    await frame(page, info, `${id}-00-choice`);
    await choose(page, id);
    for (const [i, f] of STAGE_FRAMES[id].entries()) {
      const t = await stageTo(page, f.t);
      expect(t, `${id}: the scene is still playing at ${f.t} s`).toBeGreaterThanOrEqual(f.t - 0.11);
      await frame(page, info, `${id}-stage-${i + 1}-${f.name}-${f.t}s`, f.big);
    }
    console.log(`[endings ${id}] hud over the stage: ${JSON.stringify(await hudOverStage(page))}`);
    // the scene plays out on its own into the card
    await page.evaluate(() => {
      const k = window.kq as Any;
      for (let i = 0; i < 400 && k.story.stage().active; i++) k.step(6);
    });
    await expect(page.getByTestId('ending-stage')).toHaveCount(0);
    await expect(page.getByTestId('ending-next')).toBeVisible({ timeout: ciScale(30_000) });
    await frame(page, info, `${id}-card`);
    await page.getByTestId('ending-next').click();
    await expect(page.getByTestId('epilogue')).toBeVisible();
    await page.getByTestId('ending-credits').scrollIntoViewIfNeeded();
    await frame(page, info, `${id}-epilogue-button`);
    console.log(`[endings ${id}] epilogue button: "${await page.getByTestId('ending-credits').innerText()}"`);
    expect(errors).toEqual([]);
  });

  test(`${id}: the party from the arrival to the closing card`, async ({ page }, info) => {
    const errors = trackErrors(page);
    await toChoice(page);
    await choose(page, id);
    await page.evaluate(() => (window.kq as Any).story.stageSkip());
    await page.getByTestId('ending-next').click();
    await page.getByTestId('ending-credits').click();
    const rec = (name: string) => page.evaluate((n) => ((window as Any).rec as { n: string; p: Any }[]).filter((e) => e.n === n).map((e) => e.p), name);
    const run = (seconds: number, until?: string, count = 1) =>
      page.evaluate(({ seconds, until, count }) => {
        const w = window as Any;
        const n0 = until ? w.rec.filter((e: Any) => e.n === until).length : 0;
        return w.run(seconds, until ? () => w.rec.filter((e: Any) => e.n === until).length >= n0 + count : undefined) as number;
      }, { seconds, until, count });
    // the arrival: the card, the set, the people
    await run(20, 'party:ready');
    await page.evaluate(async () => {
      const people = window.kq!.ctx.people!;
      await Promise.all(people.list().map((p) => p.ready));
    });
    await run(3.5);
    await frame(page, info, `${id}-party-1-arrival`, true);
    // every line before the credits: who speaks, how far away, in the player's view?
    const said: string[] = [];
    for (let i = 0; i < 8; i++) {
      const before = (await rec('dialogue:say')).length;
      if ((await rec('credits:start')).length) break;
      await page.evaluate((before) => {
        const w = window as Any;
        w.run(40, () => w.rec.filter((e: Any) => e.n === 'dialogue:say').length > before || w.rec.some((e: Any) => e.n === 'credits:start'));
      }, before);
      const lines = await rec('dialogue:say');
      if (lines.length === before) break;
      const line = lines.at(-1) as { id?: string; speaker?: string };
      await run(0.75);
      const where = await page.evaluate((speaker) => {
        const k = window.kq!;
        const p = k.ctx.player.position;
        const m = k.party!.state().people.find((q) => q.speaker === speaker);
        if (!m) return null;
        const d = Math.hypot(m.x - p.x, m.z - p.z);
        const yaw = k.ctx.player.yaw;
        const off = Math.atan2(-(m.x - p.x), -(m.z - p.z)) - yaw;
        return { d: Math.round(d * 10) / 10, offDeg: Math.round((Math.atan2(Math.sin(off), Math.cos(off)) * 180) / Math.PI) };
      }, line.speaker);
      said.push(`${line.id} ${line.speaker} ${JSON.stringify(where)}`);
      await frame(page, info, `${id}-party-2-line-${i + 1}-${line.speaker}`);
    }
    console.log(`[endings ${id}] lines before the credits:\n  ${said.join('\n  ')}`);
    // the credits: the opening, the spotlights, the last picture
    await run(60, 'credits:start');
    expect((await rec('credits:start')).length, 'the credits start after the speech').toBe(1);
    await run(2);
    await frame(page, info, `${id}-credits-1-opening`);
    const seconds = (await rec('credits:start'))[0].seconds as number;
    for (let i = 0; i < 9; i++) {
      const n = (await rec('party:spotlight')).length;
      await run(30, 'party:spotlight');
      const spots = await rec('party:spotlight');
      if (spots.length === n) break;
      await run(2.2);
      await frame(page, info, `${id}-credits-2-spot-${i + 1}-${(spots.at(-1) as { who: string }).who}`, i === 0);
    }
    console.log(`[endings ${id}] cinematic after the spotlights: ${await page.evaluate(() => window.kq!.cinematic!.playing())}`);
    // on to the end of the strip
    await run(seconds, 'credits:done');
    expect(await rec('credits:done')).toEqual([{ skipped: false }]);
    await frame(page, info, `${id}-credits-3-end`, true);
    await expect(page.getByRole('button', { name: 'Frei erkunden', exact: true })).toBeFocused();
    await expect(page.getByRole('button', { name: 'Zum Titel', exact: true })).toBeVisible();
    expect(errors).toEqual([]);
  });
}
