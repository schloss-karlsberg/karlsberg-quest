import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { type Page, expect } from '@playwright/test';
import { logicTest as test } from './helpers/logic-page';
import { ciScale, reviewShots } from './helpers/ci';
import { SAVE_KEY } from '../src/core/save';
import { DEFAULT_BINDINGS } from '../src/player/input';
import { HOME } from '../src/systems/story/hub/home';
import type { StoryFile } from '../src/systems/story/types';
import { actionLabel, objectiveInputText } from '../src/ui/actionLabel';
import { throughTour } from './helpers/tour';
import { story } from './helpers/prolog';
import { openPause, waitForHooks } from './helpers/pause';
import { SCREENS, trackErrors } from './helpers/common';
import { expectChapterCard, watchChapterCards } from './helpers/cards';

/**
 * Story feature: new-game flow, dialogue presenter, home at the Quelle (day/night), Pause chapters,
 * objectives + Bussole, being caught, endings and credits. Screenshots: test-results/screens/story-*.png
 */
mkdirSync(SCREENS, { recursive: true });
// software WebGL on a busy machine can be slow: generous budgets
test.describe.configure({ timeout: ciScale(300_000) });

async function boot(page: Page, extra = ''): Promise<void> {
  await page.goto(`./?notitle&nosave&fresh&manual${extra}`);
  await waitForHooks(page, ['story', 'party']);
}

async function ready(page: Page): Promise<void> {
  await page.evaluate(() => window.kq!.screenshotReady());
}

async function shot(page: Page, name: string): Promise<void> {
  if (!reviewShots) return;
  await ready(page);
  await page.screenshot({ path: `${SCREENS}/story-${name}.png` });
}

/** Show the current dialogue line fully typed. */
async function typed(page: Page): Promise<void> {
  await page.evaluate(() => window.kq!.story!.finishTyping());
  await expect(page.getByTestId('dialogue')).toHaveClass(/kqs-show/);
}

test('story: campaign HUD copy fits its rendered boxes at 640×360', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 360 });
  const winter = JSON.parse(readFileSync(new URL('../content/story/02-kapitel-2.story.json', import.meta.url), 'utf8')) as StoryFile;
  const tour = JSON.parse(readFileSync(new URL('../content/story/00-tour.story.json', import.meta.url), 'utf8')) as StoryFile;
  const patrol = winter.beats.find((beat) => beat.id === 'k2_2')!;
  const objective = patrol.on!.find((rule) => rule.id === 'k2_2-leise')!.do[0]!;
  const deer = tour.beats.find((beat) => beat.id === 't10')?.on
    ?.find((rule) => rule.id === 'reh-naht')?.do.find((action) => action.do === 'prompt');
  if (objective.do !== 'objective' || deer?.do !== 'prompt') throw new Error('Missing campaign HUD copy');
  // The page's own links, plus the game bundle's sheet: main.ts loads boot lazily (#185), so its
  // CSS arrives with that chunk instead of a link in index.html.
  const bootStyles = readdirSync('dist/app').filter((file) => /^boot-.+\.css$/.test(file));
  expect(bootStyles).toHaveLength(1);
  const styles = [
    ...(readFileSync('dist/index.html', 'utf8').match(/<link\b[^>]*\brel="stylesheet"[^>]*>/g) ?? []),
    ...bootStyles.map((file) => `<link rel="stylesheet" href="./app/${file}">`),
  ];
  const featureStyles = readdirSync('dist/app').filter((file) => /^(quests|story)-.+\.css$/.test(file));
  expect(featureStyles).toHaveLength(2);
  // Load the production stylesheet and fonts without booting WebGL.
  await page.route('**/campaign-text-layout.html', (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: `<!doctype html>
    <html lang="de" data-kq-reduced-motion><head>${styles.join('')}
    ${featureStyles.map((file) => `<link rel="stylesheet" href="./app/${file}">`).join('')}</head><body><div class="kq-root">
    <div class="kq-hud"><div class="kq-tl"><div class="kqq-tracker"><div class="kqq-tq kqq-main">
      <div class="kqq-to"><span class="kqq-box"></span><span class="kqq-tt"></span><span class="kqq-dist">120 m</span></div>
    </div></div></div><div class="kq-toasts"><div class="kq-toast kq-notice" role="status">Die Rehe springen ab.</div></div>
    <div class="kq-prompt show"><kbd></kbd><span></span></div>
    <div class="kq-subtitles"><div><span class="line">[Ein Streichholz flammt auf]</span></div></div></div>
    <div class="kqs-card"><div class="kqs-card-sub">Kapitel 3 · Februar 1793</div>
      <div class="kqs-card-title">${winter.title_de}</div></div></div></body></html>` }));
  await page.goto('./campaign-text-layout.html');
  const card = page.locator('.kqs-card');
  for (const touchMode of [false, true]) {
    await card.evaluate((el) => el.classList.remove('kqs-show'));
    const input = { touchMode, bindings: DEFAULT_BINDINGS };
    await page.evaluate(async ({ touchMode, goal, key, prompt }) => {
      document.documentElement.toggleAttribute('data-kq-touch', touchMode);
      document.querySelector('.kqq-tt')!.textContent = goal;
      document.querySelector('.kq-prompt kbd')!.textContent = key;
      document.querySelector('.kq-prompt span')!.textContent = prompt;
      await document.fonts.ready;
    }, { touchMode, goal: objectiveInputText(objective.text!, actionLabel(input, 'shift'), input),
      key: actionLabel(input, 'crouch'), prompt: touchMode ? deer.touch! : deer.text! });
    for (const [copy, box] of [
      ['.kqq-tt', '.kqq-to'], ['.kq-notice', '.kq-notice'], ['.kq-prompt span', '.kq-prompt'],
      ['.kq-subtitles .line', '.kq-subtitles'], ['.kqs-card-title', '.kqs-card'],
    ] as const) {
      // The game hides notices while a chapter card is shown. Measure the HUD first.
      if (box === '.kqs-card') await card.evaluate((el) => el.classList.add('kqs-show'));
      await expect(page.locator(box)).toBeInViewport({ ratio: 0.99 });
      expect(await page.locator(copy).evaluate((element, selector) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        const text = range.getBoundingClientRect();
        const area = element.closest(selector!)!.getBoundingClientRect();
        return text.left >= area.left - 1 && text.right <= area.right + 1 &&
          text.top >= 0 && text.bottom <= innerHeight;
      }, box), `${copy}, touch=${touchMode}`).toBe(true);
    }
  }
});

