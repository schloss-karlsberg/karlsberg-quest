import { expect } from '@playwright/test';
import { logicTest as test } from './helpers/logic-page';
import { SAVE_KEY } from '../src/core/save';
import { createInitialState } from '../src/core/state';
import { createQuestSlice } from '../src/systems/quests/logic';
import { createStorySlice } from '../src/systems/story/engine';
import { ciScale } from './helpers/ci';
import { throughParty } from './helpers/common';
import { waitForHooks } from './helpers/pause';

for (const ending of ['museum', 'burn', 'keep'] as const) {
  test(`Weiter restores the ${ending} epilogue and its celebration`, async ({ page }) => {
    await page.goto('./?notitle&fresh&manual&q=low');
    await waitForHooks(page, ['story', 'party']);
    await page.evaluate(() => {
      const k = window.kq!;
      k.story!.start('Alex');
      k.story!.goto('enden');
      k.ctx.state.update((s) => { s.flags['flag.k3_objekt'] = 'uhr'; });
      k.step(2);
      k.story!.flush();
      k.step(2);
    });

    await page.getByTestId(`ending-${ending}`).click();
    await page.getByRole('button', { name: 'Ja', exact: true }).click();
    await page.evaluate(() => window.kq!.story!.stageSkip());
    await page.getByTestId('ending-next').click();
    const epilogue = page.getByTestId('epilogue');
    const text = await epilogue.innerText();
    expect(await page.evaluate(() => {
      const k = window.kq!;
      k.step(2);
      return k.ctx.save.peek('auto')?.systems.story;
    })).toMatchObject({
      chapter: 'enden', beat: 'e2', ending,
    });

    // Navigate back through the title while the epilogue is still open.
    await page.goto('./?manual&q=low');
    await page.getByTestId('title-continue').click({ timeout: 60_000 });
    await expect(epilogue).toBeVisible();
    expect(await page.evaluate(() => window.kq!.ctx.input.locked)).toBe(false);
    expect(await epilogue.innerText()).toBe(text);
    await expect(page.getByTestId('ending-stage')).toHaveCount(0);
    await page.getByTestId('ending-credits').click();
    await expect(epilogue).toHaveCount(0);
    await throughParty(page);
    expect(await page.evaluate(() => window.kq!.party!.state().variant)).toBe(ending);

    const title = page.getByRole('button', { name: 'Zum Titel', exact: true });
    await title.click();
    await page.getByTestId('title-continue').click({ timeout: 60_000 });
    await expect(page.getByTestId('title')).toBeHidden();
    expect(await page.evaluate(() => window.kq!.story!.state())).toMatchObject({ ending, finished: true });
    expect(await page.evaluate(() => window.kq!.party!.state())).toMatchObject({ variant: ending, credits: 'done' });
    await expect(title).toHaveCount(0);

    if (ending === 'keep') {
      await page.reload();
      await page.getByTestId('title-ending-again').click({ timeout: 60_000 });
      await waitForHooks(page, ['story']);
      await page.evaluate(() => window.kq!.step(120));
      await expect(page.getByTestId('ending-keep')).toBeVisible();
      await expect(epilogue).toHaveCount(0);
      expect(await page.evaluate(() => window.kq!.story!.state())).toMatchObject({ beat: 'e1', ending: null });
    }
  });
}

const group = 'q.k3.strohmann.strohmann';
const key = SAVE_KEY('auto');

for (const checkpoint of ['tour', 'boss'] as const) {
  test.describe(checkpoint, () => {
    if (checkpoint === 'tour') test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
    test(`Weiter restores the ${checkpoint} checkpoint after a browser reload`, async ({ page }) => {
      test.setTimeout(ciScale(180_000));
      const state = createInitialState();
      state.meta.savedAt = new Date(0).toISOString();
      const story = state.systems.story = createStorySlice();
      Object.assign(story, { active: true, name: 'Mara', chapter: 'tour', beat: 't2' });
      if (checkpoint === 'boss') {
        state.era = '1793-07';
        Object.assign(state.player, { x: 1214, z: -1110 });
        Object.assign(story, { chapter: 'k3', beat: 'k3_2' });
        state.systems.combat = { hp: 90, stamina: 70, bann: 2, deaths: 0, groups: {
          [group]: { group, kind: 'strohmann', era: state.era, boss: true, x: 1222, z: -1114,
            count: 1, killed: 0, bossPhase: 2, quest: 'q.k3.strohmann', objective: 'strohmann' },
        } };
        const quests = state.systems.quests = createQuestSlice();
        quests.quests['q.k3.strohmann'] = { state: 'active', counts: { hof: 1 }, t: 1 };
        quests.tracked.push('q.k3.strohmann');
      }
      await page.addInitScript(({ key, bytes }) => {
        if (localStorage.getItem(key) === null) localStorage.setItem(key, bytes);
      }, { key, bytes: JSON.stringify(state) });
      await page.goto('./?manual&q=low');
      await waitForHooks(page, ['story', 'combat', 'quests']);
      await page.reload();
      const button = page.getByTestId('title-continue');
      await expect(button).toHaveText('Weiter');
      await button.click();
      await expect(page.getByTestId('title')).toBeHidden();
      const restored = await page.evaluate(() => {
        const k = window.kq!;
        const story = k.story!.state();
        return { chapter: story.chapter, beat: story.beat, name: story.name, era: story.era };
      });
      expect(restored).toEqual({ chapter: story.chapter, beat: story.beat, name: 'Mara', era: state.era });
      if (checkpoint === 'boss') {
        const phase = await page.evaluate((id) => {
          const k = window.kq!;
          k.step(2);
          return k.combat!.enemies().find((enemy) => enemy.group === id)?.phase;
        }, group);
        expect(phase).toBe(2);
      }
    });
  });
}
