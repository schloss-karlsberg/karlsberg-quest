import { applyCampaignHud, campaignHudLoadout } from './helpers/campaign-hud';
import { expectHudLayout } from './helpers/hud-layout';
import { type Page, type TestInfo, expect, test } from '@playwright/test';
import { ciScale } from './helpers/ci';
import { trackErrors } from './helpers/common';
import { logicPage } from './helpers/logic-page';
import { waitForHooks } from './helpers/pause';

/**
 * The Festsaal choice of chapter „Der Nachmittag“ (k3_4) in the real game at the low tier, as a
 * first-time player meets it (round 22, R22-2): the room on entry through the door of the
 * Prunktreppe, each of the three things with its prompt, the gauge of the time limit, and the way
 * out at the door. Frames on request: every checked view draws real frames, and each view is
 * attached to the report at 640×360 and at 1280×720 (the JSON report is uploaded with every
 * hosted run). The rules behind it are unit-tested on the same content in
 * tests/festsaal-room.test.ts and tests/festsaal-choice.test.ts.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

const HALL = 'B01.2.og-festsaal';
const SIZES = [{ width: 640, height: 360 }, { width: 1280, height: 720 }];
const LABEL: Record<string, string> = {
  tuergriff: 'Türgriff · aus Matthes’ Wand',
  dukat: 'Dukat · der Lohn',
  uhr: 'Uhr · sie tickt weiter',
  nichts: 'Nichts nehmen. Hinaus.',
};

async function chipIsClear(page: Page, where: string): Promise<void> {
  const chip = page.getByTestId('gauge-k3.wahl');
  await expect.soft(chip, where).toBeVisible({ timeout: 2_000 });
  await expect.soft(chip, where).toContainText(/Hanne wartet · \d+/, { timeout: 2_000 });
}

/**
 * Draw the view at both sizes and attach each picture BEFORE its checks run, so a red run still
 * shows what was on screen. The checks inside are soft: one run gives all ten pictures.
 */
async function view(page: Page, info: TestInfo, name: string, check: (size: { width: number; height: number }) => Promise<void>): Promise<void> {
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await page.evaluate(() => new Promise<void>((ready) => requestAnimationFrame(() => requestAnimationFrame(() => ready()))));
    await page.evaluate(() => window.kq!.screenshotReady(1));
    await info.attach(`festsaal-${name}-${size.width}x${size.height}`, {
      body: await page.screenshot({ timeout: ciScale(60_000) }),
      contentType: 'image/png',
    });
    await expectHudLayout(page, `Festsaal ${name} at ${size.width}×${size.height}`);
    await check(size);
  }
}

/** Where the four things are, the stair door, Hanne, and what the room offers and the camera does now. */
const room = (page: Page) => page.evaluate((hall) => {
  const k = window.kq as Any;
  const fest = k.interiors.festsaal();
  const door = k.interiors.doors().find((d: Any) => d.from === 'B01.1.eg-prunktreppe' && d.to === hall);
  const hanne = k.npc.list().find((f: Any) => f.npc === 'hanne');
  const camera = k.ctx.camera;
  camera.updateMatrixWorld(true);
  const Vector = camera.position.constructor;
  // normalised screen position of each thing (−1 … 1 across and up; z < 1: in front of the lens)
  const screen = Object.fromEntries(fest.spots.map((s: Any) => {
    const p = new Vector(s.x, s.y, s.z).project(camera);
    return [s.key, { x: p.x, y: p.y, z: p.z }];
  }));
  const p = k.ctx.player.position;
  return {
    active: fest.active as boolean, taken: fest.taken as string | null, offered: fest.offered as string | null,
    spots: Object.fromEntries(fest.spots.map((s: Any) => [s.key, s])) as Record<string, { x: number; y: number; z: number; out?: [number, number]; toRoom?: [number, number] }>,
    door: door as { x: number; z: number; nx: number; nz: number },
    hanne: hanne as { x: number; z: number; alpha: number; lens: number; visible: boolean },
    screen: screen as Record<string, { x: number; y: number; z: number }>,
    camera: k.camera.state() as { distance: number; head: number; space: number; lensSpace: number },
    player: { x: p.x as number, z: p.z as number },
    prompt: (document.querySelector('.kq-prompt.show')?.textContent ?? '') as string,
    gauge: !!k.story.meters()['k3.wahl'],
    beat: k.story.state().beat as string,
  };
}, HALL);