test('story: new game flow (warning → name → tour map) starts the tour', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto('./?nosave&fresh');
  const start = page.getByTestId('title-new');
  await expect(start).toBeEnabled({ timeout: 180_000 });
  await expect(start).toHaveText('Neues Spiel');
  await start.click();
  await expect(page.getByTestId('content-warning')).toBeVisible();
  await expect(page.getByTestId('content-warning')).toContainText('16');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SCREENS}/story-warning.png` });
  await page.getByTestId('warning-accept').click();
  const name = page.getByTestId('player-name');
  await expect(name).toBeVisible();
  await expect(name).toHaveValue('Alex');
  await expect(page.getByRole('heading', { name: 'Dein Name' })).toBeVisible();
  await name.fill('Mara');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SCREENS}/story-name.png` });
  await page.getByTestId('name-confirm').click();
  const map = page.getByTestId('tour-map');
  const stops = ['Karlsberger Hof', 'Felsenpfad', 'Karlsbergweiher', 'Karlsbergquelle'];
  await expect(map.getByRole('img', { name: stops.join(' → ') })).toBeVisible();
  await expect(map.locator('[data-stop]')).toHaveText(stops);
  const tourStart = map.getByTestId('start-tour');
  await expect(tourStart).toBeVisible();
  await page.screenshot({ path: `${SCREENS}/story-tour-map.png` });
  await watchChapterCards(page);
  await tourStart.click();
  await expect(page.getByTestId('title')).toBeHidden({ timeout: 30_000 });
  const s = await page.evaluate(() => window.kq!.story!.state());
  expect(s.active).toBe(true);
  expect(s.chapter).toBe('tour');
  expect(s.beat).toBe('t1');
  expect(s.name).toBe('Mara');
  // the tour starts at the Wanderparkplatz (its checkpoint), with its own title card, once
  const p = await page.evaluate(() => ({ x: window.kq!.ctx.player.position.x, z: window.kq!.ctx.player.position.z }));
  expect(Math.hypot(p.x - 529, p.z + 777)).toBeLessThan(5);
  await expectChapterCard(page, 'Die Führung');
  expect(await page.evaluate(() => window.kq!.state().flags['combat.disabled'])).toBe(true);
  await page.screenshot({ path: `${SCREENS}/story-tour-card.png` });
  expect(errors).toEqual([]);
});

