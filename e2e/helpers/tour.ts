import { type Page, expect } from '@playwright/test';
import { toWorld, yawToWater } from '../../src/systems/quelle/layout';

async function followToBeat(page: Page, target: string, seconds: number): Promise<void> {
  const batch = 5;
  for (let elapsed = 0; elapsed < seconds; elapsed += batch) {
    const reached = await page.evaluate(({ target, batch }) => {
      const k = window.kq!;
      for (let i = 0; i < batch && k.story!.state().beat !== target; i++) {
        const g = k.walk!.list().find((npc) => npc.npc === 'imhoff');
        const p = k.ctx.player.position;
        if (g && Math.hypot(p.x - g.x, p.z - g.z) > 12) {
          k.teleport(g.x + Math.sin(g.yaw) * 4, g.z + Math.cos(g.yaw) * 4, (-g.yaw * 180) / Math.PI, -6);
        }
        k.story!.finishTyping();
        k.step(60);
      }
      return k.story!.state().beat === target;
    }, { target, batch });
    if (reached) return;
  }
  expect(await page.evaluate(() => window.kq!.story!.state().beat)).toBe(target);
}

async function reachSpring(page: Page): Promise<void> {
  await page.evaluate(() => {
    const k = window.kq!;
    k.teleport(526, -773, 215, -4);
    k.step(30);
  });
  await followToBeat(page, 't2', 30);
  const greeted = await page.evaluate(() => {
    const k = window.kq!;
    const n = k.npc!;
    for (let i = 0; i < 30 && !k.state().flags['tour.station1.ready']; i++) {
      k.story!.finishTyping();
      k.step(60);
    }
    const g = k.walk!.list().find((npc) => npc.npc === 'imhoff')!;
    k.teleport(g.x + 1.6, g.z + 1.2, Math.atan2(-1.6, 1.2) * 180 / Math.PI, -4);
    k.step(10);
    k.press('KeyE', 2);
    const opened = n.state().open;
    for (let i = 0; i < 6 && n.state().busy; i++) {
      n.finish();
      n.advance();
    }
    n.close();
    return opened;
  });
  expect(greeted, 'Gerold greets the player at the car park').toBe(true);
  await followToBeat(page, 't10', 600);
  expect(await page.evaluate(() => window.kq!.cinematic!.playing())).toBe('tour.reh');
  // The tour also finishes when the player leaves the deer undisturbed. The tour slice tests the photo.
  await followToBeat(page, 't16', 600);

  const [x, z] = toWorld(1.9, 2.6);
  const yaw = -yawToWater(x, z, 'today') * 180 / Math.PI + 180;
  await page.evaluate(({ x, z, yaw }) => {
    const k = window.kq!;
    k.teleport(x, z, yaw, -10);
    k.step(60);
  }, { x, z, yaw });
  for (let i = 0; i < 20; i++) {
    if (await page.evaluate(() => window.kq!.story!.state().beat === 't17')) break;
    await page.evaluate(() => window.kq!.step(60));
  }
  expect(await page.evaluate(() => window.kq!.story!.state().beat)).toBe('t17');
}

/**
 * From the arrival in 1789 on to a beat of „Der Hof“: Laub's lines are skipped as they come, and
 * the tour's guided first fight (t19) is undone at once. The tour and combat specs play it.
 */
export async function stepPastArrival(page: Page, beat = 'k1_0b', seconds = 160): Promise<void> {
  for (let i = 0; i < seconds; i++) {
    const done = await page.evaluate((target) => {
      const k = window.kq!;
      if (k.story!.state().beat === target) return true;
      k.story!.finishTyping();
      if (k.story!.state().beat === 't19') k.combat!.kill('tour.probe');
      k.step(60);
      return false;
    }, beat);
    if (done) return;
  }
}

/** Follow the route in the painted campaign, or start at the spring for the autosave chain. */
export async function throughTour(page: Page, playRoute = false): Promise<void> {
  const st = await page.evaluate(() => window.kq!.story!.state());
  expect(st.chapter, 'a new game opens with the tour').toBe('tour');
  if (playRoute) await reachSpring(page);
  await page.evaluate((jump) => {
    const k = window.kq!;
    if (jump) k.story!.goto('tour', 't17');
    k.teleport(1059.3, -833.1, 204, -10);
    k.step(60);
  }, !playRoute);
  // Laub's lines run, then the Quelle's own E („das Wasser berühren“)
  for (let i = 0; i < 60 && !(await page.evaluate(() => window.kq!.quelle!.info().prompt)); i++) await page.evaluate(() => (window.kq!.story!.finishTyping(), window.kq!.step(60)));
  expect(await page.evaluate(() => window.kq!.quelle!.info().prompt), 'the trough offers the touch').toBeTruthy();
  await page.evaluate(() => window.kq!.press('KeyE', 2));
  const beat = () => page.evaluate(() => window.kq!.story!.state().beat as string);
  for (let i = 0; i < 30 && (await beat()) !== 't18'; i++) await page.evaluate(() => window.kq!.step(30));
  expect(await beat()).toBe('t18');
  // under webdriver the era shift runs on frame time, not on kq.step (core/bullet.ts): scrub it
  await page.evaluate(() => {
    const k = window.kq!;
    k.step(10);
    k.fx!.shiftAt(1.9);
    k.fx!.shiftAt(3.6);
  });
  for (let i = 0; i < 10 && (await page.evaluate(() => window.kq!.story!.state().era)) !== '1789'; i++) await page.evaluate(() => window.kq!.step(60));
  expect(await page.evaluate(() => window.kq!.story!.state().era)).toBe('1789');
  // the arrival lines in 1789, then the hand-over where the player stands
  const chapter = () => page.evaluate(() => window.kq!.story!.state().chapter as string);
  for (let i = 0; i < 140 && (await chapter()) === 'tour'; i++) {
    expect(await page.evaluate(() => window.kq!.story!.state().era), 'the look at 1789 never returns to the present').toBe('1789');
    await page.evaluate(() => {
      const k = window.kq!;
      k.story!.finishTyping();
      // the tour's guided first fight (t19): undone here, played in the tour and combat specs
      if (k.story!.state().beat === 't19') k.combat!.kill('tour.probe');
      k.step(60);
    });
  }
  await page.evaluate(() => window.kq!.step(2));
  const s = await page.evaluate(() => window.kq!.story!.state());
  expect(s.completed).toContain('tour');
  expect(s.chapter).toBe('k1');
  expect(s.beat).toBe('k1_0');
  expect(s.era).toBe('1789');
}

/** The opening grants expected in chapter 1 after {@link throughTour}. */
export async function expectHandover(page: Page): Promise<void> {
  const st = await page.evaluate(() => {
    const k = window.kq!;
    const s = k.state();
    const sys = s.systems as Record<string, { level?: number; inventory?: Record<string, number> }>;
    return { skills: s.skills as Record<string, number>, flags: s.flags, items: s.inventory.items, era: k.ctx.era.current, level: sys.progression?.level, inv: sys.progression?.inventory ?? {} };
  });
  expect(st.era).toBe('1789');
  expect(st.skills['relief']).toBe(3);
  expect(st.skills['kartograf'] ?? 0).toBeGreaterThanOrEqual(1);
  expect(st.items).toContain('item.bussole');
  expect(st.flags['story.compass']).toBe(true);
  expect(st.flags['story.laub']).toBe(true);
  for (const f of ['laub.silent', 'combat.disabled', 'tour.slice']) expect(st.flags[f], f).toBeFalsy();
  expect(st.level).toBe(3);
  expect(st.inv['item.p.seite'] ?? 0).toBeGreaterThanOrEqual(1);
}
