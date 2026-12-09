import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { type Page, expect } from '@playwright/test';
// The photo judge and capture still submit real GPU work directly.
import { drawOnce, logicTest as test } from './helpers/logic-page';
import { reviewShots, ciScale } from './helpers/ci';
import { expectChapterCard, watchChapterCards } from './helpers/cards';
import { trackErrors } from './helpers/common';
import { waitForHooks } from './helpers/pause';
import { expectHandover } from './helpers/tour';
import { PIECES, rightOfTourPath, toLocal, toWorld, yawToWater } from '../src/systems/quelle/layout';

/**
 * The tour (content/story/00-tour.story.json, the opening of a new game): a smoke run from the
 * car park to the shift to 1789 and the hand-over into chapter 1. The player keeps behind the guide by debug teleports (as a player
 * walking along would be), talks to Gerold, crouches for a 2× deer photo from about 23 m (first
 * with a screen in front of the pair: „Verdeckt“, TASK-080),
 * steps to the trough and touches the water. Game seconds per beat are written to
 * test-results/tour/timings.json (the walking pace is the group's, so they approximate a player who
 * keeps up and does not dawdle). Screenshots: test-results/tour/tour-*.png.
 */
const OUT = 'test-results/tour';
mkdirSync(OUT, { recursive: true });
test.describe.configure({ timeout: ciScale(600_000) });
test.use({ isMobile: true, hasTouch: true });

type K = NonNullable<typeof window.kq>;
const beat = (page: Page) => page.evaluate(() => window.kq!.story!.state().beat as string);
const time = (page: Page) => page.evaluate(() => window.kq!.ctx.loop.time);
const shown = (page: Page, pattern: string) =>
  page.evaluate((prefix) => window.kq!.story!.shown().filter((id) => id.startsWith(prefix)), pattern);

type Caption = { text: string; t: number; wall: number; gone?: number };
type Push = { text: string; ageMs: number };
/**
 * Sound captions stay up for a wall-clock 3.5 s while the test advances game time in bursts, so a
 * loaded software renderer can outlast them. The test records each line added to and removed from
 * the subtitle live region and checks that record.
 */
async function captionShown(page: Page, text: string): Promise<void> {
  // at most two sound captions share the box (TASK-085): a third waits up to SUB_MIN_MS of wall time
  await page
    .waitForFunction((want) => (window as unknown as { tourCaptions: Caption[] }).tourCaptions.some((x) => x.text === want), text, { timeout: 5000 })
    .catch(() => undefined);
  const seen = await page.evaluate((want) => {
    const caps = (window as unknown as { tourCaptions: Caption[] }).tourCaptions;
    const c = caps.find((x) => x.text === want);
    if (!c) return null;
    const now = performance.now();
    return {
      ...c,
      ageMs: Math.round(now - c.wall),
      visibleMs: Math.round((c.gone ?? now) - c.wall),
      visible: [...document.querySelectorAll('.kq-subtitles > div')].some((e) => e.textContent === want),
    };
  }, text);
  console.log(`[tour] caption ${text}: ${JSON.stringify(seen)}`);
  expect(seen, `caption ${text} shown`).not.toBeNull();
}

/**
 * TASK-073: a full subtitle box pushes its oldest line out only after that line had its minimum
 * time (src/ui/hud.ts SUB_MIN_MS). The MutationObserver record above can't show this: its
 * callbacks run only when a long synchronous kq.step burst ends, so under load an add and the
 * line's own timeout can be stamped ~10 ms apart although the line was up for its full 3.5 s
 * (probe: added at t=154.33, own timer at 3.8 s wall, game time +0.45 s). So the spec wraps the
 * HUD's drop and records each push (a drop to make room, flush=false) with the line's age.
 */
async function expectNotPushedEarly(page: Page, text: string): Promise<void> {
  const pushes = await page.evaluate((want) => (window as unknown as { tourPushes: Push[] }).tourPushes.filter((x) => x.text === want), text);
  expect(pushes.filter((x) => x.ageMs < 1500), `caption ${text} pushed out early: ${JSON.stringify(pushes)}`).toEqual([]);
}

async function shot(page: Page, name: string): Promise<void> {
  if (!reviewShots) return;
  await page.evaluate(() => window.kq!.screenshotReady());
  await page.screenshot({ path: `${OUT}/tour-${name}.png` });
}

const ORDER = [...Array.from({ length: 18 }, (_, i) => `t${i + 1}`), 'k1_0', 'k1_0b'];
const beatsSoFar = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { tourRec?: { n: string; p: { beat?: string }; t: number }[] }).tourRec
      ?.filter((r) => r.n === 'story:beat')
      .map((r) => `${r.p.beat}@${r.t.toFixed(1)}`)
      .join(' '),
  );

/** Step game time (1 s per call) until the beat is `id` (or later: logged), keeping the player behind the guide. */
async function follow(page: Page, id: string, maxS = 240, behind = 4): Promise<void> {
  for (let s = 0; s < maxS; s++) {
    const b = await beat(page);
    if (b === id) return;
    if (ORDER.indexOf(b) > ORDER.indexOf(id)) {
      console.log(`[tour] wanted ${id}, already at ${b}; beats ${await beatsSoFar(page)}`);
      return;
    }
    await page.evaluate((b) => {
      const k = window.kq! as K;
      const g = k.walk!.list().find((n) => n.npc === 'imhoff');
      if (g) {
        const fx = -Math.sin(g.yaw);
        const fz = -Math.cos(g.yaw);
        const p = k.ctx.player.position;
        // only when the player fell behind (a fade or a stop keeps the player where the story put them)
        if (Math.hypot(p.x - g.x, p.z - g.z) > 12) k.teleport(g.x - fx * b, g.z - fz * b, (-g.yaw * 180) / Math.PI, -6);
      }
      // dialogue cards and centre cards never block the run
      k.story!.finishTyping();
      k.step(60);
    }, behind);
  }
  throw new Error(`beat ${id} not reached (at ${await beat(page)}); beats ${await beatsSoFar(page)}`);
}

/** Third-person view onto the group: the player stands `d` m ahead of the guide, looking back. */
async function viewGroup(page: Page, d = 10, side = 2.5): Promise<void> {
  await page.evaluate(({ forward, side }) => {
    const k = window.kq!;
    const g = k.walk!.list().find((n) => n.npc === 'imhoff')!;
    const fx = -Math.sin(g.yaw);
    const fz = -Math.cos(g.yaw);
    k.teleport(g.x + fx * forward - fz * side, g.z + fz * forward + fx * side, ((Math.PI - g.yaw) * 180) / Math.PI + 10, -6);
    k.step(2);
  }, { forward: d, side });
}

async function expectObjectiveFits(page: Page, text: string): Promise<void> {
  const objective = page.getByTestId('objective');
  await expect(objective).toContainText(text);
  await expect.poll(() => objective.locator('.kqs-obj-text').evaluate((text) => {
    const column = text.closest('.kq-tl')!.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(text);
    const lines = [...range.getClientRects()];
    return lines.length > 0 && lines.every((line) =>
      line.left >= Math.max(0, column.left) - 1 && line.right <= Math.min(innerWidth, column.right) + 1 &&
      line.top >= Math.max(0, column.top) - 1 && line.bottom <= Math.min(innerHeight, column.bottom) + 1);
  })).toBe(true);
}

