/**
 * The pictures of the three endings, the party and the last frame of the game, staged the way a
 * player reaches them: the choice at the Karlsbergquelle, the scene played by the world
 * (src/systems/story/endings/stage.ts), its card, the epilogue, the arrival at the party, the
 * credits camera and the closing card.
 *
 * One case per ending, one boot each. It attaches review frames (JPEG) at the key moments. Hosted
 * runs keep them in the JSON report of the shard (`e2e-timings-*` artifact, attachment bodies are
 * base64); locally they are in the HTML report. Nothing compares pixels: the assertions are about
 * what is on screen (the staged pieces exist and the camera looks at them, the HUD and the
 * character are out of the frame, whoever speaks at the party stands near and before the player,
 * the credits camera holds while a movement key is down, the group stands for the last picture,
 * the closing card has its text and its two buttons, reduced motion shows stills).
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

/** The game's own reduced-motion setting (the staged scenes read it; no camera flight, a steady flame). */
async function reduceMotion(page: Page): Promise<void> {
  await page.evaluate(() => window.kq!.ctx.settings.update((d) => (d.reducedMotion = true), 'reducedMotion'));
}

async function choose(page: Page, id: Ending): Promise<void> {
  await expect(page.getByTestId(`ending-${id}`)).toBeEnabled();
  await page.getByTestId(`ending-${id}`).click();
  await page.getByRole('button', { name: 'Ja', exact: true }).click();
  await expect(page.getByTestId('ending-stage')).toBeVisible({ timeout: ciScale(20_000) });
}

/**
 * Run the staged scene to `t` seconds, one fixed step per prepared frame: the pieces that run on
 * frame time (the hounds lying down, the eyes opening, the frost fading in) then keep the pace of
 * the stage's own clock, as they do in play.
 */
