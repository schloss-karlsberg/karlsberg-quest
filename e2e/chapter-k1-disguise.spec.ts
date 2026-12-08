import { expect } from '@playwright/test';
import { drawOnce, logicTest as test } from './helpers/logic-page';
import { COAT_REACH, LIESE } from '../src/systems/bleiche/layout';
import { ciScale, reviewShots } from './helpers/ci';
import { trackErrors } from './helpers/common';
import { fight, qn, qs, untilQuest } from './helpers/prolog';
import { DISGUISE_SPOTS, boot, flags, playDisguise, shot, story, talk, upd } from './helpers/k1';

/**
 * Chapter 1's disguise opening (story k1_0b → k1_0c, docs/IDEAS-ROUND11.md §2, the court system
 * src/systems/court): the Gardist at the gitter sends you out in modern clothes; Kaspar's coat lifted off
 * Liese's line unseen, the paper from the Hofgärtner, the letter, the Musterung → admitted; and the
 * other way to the coat: Liese asked, three Mahnbriefe chased out of her linen.
 * Screenshots: test-results/screens/ch-k1-0b-*.png, ch-k1-0c-*.png.
 */
test.describe.configure({ timeout: ciScale(600_000) });

async function startInSummer(page: import('@playwright/test').Page): Promise<void> {
  await boot(page, 'k1_0b');
  await page.evaluate(() => {
    const k = window.kq!;
    k.ctx.era.set('1789');
    k.teleport(1059.3, -833.1, 204, 0);
    k.step(4);
  });
  // A direct chapter jump shows the chapter card. Its hold includes the court cue and quest offer.
  await upd(page, 420);
  expect(await story(page)).toMatchObject({ era: '1789', beat: 'k1_0b' });
  expect(await page.evaluate(() => window.kq!.court!.state().sets)).toContain('k1');
}

async function waitForLieseCatch(page: import('@playwright/test').Page): Promise<void> {
  // The teleport's draw brings Liese into view. A subsequent fixed step can trigger her warning.
  await expect.poll(() => page.evaluate(() => {
    const k = window.kq!;
    k.step(2);
    return k.story!.state().objective?.id;
  })).toBe('k1.rock.caught');
}

/** Every subtitle shown since `recordSubs` (lines last 3–4 s; the checks come later). */
type SubW = { __subs?: string[] };
const recordSubs = (page: import('@playwright/test').Page) =>
  page.evaluate(() => {
    const w = window as unknown as SubW;
    if (w.__subs) return;
    w.__subs = [];
    const hud = window.kq!.ctx.ui.hud;
    const orig = hud.subtitle.bind(hud);
    hud.subtitle = (...args: Parameters<typeof hud.subtitle>) => {
      w.__subs!.push(args[1]);
      return orig(...args);
    };
  });
const subs = (page: import('@playwright/test').Page) => page.evaluate(() => (window as unknown as SubW).__subs ?? []);