test('story: save from Pause, cancel overwrite, then continue', async ({ page }) => {
  await page.goto('./?notitle&fresh&manual&q=low');
  await waitForHooks(page, ['story', 'progression']);
  await page.evaluate(() => {
    const k = window.kq!;
    k.progression!.grant('item.balsam', 1, true);
    k.ctx.state.mutable.flags['test.pauseSaved'] = true;
  });
  await openPause(page);
  const save = page.getByTestId('pause-save');
  await expect(save).toHaveText('Speichern');
  await save.click();
  await expect(page.getByText('Spielstand gespeichert.', { exact: true })).toBeVisible();
  const savedFlags = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).flags, SAVE_KEY('auto'));
  expect((await savedFlags())['test.pauseSaved']).toBe(true);
  await page.keyboard.press('Escape');
  await expect(save).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('pause-menu')).toBeHidden();

  await page.goto('./?manual&q=low');
  const start = page.getByTestId('title-new');
  const resume = page.getByTestId('title-continue');
  await expect(start).toBeEnabled({ timeout: 180_000 });
  await expect(start).toHaveText('Neues Spiel');
  await expect(resume).toBeEnabled();
  await expect(resume).toHaveText('Weiter');
  await expect(resume.locator('svg')).toHaveCount(0);
  await start.click();
  const confirm = page.getByRole('dialog');
  await expect(confirm).toContainText('Der bisherige Spielstand wird überschrieben. Wirklich neu beginnen?');
  await confirm.getByRole('button', { name: 'Nein', exact: true }).click();
  await expect(confirm).toBeHidden();
  await expect(page.getByTestId('content-warning')).toBeHidden();
  await resume.click();
  await expect(page.getByTestId('title')).toBeHidden();
  await waitForHooks(page, ['story', 'progression']);
  expect(await page.evaluate(() => {
    const k = window.kq!;
    const flags = k.state().flags;
    return { pause: flags['test.pauseSaved'], balsam: k.progression!.state().inventory['item.balsam'] };
  })).toEqual({ pause: true, balsam: 1 });
});

for (const transition of ['hide the tab', 'return to the title'] as const) {
  test(`story: saves the final era during storage backoff when players ${transition}`, async ({ page }) => {
    await page.goto('./?notitle&fresh&manual&q=low');
    await waitForHooks(page, ['story']);
    if (transition === 'return to the title') await openPause(page);
    const titleButton = transition === 'return to the title'
      ? await page.getByRole('button', { name: 'Zum Titelbild', exact: true }).elementHandle()
      : null;
    const result = await page.evaluate(({ key, titleButton }) => {
      const { save, state } = window.kq!.ctx;
      const savedEra = () => JSON.parse(localStorage.getItem(key)!).era;
      const setItem = Storage.prototype.setItem;
      let attempts = 0;
      Storage.prototype.setItem = function (saveKey, value) {
        if (saveKey === key && ++attempts <= 2) throw new DOMException('Storage unavailable', 'QuotaExceededError');
        setItem.call(this, saveKey, value);
      };
      try {
        save.autosave('era', true);
        save.autosave('story', true);
        save.hold('cinematic', true);
        state.mutable.era = '1789';
        save.autosave('ending', true);
        save.hold('cinematic', false);
        const before = savedEra();
        if (titleButton instanceof HTMLElement) titleButton.click();
        else {
          Object.defineProperty(document, 'hidden', { configurable: true, value: true });
          document.dispatchEvent(new Event('visibilitychange'));
        }
        return { before, after: savedEra(), attempts };
      } finally {
        Storage.prototype.setItem = setItem;
        if (!titleButton) Reflect.deleteProperty(document, 'hidden');
      }
    }, { key: SAVE_KEY('auto'), titleButton });
    expect(result).toEqual({ before: 'today', after: '1789', attempts: 3 });
  });
}

