import { expect, test } from '@playwright/test';
import { logicParams, shot as campaignShot } from './helpers/campaign';
import { ciScale } from './helpers/ci';
import { trackErrors } from './helpers/common';
import { waitForHooks } from './helpers/pause';
import { drawOnce } from './helpers/logic-page';

const ENDINGS = [
  { id: 'museum', flag: 'museum' },
  { id: 'burn', flag: 'verbrennen' },
  { id: 'keep', flag: 'behalten' },
] as const;

for (const e of ENDINGS) {
  test(`campaign: the ${e.id} ending renders its scene, epilogue and credits`, async ({ page }) => {
    test.setTimeout(ciScale(180_000));
    const errors = trackErrors(page);
    await page.goto(`./?notitle&nosave&fresh&${logicParams}`);
    await waitForHooks(page, ['story', 'chronik']);
    await page.evaluate(() => {
      const k = window.kq!;
      document.body.dataset.endingBarks = '0';
      const countBark = () => {
        document.body.dataset.endingBarks = String(Number(document.body.dataset.endingBarks) + 1);
      };
      k.ctx.events.on('bark:idle', countBark);
      k.ctx.events.on('dialogue:say', ({ id, priority, speaker }) => {
        if ((id && (/\.bark\./.test(id) || id.startsWith('marlene.gen.') || id.startsWith('laub.skill.'))) ||
          (speaker === 'laub' && priority === 'low')) countBark();
      });
      k.story!.start('Mara');
      // deeds of a played game (the epilogue is told from them)
      k.ctx.state.update((s) => {
        s.flags['quest.q.k1.hundenamen'] = 'done';
        s.flags['quest.q.k3.lehnstuhl'] = 'done';
        s.flags['flag.k2_tor'] = 'leuchten';
        s.flags['flag.k3_objekt'] = 'uhr';
      });
      const earlyInput = new MutationObserver(() => {
        const first = document.querySelector<HTMLButtonElement>('[data-testid="ending-museum"]');
        if (!first) return;
        earlyInput.disconnect();
        first.click();
        first.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, code: 'KeyE' }));
        document.body.dataset.earlyEndingModals = String(k.ctx.ui.modals.count);
      });
      earlyInput.observe(document.body, { childList: true, subtree: true });
      k.story!.goto('enden');
      k.step(2);
      k.story!.flush();
      k.step(2);
    });
    // Laub's line, then the choice (game time)
    await page.evaluate(() => {
      const k = window.kq!;
      for (let i = 0; i < 40 && !document.querySelector('[data-testid="ending"]'); i++) k.step(30);
    });
    await expect(page.getByTestId('ending')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId(`ending-${e.id}`)).toBeVisible();
    // from the finale through the endings the staff stays down
    expect(await page.evaluate(() => window.kq!.state().flags['combat.disabled'])).toBe(true);
    await expect(page.locator('body')).toHaveAttribute('data-early-ending-modals', '1');
    await expect(page.getByTestId('ending-museum')).toBeFocused();
    await expect(page.locator('.kqs-end-keys')).toContainText('Enter / E');
    const card = page.getByTestId(`ending-${e.id}`);
    await expect(card).toBeEnabled();
    if (e.id === 'burn') await page.keyboard.press('KeyD');
    if (e.id === 'keep') await page.keyboard.press('ArrowLeft');
    await expect(card).toBeFocused();
    await page.keyboard.press(e.id === 'burn' ? 'KeyE' : 'Enter');
    const confirm = page.getByRole('dialog').filter({ has: page.getByRole('button', { name: 'Ja', exact: true }) });
    await expect(confirm).toContainText({ museum: '„Ins Museum“', burn: '„Verbrennen“', keep: '„Behalten“' }[e.id]);
    await expect(confirm.getByRole('button', { name: 'Zurück', exact: true })).toBeFocused();
    await page.getByRole('button', { name: 'Ja', exact: true }).click();
    // the ending is staged in the engine first (endings/stage.ts): skip it
    await page.getByTestId('ending-stage-skip').click();
    await expect(page.getByTestId('ending-next')).toBeVisible();
    const scene = await page.getByTestId('ending').innerText();
    expect(scene, `${e.id}: scene text`).toContain('Laub');
    expect(scene).toContain('Marlene');
    await campaignShot(page, `end-${e.id}-scene`);
    await page.getByTestId('ending-next').click();
    const epi = page.getByTestId('epilogue');
    await expect(epi).toBeVisible();
    const parts = await page.evaluate(() => ({
      intro: document.querySelector('.kqs-epi-intro')?.textContent?.trim() ?? '',
      lines: [...document.querySelectorAll('.kqs-epi-line')].map((n) => n.textContent?.trim() ?? '').filter(Boolean).length,
      outro: document.querySelector('.kqs-epi-outro')?.textContent?.trim() ?? '',
      object: document.querySelector('.kqs-epi-object')?.textContent?.trim() ?? '',
    }));
    expect(parts.intro, `${e.id}: epilogue intro`).not.toBe('');
    expect(parts.lines, `${e.id}: epilogue lines`).toBeGreaterThanOrEqual(3);
    expect(parts.outro, `${e.id}: epilogue outro`).not.toBe('');
    // no unreplaced placeholders anywhere in the ending pages
    expect(await epi.innerText()).not.toMatch(/\{[A-Za-z_]+\}|undefined|null/);
    await campaignShot(page, `end-${e.id}-epilogue`);
    await page.getByTestId('ending-credits').click();
    await page.evaluate(() => {
      const k = window.kq!;
      for (let i = 0; i < 90 && k.party!.state().credits !== 'playing'; i++) k.step(60);
    });
    await drawOnce(page);
    await expect(page.getByTestId('party-credits')).toBeVisible();
    await page.evaluate(() => {
      const k = window.kq!;
      for (let i = 0; i < 180 && k.party!.state().credits === 'playing'; i++) k.step(60);
    });
    await drawOnce(page);
    const explore = page.getByRole('button', { name: 'Frei erkunden', exact: true });
    await expect(explore).toBeFocused();
    await expect(page.getByRole('button', { name: 'Zum Titel', exact: true })).toBeVisible();
    await expect(page.locator('body')).toHaveAttribute('data-ending-barks', '0');
    // the closing card over the last picture: the words of the credits
    await expect(page.getByTestId('party-end')).toContainText('Danke fürs Spielen');
    await page.keyboard.press('Enter');
    await expect(explore).toHaveCount(0);
    await page.evaluate(() => window.kq!.step(4));
    // „Frei erkunden“ gives the game back: the camera, the character, movement
    await drawOnce(page);
    const free = await page.evaluate(() => {
      const k = window.kq!;
      const avatar = (k as unknown as { avatar?: { state(): { ready: boolean; visible: boolean } } }).avatar?.state();
      const p = k.ctx.player.position;
      const p0 = { x: p.x, z: p.z };
      const before = { owner: k.ctx.cinematic.cameraOwner, frozen: k.ctx.player.frozen, avatar: avatar && avatar.ready ? avatar.visible : true, stage: document.documentElement.hasAttribute('data-kq-stage') };
      k.press('KeyW', 60);
      return { ...before, walked: Math.hypot(p.x - p0.x, p.z - p0.z) > 0.3 };
    });
    expect(free, `${e.id}: free play after „Frei erkunden“`).toEqual({ owner: null, frozen: false, avatar: true, stage: false, walked: true });
    const st = await page.evaluate(() => ({ story: window.kq!.story!.state(), flags: window.kq!.state().flags }));
    expect(st.story.ending).toBe(e.id);
    expect(st.story.finished).toBe(true);
    expect(st.flags['flag.end']).toBe(e.flag);
    if (e.id === 'keep') {
      expect(st.flags['shift.allowed']).toBe(true);
      expect(st.flags['shift.target']).toBe('1789');
    }
    expect(errors).toEqual([]);
  });
}