test('k1 disguise: modern clothes are refused at the gitter; coat taken unseen, letter, Musterung → admitted', async ({ page }) => {
  const errors = trackErrors(page);
  await startInSummer(page);
  await recordSubs(page);
  expect((await story(page)).objective).toMatchObject({ id: 'k1.rock', x: COAT_REACH.x, z: COAT_REACH.z });
  await page.evaluate(() => window.kq!.press('KeyG', 2));
  expect(await page.evaluate(() => window.kq!.lantern!.state().lit)).toBe(false);
  await expect(page.locator('.kq-oil')).toBeHidden();
  const npcs = await page.evaluate(() => window.kq!.npc!.list().map((n) => n.npc));
  for (const id of ['liese', 'hofgaertner', 'gardist-tor', 'gardist', 'lakai']) expect(npcs).toContain(id);
  await page.evaluate(({ x, z }) => {
    const k = window.kq!;
    k.teleport(1003.6, -875.7, 0, 0);
    (window as unknown as { __k1: { face(x: number, z: number): void } }).__k1.face(x, z);
    k.step(6);
  }, LIESE);
  await waitForLieseCatch(page);
  await expect(page.getByTestId('quest-tracker')).toContainText('Liese hat dich gesehen');
  const glyph = page.getByTestId('npc-glyph-liese');
  await expect(glyph).toHaveAttribute('data-mark', 'caught');
  await expect(glyph.locator('svg')).toBeVisible();
  await page.evaluate(() => {
    const k = window.kq!;
    k.teleport(1035.7, -855.1, 0, 0);
    k.step(10);
  });
  await expect(page.getByTestId('quest-tracker')).not.toContainText('Liese hat dich gesehen');
  // Land just inside the service approach, where an old save or a gap in collision can put us.
  await page.evaluate(() => window.kq!.teleport(1232, -1102, 0, 0));
  // Finish any spoken lines before the guard turns the player back.
  await expect.poll(() => page.evaluate(() => {
    const k = window.kq!;
    k.step(120);
    const { x, z } = k.ctx.player.position;
    return { x, z, admitted: k.court!.state().admitted };
  })).toEqual({ x: 1180, z: -1112, admitted: false });
  expect(await qn(page, 'q.k1.ankunft', 'wechsel')).toBe(0);
  expect(await qn(page, 'q.k1.ankunft', 'wache')).toBe(0);
  expect((await story(page)).beat).toBe('k1_0b');
  // in the modern jacket at the gate: the Gardist sees the costume and escorts you to the forecourt
  await page.evaluate((g) => {
    const k = window.kq!;
    k.teleport(g.x, g.z, 0, 0);
    k.step(4);
  }, { x: DISGUISE_SPOTS.toGate.at(-1)![0], z: DISGUISE_SPOTS.toGate.at(-1)![1] });
  await upd(page, 10);
  expect(await page.evaluate(() => window.kq!.court!.inspect('gardist-tor'))).toBe('eject');
  expect((await subs(page)).some((l) => l.includes('vom Theater'))).toBe(true);
  await upd(page, 80);
  let c = await page.evaluate(() => window.kq!.court!.state());
  expect(c.ejected).toBe(1);
  expect(c.admitted).toBe(false);
  await page.evaluate(() => window.kq!.ctx.ui.modals.closeAll());
  await upd(page, 10);
  expect((await story(page)).beat).toBe('k1_0b');
  // the steal path, the paper, the letter, the Musterung (with its own checks)
  c = await playDisguise(page);
  expect(c.admitted).toBe(true);
  expect(c.costume).toBe('court');
  expect((await subs(page)).some((l) => l.includes('Hofrat Amsel'))).toBe(true);
  const f = await flags(page);
  expect(f['flag.k1_kleid']).toBe('genommen');
  // the gate stands open; the day at the court has no oil timer (the first stay is not cut short)
  expect(!!(await story(page)).meters.oil).toBe(false);
  await (reviewShots ? shot(page, '0c-eingelassen') : drawOnce(page));
  expect(errors).toEqual([]);
});

test('k1 disguise: the favour — Liese asked, three Mahnbriefe out of her linen, the coat lent', async ({ page }) => {
  const errors = trackErrors(page);
  await startInSummer(page);
  expect(await qs(page, 'q.k1.kleider')).toBe('active');
  // in front of Liese (within her talk radius)
  await page.evaluate(() => {
    const k = window.kq!;
    k.teleport(1006.3, -872.2, 0, 0);
    (window as unknown as { __k1: { face(x: number, z: number): void } }).__k1.face(1004.85, -870.3);
    k.step(6);
  });
  // The teleport brings her into draw distance. Let the rendered body enter talk range on the next tick.
  await expect.poll(() => page.evaluate(() => {
    const k = window.kq!;
    k.step(1, { draw: false });
    return k.npc!.state().near;
  })).toBe('liese');
  const offered = await talk(page, 'liese', ['rock']);
  expect(offered).toContain('rock');
  const obsoleteAdvice = await page.evaluate(() => {
    const k = window.kq!;
    const heard: string[] = [];
    for (let i = 0; i < 12; i++) {
      k.step(20, { draw: false });
      const line = k.story!.state().dialogue;
      if (line?.speaker === 'laub' && /Ein Rock, der nicht leuchtet\.|hinter die zweite Leine|Eine Kastanie neben die Wäscherin/.test(line.text)) heard.push(line.text);
    }
    return heard;
  });
  expect(obsoleteAdvice).toEqual([]);
  expect(await qn(page, 'q.k1.kleider', 'bitte')).toBe(1);
  expect(await page.evaluate(() => window.kq!.quests!.lead())).toMatchObject({ objective: 'zettel' });
  // the Mahnbriefe rise on the meadow southwest of Liese
  await page.evaluate(() => {
    const k = window.kq!;
    k.teleport(998, -886, 180, 0);
    k.step(30);
  });
  expect(await page.evaluate(() => window.kq!.combat!.enemies().filter((e) => e.kind === 'mahnbrief').length)).toBe(3);
  expect(await page.evaluate(() => window.kq!.combat!.enemies().some((e) => e.group === 'q.k1.kleider.zettel+escort' && e.kind === 'foliant'))).toBe(true);
  await fight(page, 'mahnbrief', { hits: 3 });
  await upd(page, 60);
  expect(await qn(page, 'q.k1.kleider', 'zettel')).toBe(3);
  expect((await flags(page))['disguise.coat']).toBeFalsy();
  expect(await page.evaluate(() => window.kq!.quests!.lead()?.label)).toContain('Kaspars Rock abholen');
  await page.evaluate(() => {
    window.kq!.teleport(1006.3, -872.2, 0, 0);
    window.kq!.step(30);
  });
  const f = await flags(page);
  expect(f['disguise.coat']).toBe(true);
  expect(f['flag.k1_kleid']).toBe('geliehen');
  expect(await page.evaluate(() => window.kq!.scenery?.coat().visible ?? true)).toBe(false);
  expect(await untilQuest(page, 'q.k1.kleider', 'done', 10)).toBe('done');
  expect(await untilQuest(page, 'q.k1.brief', 'active', 10)).toBe('active');
  expect(errors).toEqual([]);
});