test('story: home at the Quelle by day and night, dialogue portraits', async ({ page }) => {
  const errors = trackErrors(page);
  await boot(page);
  await page.evaluate(() => {
    const k = window.kq!;
    k.story!.start('Alex');
    k.story!.goto('k1');
    // chosen directly the chapter starts at the spring in the present; into the summer
    k.setEra('1789');
    k.step(380);
  });
  const waitForLine = (lineId: string) => page.waitForFunction((id) => {
    const k = window.kq!;
    if (k.story!.state().dialogue?.id === id) return true;
    k.story!.finishTyping();
    k.step(30);
    return k.story!.state().dialogue?.id === id;
  }, lineId, { timeout: 90_000 });

  // Keep the chapter timeline: after the card, Laub's arrival line in 1789.
  await waitForLine('laub.k1.brunnenstube');
  await typed(page);
  await expect(page.getByTestId('dialogue')).toHaveAttribute('data-portrait', 'compass');
  await shot(page, 'dialogue-laub');

  // a radio line with the player's name (chapter 1 opens without one since the journey is one-way)
  await page.evaluate(() => {
    const k = window.kq!;
    k.story!.flush();
    k.ctx.events.emit('dialogue:say', { speaker: 'marlene', text: 'Na, {Name}? Erzähl’s mir morgen.', id: 'e2e.marlene.name', interrupt: true });
  });
  await waitForLine('e2e.marlene.name');
  await typed(page);
  await expect(page.getByTestId('dialogue')).toHaveAttribute('data-speaker', 'marlene');
  await expect(page.getByTestId('dialogue')).toContainText('Alex');
  await shot(page, 'dialogue-marlene');

  // home at the Quelle in the present, day and night
  await page.evaluate(() => {
    const k = window.kq!;
    k.setEra('today');
    k.story!.look('day');
    k.teleport(1053, -828, 51, -3);
    k.step(2);
  });
  await shot(page, 'home-day');
  await page.evaluate(() => {
    const k = window.kq!;
    k.story!.look('night');
    k.step(2);
  });
  await page.waitForTimeout(600);
  await shot(page, 'home-night');
  expect(errors).toEqual([]);
});