/** Stand at x / z in the hall looking along (dx, dz), and let the camera settle. */
async function stand(page: Page, x: number, z: number, dx: number, dz: number, pitch = -8): Promise<void> {
  await page.evaluate(({ hall, x, z, yaw, pitch }) => {
    const k = window.kq as Any;
    k.interiors.enter(hall, { x, z, yaw, pitch });
    k.step(40);
  }, { hall: HALL, x, z, yaw: (Math.atan2(dx, -dz) * 180) / Math.PI, pitch });
}

test('the Festsaal choice: the room on entry, each thing, the gauge and the way out', async ({ page }, info) => {
  test.setTimeout(ciScale(420_000));
  const errors = trackErrors(page);
  await page.setViewportSize(SIZES[0]!);
  await logicPage(page);
  await page.goto('./?notitle&nosave&fresh&manual&q=low');
  await waitForHooks(page, ['story', 'interiors', 'npc', 'fx', 'quests', 'progression']);
  await page.evaluate((hall) => {
    const k = window.kq as Any;
    k.ctx.state.mutable.flags['barks.quiet'] = true;
    // a player who comes up the stair has met the smoke in the vestibule: its lesson is not shown here
    k.ctx.state.mutable.flags['fire.smokeTaught'] = true;
    k.story.start('Alex');
    k.story.goto('k3', 'k3_3');
    // the jump shows the chapter's title card, which a player saw an hour ago: let it run out
    // (it counts game time), at the chapter's start in the present
    k.step(480);
    // … and Laub's offer of the quest, which he speaks at the torch
    for (let i = 0; i < 60 && (k.story.state().dialogue || k.story.state().pendingLines); i++) k.step(30);
    k.setEra('1793-07');
    k.step(4);
    k.ctx.state.mutable.flags['fire.hold'] = false;
    k.ctx.state.mutable.inventory.clues.push('clue.k3.fackel');
    // build the palace round the hall; the smoke of the fire below already hangs in it
    k.interiors.enter(hall, { u: 0.5, v: 0.1 });
    k.interiors.fire(hall, 'smoke');
  }, HALL);
  await applyCampaignHud(page, 'k3/k3_4');
  await expect.soft(page.locator('.kqs-card.kqs-show'), 'the chapter card is gone before the hall').toHaveCount(0);

  // ---- 1. on entry: a step inside the stair door, looking into the hall -------------------------
  await expect(page.getByTestId('hud-xp')).toHaveAttribute('data-level', String(campaignHudLoadout('k3/k3_4').level));
  await expect(page.locator('.kqc-skills .kqc-skill')).toHaveCount(3);
  await expect(page.getByTestId('hud-quick')).toHaveAttribute('data-item', 'item.balsam');
  const door = (await room(page)).door;
  await stand(page, door.x + door.nx * 0.5, door.z + door.nz * 0.5, door.nx, door.nz);
  await page.evaluate(() => {
    const k = window.kq as Any;
    for (let i = 0; i < 160 && !k.interiors.festsaal().active; i++) k.step(15);
  });
  let r = await room(page);
  expect(r.beat).toBe('k3_4');
  expect(r.active).toBe(true);
  expect(Object.keys(r.spots).sort()).toEqual(['dukat', 'nichts', 'tuergriff', 'uhr']);
  // Hanne waits at the far end of the hall beside the door her handle came from, not in the middle of it
  expect(Math.hypot(r.hanne.x - door.x, r.hanne.z - door.z)).toBeGreaterThan(5.5);
  // her body is in (the model has loaded and faded in)
  await expect.configure({ soft: true }).poll(() => page.evaluate(() => {
    const k = window.kq as Any;
    k.step(2);
    return k.npc.list().find((f: Any) => f.npc === 'hanne')?.alpha ?? 0;
  }), { timeout: ciScale(60_000) }).toBe(1);
  await view(page, info, '1-entry', async () => {
    const now = await room(page);
    // never the way out as the first prompt, and no prompt at all at the door: not the room's,
    // and not „Untersuchen“ for the clue the story hands over after the choice
    expect.soft(now.offered).toBeNull();
    expect.soft(now.prompt).toBe('');
    await expect.soft(page.getByTestId('gauge-k3.wahl')).toHaveText('Hanne wartet');
    await expect.soft(page.locator('.kqs-card.kqs-show')).toHaveCount(0);
    await expect.soft(page.locator('.kq-fx-gauge.smoke')).toBeVisible();
    await expect.soft(page.locator('.kq-subtitles .line').filter({ hasText: 'Rauch' })).toHaveCount(0);
    // The lens is clear of the character and the opening frames the room.
    expect.soft(now.camera.distance).toBeGreaterThan(0.9);
    // Inside FADE_NEAR (1.3 m) the character thins; the doorway boom keeps it at 78–90 %.
    expect.soft(now.camera.head).toBeGreaterThan(1.05);
    // all three things are in the frame, in front of the lens
    for (const key of ['tuergriff', 'dukat', 'uhr']) {
      const at = now.screen[key]!;
      expect.soft(at.z, key).toBeLessThan(1);
      expect.soft(Math.abs(at.x), `${key} across`).toBeLessThan(0.97);
      expect.soft(Math.abs(at.y), `${key} up`).toBeLessThan(0.97);
    }
    // Hanne is drawn whole: not at the lens, not between it and the player
    expect.soft(now.hanne.lens).toBe(1);
  });

  // walking in: the lens follows through the door, and the room offers nothing on the way
  const walk = await page.evaluate(() => {
    const k = window.kq as Any;
    const seen: { boom: number; head: number; offered: string | null }[] = [];
    for (let i = 0; i < 10; i++) {
      k.press('KeyW', 6);
      seen.push({ boom: k.camera.state().distance, head: k.camera.state().head, offered: k.interiors.festsaal().offered });
    }
    return seen;
  });
  expect.soft(walk.map((s) => s.offered)).toEqual(Array(10).fill(null));
  expect.soft(Math.min(...walk.map((s) => s.boom))).toBeGreaterThan(0.9);
  expect.soft(Math.min(...walk.map((s) => s.head))).toBeGreaterThan(1.05);

  await view(page, info, '1-walking-one-second', async () => {
    const now = await room(page);
    for (const key of ['tuergriff', 'dukat', 'uhr']) {
      const at = now.screen[key]!;
      expect.soft(at.z, key).toBeLessThan(1);
      expect.soft(Math.abs(at.x), key).toBeLessThan(1);
    }
  });

  // ---- 2. the explanation is spoken, then the gauge of the time limit comes up -------------------
  const said = await page.evaluate(() => {
    const k = window.kq as Any;
    for (let i = 0; i < 90 && !k.story.meters()['k3.wahl']; i++) k.step(30);
    return k.story.shown() as string[];
  });
  expect.soft(said).toEqual(expect.arrayContaining(['laub.k3.festsaal', 'hanne.k3.05', 'laub.k3.festsaal_wahl']));
  r = await room(page);
  expect.soft(r.gauge).toBe(true);
  expect.soft(r.beat).toBe('k3_4');
  await expect.soft(page.getByTestId('gauge-k3.wahl')).toContainText('Hanne wartet', { timeout: 2_000 });
  // the tracker names the three things and the way out
  await expect.soft(page.getByTestId('quest-tracker')).toContainText('Ein Stück mitnehmen.', { timeout: 2_000 });

  // The actual Baumeister room label, lead text and question mark in the two short layouts.
  for (const [width, height, touch] of [[640, 360, false], [667, 375, true]] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate((touch) => {
      const k = window.kq!;
      k.ctx.settings.update((settings) => { settings.touchControls = touch ? 'on' : 'off'; }, 'touchControls');
      k.step(30);
    }, touch);
    await page.evaluate(() => window.kq!.screenshotReady(1));
    await info.attach(`festsaal-layout-${width}x${height}${touch ? '-touch' : ''}`, {
      body: await page.screenshot({ timeout: ciScale(60_000) }),
      contentType: 'image/png',
    });
    await expectHudLayout(page, `Festsaal choice at ${width}×${height}`);
    const lead = page.locator('[data-quest="q.k3.festsaal"] [data-obj="wahl"].kqq-lead .kqq-tt');
    await expect.soft(lead).toContainText('Sonst zur Tür.');
    expect.soft(await lead.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const text = range.getBoundingClientRect();
      const column = el.closest('.kq-tl')!.getBoundingClientRect();
      return text.bottom <= column.bottom + 1 && text.right <= column.right + 1 && text.height > 0;
    })).toBe(true);
    const date = page.locator('.kq-era-label');
    const roomTag = page.getByTestId('room-tag');
    await expect.soft(date).toBeVisible({ timeout: ciScale(3_000) });
    await expect(page.getByTestId('hud-talent-chip')).toBeHidden();
    await expect.soft(roomTag).toBeVisible({ timeout: ciScale(3_000) });
    const [day, name, glyph, chip] = await Promise.all([
      date.boundingBox(), roomTag.boundingBox(), page.getByTestId('npc-glyph-hanne').boundingBox(),
      page.getByTestId('gauge-k3.wahl').boundingBox(),
    ]);
    const apart = (a: NonNullable<typeof day>, b: NonNullable<typeof day>) =>
      a.x + a.width <= b.x + 1 || b.x + b.width <= a.x + 1 ||
      a.y + a.height <= b.y + 1 || b.y + b.height <= a.y + 1;
    expect.soft(day && name && apart(day, name)).toBe(true);
    expect.soft(chip && (!glyph || apart(glyph, chip))).toBe(true);
    if (touch) {
      // the resting joystick hint (shown until the stick first moves, e.g. after a Continue in
      // the hall) keeps out of the timer's band
      const ghost = await page.getByTestId('touch-stick-ghost').boundingBox();
      expect.soft(chip && (!ghost || apart(ghost, chip)), 'stick hint clear of the timer').toBe(true);
    }
  }
  await page.evaluate(() => {
    const k = window.kq!;
    k.ctx.settings.update((settings) => { settings.touchControls = 'off'; }, 'touchControls');
  });

  // ---- 3. each thing: 1.3 m in front of it, the view a little to its left so that it shows
  // beside the character (the lens is over the right shoulder) -----------------------------------
  for (const key of ['tuergriff', 'dukat', 'uhr']) {
    const s = r.spots[key]!;
    let [tx, tz] = s.toRoom ?? [s.x - r.hanne.x, s.z - r.hanne.z];
    const l = Math.hypot(tx, tz);
    tx /= l;
    tz /= l;
    // someone who looks at the thing from the room looks along −t; their left is (−tz, tx)
    await stand(page, s.x + tx * 1.3, s.z + tz * 1.3, -tx * 1.3 - tz * 0.6, -tz * 1.3 + tx * 0.6, -12);
    await view(page, info, `2-${key}`, async () => {
      const now = await room(page);
      expect.soft(now.offered, key).toBe(key);
      expect.soft(now.prompt, key).toContain(LABEL[key]!);
      await chipIsClear(page, key);
      expect.soft(now.camera.head, `${key}: lens to head`).toBeGreaterThan(1.3);
      expect.soft(now.camera.lensSpace, `${key}: lens in the hall`).toBe(now.camera.space);
      const at = now.screen[key]!;
      expect.soft(at.z, key).toBeLessThan(1);
      expect.soft(Math.abs(at.x), `${key} across`).toBeLessThan(0.9);
      expect.soft(Math.abs(at.y), `${key} up`).toBeLessThan(0.9);
      // Hanne is drawn whole: she is not at the lens or between it and the player
      expect.soft(now.hanne.lens, `${key}: Hanne`).toBe(1);
    });
    // from the edge of the reach, with the back to the thing: still offered (no facing test)
    await stand(page, s.x + tx * 1.25, s.z + tz * 1.25, tx, tz);
    expect.soft((await room(page)).offered, `${key} with the back to it`).toBe(key);
  }

  // ---- 4. the way out: back at the stair door, turned to leave ----------------------------------
  const exit = r.spots.nichts!;
  await stand(page, door.x + door.nx * 1.0, door.z + door.nz * 1.0, door.nx, door.nz);
  expect.soft((await room(page)).offered).toBeNull();
  await stand(page, door.x + door.nx * 1.0, door.z + door.nz * 1.0, exit.out![0], exit.out![1], -6);
  await view(page, info, '3-door', async () => {
    const now = await room(page);
    expect.soft(now.offered).toBe('nichts');
    expect.soft(now.prompt).toContain(LABEL.nichts!);
    await chipIsClear(page, 'door');
  });

  // ---- 5. the choice: take Hanne's door handle and read where it went --------------------------
  const handle = r.spots.tuergriff!;
  const intoRoom = handle.toRoom ?? [handle.x - r.hanne.x, handle.z - r.hanne.z];
  const length = Math.hypot(...intoRoom);
  const tx = intoRoom[0]! / length, tz = intoRoom[1]! / length;
  await stand(page, handle.x + tx * 1.1, handle.z + tz * 1.1, -tx, -tz, -12);
  expect((await room(page)).offered).toBe('tuergriff');
  const after = await page.evaluate(() => {
    const k = window.kq as Any;
    k.press('KeyE', 1);
    k.step(6);
    const id = 'item.charm.tuergriff';
    const progress = k.progression.state();
    return { flags: k.state().flags, beat: k.story.state().beat, gauge: !!k.story.meters()['k3.wahl'],
      active: k.interiors.festsaal().active, charm: progress.inventory[id] ?? 0, equipped: progress.equipped.charms.includes(id) };
  });
  expect(after.flags).toMatchObject({ 'festsaal.took': 'tuergriff', 'flag.k3_objekt': 'tuergriff', 'choice.k3.objekt': 'tuergriff' });
  expect(after).toMatchObject({ beat: 'k3_5', gauge: false, active: false, charm: 1 });
  await expect(page.getByTestId('gauge-k3.wahl')).toHaveCount(0);
  // The handle's own words come first, then where it went: step until the receipt is up.
  for (let i = 0; i < 30; i++) {
    if ((await page.locator('.kq-toast').allTextContents()).join(' | ').includes('Der Türgriff ·')) break;
    await page.evaluate(() => (window.kq as Any).step(0.5));
    await page.evaluate(() => new Promise<void>((ready) => requestAnimationFrame(() => ready())));
  }
  await view(page, info, '4-handle-receipt', async () => {
    await expect.soft(page.locator('.kq-toast')).toContainText(`Der Türgriff · ${after.equipped ? 'angelegt' : 'im Beutel'}`);
  });
  // Still in the hall at 640×360, crouched: the whole escape line fits above the vitals (the room
  // tag's row pushed its second line below the column's clip, train 36 playtest).
  await page.setViewportSize(SIZES[0]!);
  await page.evaluate(() => {
    const k = window.kq!;
    k.press('KeyC', 1);
    k.step(10);
  });
  await page.evaluate(() => window.kq!.screenshotReady(1));
  await info.attach('festsaal-escape-lead-in-the-hall', { body: await page.screenshot(), contentType: 'image/png' });
  const hallEscape = page.locator('[data-quest="q.k3.festsaal"] [data-obj="hinaus"].kqq-lead .kqq-tt');
  await expect(hallEscape).toContainText(/südliche Dienertreppe/i, { timeout: ciScale(2_000) });
  expect(await hallEscape.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const text = range.getBoundingClientRect();
    const column = el.closest('.kq-tl')!.getBoundingClientRect();
    return text.bottom <= column.bottom + 1 && text.height > 0;
  }), 'escape line inside the column in the hall').toBe(true);
  await page.evaluate(() => {
    const k = window.kq!;
    k.press('KeyC', 1);
    k.step(10);
  });
  // After the choice, step onto the smoky stair and crouch to read the route.
  await page.setViewportSize(SIZES[0]!);
  await page.evaluate(() => {
    const k = window.kq!;
    const stairs = 'B01.1.eg-prunktreppe';
    k.interiors!.enter(stairs, { u: 0.5, v: 0.5 });
    k.fx!.fireTime(40);
    k.step(10);
  });
  const escape = page.locator('[data-quest="q.k3.festsaal"] [data-obj="hinaus"].kqq-lead');
  await view(page, info, '4-upright-smoke', async ({ height }) => {
    await expect(page.locator('.kq-prompt.show[data-owner="smoke-crouch"]')).toContainText('Ducken', { timeout: ciScale(2_000) });
    // a short screen gives the escape line's place to „Ducken“; a tall one shows both
    if (height <= 500) await expect(escape).toBeHidden();
    else await expect(escape).toBeVisible();
    await expect(page.locator('.kq-fx-gauge.smoke:not(.off)')).toBeVisible();
  });
  await page.evaluate(() => window.kq!.press('KeyC', 1));
  await view(page, info, '5-crouched-escape', async () => {
    await expect(page.locator('.kq-prompt.show[data-owner="smoke-crouch"]')).toHaveCount(0);
    await expect(escape).toContainText(/südliche Dienertreppe/i, { timeout: ciScale(2_000) });
    await expect(escape).toBeVisible();
    expect(await escape.locator('.kqq-tt').evaluate((el) => {
      const text = document.createRange();
      text.selectNodeContents(el);
      return new Set([...text.getClientRects()].map(({ top }) => top)).size;
    })).toBeLessThanOrEqual(2);
  });
  await page.setViewportSize(SIZES[0]!);
  await page.evaluate(() => {
    const k = window.kq!;
    k.ctx.ui.toast('✓ Bonus: Glutlinge auf der Prunktreppe löschen · +80 EP', 10_000, undefined, 'receipt');
    k.step(210);
  });
  await page.evaluate(() => window.kq!.screenshotReady(1));
  await info.attach('festsaal-smoke-and-payout-640x360', { body: await page.screenshot(), contentType: 'image/png' });
  await expectHudLayout(page, 'Prunktreppe smoke gauge and whole payout at 640×360');


  // The retry lands here. Draw the new stair and the door to the south wing.
  const stair = await page.evaluate(() => {
    const k = window.kq!;
    k.interiors!.enter('B01.1.eg-dienertreppe-sued', { x: 1258.8, z: -1106.55, yaw: 170, pitch: -6 });
    k.step(10);
    return k.ctx.state.state.flags['interior.room'];
  });
  expect(stair).toBe('B01.1.eg-dienertreppe-sued');
  await view(page, info, '6-south-service-stair', async () => {
    await expect(escape).toContainText('Südliche Dienertreppe, dann Durchfahrt');
  });

  expect(errors).toEqual([]);
});
