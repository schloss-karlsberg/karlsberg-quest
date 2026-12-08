import { type Page, type TestInfo, expect } from '@playwright/test';
import { ciScale, ciViewport, desktopViewport } from './helpers/ci';
import { trackErrors } from './helpers/common';
import { logicTest as test } from './helpers/logic-page';

/**
 * Playtest round 22 (docs/ACTION-RPG.md §5.1): the Steinfresser's crust has to read on the body.
 * Three looks, by shape and colour (no pulse, so reduced motion and reduced flash see the same):
 * pale slabs over the chest while the crust holds; the seams lit and the body bent over its fist
 * while it cannot strike (the moment for the Wuchthieb); the slabs gone and the heart bare once a
 * Wuchthieb has broken it. The wind-up is photographed too: the two must not look alike.
 * The PNGs are attached to the report (hosted runs keep it as the e2e-timings artifact).
 */

/** A meadow south of the Apfelallee, far from the spring and from NPCs. */
const FIELD = { x: 1452, z: -640, yaw: 330 };

async function shot(page: Page, info: TestInfo, name: string): Promise<void> {
  await page.evaluate(() => window.kq!.screenshotReady(3));
  const { width, height } = page.viewportSize()!;
  const reduced = info.title.includes('reduced') ? '-reduced' : '';
  await info.attach(`steinfresser-${name}-${width}x${height}${reduced}`, { body: await page.screenshot({ timeout: ciScale(60_000) }), contentType: 'image/png' });
}

const crust = (page: Page) => page.evaluate(() => {
  const e = window.kq!.combat!.sim()!.enemies.find((x) => x.group === 'r22.crust')!;
  const tag = [...document.querySelectorAll('.kqc-pips .tag')].map((el) => el.textContent).filter(Boolean);
  return { state: e.state, broken: e.armorBroken > 0, hp: e.hp, max: e.maxHp, tag };
});

for (const [label, reduced, viewport] of [
  ['640×360', false, ciViewport],
  ['1280×720', false, desktopViewport],
  ['640×360, reduced motion and flash', true, ciViewport],
] as const) {
  test(`the Steinfresser's crust reads closed, cracked and broken (${label})`, async ({ page }, info) => {
    test.setTimeout(ciScale(600_000));
    await page.setViewportSize(viewport);
    await page.goto('./?notitle&nosave&fresh&manual&q=low');
    await page.waitForFunction(() => window.kq !== undefined && window.kq.combat !== undefined, null, { timeout: 90_000 });
    const errors = trackErrors(page);
    await page.evaluate(({ at, reduced }) => {
      const k = window.kq!;
      const c = k.combat!;
      if (reduced) k.ctx.settings.update((s) => { s.reducedMotion = true; s.reducedFlash = true; }, 'reducedMotion');
      k.progression!.level(9);
      k.progression!.grant('item.stab.bann', 1, true);
      k.progression!.equip('item.stab.bann');
      c.kill();
      k.step(240);
      k.setEra('1796' as never);
      k.teleport(at.x, at.z, at.yaw, -6);
      k.step(10);
      c.kill();
      c.god(true);
      c.heal();
      // a little to the right of the view, so the avatar does not stand in front of it
      c.spawn('steinfresser', { dist: 3.4, angle: 24, group: 'r22.crust', tier: 2 });
      c.freeze(true);
      k.step(30);
      const e = c.sim()!.enemies.find((x) => x.group === 'r22.crust')!;
      c.place('r22.crust', e.x, e.z, true);
      e.aggro = true;
      k.step(30);
    }, { at: FIELD, reduced });

    // 1 closed: slabs over the chest, the bar says so
    expect(await crust(page)).toMatchObject({ broken: false, tag: ['Kruste'] });
    await shot(page, info, '1-closed');

    // the wind-up for comparison: fist up, the ember tell
    await page.evaluate(() => {
      const k = window.kq!;
      k.combat!.windup('r22.crust', 'hieb', 0.75);
      k.step(20);
    });
    expect((await crust(page)).state).toBe('windup');
    await shot(page, info, '2-windup');

    // 2 cracked: after its blow it is bent over its fist and the seams are lit
    await page.evaluate(() => {
      const k = window.kq!;
      const sim = k.combat!.sim()!;
      const e = sim.enemies.find((x) => x.group === 'r22.crust')!;
      sim.rings.length = 0;
      e.attack = null;
      e.state = 'recover';
      e.t = 0.2;
      k.step(30);
    });
    expect(await crust(page)).toMatchObject({ state: 'recover', broken: false, tag: ['Riss – Wuchthieb!'] });
    await shot(page, info, '3-cracked');

    // 3 broken: a held attack (the Wuchthieb) knocks the slabs off; the next light hit is not turned
    const before = (await crust(page)).hp;
    await page.evaluate(() => {
      const k = window.kq!;
      k.ctx.input.simulate('KeyK', true);
      k.step(40);
      k.ctx.input.simulate('KeyK', false);
      k.step(40);
    });
    const broken = await crust(page);
    expect(broken).toMatchObject({ broken: true, tag: ['Kruste gebrochen'] });
    expect(broken.hp).toBeLessThan(before);
    await shot(page, info, '4-broken');
    expect(errors).toEqual([]);
  });
}