test('story: Pause chapters, objective and Bussole', async ({ page }) => {
  const errors = trackErrors(page);
  await boot(page);
  await page.evaluate(() => window.kq!.story!.start('Alex'));
  await openPause(page);
  const entry = page.getByTestId('pause-chapters');
  const chapters = page.getByTestId('page-chapters');
  const tour = chapters.getByTestId('chapter-tour');
  const k1 = chapters.getByTestId('chapter-k1');
  await entry.click();
  await expect(tour).toHaveAttribute('aria-current', 'true');
  await expect(k1).toBeDisabled();
  await expect(chapters.getByTestId('chapter-prolog')).toHaveCount(0);
  await shot(page, 'pause-chapters');
  await chapters.getByRole('button', { name: 'Zurück', exact: true }).click();
  await expect(entry).toBeFocused();
  await entry.click();
  await tour.click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await waitForHooks(page, ['quelle', 'fx', 'quests']);
  await throughTour(page);
  expect(await page.evaluate(() => window.kq!.state().inventory.items)).toContain('item.bussole');
  // The Bussole already points at the Bleiche while the coat interaction waits for the brief.
  expect((await story(page)).objective).toEqual({ id: 'k1.ankunft', text: 'Zur Bleiche gehen', x: 1001.08, z: -880.9 });
  for (let i = 0; i < 80 && (await story(page)).beat !== 'k1_0b'; i++) {
    await page.evaluate(() => (window.kq!.story!.finishTyping(), window.kq!.step(60)));
  }
  expect((await story(page)).beat).toBe('k1_0b');
  const goal = await page.evaluate(([from]) => {
    const k = window.kq!;
    k.story!.flush();
    k.step(4);
    const o = k.story!.state().objective;
    if (!o || o.x === undefined || o.z === undefined) return o?.id ?? null;
    k.teleport(from.x, from.z, (Math.atan2(o.x - from.x, -(o.z - from.z)) * 180) / Math.PI, 0);
    k.step(4);
    return o.id;
  }, [HOME.spawn] as const);
  expect(goal, 'the coat step sets a goal with a place').toBe('k1.rock');
  await expect(page.getByTestId('objective')).toHaveClass(/kqs-show/);
  await expect(page.getByTestId('bussole')).toHaveClass(/kqs-show/);
  await page.waitForTimeout(1500);
  await shot(page, 'objective');
  const glow = await page.evaluate(() => Number(getComputedStyle(document.querySelector('[data-testid="bussole"]')!).getPropertyValue('--glow')));
  expect(glow).toBeGreaterThan(0.3);
  await openPause(page);
  await entry.click();
  await expect(k1).toHaveAttribute('aria-current', 'true');
  await expect(tour).toBeEnabled();
  await expect(tour).toContainText('Abgeschlossen');
  const confirm = page.getByRole('dialog').filter({ hasText: '„Die Führung“ (neu) beginnen?' });
  await tour.click();
  await confirm.getByRole('button', { name: 'Nein', exact: true }).click();
  await expect(k1).toHaveAttribute('aria-current', 'true');
  await tour.click();
  await confirm.getByRole('button', { name: 'Ja', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await page.evaluate(() => window.kq!.story!.state())).toMatchObject({ chapter: 'tour', beat: 't1', completed: ['tour'] });
  expect(await page.evaluate(() => window.kq!.state().inventory.items)).toContain('item.bussole');
  expect(errors).toEqual([]);
});

test('story: caught by the pack → home at the Quelle', async ({ page }) => {
  const errors = trackErrors(page);
  await boot(page);
  await page.evaluate(() => {
    const k = window.kq!;
    k.story!.start('Alex');
    k.story!.goto('k1', 'k1_0b');
    k.story!.flush();
    k.setEra('1789');
    k.teleport(1216, -1180, 180);
    k.step(2);
    k.story!.caught('pack', 9000);
  });
  await expect(page.getByTestId('story-curtain')).toHaveClass(/kqs-down/);
  await page.waitForTimeout(1500);
  await ready(page);
  await page.screenshot({ path: `${SCREENS}/story-caught.png` });
  // the curtain runs on game time: nothing happens until the loop steps (9 s hold)
  expect(await page.evaluate(() => window.kq!.story!.state().era)).toBe('1789');
  await page.evaluate(() => window.kq!.step(9 * 60 + 5));
  expect(await page.evaluate(() => window.kq!.story!.state().era)).toBe('today');
  const p = await page.evaluate(() => ({ x: window.kq!.ctx.player.position.x, z: window.kq!.ctx.player.position.z }));
  expect(Math.hypot(p.x - HOME.spawn.x, p.z - HOME.spawn.z)).toBeLessThan(5);
  expect(await page.evaluate(() => window.kq!.story!.state().beat)).toBe('k1_0b');
  expect(await page.evaluate(() => window.kq!.story!.state().objective?.id)).toBe('k1.zurueck-q');

  // The props appear first. Taking one unlocks when the explanation starts the choice clock.
  await waitForHooks(page, ['interiors', 'npc', 'fx']);
  await page.evaluate(() => {
    const k = window.kq!;
    k.story!.goto('k3', 'k3_3');
    k.setEra('1793-07');
    k.step(4);
    k.ctx.events.emit('threat:configure', { kind: 'fire', active: true, seconds: 300 });
    k.ctx.state.mutable.inventory.clues.push('clue.k3.fackel');
    k.interiors!.enter('B01.2.og-festsaal', { u: 0.5, v: 0.3 });
    k.step(6);
    for (let i = 0; i < 80 && !k.interiors!.festsaal().active; i++) k.step(30);
  });
  expect(await page.evaluate(() => window.kq!.interiors!.festsaal().spots.length)).toBe(4);
  expect(await page.evaluate(() => window.kq!.interiors!.festsaalTake('uhr'))).toBe(false);
  const clockStarted = await page.evaluate(() => {
    const k = window.kq!;
    for (let i = 0; i < 90 && !k.story!.meters()['k3.wahl']; i++) k.step(30);
    return !!k.story!.meters()['k3.wahl'];
  });
  expect(clockStarted).toBe(true);
  await shot(page, 'choice');
  expect(await page.evaluate(() => {
    const k = window.kq!;
    const taken = k.interiors!.festsaalTake('uhr');
    k.step(6);
    return taken;
  })).toBe(true);
  expect(await page.evaluate(() => window.kq!.state().flags['flag.k3_objekt'])).toBe('uhr');
  expect(errors).toEqual([]);
});

test('story: ending, epilogue and credits', async ({ page }) => {
  const errors = trackErrors(page);
  await page.route('**/assets/LICENSES.json', async (route) => {
    const response = await route.fetch();
    const manifest = await response.json();
    manifest.assets.push({ author: 'Testautor A, Testautor B', source: 'https://polyhaven.com/a/test', licence: 'CC0-1.0' });
    await route.fulfill({ response, json: manifest });
  });
  await boot(page);
  await page.evaluate(() => {
    const k = window.kq!;
    k.ctx.save.enabled = true;
    k.story!.start('Alex');
    k.story!.goto('enden');
    k.state();
    k.ctx.state.update((s) => {
      s.flags['quest.q.k1.hundenamen'] = 'done';
      s.flags['flag.k3_objekt'] = 'uhr';
    });
    k.step(2);
    k.story!.flush();
    k.step(2);
  });
  await expect(page.getByTestId('ending')).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(300);
  await shot(page, 'ending-choice');
  await page.getByTestId('ending-museum').click();
  await page.getByRole('button', { name: 'Ja', exact: true }).click();
  // the ending is staged in the engine first (endings/stage.ts): skip it
  await page.getByTestId('ending-stage-skip').click();
  await expect(page.getByTestId('ending-next')).toBeVisible();
  await shot(page, 'ending-scene');
  await page.getByTestId('ending-next').click();
  await expect(page.getByTestId('epilogue')).toBeVisible();
  await shot(page, 'epilogue');
  await page.getByTestId('ending-credits').click();
  const arrival = await page.evaluate(() => {
    const k = window.kq!;
    // The choice and the party handoff can both be set before the first manual tick.
    for (let i = 0; i < 60 && k.story!.state().beat !== 'e3'; i++) k.step(1);
    const before = k.ctx.save.peek();
    const loaded = k.ctx.save.load();
    k.step(40);
    const after = k.ctx.save.peek();
    return { beat: before?.systems.story?.beat, arrived: before?.flags['story.party.arrived'], loaded, x: after?.player.x, z: after?.player.z };
  });
  // the arrival by the host's table (src/systems/party/placements.ts PARTY_ARRIVAL.museum)
  expect(arrival).toEqual({ beat: 'e3', arrived: undefined, loaded: true, x: 1212.5, z: -1107.7 });
  // the party (bible 06-enden §8): Gerold's speech, then the credits strip over the party
  await page.evaluate(() => {
    const k = window.kq!;
    for (let i = 0; i < 90 && k.party!.state().credits !== 'playing'; i++) k.step(60);
  });
  const track = page.getByTestId('party-credits-track');
  await expect(track).toContainText('Sebastian Heußer');
  await expect(track).toContainText('Testautor A, Testautor B');
  await expect.poll(() => page.evaluate(() => window.kq!.ctx.input.locked)).toBe(false);
  await page.evaluate(() => window.kq!.step(190));
  await page.getByTestId('party-credits-skip').click();
  await page.getByRole('button', { name: 'Frei erkunden', exact: true }).click();
  await expect(page.getByTestId('party-credits')).toHaveCount(0);
  const saved = await page.evaluate(() => window.kq!.ctx.save.peek());
  expect(saved?.systems.story).toMatchObject({ active: false, beat: null, finished: true, objective: { id: 'end.frei' } });
  expect(saved?.flags['combat.disabled']).toBe(false);
  await page.evaluate(() => window.kq!.step(4));
  const st = await page.evaluate(() => ({ story: window.kq!.story!.state(), flags: window.kq!.state().flags }));
  expect(st.story.ending).toBe('museum');
  expect(st.story.finished).toBe(true);
  expect(st.flags['flag.end']).toBe('museum');

  await page.evaluate(() => window.kq!.story!.credits());
  const fallback = page.getByTestId('credits');
  await expect(fallback).toContainText('Sebastian Heußer');
  await expect(fallback).toContainText('Testautor A, Testautor B');
  await page.keyboard.press('Escape');
  await expect(fallback).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => {
    const k = window.kq!;
    k.ctx.settings.update((settings) => { settings.reducedMotion = false; });
    k.story!.credits();
  });
  await expect(fallback).toHaveClass(/\bkqs-static\b/);
  expect(await fallback.evaluate((el) => el.scrollTop)).toBe(0);
  await page.keyboard.press('Escape');
  await expect(fallback).toHaveCount(0);
  expect(errors).toEqual([]);
});