test('short Bleiche HUD clears the centre and keeps the touch eye unobstructed', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 367 });
  await startInSummer(page);
  await page.evaluate(() => {
    const k = window.kq!;
    k.teleport(1217.6, -1098.5, 0, 0);
    k.step(6);
  });
  await drawOnce(page);
  const meter = page.getByTestId('court-meter');
  const era = page.locator('.kq-era-label');
  const stamina = page.locator('.kqc-st');
  await expect(meter).toBeVisible();
  await expect.poll(async () => {
    const [label, bar, attention] = await Promise.all([era.boundingBox(), stamina.boundingBox(), meter.boundingBox()]);
    // World-distance chips end at most 112 px from the bottom, and compass chips are higher.
    return !!label && !!bar && !!attention && label.y + label.height <= bar.y && attention.y > 367 - 112;
  }).toBe(true);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.evaluate(({ x, z }) => {
    const k = window.kq!;
    k.ctx.settings.update((s) => (s.touchControls = 'on'), 'touchControls');
    k.ctx.settings.update((s) => (s.reducedMotion = true), 'reducedMotion');
    k.ctx.settings.update((s) => (s.cameraMode = 'first'), 'cameraMode');
    k.teleport(1003.6, -875.7, 0, 0);
    (window as unknown as { __k1: { face(x: number, z: number): void } }).__k1.face(x, z);
    k.step(6);
  }, LIESE);
  await waitForLieseCatch(page);
  // Project the eye after the catch has opened its dialogue card.
  await drawOnce(page);
  const glyph = page.getByTestId('npc-glyph-liese');
  const dialogue = page.getByTestId('dialogue');
  const vitals = page.getByTestId('hud-vitals');
  await expect(glyph).toHaveAttribute('data-mark', 'caught');
  await expect(page.getByTestId('touch')).toBeVisible();
  await expect(page.getByTestId('touch-lantern')).toBeHidden();
  await expect(dialogue).toHaveClass(/kqs-show/);
  await expect(vitals).toBeVisible();
  await expect.poll(async () => {
    const [eye, line, bars] = await Promise.all([glyph.boundingBox(), dialogue.boundingBox(), vitals.boundingBox()]);
    const fits = !!eye && [line, bars].every((panel) => !!panel && (
      eye.x + eye.width <= panel.x || eye.x >= panel.x + panel.width ||
      eye.y + eye.height <= panel.y || eye.y >= panel.y + panel.height
    ));
    return fits ? 'fits' : JSON.stringify({ eye, line, bars });
  }).toBe('fits');
  const safe = await glyph.evaluate((el) => {
    const { left, right } = el.getBoundingClientRect();
    // Move a safe edge into the projected glyph while leaving room on the other side.
    const fromLeft = (left + right) / 2 < window.innerWidth / 2;
    const edge = fromLeft ? Math.ceil(left) + 12 : Math.floor(right) - 12;
    const inset = fromLeft ? edge : window.innerWidth - edge;
    document.documentElement.style.setProperty(fromLeft ? '--kq-safe-l' : '--kq-safe-r', `${inset}px`);
    window.kq!.step(0);
    return { fromLeft, edge };
  });
  await drawOnce(page);
  const safeEye = await glyph.boundingBox();
  expect(safeEye).not.toBeNull();
  if (safe.fromLeft) expect(safeEye!.x).toBeGreaterThanOrEqual(safe.edge + 3);
  else expect(safeEye!.x + safeEye!.width).toBeLessThanOrEqual(safe.edge - 3);
});