test.describe('landscape phone', () => {
  test.use({ viewport: { width: 667, height: 375 }, hasTouch: true, isMobile: true });

  test('the parking-lot objective fits with the touch HUD active', async ({ page }) => {
    await page.goto('./?notitle&nosave&fresh&manual');
    await waitForHooks(page, ['story'], 120_000);
    await expect(page.locator('html')).toHaveAttribute('data-kq-touch', '');
    expect(await page.evaluate(() => ({
      touch: window.kq!.ctx.input.touchMode,
      coarse: matchMedia('(pointer: coarse)').matches,
    }))).toEqual({ touch: true, coarse: true });
    await page.evaluate(() => {
      const k = window.kq!;
      k.story!.goto('tour', 't2');
      for (let i = 0; i < 30 && !k.ctx.state.state.flags['tour.station1.ready']; i++) {
        k.story!.finishTyping();
        k.step(60);
      }
    });
    await expectObjectiveFits(page, 'Gerold Imhoff zuhören');
    await page.evaluate(() => {
      const k = window.kq!;
      k.ctx.events.emit('item:grant', { item: 'item.kastanie', count: 1, reason: 'loot' });
      k.step(1);
    });
    await expect(page.getByTestId('first-throw-hint')).toBeVisible();
    await expect(page.getByTestId('first-throw-hint')).toContainText('Tippe auf die Kastanie');

  });
});

/** Stand 1.6 m beside the guide, facing him; what the npc system offers there (the visible prompt only). */
const besideGuide = (page: Page) =>
  page.evaluate(() => {
    const k = window.kq!;
    const g = k.walk!.list().find((n) => n.npc === 'imhoff')!;
    const x = g.x + 1.6;
    const z = g.z + 1.2;
    k.teleport(x, z, (Math.atan2(g.x - x, -(g.z - z)) * 180) / Math.PI, -4);
    k.step(10);
    return { near: k.npc!.state().near, prompt: document.querySelector('.kq-prompt.show')?.textContent ?? '' };
  });

test('the guide takes E at the car park only: no empty talk at the Felsenpfad, the Weiher and the Quelle (TASK-076)', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto('./?notitle&nosave&fresh&manual');
  await waitForHooks(page, ['story', 'walk', 'npc'], 120_000);
  await page.waitForFunction(() => {
    window.kq!.step(1);
    return window.kq!.animals?.ready === true;
  }, null, { timeout: 20_000 });
  await page.evaluate(() => {
    const k = window.kq!;
    k.story!.start('Testerin');
    k.step(30);
    k.teleport(526, -773, 215, -4);
    k.step(30);
    for (let i = 0; i < 90 && !(k.story!.state().beat === 't2' && k.ctx.state.state.flags['tour.station1.ready']); i++) {
      k.story!.finishTyping();
      k.step(60);
    }
  });
  expect(await beat(page)).toBe('t2');
  expect(await page.evaluate(() => window.kq!.ctx.state.state.flags['tour.station1.ready'])).toBe(true);

  // t2: the first conversation, as before (all three car-park greetings)
  const before = await besideGuide(page);
  expect(before.near).toBe('imhoff');
  expect(before.prompt).toContain('Gerold Imhoff');
  await page.evaluate(() => window.kq!.press('KeyE', 2));
  await expect.poll(() => page.evaluate(() => window.kq!.npc!.state().open), { timeout: 15_000 }).toBe(true);
  const greeting = await page.evaluate(() => {
    const n = window.kq!.npc!;
    const ids = [];
    for (let i = 0; i < 6 && n.state().busy; i++) {
      ids.push(n.state().line?.id);
      n.finish();
      n.advance();
    }
    n.close();
    window.kq!.step(5);
    return ids;
  });
  expect(greeting).toEqual(['imhoff.t.station1', 'imhoff.t.station1a', 'imhoff.t.station1b']);
  // he said it all: standing next to him, E is not his any more
  expect(await besideGuide(page)).toMatchObject({ near: null });

  // the stops: he talks in the speech box; next to him no talk prompt, E opens nothing
  for (const [b, stop] of [['t6', 'felsen'], ['t13', 'weiher'], ['t15', 'quelle']]) {
    await page.evaluate(([bb, ss]) => {
      const k = window.kq!;
      k.walk!.snap('fuehrung', ss);
      k.story!.goto('tour', bb);
      k.step(60);
    }, [b, stop]);
    expect(await beat(page), stop).toBe(b);
    const at = await besideGuide(page);
    expect(at.near, b).toBeNull();
    expect(at.prompt, b).not.toContain('Gerold Imhoff');
    await page.evaluate(() => {
      window.kq!.press('KeyE', 2);
      window.kq!.step(5);
    });
    expect(await page.evaluate(() => window.kq!.npc!.state().open), b).toBe(false);
  }

  // a forced open (debug) says the silent line instead of an empty box with only „Auf Wiedersehen“
  const forced = await page.evaluate(() => {
    const n = window.kq!.npc!;
    n.talk('imhoff');
    const s = n.state();
    n.close();
    return { open: s.open, line: s.line?.id ?? null };
  });
  expect(forced).toEqual({ open: true, line: 'npc.silent' });
  expect(errors).toEqual([]);
});