async function stageTo(page: Page, t: number): Promise<number> {
  return page.evaluate((t) => {
    const k = window.kq as Any;
    for (let i = 0; i < 2400 && k.story.stage().active && k.story.stage().t < t - 1e-6; i++) k.step(1);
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

/** The moments of each scene: `shot` false only reads the view (a frame costs seconds on a hosted runner). */
const STAGE_FRAMES: Record<Ending, { t: number; name: string; big?: boolean; shot?: boolean }[]> = {
  museum: [
    { t: 1.2, name: 'hounds-standing' },
    { t: 4.4, name: 'lying-down', shot: false },
    { t: 6.8, name: 'all-down-sunrise', big: true },
  ],
  burn: [
    { t: 0.4, name: 'page-before-the-match' },
    { t: 0.62, name: 'flare' },
    { t: 1.3, name: 'flame', big: true },
    { t: 2.1, name: 'paper-catches' },
    { t: 2.9, name: 'page-burning-view-lifts' },
    { t: 4.2, name: 'pages-in-the-air', shot: false },
    { t: 5.8, name: 'first-memory', shot: false },
  ],
  keep: [
    { t: 1.2, name: 'trough', shot: false },
    { t: 4.0, name: 'turning-down', shot: false },
    { t: 6.4, name: 'five-prints', big: true },
    { t: 9.0, name: 'lifting-eyes-open', shot: false },
    { t: 11.0, name: 'prints-and-eyes' },
  ],
};

/** The still of each scene with a camera move, as reduced motion shows it. */
const REDUCED_STILL: Partial<Record<Ending, { t: number; name: string }>> = {
  burn: { t: 1.4, name: 'match-still' },
  keep: { t: 5.2, name: 'prints-still' },
};

/** The staged view and what stands in it. */
function stageView(page: Page) {
  return page.evaluate(() => {
    const k = window.kq as Any;
    const cam = k.ctx.camera;
    const pl = k.ctx.player;
    const turn = Math.atan2(Math.sin(cam.rotation.y - pl.yaw), Math.cos(cam.rotation.y - pl.yaw));
    const match = k.ctx.scene.getObjectByName('ending-match');
    return {
      stage: document.documentElement.getAttribute('data-kq-stage'),
      owner: k.ctx.cinematic.cameraOwner as string | null,
      avatar: k.avatar?.state().visible as boolean | undefined,
      pitch: cam.rotation.x as number,
      turn: Math.abs(turn),
      fov: cam.fov as number,
      up: (cam.position.y - pl.position.y) as number,
      match: !!match?.visible,
      hounds: (k.hunt.tableau()?.lie.length ?? 0) as number,
    };
  });
}

// One boot per ending (a boot costs a third of a minute on a hosted runner): the staged scene, its
// card and the epilogue, the party and the closing card; then, for the two scenes with a camera
// move, the same scene again with reduced motion. Museum plays the credits to their end; the other
// two skip them by holding Enter, the way a player does, and must land on the same last picture.
for (const id of ['museum', 'burn', 'keep'] as const) {
  test(`${id}: the staged scene, the party and the closing card`, async ({ page }, info) => {
    const errors = trackErrors(page);
    const whole = id === 'museum';
    await toChoice(page);
    const fov0 = await page.evaluate(() => window.kq!.ctx.camera.fov);
    await choose(page, id);
    const views: Record<string, Awaited<ReturnType<typeof stageView>>> = {};
    for (const [i, f] of STAGE_FRAMES[id].entries()) {
      const t = await stageTo(page, f.t);
      expect(t, `${id}: the scene is still playing at ${f.t} s`).toBeGreaterThanOrEqual(f.t - 0.02);
      if (f.shot !== false) await frame(page, info, `${id}-stage-${i + 1}-${f.name}-${f.t}s`, f.big);
      const v = (views[f.name] = await stageView(page));
      // the picture is the player's own view: no character in the lens, no HUD over it
      expect(v, `${id} at ${f.t} s`).toMatchObject({ stage: id, owner: 'ending-stage' });
      expect(v.avatar, `${id} at ${f.t} s: the character is not drawn`).not.toBe(true);
      expect(await hudOverStage(page), `${id} at ${f.t} s: HUD over the picture`).toEqual([]);
    }
    console.log(`[endings ${id}] views ${JSON.stringify(views)}`);
    if (id === 'museum') {
      // five hounds before you, the camera a little above the eye and close (it used to fly 6 m up)
      expect(views['all-down-sunrise']!.hounds).toBe(5);
      expect(views['all-down-sunrise']!.up).toBeGreaterThan(2.2);
      expect(views['all-down-sunrise']!.up).toBeLessThan(3.4);
      await expect(page.getByTestId('ending-bussole')).toBeVisible();
    } else if (id === 'burn') {
      // the close-up: a narrow lens down on the page, the match in it; then the view lifts
      for (const name of ['flare', 'flame', 'paper-catches']) {
        expect(views[name]!.match, name).toBe(true);
        expect(views[name]!.fov, name).toBeLessThan(fov0 - 15);
        expect(views[name]!.pitch, name).toBeLessThan(-0.4);
      }
      expect(views['pages-in-the-air']!.fov).toBeCloseTo(fov0, 1);
      expect(views['pages-in-the-air']!.pitch).toBeGreaterThan(views['flame']!.pitch + 0.2);
      await expect(page.getByTestId('ending-memory')).toBeVisible();
    } else {
      // round and down to the prints behind you; later up along them, the eyes in the dark
      expect(views['five-prints']!.turn).toBeGreaterThan(3);
      expect(views['five-prints']!.pitch).toBeLessThan(-0.55);
      expect(views['five-prints']!.hounds).toBe(0);
      expect(views['prints-and-eyes']!.pitch).toBeGreaterThan(views['five-prints']!.pitch + 0.3);
      expect(views['prints-and-eyes']!.hounds).toBe(5);
    }
    // the scene plays out on its own into the card
    await page.evaluate(() => {
      const k = window.kq as Any;
      for (let i = 0; i < 400 && k.story.stage().active; i++) k.step(6);
    });
    await expect(page.getByTestId('ending-stage')).toHaveCount(0);
    await expect(page.getByTestId('ending-next')).toBeVisible({ timeout: ciScale(30_000) });
    expect(await page.evaluate(() => document.documentElement.hasAttribute('data-kq-stage'))).toBe(false);
    await expect.poll(async () => {
      await page.evaluate(() => window.kq!.screenshotReady(1));
      return page.evaluate(() => ({ owner: window.kq!.ctx.cinematic.cameraOwner, fov: window.kq!.ctx.camera.fov }));
    }, { timeout: ciScale(20_000) }).toEqual({ owner: null, fov: fov0 });
    await page.getByTestId('ending-next').click();
    await expect(page.getByTestId('epilogue')).toBeVisible();
    // the button says where it goes: the party (the credits roll there)
    const button = page.getByTestId('ending-credits');
    await expect(button).toHaveText('Zum Fest');
    await button.scrollIntoViewIfNeeded();
    if (whole) await frame(page, info, `${id}-epilogue-button`);
    await button.click();
    const rec = (name: string) => page.evaluate((n) => ((window as Any).rec as { n: string; p: Any }[]).filter((e) => e.n === n).map((e) => e.p), name);
    const run = (seconds: number, until?: string, count = 1) =>
      page.evaluate(({ seconds, until, count }) => {
        const w = window as Any;
        const n0 = until ? w.rec.filter((e: Any) => e.n === until).length : 0;
        return w.run(seconds, until ? () => w.rec.filter((e: Any) => e.n === until).length >= n0 + count : undefined) as number;
      }, { seconds, until, count });
    const pose = () => page.evaluate(() => {
      const p = window.kq!.ctx.player;
      return { x: p.position.x, z: p.position.z, yaw: p.yaw };
    });
    // the arrival: the card, the set, the people
    await run(20, 'party:ready');
    await page.evaluate(async () => {
      const people = window.kq!.ctx.people!;
      await Promise.all(people.list().map((p) => p.ready));
    });
    await run(2.5);
    await frame(page, info, `${id}-party-1-arrival`, id !== 'keep');
    // every line before the credits: who speaks stands near, in the group, before the player
    const said: string[] = [];
    const seen = new Set<string>();
    let lastLine = 0;
    for (let i = 0; i < 8 && !(await rec('credits:start')).length; i++) {
      const before = (await rec('dialogue:say')).length;
      await page.evaluate((before) => {
        const w = window as Any;
        w.run(40, () => w.rec.filter((e: Any) => e.n === 'dialogue:say').length > before || w.rec.some((e: Any) => e.n === 'credits:start'));
      }, before);
      const lines = await rec('dialogue:say');
      if (lines.length === before) break;
      const line = lines.at(-1) as { id?: string; speaker?: string };
      lastLine = i + 1;
      await run(0.75);
      const where = await page.evaluate((speaker) => {
        const k = window.kq!;
        const p = k.ctx.player.position;
        const people = k.party!.state().people;
        const m = people.find((q) => q.speaker === speaker);
        if (!m) return null;
        const d = Math.hypot(m.x - p.x, m.z - p.z);
        const off = Math.atan2(-(m.x - p.x), -(m.z - p.z)) - k.ctx.player.yaw;
        const near = people.filter((q) => q !== m && Math.hypot(q.x - m.x, q.z - m.z) < 3.2).length;
        return { d: Math.round(d * 10) / 10, offDeg: Math.round((Math.atan2(Math.sin(off), Math.cos(off)) * 180) / Math.PI), near };
      }, line.speaker);
      said.push(`${line.id} ${line.speaker} ${JSON.stringify(where)}`);
      // one frame per speaker who stands there
      if (where && !seen.has(line.speaker ?? '')) await frame(page, info, `${id}-party-2-line-${i + 1}-${line.speaker}`);
      seen.add(line.speaker ?? '');
      if (where) {
        // (round 26: Gerold spoke from 22 to 27 m away, Jost from 24 m at 25° off the view)
        expect(where.d, `${line.id}: metres from the player`).toBeLessThan(9);
        expect(Math.abs(where.offDeg), `${line.id}: degrees off the player's view`).toBeLessThan(25);
        expect(where.near, `${line.id}: people standing with the speaker`).toBeGreaterThanOrEqual(1);
      }
    }
    console.log(`[endings ${id}] lines before the credits:\n  ${said.join('\n  ')}`);
    expect(lastLine).toBeGreaterThanOrEqual(4);
    // the credits start while a movement key is down (the player walks in during the last line):
    // the camera way takes the game anyway, the player stands
    await page.evaluate(() => {
      const k = window.kq!;
      const w = window as Any;
      for (let i = 0; i < 400 && !w.rec.some((e: Any) => e.n === 'credits:start'); i++) k.press('KeyW', 6);
      k.press('KeyW', 30);
    });
    expect((await rec('credits:start')).length, 'the credits start after the speech').toBe(1);
    const stood = await pose();
    await page.evaluate(() => window.kq!.press('KeyW', 90));
    const still = await pose();
    expect(Math.hypot(still.x - stood.x, still.z - stood.z), 'the player stands while the camera way plays').toBeLessThan(0.05);
    expect(await page.evaluate(() => ({ playing: window.kq!.cinematic!.playing(), owner: window.kq!.ctx.cinematic.cameraOwner }))).toEqual({ playing: 'party-credits', owner: 'cinematic' });
    expect(await rec('cinematic:end')).toEqual([]);
    await expect(page.getByTestId('party-credits')).toBeVisible();
    await frame(page, info, `${id}-credits-1-opening-key-held`);
    if (whole) {
      const seconds = (await rec('credits:start'))[0].seconds as number;
      for (let i = 0; i < 9; i++) {
        const n = (await rec('party:spotlight')).length;
        await run(30, 'party:spotlight');
        const spots = await rec('party:spotlight');
        if (spots.length === n) break;
        await run(2.2);
        // the spotlight's line box stands above the crawling strip, not under it (640 × 360)
        // Measure where the box rests: a line box that has just come up slides 18 px up from below
        // over 0.35 s of wall time (story.css), and the rect includes that transform.
        const docked = await page.evaluate(async () => {
          const shown = document.querySelector('.kqs-dlg.kqs-show');
          const sliding = shown?.getAnimations().length ?? 0;
          if (shown) await Promise.allSettled(shown.getAnimations().map((a) => a.finished));
          const el = document.querySelector('.kqs-dlg.kqs-show');
          const box = el?.getBoundingClientRect();
          const strip = document.querySelector('[data-testid="party-credits"]')?.getBoundingClientRect();
          if (!el || !box || !strip || box.height <= 0) return null;
          return { overlap: Math.round(box.bottom - strip.top), why: `${el.className}; ${getComputedStyle(el).transform}; ${sliding} transition(s) awaited` };
        });
        if (docked) expect(docked.overlap, `spotlight ${i + 1}: px of the line box under the strip (${docked.why})`).toBeLessThanOrEqual(0);
        if (i === 0 || i === 8) await frame(page, info, `${id}-credits-2-spot-${i + 1}-${(spots.at(-1) as { who: string }).who}`);
      }
      expect((await rec('party:spotlight')).length, 'every spotlight played with the camera on it').toBe(9);
      expect((await rec('cinematic:end')).filter((e) => e.skipped)).toEqual([]);
      // on to the end of the strip: the last picture and the closing card
      await run(seconds, 'credits:done');
      expect(await rec('credits:done')).toEqual([{ skipped: false }]);
    } else {
      // a tap on Enter leaves the credits running; holding it for a second skips them
      await run(2);
      await page.keyboard.press('Enter');
      await run(1.25);
      expect(await rec('credits:done')).toEqual([]);
      await page.keyboard.down('Enter');
      await run(1.25);
      await page.keyboard.up('Enter');
      expect(await rec('credits:done')).toEqual([{ skipped: true }]);
    }
    const card = page.getByTestId('party-end');
    await expect(card).toBeVisible();
    await expect(card).toContainText('Ende');
    await expect(card).toContainText('Karlsberg Quest');
    await expect(card).toContainText('1777–1793');
    await expect(card).toContainText('Danke fürs Spielen');
    const explore = page.getByRole('button', { name: 'Frei erkunden', exact: true });
    await expect(explore).toBeFocused();
    await expect(page.getByRole('button', { name: 'Zum Titel', exact: true })).toBeVisible();
    const picture = await page.evaluate(() => {
      const k = window.kq!;
      const p = k.ctx.player.position;
      const people = k.party!.state().people;
      const cam = k.ctx.camera.position;
      const hud = ['.kq-hud .kq-compass', '.kqs-objective', '.kqs-bussole', '.kq-minimap'].filter((q) => {
        const el = document.querySelector<HTMLElement>(q);
        return !!el && getComputedStyle(el).visibility !== 'hidden' && el.getBoundingClientRect().width > 2 && el.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) !== false;
      });
      const box = document.querySelector('[data-testid="party-end"]')!.closest('.kq-modal')!.getBoundingClientRect();
      return {
        owner: k.ctx.cinematic.cameraOwner,
        far: people.filter((q) => Math.hypot(q.x - p.x, q.z - p.z) > 5.5).length,
        close: Math.min(...people.map((q) => Math.hypot(q.x - p.x, q.z - p.z))),
        camera: Math.hypot(cam.x - p.x, cam.z - p.z),
        avatar: (k as Any).avatar?.state().visible,
        hud,
        cardTop: box.top / innerHeight,
        attr: document.documentElement.getAttribute('data-kq-party-end'),
      };
    });
    console.log(`[endings ${id}] last picture ${JSON.stringify(picture)}`);
    // everybody stands with the player before the camera; the card leaves the upper part of the frame to them
    expect(picture).toMatchObject({ owner: 'party-picture', far: 0, hud: [], attr: 'picture' });
    expect(picture.close).toBeGreaterThan(0.8);
    expect(picture.camera).toBeGreaterThan(6);
    expect(picture.cardTop).toBeGreaterThan(0.36);
    await frame(page, info, `${id}-credits-3-closing-card`, whole);
    // „Frei erkunden": the camera comes back, the guests go to their places, the player is free
    await page.keyboard.press('Enter');
    await expect(explore).toHaveCount(0);
    await expect.poll(async () => {
      await page.evaluate(() => window.kq!.screenshotReady(1));
      return page.evaluate(() => window.kq!.ctx.cinematic.cameraOwner);
    }, { timeout: ciScale(20_000) }).toBeNull();
    const after = await page.evaluate(() => {
      const k = window.kq!;
      const p = k.ctx.player.position;
      k.step(30);
      const people = k.party!.state().people;
      const p0 = { x: p.x, z: p.z };
      k.press('KeyW', 60);
      return { far: people.filter((q) => Math.hypot(q.x - p0.x, q.z - p0.z) > 5.5).length, walked: Math.hypot(p.x - p0.x, p.z - p0.z), finished: k.story!.state().finished, attr: document.documentElement.hasAttribute('data-kq-party-end') };
    });
    expect(after.far).toBeGreaterThan(3);
    expect(after.walked).toBeGreaterThan(0.3);
    expect(after).toMatchObject({ finished: true, attr: false });
    // the character is drawn again and the game is the player's (the staged scene and the picture hid / froze it)
    await page.evaluate(() => window.kq!.screenshotReady(1));
    expect(await page.evaluate(() => {
      const k = window.kq!;
      return { avatar: (k as Any).avatar?.state().visible, frozen: k.ctx.player.frozen, lookLocked: k.ctx.player.lookLocked, owner: k.ctx.cinematic.cameraOwner, stage: document.documentElement.hasAttribute('data-kq-stage') };
    }), `${id}: free play after „Frei erkunden“`).toEqual({ avatar: true, frozen: false, lookLocked: false, owner: null, stage: false });
    if (whole) await frame(page, info, `${id}-credits-4-free-play`);
    const reducedStill = REDUCED_STILL[id];
    if (reducedStill) {
      // Reduced motion: no flight and no flicker, and the picture still shows what the text says.
      // The scene is staged once more at the spring (the debug hook plays it without a new choice).
      // After Behalten's party Jost's dogs follow the player there too: a dog in this frame is
      // theirs, not part of the scene.
      await reduceMotion(page);
      await page.evaluate((id) => {
        const k = window.kq as Any;
        k.teleport(1059.3, -833.1, 204, 0);
        k.step(4);
        k.story.ending(id, true);
      }, id);
      await expect(page.getByTestId('ending-stage')).toBeVisible({ timeout: ciScale(20_000) });
      await stageTo(page, reducedStill.t);
      const a = await stageView(page);
      await frame(page, info, `${id}-reduced-${reducedStill.name}-${reducedStill.t}s`);
      await stageTo(page, reducedStill.t + 0.6);
      const b = await stageView(page);
      // a still: the camera does not move between two moments of the same shot
      expect({ pitch: b.pitch, turn: b.turn, up: b.up, fov: b.fov }).toEqual({ pitch: a.pitch, turn: a.turn, up: a.up, fov: a.fov });
      if (id === 'burn') expect(a).toMatchObject({ match: true });
      else {
        expect(a.turn).toBeGreaterThan(3);
        expect(a.pitch).toBeLessThan(-0.4);
        expect(a.hounds).toBe(5);
      }
      await page.evaluate(() => (window.kq as Any).story.stageSkip());
      await expect(page.getByTestId('ending-stage')).toHaveCount(0);
    }
    expect(errors).toEqual([]);
  });
}