test('640×360 keyboard: long dialogue clears the vitals at both court meter anchors', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 360 });
  await startInSummer(page);
  await page.evaluate(() => {
    const k = window.kq!;
    k.ctx.settings.update((s) => (s.touchControls = 'off'), 'touchControls');
    // The patrolling guards can reach talk range of this spot, and their prompt then shares the
    // bottom band with the line. This case checks the line against the vitals only.
    for (const id of ['gardist', 'gardist-tor']) k.npc!.despawn(id);
    k.teleport(1217.6, -1098.5, 0, 0);
    k.step(6);
    k.ctx.events.emit('dialogue:say', {
      // This case needs its synthetic line immediately to check both anchors.
      speaker: 'laub', interrupt: true, ms: 9000,
      text: 'Schau dir die Bleiche genau an. Zwischen den Tüchern kannst du ungesehen den Weg zum Wasser finden. '.repeat(5).trim(),
    });
    k.step(1);
    k.story!.finishTyping();
  });
  await expect(page.locator('html[data-kq-touch]')).toHaveCount(0);
  const meter = page.getByTestId('court-meter');
  const dialogue = page.getByTestId('dialogue');
  const vitals = page.getByTestId('hud-vitals');
  // The court sets the meter on drawn frames, and a watcher counts once its figure is drawn. The
  // second „Neue Aufgabe“ banner used to bring those frames by chance (round twenty, R20-3).
  await drawOnce(page);
  await drawOnce(page);
  const courtDiag = await page.evaluate(() => {
    const k = window.kq!;
    const p = k.ctx.player.position;
    const npcs = (k.npc!.list() as { id?: string; npc?: string; x: number; z: number }[]).map((n) => `${n.id ?? n.npc}@${Math.round(n.x)},${Math.round(n.z)}`);
    return JSON.stringify({ court: k.court!.state(), pos: [Math.round(p.x), Math.round(p.z)], npcs, cine: k.ctx.cinematic?.cameraOwner ?? null, beat: k.story!.state().beat, era: k.ctx.era.current });
  });
  await expect(meter, courtDiag).not.toHaveClass(/kq-court-off/, { timeout: 8000 });
  await expect(dialogue).toHaveClass(/kqs-show/);
  await expect(dialogue).toContainText('Zwischen den Tüchern');
  await expect(vitals).toBeVisible();
  expect(await page.evaluate(() => ({ owner: window.kq!.ctx.ui.hud.promptOwner?.() ?? null, near: window.kq!.state().flags['npc.near'] ?? null })))
    .toEqual({ owner: null, near: null });
  for (const bottom of [82, 12]) {
    if (bottom === 12) {
      // The second anchor: the meter hides because no watcher is near (the court system sets the
      // class on every frame, so forcing it from the test lasted only until the next frame).
      // The same line stays up; a step is far less than its hold.
      await page.evaluate(() => {
        const k = window.kq!;
        k.teleport(1059.3, -833.1, 0, 0);
        k.step(1);
      });
      await expect(meter).toHaveClass(/kq-court-off/);
    }
    await drawOnce(page);
    await expect.poll(async () => {
      const [line, bars] = await Promise.all([dialogue.boundingBox(), vitals.boundingBox()]);
      const state = await page.evaluate(() => ({
        dialogue: document.querySelector('[data-testid="dialogue"]')?.className ?? null,
        meter: document.querySelector('[data-testid="court-meter"]')?.className ?? null,
      }));
      const ok = !!line && !!bars && line.x >= bars.x + bars.width &&
        line.y > 180 && Math.abs(360 - line.y - line.height - bottom) < 1;
      return ok ? 'fits' : JSON.stringify({ bottom, line, bars, ...state });
    }).toBe('fits');
  }
});