test('tour: car park → Felsenpfad → wind and dogs → the deer photo → Weiher → Quelle → 1789 → chapter 1', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto('./?notitle&fresh&manual');
  try {
    await waitForHooks(page, ['story', 'walk', 'npc', 'photo', 'animals', 'progression', 'cinematic', 'barks'], 120_000);
    await page.waitForFunction(() => {
      window.kq!.step(1);
      return window.kq!.animals?.ready === true;
    }, null, { timeout: 20_000 });
  } catch (e) {
    const have = await page.evaluate(() => Object.keys(window.kq ?? {}).join(','));
    console.log(`[tour] boot: kq has ${have}; errors ${JSON.stringify(errors)}`);
    throw e;
  }
  await watchChapterCards(page);
  await page.evaluate(() => {
    const w = window as unknown as { tourRec: { n: string; p: unknown; t: number }[] };
    w.tourRec = [];
    const k = window.kq!;
    const caps: Caption[] = [];
    (window as unknown as { tourCaptions: Caption[] }).tourCaptions = caps;
    const byNode = new Map<Node, Caption>();
    new MutationObserver((records) => {
      for (const r of records) {
        for (const n of r.addedNodes) {
          const c: Caption = { text: n.textContent ?? '', t: k.ctx.loop.time, wall: performance.now() };
          caps.push(c);
          byNode.set(n, c);
        }
        for (const n of r.removedNodes) {
          const c = byNode.get(n);
          if (c && c.gone === undefined) c.gone = performance.now();
          byNode.delete(n);
        }
      }
    }).observe(document.querySelector('.kq-subtitles')!, { childList: true });
    // record pushes out of a full subtitle box (see expectNotPushedEarly); dropSubtitle is private
    const pushes: Push[] = [];
    (window as unknown as { tourPushes: Push[] }).tourPushes = pushes;
    const hud = k.ctx.ui.hud as unknown as { dropSubtitle(line: { el: HTMLElement; shownAt: number }, flush?: boolean): void };
    const drop = hud.dropSubtitle.bind(hud);
    hud.dropSubtitle = (line, flush = true) => {
      if (!flush) pushes.push({ text: line.el.textContent ?? '', ageMs: Math.round(performance.now() - line.shownAt) });
      drop(line, flush);
    };
    k.ctx.events.onAny((n, p) => {
      if (n === 'story:beat' || n.startsWith('animal:') || n === 'photo:good' || n === 'npc:arrived' || n === 'cinematic:end' || n === 'walk:bark' || n.startsWith('group:') || n.startsWith('shift:') || n.startsWith('quelle:'))
        w.tourRec.push({ n, p: JSON.parse(JSON.stringify(p ?? null)), t: k.ctx.loop.time });
    });
    k.story!.start('Testerin');
    k.step(30);
  });
  const t0 = await time(page);
  const s0 = await page.evaluate(() => window.kq!.story!.state());
  expect(s0.chapter).toBe('tour');
  expect(s0.beat).toBe('t1');
  await expectChapterCard(page, 'Kapitel 1 · heute, ein Novembernachmittag');
  // the animals system is the real one (main's animals system, kq.animals.ready), with the dogs at Jost's heels
  expect(await page.evaluate(() => window.kq!.animals?.ready)).toBe(true);
  await page.evaluate(() => window.kq!.step(120));
  expect(await page.evaluate(() => window.kq!.walk!.stats().bodies)).toBe(15);
  await shot(page, '01-treffpunkt');

  // t1 → t2: walk up to the group; t2: talk to Gerold (E)
  await page.evaluate(() => {
    const k = window.kq!;
    k.teleport(526, -773, 215, -4);
    k.step(30);
  });
  await follow(page, 't2', 30);
  expect(await shown(page, 'imhoff.t.01')).toEqual(['imhoff.t.01', 'imhoff.t.01b']);
  await page.evaluate(() => {
    const k = window.kq!;
    for (let i = 0; i < 30 && !k.ctx.state.state.flags['tour.station1.ready']; i++) k.step(60);
  });
  await expectObjectiveFits(page, 'Gerold Imhoff zuhören');
  await page.evaluate(() => {
    const k = window.kq!;
    const g = k.walk!.list().find((n) => n.npc === 'imhoff')!;
    k.teleport(g.x + 1.6, g.z + 1.2, (Math.atan2(g.x - (g.x + 1.6), -(g.z - (g.z + 1.2))) * 180) / Math.PI, -4);
    k.step(10);
    k.press('KeyE', 2);
  });
  await expect.poll(() => page.evaluate(() => window.kq!.npc!.state().open), { timeout: 15_000 }).toBe(true);
  expect(await beat(page)).toBe('t2');
  await shot(page, '02-gerold-station1');
  const greeting = await page.evaluate(() => {
    const k = window.kq!;
    const n = k.npc!;
    const ids = [];
    for (let i = 0; i < 6 && n.state().busy; i++) {
      ids.push(n.state().line?.id);
      n.finish();
      n.advance();
    }
    // Hold this one presentation past the old 5.52 s action estimate. The authored say action
    // stays unchanged, so the old scheduler would still send Gerold on his way before it ends.
    const events = k.ctx.events;
    const emit = events.emit;
    events.emit = (name, payload) => {
      const line = payload as { id?: string; ms?: number };
      if (name === 'dialogue:say' && line.id === 'imhoff.t.los') {
        events.emit = emit;
        line.ms = 10_000;
      }
      emit.call(events, name, payload);
    };
    n.close();
    k.step(30);
    return ids;
  });
  expect(greeting).toEqual(['imhoff.t.station1', 'imhoff.t.station1a', 'imhoff.t.station1b']);
  await follow(page, 't3', 70);
  const departure = await page.evaluate(() => {
    const k = window.kq!;
    const before = k.walk!.walker('imhoff')!;
    const start = k.ctx.loop.time;
    k.step(7 * 60);
    const during = k.walk!.walker('imhoff')!;
    k.story!.finishTyping();
    return { line: k.story!.state().dialogue?.id, before: before.s, during: during.s, to: during.to, elapsed: k.ctx.loop.time - start };
  });
  expect(departure).toMatchObject({ line: 'imhoff.t.los', to: 'parkplatz' });
  expect(departure.elapsed).toBeGreaterThan(5.52);
  expect(departure.during).toBe(departure.before);
  // The compact touch radio can have another page. The awaited line still gates departure
  // until its final page is dismissed.
  const departureLine = () => page.evaluate(() => window.kq!.story!.state().dialogue?.id);
  for (let pageIndex = 0; pageIndex < 3 && await departureLine() === 'imhoff.t.los'; pageIndex++) {
    await page.keyboard.press('Enter');
    if (await departureLine() === 'imhoff.t.los') {
      expect(await page.evaluate(() => {
        const k = window.kq!;
        k.step(1);
        return k.walk!.walker('imhoff')!.to;
      })).toBe('parkplatz');
    }
  }
  expect(await departureLine()).not.toBe('imhoff.t.los');
  const walking = await page.evaluate(() => {
    const k = window.kq!;
    k.step(60);
    return k.walk!.walker('imhoff')!;
  });
  expect(walking.to).toBe('abzweig');
  expect(walking.s).toBeGreaterThan(departure.before);
  await follow(page, 't4', 120);
  // the fade: Gerold's line, black, the group warped to the Felsenpfad entry, the player behind it
  for (let i = 0; i < 20 && (await beat(page)) === 't4'; i++) await page.evaluate(() => window.kq!.step(30));
  await page.evaluate(() => window.kq!.step(60));
  await shot(page, '03-nach-der-abkuerzung');
  const p4 = await page.evaluate(() => window.kq!.ctx.player.position);
  expect(Math.hypot(p4.x - 623.4, p4.z + 485.9)).toBeLessThan(15);
  await follow(page, 't6', 200);
  // TASK-076: Gerold gives this stop's talk through the radio box; right next to him there is no
  // „Mit Gerold … sprechen“ that would open an empty conversation
  await viewGroup(page, 1, -1.6);
  const nextToGuide = await page.evaluate(() => {
    const k = window.kq!;
    k.step(10);
    const g = k.walk!.list().find((n) => n.npc === 'imhoff')!;
    const p = k.ctx.player.position;
    return { d: Math.hypot(p.x - g.x, p.z - g.z), prompt: document.querySelector('.kq-prompt.show')?.textContent ?? '' };
  });
  expect(nextToGuide.d).toBeLessThan(2.8);
  expect(nextToGuide.prompt).not.toMatch(/sprechen/);
  await viewGroup(page);
  const card = page.getByTestId('dialogue');
  // The Felsenpfad stop's dialogue sits where every other stop's does (round twenty, R20-13).
  await expect(card).not.toHaveClass(/kqs-dlg-raised/);
  const desktop = page.viewportSize()!;
  await expect(page.locator('html')).toHaveAttribute('data-kq-touch', '');
  const rotate = page.getByTestId('rotate');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(rotate).toBeVisible();
  await expect(rotate).toHaveAttribute('aria-hidden', 'false');
  const landscape = { width: 844, height: 390 };
  await page.setViewportSize(landscape);
  await expect(rotate).toBeHidden();
  await expect(rotate).toHaveAttribute('aria-hidden', 'true');
  await expect(card).toBeVisible();
  await expect(card).toHaveCSS('opacity', '1');
  await expect.poll(async () => {
    const box = await card.boundingBox();
    return !!box && box.x >= 0 && box.y >= 0 && box.x + box.width < landscape.width / 2 && box.y + box.height < landscape.height / 2;
  }).toBe(true);
  const line = await page.evaluate(() => {
    const story = window.kq!.story!;
    story.finishTyping();
    return story.state().dialogue!.id;
  });
  await card.locator('.kqs-dlg-body').tap();
  await expect.poll(() => page.evaluate(() => window.kq!.story!.state().dialogue?.id)).not.toBe(line);
  await page.setViewportSize(desktop);
  await page.evaluate(() => {
    const k = window.kq!;
    k.ctx.settings.update((s) => (s.touchControls = 'off'), 'touchControls');
    k.step(1);
  });
  await expect.poll(async () => {
    const box = await card.boundingBox();
    const shortLandscape = desktop.width > desktop.height && desktop.width <= 950 && desktop.height <= 430;
    return !!box && (shortLandscape ? box.y > desktop.height / 2 : box.y + box.height < desktop.height / 2);
  }).toBe(true);
  await page.setViewportSize({ width: 844, height: 367 });
  await expect.poll(async () => {
    const box = await card.boundingBox();
    return !!box && box.y > 367 / 2 && box.y + box.height <= 367 && box.width <= 422;
  }).toBe(true);
  await page.setViewportSize(desktop);
  await shot(page, '04-felsenpfad-station2');
  await follow(page, 't8', 200);
  expect(await shown(page, 'imhoff.t.station2')).toEqual(['imhoff.t.station2', 'imhoff.t.station2a', 'imhoff.t.station2b', 'imhoff.t.station2c']);
  await page.evaluate(() => window.kq!.step(150));
  await captionShown(page, '[Diane und Bijou bellen]');
  await expectNotPushedEarly(page, '[Diane und Bijou bellen]');
  const framed = await page.evaluate(() => {
    const k = window.kq!;
    const { camera, world } = k.ctx;
    return k.animals!.list().filter((a) => a.id === 'diane' || a.id === 'bijou').map((dog) => {
      const p = camera.position.clone().set(dog.x, world.heightAt(dog.x, dog.z) + 0.45, dog.z).project(camera);
      return [dog.id, Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) < 1];
    }).sort();
  });
  expect(framed).toEqual([['bijou', true], ['diane', true]]);
  await shot(page, '05-wind-hunde');
  await follow(page, 't9', 60);
  await follow(page, 't10', 240);
  const tDeer0 = await time(page);
  expect(await page.evaluate(() => window.kq!.cinematic!.playing())).toBe('tour.reh');
  await captionShown(page, '[Leises Rascheln im Laub]');
  expect(await page.evaluate(() => window.kq!.ctx.ui.hud.promptShown())).toBeNull();
  await page.evaluate(() => window.kq!.step(180));
  await shot(page, '06-reh-sicht');
  await page.evaluate(() => window.kq!.step(181));
  expect(await page.evaluate(() => window.kq!.cinematic!.playing())).toBeNull();
  // The cinematic ends inside step(181). Its camera hand-back still holds the override slot (photo
  // blocked: 'scene') for HANDBACK_S of wall-clock time and only finishes on a drawn frame. Draw
  // frames without simulating, so the guide's lines do not advance while the camera settles.
  await page.waitForFunction(() => {
    const k = window.kq!;
    k.ctx.loop.renderOnce(0);
    return k.photo!.state().blocked !== 'scene';
  }, null, { timeout: ciScale(30_000) });
  const instructions = await page.evaluate(() => {
    const k = window.kq!;
    const blocked = k.photo!.state().blocked;
    const opened = k.photo!.open();
    for (let i = 0; i < 20 && k.photo!.state().blocked === 'dialog'; i++) k.step(60);
    return { blocked, opened, ready: k.photo!.state().blocked === null, shown: k.story!.shown() };
  });
  expect(instructions).toMatchObject({ blocked: 'dialog', opened: false, ready: true });
  expect(instructions.shown.filter((id) => id === 'imhoff.t.reh1' || id === 'imhoff.t.reh2')).toEqual(['imhoff.t.reh1', 'imhoff.t.reh2']);
  await expect(page.locator('.kq-toast:visible').filter({ hasText: 'Laufschritt' })).toHaveCount(0);
  const trail = await page.evaluate(() => {
    const k = window.kq!;
    const targets = k.photo!.targets();
    const ricke = targets.find((d) => d.id === 'reh.ricke')?.at;
    const kitz = targets.find((d) => d.id === 'reh.kitz')?.at;
    if (!ricke || !kitz) throw new Error('Both deer must be available for the tour photo');
    // Frame the pair from the route side at 23 m, with ordinary crouching and the 2× lens.
    const cx = (ricke.x + kitz.x) / 2;
    const cz = (ricke.z + kitz.z) / 2;
    const dx = 727.4 - cx;
    const dz = -751.5 - cz;
    const len = Math.hypot(dx, dz);
    const px = cx + (dx / len) * 23;
    const pz = cz + (dz / len) * 23;
    const cy = (ricke.y + kitz.y) / 2;
    const yaw = (Math.atan2(cx - px, pz - cz) * 180) / Math.PI;
    k.ctx.player.setStance('crouch');
    const pitch = (Math.atan2(cy - k.ctx.world.heightAt(px, pz) - 1.05, 23) * 180) / Math.PI;
    k.teleport(px, pz, yaw, pitch);
    k.step(20);
    return k.travel!.trail(true);
  });
  expect(trail.points.length).toBeGreaterThan(1);
  await drawOnce(page);
  expect(await page.evaluate(() => window.kq!.ctx.scene.getObjectByName('travel-trail')?.visible)).toBe(true);

  const opened = await page.evaluate(() => {
    const k = window.kq!;
    const opened = k.photo!.open();
    k.photo!.zoom(2);
    k.step(40);
    return opened;
  });
  expect(opened).toBe(true);
  // A bullet-time step advances the simulation but only draws one frame of the zoom animation.
  const scale = await page.evaluate(() => {
    const { loop, player: { rig } } = window.kq!.ctx;
    const fixedDt = loop.dt;
    for (let i = 0; i < 32 && rig.fovScale !== 2; i++) loop.renderOnce(fixedDt);
    return rig.fovScale;
  });
  expect(scale).toBe(2);
  await drawOnce(page);
  await expect(page.getByTestId('waymark')).toBeHidden();
  await expect(page.locator('[data-marker="kqq:obj"]')).toBeHidden();
  const drawnGuidance = await page.evaluate(() => {
    const scene = window.kq!.ctx.scene;
    const visible: string[] = [];
    scene.traverseVisible((object) => {
      if (['travel-trail', 'quest-beacons', 'chronik-markers'].includes(object.name)) visible.push(object.name);
    });
    return visible;
  });
  expect(drawnGuidance).toEqual([]);
  const judge = await page.evaluate(() => window.kq!.photo!.judge('reh.ricke'));
  expect(judge, JSON.stringify(judge)).toMatchObject({ good: true, stars: 2 });
  expect(judge!.dist).toBeGreaterThanOrEqual(20);
  expect(judge!.dist).toBeLessThanOrEqual(25);
  await shot(page, '07-reh-handy');
  // The photo counts what the lens sees (TASK-080). A screen between the lens and the pair (the
  // car-park board, tripled) hides both: the same view is „Verdeckt“, and the card says what to do.
  const hidden = await page.evaluate(() => {
    const k = window.kq!;
    const { scene, camera, world } = k.ctx;
    const targets = k.photo!.targets();
    const ricke = targets.find((d) => d.id === 'reh.ricke')!.at!;
    const kitz = targets.find((d) => d.id === 'reh.kitz')!.at!;
    const cx = (ricke.x + kitz.x) / 2;
    const cz = (ricke.z + kitz.z) / 2;
    const dx = camera.position.x - cx;
    const dz = camera.position.z - cz;
    const len = Math.hypot(dx, dz);
    const screen = scene.getObjectByName('photo-demo-board')!.clone();
    const sx = cx + (dx / len) * 3;
    const sz = cz + (dz / len) * 3;
    screen.scale.set(3, 3, 1);
    screen.position.set(sx, world.heightAt(sx, sz) - 3.3, sz);
    screen.rotation.y = Math.atan2(dx, dz);
    screen.visible = true;
    scene.add(screen);
    const r = k.photo!.shoot(true);
    const seen = Object.fromEntries(r!.details.map(({ id, seen }) => [id, seen]));
    const tip = document.querySelector('[data-testid="photo-card-tip"]')?.textContent ?? null;
    scene.remove(screen);
    return { seen, shot: r && { good: r.good, stars: r.stars, verdict: r.verdict }, tip, has: k.photo!.has('reh.ricke') };
  });
  expect(hidden.shot, JSON.stringify(hidden)).toEqual({ good: [], stars: 1, verdict: 'verdeckt' });
  expect(hidden.tip).toBe('Etwas steht davor. Such dir eine freie Sicht.');
  expect(hidden.has).toBe(false);
  for (const id of ['reh.ricke', 'reh.kitz']) expect(hidden.seen[id], `${id} behind the screen`).toBeLessThan(0.35);
  const res = await page.evaluate(() => window.kq!.photo!.shoot(true));
  expect(res, JSON.stringify(res)).toMatchObject({ good: ['reh.ricke', 'reh.kitz'], stars: 2 });
  // … and in the open most of both animals is in the picture
  for (const d of res!.details.filter((x) => x.id.startsWith('reh.'))) expect(d.seen, `${d.id} in the open`).toBeGreaterThan(0.5);
  const reaction = await page.evaluate(() => {
    const k = window.kq!;
    const praise = ['imhoff.t.reh3', 'imhoff.t.reh.alert'];
    const master = k.ctx.audio.volumes.master;
    k.ctx.audio.setVolumes({ master: 0 });
    let viewfinderUp: boolean | null = null;
    let reopened: boolean | null = null;
    const off = k.ctx.events.on('dialogue:say', ({ id }) => {
      if (id && praise.includes(id)) {
        viewfinderUp = k.photo!.state().open;
        reopened = k.photo!.open();
      }
    });
    k.step(900);
    off();
    k.ctx.audio.setVolumes({ master });
    k.ctx.player.setStance('stand');
    return { viewfinderUp, reopened, shown: k.story!.shown().some((id) => praise.includes(id)) };
  });
  expect(reaction).toEqual({ viewfinderUp: false, reopened: false, shown: true });
  expect(await page.evaluate(() => window.kq!.photo!.has('reh.ricke'))).toBe(true);
  const tDeer = await time(page);
  await follow(page, 't12', 120);
  const staffVisible = () => page.evaluate(() => window.kq!.ctx.scene.getObjectByName('player-staff')?.visible === true);
  expect(await staffVisible()).toBe(false);
  await shot(page, '08-damm');
  // The grant runs on entry to t13, inside a kq.step, and the feed line expires on wall time
  // (4.2 s, and a fourth line pushes it out): polling the DOM for it raced the steps on a loaded
  // machine. Record each feed line as it is added, with whether it is visible right then.
  await page.evaluate(() => {
    const w = window as unknown as { feedSeen: { text: string; visible: boolean }[] };
    w.feedSeen = [];
    const dock = document.querySelector('[data-testid="hud-feed-lines"]')!;
    new MutationObserver((muts) => {
      for (const m of muts)
        for (const n of m.addedNodes)
          if (n instanceof HTMLElement && n.dataset.testid === 'feed-line')
            w.feedSeen.push({ text: n.querySelector('.kqp-line-text')?.textContent ?? '', visible: n.checkVisibility() });
    }).observe(dock, { childList: true });
  });
  await follow(page, 't13', 120);
  const feedSeen = await page.evaluate(() => (window as unknown as { feedSeen: { text: string; visible: boolean }[] }).feedSeen);
  expect(feedSeen, JSON.stringify(feedSeen)).toContainEqual({ text: '+ Messstab', visible: true });
  expect(await beat(page)).toBe('t13');
  const progression = await page.evaluate(() => window.kq!.progression!.state());
  expect(progression.inventory['item.stab.esche']).toBe(1);
  expect(progression.equipped.weapon).toBe('item.stab.esche');
  await viewGroup(page);
  expect(await staffVisible()).toBe(true);
  await shot(page, '09-weiher-station3');
  await page.evaluate(() => {
    const k = window.kq!;
    for (let i = 0; i < 20 && k.story!.state().dialogue?.id !== 'imhoff.t.station3'; i++) k.step(60);
  });
  for (const id of ['imhoff.t.station3', 'imhoff.t.station3a', 'imhoff.t.station3b', 'imhoff.t.station3c']) {
    expect(await beat(page)).toBe('t13');
    expect(await page.evaluate(() => window.kq!.story!.state().dialogue?.id)).toBe(id);
    await page.evaluate(() => window.kq!.story!.finishTyping());
    await page.keyboard.press('Enter');
    await page.evaluate(() => window.kq!.step(1));
  }
  expect(await beat(page)).toBe('t14');
  expect(await page.evaluate(() => window.kq!.quests!.lead()?.label)).toContain('hinauf zur Karlsbergquelle');
  // On the way to the Quelle, first cross the leash, then go far enough to trigger the find call.
  // After a minute apart, the player can hold Q for „Zur Gruppe“.
  await follow(page, 't14', 120);
  await page.evaluate(() => window.kq!.step(240));
  const tStray0 = await time(page);
  const wait = await page.evaluate(() => {
    const k = window.kq!;
    const g = k.walk!.list().find((n) => n.npc === 'imhoff')!;
    const wasWaiting = k.walk!.walker('imhoff')!.waiting;
    // Clear the 45 s bark gap and the station dialogue's quiet window on the bark clock.
    k.barks!.advance(46);
    const quiet = k.barks!.state().quiet;
    const delivered: { speaker: string; id?: string }[] = [];
    const off = k.ctx.events.on('dialogue:say', ({ speaker, id }) => delivered.push({ speaker, id }));
    // Past 25 m from the tour's tail, but within the guide's 40 m find-call range.
    k.teleport(g.x + Math.sin(g.yaw) * 37, g.z + Math.cos(g.yaw) * 37, (-g.yaw * 180) / Math.PI + 150, -4);
    for (let i = 0; i < 10 && !delivered.some(({ id }) => id?.startsWith('imhoff.bark.wait.')); i++) k.step(60);
    off();
    return { wasWaiting, quiet, waiting: k.walk!.walker('imhoff')!.waiting, called: k.walk!.find().called, delivered };
  });
  expect(wait).toMatchObject({ wasWaiting: false, quiet: null, waiting: true, called: false });
  expect(wait.delivered).toContainEqual({ speaker: 'imhoff', id: expect.stringMatching(/^imhoff\.bark\.wait\./) });
  // 45 m from the waiting guide, off the route and 5 m ahead of him along it, on the side away from
  // the Quelle (so not "ahead" for the leash). The follow objective leads back onto the
  // route, to its nearest point but never past the guide (src/systems/walk/find.ts
  // groupLeadPoint): here that is the guide himself, so both real markers share a bearing.
  // the walked route and its Quelle stop, read from the route file (TASK-087 moved the stop)
  const fuehrung = JSON.parse(readFileSync(new URL('../content/routes/p-fuehrung.json', import.meta.url), 'utf8')) as { points: [number, number][]; stops: { id: string; x: number; z: number }[] };
  const quelleStop = fuehrung.stops.find((st) => st.id === 'quelle')!;
  const strayAt = await page.evaluate(({ points, stop }) => {
    const k = window.kq!;
    const g = k.walk!.walker('imhoff')!;
    // the route direction at the guide's arc length
    let s = g.s;
    let dir = { x: 1, z: 0 };
    for (let i = 0; i < points.length - 1; i++) {
      const [ax, az] = points[i]!, [bx, bz] = points[i + 1]!;
      const len = Math.hypot(bx - ax, bz - az);
      if (s <= len || i === points.length - 2) {
        dir = { x: (bx - ax) / len, z: (bz - az) / len };
        break;
      }
      s -= len;
    }
    // the side away from the Quelle (on the other one the spot would be nearer the stop than the
    // guide, which the leash counts as ahead): there it is the Karlsbergweiher's edge
    const spots = [1, -1].map((sd) => ({ x: g.x + dir.x * 5 - dir.z * 44.7 * sd, z: g.z + dir.z * 5 + dir.x * 44.7 * sd }));
    const spot = spots.reduce((a, b) => (Math.hypot(b.x - stop.x, b.z - stop.z) > Math.hypot(a.x - stop.x, a.z - stop.z) ? b : a));
    const heading = (Math.atan2(g.x - spot.x, -(g.z - spot.z)) * 180) / Math.PI;
    k.teleport(spot.x, spot.z, heading + 120, -4);
    k.step(60);
    // the compass and the lead refresh at 10 Hz: settle them at the new position
    k.ctx.loop.renderOnce(0.1);
    // Story reads the resolved quest waypoint on the following frame.
    k.ctx.loop.renderOnce(0);
    return { guide: { x: g.x, z: g.z }, spot, waiting: k.walk!.walker('imhoff')!.waiting, lead: k.quests!.lead() };
  }, { points: fuehrung.points, stop: { x: quelleStop.x, z: quelleStop.z } });
  const groupDistance = Math.round(Math.hypot(strayAt.lead!.x! - strayAt.spot.x, strayAt.lead!.z! - strayAt.spot.z));
  await expect(page.getByTestId('objective').locator('.kqs-obj-dist')).toHaveText(`· ${groupDistance} m`);
  await expect(page.getByTestId('waymark').locator('.kq-wm-dist')).toHaveText(`${groupDistance} m`);
  console.log(`[tour] stray lead: ${JSON.stringify(strayAt)}`);
  // the objective sits on the route at the group, not on the Quelle stop
  expect(strayAt.waiting).toBe(true);
  expect(strayAt.lead?.label).toContain('hinauf zur Karlsbergquelle');
  expect(Math.hypot(strayAt.lead!.x! - strayAt.guide.x, strayAt.lead!.z! - strayAt.guide.z)).toBeLessThan(1.5);
  expect(Math.hypot(strayAt.lead!.x! - quelleStop.x, strayAt.lead!.z! - quelleStop.z)).toBeGreaterThan(20);
  for (let i = 0; i < 20 && !(await page.evaluate(() => window.kq!.walk!.find().called)); i++) await page.evaluate(() => (window.kq!.story!.finishTyping(), window.kq!.step(60)));
  const stray = await page.evaluate(() => ({ find: window.kq!.walk!.find(), walker: window.kq!.walk!.walker('imhoff') }));
  console.log(`[tour] stray: ${JSON.stringify(stray)}`);
  expect(stray.walker).toMatchObject({ to: 'quelle', waiting: true });
  expect(stray.find.marker).toBe(true);
  expect(stray.find.called).toBe(true);
  const guideMarker = page.locator('[data-marker="walk.guide"]');
  await expect(guideMarker).toHaveClass(/kqq-cm-obj/);
  const rows = await page.evaluate(() => {
    const k = window.kq!;
    // A manual step only draws one frame; refresh the 10 Hz compass at the settled player position.
    k.ctx.loop.renderOnce(0.1);
    const guide = document.querySelector<HTMLElement>('[data-marker="walk.guide"]')!;
    const objective = document.querySelector<HTMLElement>('[data-marker="kqq:obj"]')!;
    const bearing = Number(guide.dataset.bearing);
    const label = (marker: HTMLElement) => {
      const rect = marker.getBoundingClientRect();
      const css = getComputedStyle(marker, '::after');
      const top = rect.top + parseFloat(css.top);
      return { side: marker.dataset.side, left: rect.left, top, bottom: top + parseFloat(css.height) + parseFloat(css.paddingBottom) };
    };
    k.ctx.ui.hud.setHeading(bearing);
    const forward = { guide: label(guide), objective: label(objective) };
    k.ctx.ui.hud.setHeading(bearing + 120);
    return { forward, edge: { guide: label(guide), objective: label(objective) } };
  });
  expect(rows.forward.guide.side).toBeUndefined();
  expect(rows.forward.objective.side).toBeUndefined();
  expect(Math.abs(rows.forward.guide.left - rows.forward.objective.left)).toBeLessThan(2);
  expect(rows.edge.guide.side).toBe('l');
  expect(rows.edge.objective.side).toBe(rows.edge.guide.side);
  for (const { guide, objective } of [rows.forward, rows.edge]) {
    expect(guide.top - objective.top).toBeGreaterThanOrEqual(16);
    expect(guide.top).toBeGreaterThanOrEqual(objective.bottom);
  }
  await shot(page, '09b-gruppe-verloren');
  for (let i = 0; i < 80 && !(await page.evaluate(() => window.kq!.walk!.find().prompt)); i++) await page.evaluate(() => (window.kq!.story!.finishTyping(), window.kq!.step(60)));
  expect(await page.evaluate(() => window.kq!.walk!.find().prompt)).toBe(true);
  await shot(page, '09c-zur-gruppe');
  expect(await page.evaluate(() => {
    const k = window.kq!;
    k.step(15);
    return k.walk!.find().prompt;
  }), 'the return prompt stays available until Q').toBe(true);
  await page.evaluate(() => {
    const k = window.kq!;
    k.ctx.input.simulate('KeyQ', true);
    k.step(90);
    k.ctx.input.simulate('KeyQ', false);
    k.step(90);
  });
  const back = await page.evaluate(() => {
    const k = window.kq!;
    const g = k.walk!.list().find((n) => n.npc === 'imhoff')!;
    const p = k.ctx.player.position;
    return { dist: Math.hypot(p.x - g.x, p.z - g.z), era: k.ctx.era.current };
  });
  console.log(`[tour] back with the group: ${JSON.stringify(back)}`);
  expect(back.dist).toBeLessThan(30);
  expect(back.era).toBe('today');
  const strayS = (await time(page)) - tStray0;
  await follow(page, 't15', 240);
  // TASK-087: the spring stands where the group stops, on the right of the path they came up; the
  // guide waits before it (never on the slope behind the wall) and the way to the trough is free
  const spring = await page.evaluate(() => {
    const k = window.kq!;
    k.step(120);
    const guide = k.walk!.list().find((n) => n.npc === 'imhoff')!;
    const people = k.walk!.list().filter((n) => n.npc !== 'imhoff').map((n) => [n.x, n.z] as [number, number]);
    return { sets: k.scenery!.built(), water: k.quelle!.info(), guide: [guide.x, guide.z] as [number, number], people };
  });
  expect(spring.sets).toContain('karlsbergquelle');
  expect(spring.water).toMatchObject({ built: 'today', visible: true, water: { look: 'today' } });
  expect(rightOfTourPath(spring.water.water!.x, spring.water.water!.z)).toBeGreaterThan(3);
  expect(toLocal(...spring.guide)[1]).toBeGreaterThan(PIECES.edge.w);
  expect(spring.people.length).toBeGreaterThanOrEqual(10);
  for (const [px, pz] of spring.people) {
    const [pu, pw] = toLocal(px, pz);
    // nobody on the stonework or between the trail and the water
    expect(pw > PIECES.edge.w + 1 || Math.abs(pu) > PIECES.wall.u1 + 1, `${px.toFixed(1)}/${pz.toFixed(1)}`).toBe(true);
  }
  await viewGroup(page, 8);
  await shot(page, '10-quelle-station4');
  await follow(page, 't16', 90);
  expect(await shown(page, 'imhoff.t.station4')).toEqual(['imhoff.t.station4', 'imhoff.t.station4a', 'imhoff.t.station4b', 'imhoff.t.station4c']);
  expect(await shown(page, 'imhoff.t.pause')).toEqual(['imhoff.t.pause']);
  // TASK-081: beside the trough's low end, outside the walk-in zone, with the back to the water.
  // Approaching the glint hands over the Bussole whichever way the player looks.
  const [x, z] = toWorld(1.9, 2.6);
  const yaw = -yawToWater(x, z, 'today') * 180 / Math.PI + 180;
  await page.evaluate(({ x, z, yaw }) => {
    const k = window.kq!;
    k.teleport(x, z, yaw, -10);
    k.step(60);
  }, { x, z, yaw });
  expect(await page.evaluate(() => window.kq!.quelle!.info())).toMatchObject({ prompt: false, find: false });
  for (let i = 0; i < 14 && (await beat(page)) === 't16'; i++) await page.evaluate(() => window.kq!.step(60));
  expect(await beat(page)).toBe('t17');
  expect(await page.evaluate(() => window.kq!.quelle!.info().find)).toBe(false);
  await captionShown(page, '[Messing klirrt auf Stein]');
  await expect(page.getByTestId('objective')).toContainText('Laub zuhören');
  // three lines, then the water is on offer (round twenty, R20-7); Laub introduces himself in 1789
  const laubIntro = ['laub.t.intro', 'player.q.laub', 'laub.t.quelle'];
  const entrySave = await page.evaluate((ids) => {
    const { save } = window.kq!.ctx;
    const saved = save.peek();
    return {
      beat: saved?.systems.story?.beat,
      spoken: saved?.systems.story?.said.filter((id) => ids.includes(id)),
      unlocked: saved?.flags['quelle.call'] === true,
      loaded: save.load(),
    };
  }, laubIntro);
  expect(entrySave).toEqual({ beat: 't17', spoken: [], unlocked: false, loaded: true });
  // Still facing away after Continue. The water prompt waits for Laub's instruction.
  expect(await page.evaluate(() => window.kq!.quelle!.info().prompt)).toBe(false);
  const uphill = await page.evaluate(() => {
    const k = window.kq!;
    const start = k.walk!.walker('imhoff')!.s;
    k.step(240);
    return { start, ...k.walk!.walker('imhoff')! };
  });
  expect(uphill).toMatchObject({ route: 'p-aufstieg', to: 'plateau' });
  expect(uphill.s).toBeGreaterThan(uphill.start);
  await shot(page, '11-bussole-laub');
  expect(await page.evaluate(() => window.kq!.state().flags['story.compass'])).toBe(true);
  expect(await page.evaluate(() => window.kq!.walk!.stats().bodies)).toBe(15);
  expect(await page.evaluate(() => window.kq!.animals!.stats().dogs)).toBe(2);
  // Laub's lines run, then the hand into the water (the Quelle's own E)
  for (let i = 0; i < 60 && !(await page.evaluate(() => window.kq!.quelle!.info().prompt)); i++) await page.evaluate(() => (window.kq!.story!.finishTyping(), window.kq!.step(60)));
  expect(await page.evaluate((ids) => window.kq!.story!.shown().filter((id) => ids.includes(id)), laubIntro)).toEqual(laubIntro);
  const waterSave = await page.evaluate(() => {
    const k = window.kq!;
    const saved = k.ctx.save.peek();
    const loaded = k.ctx.save.load();
    k.step(2);
    return { unlocked: saved?.flags['quelle.call'] === true, loaded, activeLine: k.story!.state().dialogue?.id };
  });
  expect(waterSave).toMatchObject({ unlocked: true, loaded: true });
  expect(laubIntro).not.toContain(waterSave.activeLine);
  await expect(page.getByTestId('objective')).toContainText('Am Trog das Wasser berühren');
  expect(await page.evaluate(() => window.kq!.ctx.ui.hud.promptShown())).toEqual({ key: 'E', text: 'Wasser berühren', owner: 'quelle' });
  const tTouch = await time(page);
  await page.evaluate(() => window.kq!.press('KeyE', 2));
  for (let i = 0; i < 30 && (await beat(page)) !== 't18'; i++) await page.evaluate(() => window.kq!.step(30));
  expect(await beat(page)).toBe('t18');
  expect(await page.evaluate(() => window.kq!.ctx.ui.hud.promptShown())).toBeNull();
  // under webdriver the era shift runs on frame time, not on kq.step (core/bullet.ts): scrub it
  // through like e2e/fx.spec.ts, then let the story see shift:done
  await page.evaluate(() => {
    const k = window.kq!;
    k.step(10);
    k.fx!.shiftAt(1.9);
    k.fx!.shiftAt(3.6);
  });
  for (let i = 0; i < 10 && (await page.evaluate(() => window.kq!.story!.state().era)) !== '1789'; i++) await page.evaluate(() => window.kq!.step(60));
  const era = await page.evaluate(() => window.kq!.story!.state().era);
  if (era !== '1789') {
    const tail = await page.evaluate(() =>
      (window as unknown as { tourRec: { n: string; p: unknown; t: number }[] }).tourRec
        .filter((r) => r.n !== 'walk:bark')
        .slice(-14)
        .map((r) => `${r.n}${JSON.stringify(r.p)}@${r.t.toFixed(1)}`),
    );
    console.log(`[tour] no shift: era ${era}, ctx era ${await page.evaluate(() => window.kq!.ctx.era.current)}; last events ${tail.join(' | ')}`);
  }
  expect(era).toBe('1789');
  await expect(page.locator('.kq-toast:not(.kq-notice-out)', { hasText: 'Eine Messing-Bussole' })).toHaveCount(0);
  await page.evaluate(() => window.kq!.step(2));
  await drawOnce(page);
  const arrivalGoal = await page.evaluate(() => {
    const objective = document.querySelector<HTMLElement>('[data-testid="objective"]')!;
    return {
      text: objective.textContent,
      clipPath: getComputedStyle(objective).clipPath,
      target: window.kq!.ctx.ui.hud.questLead?.destination ?? window.kq!.ctx.ui.hud.objectiveTarget,
      coat: window.kq!.chronik!.status('clue.k1.rock'),
    };
  });
  // Laub has the word on arrival; the Bleiche bearing follows the guided fight (round twenty)
  expect(arrivalGoal.text).toContain('Laub zuhören');
  expect(arrivalGoal.text).not.toContain('das Wasser berühren');
  expect(arrivalGoal.coat).toBe('hidden');
  await expect(page.locator('.kq-prompt')).not.toContainText('Rock nehmen');
  expect(arrivalGoal.clipPath).toBe('none');
  await expectObjectiveFits(page, 'Laub zuhören');
  await page.evaluate(() => window.kq!.step(300));
  expect(await page.evaluate(() => window.kq!.walk!.stats().visible)).toBe(0);
  expect(await page.evaluate(() => window.kq!.animals!.stats().visible)).toBe(0);
  await shot(page, '12-1789');
  // Walk with Laub's arrival dialogue still running. The purpose precedes the directions.
  const welcome = () => page.evaluate(() => window.kq!.story!.shown().includes('player.q.wo'));
  for (let i = 0; i < 10 && !(await welcome()); i++) await page.evaluate(() => window.kq!.step(60));
  expect(await welcome()).toBe(true);
  const moved = await page.evaluate(() => {
    const k = window.kq!;
    const start = k.ctx.player.position.clone();
    k.press('KeyS', 30);
    return k.ctx.player.position.distanceTo(start);
  });
  expect(moved).toBeGreaterThan(0.5);
  expect(await page.evaluate(() => window.kq!.chronik!.status('clue.k1.rock'))).toBe('hidden');
  // the arrival lines in 1789, then the hand-over into chapter 2 right there: no fade, no way
  // back to the present, no „Fortsetzung folgt“
  const fades = await page.evaluate(() => {
    const k = window.kq!;
    let black = false;
    let noticeOverDialogue = false;
    for (let i = 0; i < 120 && k.story!.state().chapter === 'tour'; i++) {
      k.story!.finishTyping();
      // the guided first fight is won here; combat.spec and the unit tests play it
      if (k.story!.state().beat === 't19') k.combat!.kill('tour.probe');
      for (let j = 0; j < 6; j++) {
        k.step(10);
        if (document.querySelector<HTMLElement>('[data-testid="story-fade"]')?.dataset['to'] === '1') black = true;
        if (document.querySelector('.kqs-dlg.kqs-show') && document.querySelector(
          '.kqk-card.kqk-in:not(.kqk-held):not(.kqk-out), .kqp-card.kqp-in:not(.kqp-held):not(.kqp-out), .kq-toast:not([hidden]):not(.kq-notice-out)',
        )) noticeOverDialogue = true;
        if (k.story!.state().era !== '1789') return { back: true, black, noticeOverDialogue };
      }
    }
    k.step(2);
    return { back: false, black, noticeOverDialogue };
  });
  expect(fades, 'after the touch: a clear dialogue and continuous arrival in 1789').toEqual({
    back: false, black: false, noticeOverDialogue: false,
  });
  const s1 = await page.evaluate(() => window.kq!.story!.state());
  const arrival = ['player.q.wo', 'laub.t.1789', 'laub.t.intro.b'];
  expect((await page.evaluate(() => window.kq!.story!.shown())).filter((id) => arrival.includes(id))).toEqual(arrival);
  expect(s1.completed).toContain('tour');
  expect(s1.chapter).toBe('k1');
  expect(s1.beat).toBe('k1_0');
  expect(s1.era).toBe('1789');
  expect(s1.objective).toEqual({ id: 'k1.ankunft', text: 'Zur Bleiche gehen', x: 1001.08, z: -880.9 });
  await expectChapterCard(page, 'Kapitel 2 · Sommer 1789');
  expect(await page.evaluate(() => window.kq!.story!.shown().some((id) => id?.startsWith('laub.k1.')))).toBe(false);
  await expect(page.getByTestId('quest-banner')).toBeHidden();
  expect(await page.evaluate(() => window.kq!.quests!.state().quests['q.k1.kleider']?.state ?? 'hidden')).toBe('hidden');
  expect(await page.evaluate(() => window.kq!.quelle!.info().prompt), 'no second touch').toBe(false);
  expect(await page.evaluate(() => window.kq!.walk!.stats().bodies)).toBe(0);
  await expectHandover(page);
  const briefShown = () => page.evaluate(() => window.kq!.story!.shown().includes('laub.k1.bleiche'));
  for (let i = 0; i < 55 && !(await briefShown()); i++) await page.evaluate(() => window.kq!.step(60));
  expect(await briefShown()).toBe(true);
  const brief = await page.evaluate(() => window.kq!.story!.shown().filter((id) => id === 'laub.k1.fremde' || id === 'laub.k1.bleiche'));
  expect(brief).toEqual(['laub.k1.fremde', 'laub.k1.bleiche']);
  // the deer photo is a tour-only extra on top
  expect(await page.evaluate(() => window.kq!.photo!.has('reh.ricke'))).toBe(true);
  await page.evaluate(() => window.kq!.step(120));
  await shot(page, '13-k1-start');

  const rec = await page.evaluate(() => (window as unknown as { tourRec: { n: string; p: { beat?: string; resume?: boolean }; t: number }[] }).tourRec);
  const beatEvents = rec.filter((r) => r.n === 'story:beat');
  expect(beatEvents.filter((r) => !r.p.resume).map((r) => r.p.beat))
    .toEqual(['t1', 't2', 't2b', ...Array.from({ length: 18 }, (_, i) => `t${i + 3}`), 'k1_0']);
  const beats = beatEvents.map((r) => ({ beat: r.p.beat, t: +(r.t - t0).toFixed(1) }));
  const out = { beats, deerStart: +(tDeer0 - t0).toFixed(1), deerPhoto: +(tDeer - t0).toFixed(1), touch: +(tTouch - t0 - strayS).toFixed(1), strayS: +strayS.toFixed(1), barks: rec.filter((r) => r.n === 'walk:bark').map((r) => (r.p as unknown as { id: string }).id) };
  writeFileSync(`${OUT}/timings.json`, JSON.stringify(out, null, 2));
  console.log(`[tour] timings ${JSON.stringify(out)}`);
  expect(errors).toEqual([]);
});
