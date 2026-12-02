import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { type Page, expect } from '@playwright/test';
import { ciScale, desktopViewport, isCI, reviewShots } from './ci';
import { SCREENS } from './common';
import { K1_START, distTo } from './k1';
import { waitForHooks } from './pause';
import { newGame } from './prolog';
import { watchChapterCards } from './cards';
import { expectHandover, throughTour } from './tour';

const fastStep = process.env.CAMPAIGN_FASTSTEP !== '0';
export const clockParams = fastStep ? 'manual&faststep' : 'manual';
export const logicParams = 'manual&faststep&idle';

export async function shot(page: Page, name: string): Promise<void> {
  if (!reviewShots) return;
  // software WebGL on a loaded machine: a frame can stall; one retry, then go on
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      if (!isCI) await page.setViewportSize(desktopViewport);
      await page.evaluate(() => window.kq!.screenshotReady());
      await page.screenshot({ path: `${SCREENS}/campaign-${name}.png`, timeout: ciScale(150_000) });
      return;
    } catch (e) {
      if (attempt === 1) console.warn(`screenshot ${name} skipped: ${(e as Error).message.split('\n')[0]}`);
    }
  }
}

export const story = (page: Page) => page.evaluate(() => window.kq!.story!.state());

/**
 * The chapter after `prev` has begun: completed list, first beat, at home (the Quelle) in the present
 * (chapter 1: in 1789, where the tour's touch left the player),
 * standing, and nothing of the previous chapter still being said. (Quick: the chapter's own play
 * function checks its title card next, which fades after 5.5 s of real time; the picture is taken
 * by the chapter's 'start' hook.)
 */
export async function chapterStart(page: Page, prev: string, chapter: string, first: string, era = 'today'): Promise<void> {
  const s = await story(page);
  expect(s.completed, `${prev} completed`).toContain(prev);
  expect(s.chapter).toBe(chapter);
  expect(s.beat, `${chapter} starts at its first beat`).toBe(first);
  expect(s.era).toBe(era);
  expect(s.finished).toBeFalsy();
  expect(s.dialogue?.id ?? '', 'no line of the previous chapter runs on').not.toMatch(new RegExp(`\\.${prev === 'tour' ? 't' : prev}\\.`));
  expect(await page.evaluate(() => window.kq!.ctx.player.stance)).toBe('stand');
  console.log(`[campaign] ${chapter} starts · ${Math.round(await page.evaluate(() => window.kq!.state().meta.playSeconds))} s of game time so far`);
}

/** The chapter's 'start' hook: its first picture. */
export function startShot(page: Page, label: string, name: string) {
  return async (actual: string) => {
    if (actual === label) await shot(page, name);
  };
}

interface Snapshot {
  chapter: string | null;
  beat: string | null;
  era: string;
  clues: string[];
  nouns: string[];
  /** quest id → state (the quest log), and the objective counts of the running ones. */
  quests: Record<string, string>;
  counts: Record<string, Record<string, number>>;
  level: number;
  xp: number;
  skills: Record<string, number>;
  look: string | undefined;
}

/** What the autosave in localStorage holds (the slot "Weiterspielen" continues). */
function savedSnapshot(page: Page): Promise<Snapshot | null> {
  return page.evaluate(() => {
    const raw = localStorage.getItem('kq.save.v1.auto');
    if (!raw) return null;
    // the quest log: every quest's state, and the counts of those still running
    const questsOf = (q: unknown) => {
      const all = ((q as { quests?: Record<string, { state: string; counts: Record<string, number> }> } | undefined)?.quests ?? {}) as Record<string, { state: string; counts: Record<string, number> }>;
      const quests: Record<string, string> = {};
      const counts: Record<string, Record<string, number>> = {};
      for (const [id, p] of Object.entries(all)) {
        quests[id] = p.state;
        if (p.state === 'active' || p.state === 'ready') counts[id] = { ...p.counts };
      }
      return { quests, counts };
    };
    // biome-ignore lint/suspicious/noExplicitAny: the raw save
    const s = JSON.parse(raw) as any;
    const st = s.systems?.story ?? {};
    return {
      chapter: st.chapter ?? null,
      beat: st.beat ?? null,
      era: s.era,
      clues: [...s.inventory.clues].sort(),
      nouns: [...s.inventory.nouns].sort(),
      ...questsOf(s.systems?.quests),
      level: s.systems?.progression?.level ?? 1,
      xp: s.systems?.progression?.xp ?? 0,
      skills: s.skills ?? {},
      look: st.look,
    };
  });
}
function liveSnapshot(page: Page): Promise<Snapshot> {
  return page.evaluate(() => {
    const k = window.kq!;
    const s = k.state();
    const st = k.story!.state();
    // the quest log: every quest's state, and the counts of those still running
    const questsOf = (q: unknown) => {
      const all = ((q as { quests?: Record<string, { state: string; counts: Record<string, number> }> } | undefined)?.quests ?? {}) as Record<string, { state: string; counts: Record<string, number> }>;
      const quests: Record<string, string> = {};
      const counts: Record<string, Record<string, number>> = {};
      for (const [id, p] of Object.entries(all)) {
        quests[id] = p.state;
        if (p.state === 'active' || p.state === 'ready') counts[id] = { ...p.counts };
      }
      return { quests, counts };
    };
    return {
      chapter: st.chapter,
      beat: st.beat,
      era: s.era,
      clues: [...s.inventory.clues].sort(),
      nouns: [...s.inventory.nouns].sort(),
      ...questsOf((s.systems as Record<string, unknown>).quests),
      level: ((s.systems as Record<string, { level?: number }>).progression?.level ?? 1) as number,
      xp: ((s.systems as Record<string, { xp?: number }>).progression?.xp ?? 0) as number,
      skills: { ...s.skills } as Record<string, number>,
      look: st.look,
    };
  });
}

/**
 * Close the tab mid-chapter and come back: no manual save, only what the game autosaved (beat
 * changes and quest turn-ins are forced saves). The title offers "Weiterspielen".
 */
export async function reloadAndContinue(page: Page, params = clockParams): Promise<void> {
  const live = await liveSnapshot(page);
  const saved = await savedSnapshot(page);
  expect(saved, 'an autosave exists').not.toBeNull();
  // the beat change / quest turn-in just before were forced saves: the slot is up to date
  expect(saved).toMatchObject({ chapter: live.chapter, beat: live.beat, era: live.era, quests: live.quests, level: live.level });
  await page.goto(`./?${params}`);
  const cont = page.getByTestId('title-continue');
  await expect(cont).toBeVisible({ timeout: 180_000 });
  await expect(cont).toBeEnabled({ timeout: 180_000 });
  await waitForHooks(page, ['story', 'chronik', 'hunt', 'npc', 'menagerie']);
  await shot(page, '02b-reload-title');
  const resumed = page.evaluate(() => new Promise<boolean>((res) => window.kq!.ctx.events.on('game:start', ({ resumed }) => res(resumed))));
  await cont.click();
  await expect(page.getByTestId('title')).toBeHidden({ timeout: 30_000 });
  expect(await resumed, 'game:start reports a resumed game').toBe(true);
  await page.evaluate(() => window.kq!.step(30));
  const after = await liveSnapshot(page);
  expect(after).toMatchObject({ chapter: saved!.chapter, beat: saved!.beat, era: saved!.era, quests: saved!.quests, counts: saved!.counts, level: saved!.level, xp: saved!.xp, clues: saved!.clues, nouns: saved!.nouns, look: saved!.look });
  expect(after.skills).toMatchObject(saved!.skills);
  // the present-day evening light comes back with the save
  expect(after.look).toBe('dusk');
  // the case's objective / HUD are back (the story resynced), and nothing of the title remains
  expect(await page.evaluate(() => window.kq!.story!.state().active)).toBe(true);
  await page.evaluate(() => window.kq!.teleport(757.5, -899, 30, -2));
  await page.evaluate(() => window.kq!.step(10));
  await shot(page, '02c-continued');
}

/** Where each chapter's starting save is kept (for `CAMPAIGN_FROM`). */
export const SAVES = 'test-results/campaign-saves';

/**
 * Keep the save at a chapter's start (test-results/campaign-saves/<chapter>.json). Development:
 * `KQ_E2E_CAMPAIGN=1 CAMPAIGN_FROM=k2 pnpm exec playwright test` continues from that save
 * instead of replaying everything before it.
 */
export async function keepSave(page: Page, chapter: string): Promise<string> {
  const raw = await page.evaluate(() => {
    const save = window.kq!.ctx.save;
    return save.save('auto', 'campaign') ? save.readRaw() : null;
  });
  mkdirSync(SAVES, { recursive: true });
  if (!raw) throw new Error(`Could not capture the ${chapter} handoff.`);
  writeFileSync(`${SAVES}/${chapter}.json`, raw);
  return raw;
}

/**
 * Continue the kept save of `chapter` from the title screen and start that chapter afresh. With no
 * kept save (`CAMPAIGN_FROM=k3` on a clean checkout) the chapter starts from a new game that has
 * what the chapters before it give: the survey skills and the level the §6.1 curve expects there.
 */
export async function resumeFrom(page: Page, chapter: string): Promise<void> {
  if (!existsSync(`${SAVES}/${chapter}.json`)) {
    const level: Record<string, number> = { k1: 3, k2: 5, k3: 8, k4: 10 };
    await page.goto(`./?notitle&fresh&${clockParams}`);
    await waitForHooks(page, ['story', 'chronik', 'hunt', 'npc', 'menagerie']);
    await watchChapterCards(page);
    await page.evaluate(
      ({ c, lvl }) => {
        const k = window.kq!;
        k.ctx.state.mutable.flags['barks.quiet'] = true;
        k.skills!.all(true);
        k.story!.start('Mara');
        (k as unknown as { progression?: { level(n: number): void } }).progression?.level(lvl);
        k.story!.goto(c);
        k.step(4);
      },
      { c: chapter, lvl: level[chapter] ?? 1 },
    );
    return;
  }
  const raw = readFileSync(`${SAVES}/${chapter}.json`, 'utf8');
  await page.addInitScript((raw) => {
    if (!sessionStorage.getItem('kq.campaign.seeded')) {
      localStorage.setItem('kq.save.v1.auto', raw);
      sessionStorage.setItem('kq.campaign.seeded', '1');
    }
  }, raw);
  await page.goto(`./?${clockParams}`);
  const cont = page.getByTestId('title-continue');
  await expect(cont).toBeEnabled({ timeout: 180_000 });
  await waitForHooks(page, ['story', 'chronik', 'hunt', 'npc', 'menagerie']);
  await watchChapterCards(page);
  await cont.click();
  await expect(page.getByTestId('title')).toBeHidden({ timeout: 30_000 });
  await page.evaluate((c) => {
    window.kq!.story!.goto(c);
    window.kq!.step(4);
  }, chapter);
}

const PLAYED_STORIES = [
  '00-tour', '01-kapitel-1', '02-kapitel-2', '03-kapitel-3', '04-kapitel-4', '05-enden',
].map((file) => JSON.parse(readFileSync(new URL(`../../content/story/${file}.story.json`, import.meta.url), 'utf8')) as {
  chapter: string; beats: { id: string }[];
});

export async function expectCompletedBeats(page: Page, chapter: string): Promise<void> {
  const file = PLAYED_STORIES.find((f) => f.chapter === chapter)!;
  const actual = await page.evaluate((id) => window.kq!.state().systems.story?.doneBeats.filter((beat) => beat.startsWith(id + '/')), chapter);
  expect(actual).toEqual(file.beats.map((beat) => `${chapter}/${beat.id}`));
}

/** Play the actual title and opening handover. */
export async function playTour(page: Page, params = clockParams, playRoute = false): Promise<void> {
  await newGame(page, 'Mara', false, `./?${params}`);
  expect(await story(page)).toMatchObject({ active: true, chapter: 'tour', beat: 't1', name: 'Mara', era: 'today' });
  expect(await page.evaluate(() => window.kq!.ctx.save.has())).toBe(true);
  await shot(page, '00-tour-start');
  await throughTour(page, playRoute);
  if (playRoute) await expectCompletedBeats(page, 'tour');
  if (params.includes('faststep')) {
    const voice = await page.evaluate(() => window.kq!.story!.voice.stats());
    expect(voice.manifest).toBe('none');
    expect(voice.clips).toBe(0);
    expect(voice.murmured).toBeGreaterThan(0);
  }
  await chapterStart(page, 'tour', 'k1', 'k1_0', '1789');
  expect(await distTo(page, K1_START.x, K1_START.z), 'k1 starts at the spring').toBeLessThan(30);
  await expectHandover(page);
  if (!playRoute) {
    await page.evaluate(() => {
      window.kq!.ctx.state.mutable.flags['barks.quiet'] = true;
    });
  }
}

export async function keepEndingChecks(page: Page, label: string, previousChapters: string[]): Promise<void> {
  if (label === 'ending:choice') {
    const s = await story(page);
    expect(s.completed).toEqual(expect.arrayContaining(previousChapters));
    expect(s.chapter).toBe('enden');
    await shot(page, '06-ending-choice');
  } else if (label === 'ending:epilogue') {
    expect((await page.getByTestId('epilogue').innerText()).length).toBeGreaterThan(200);
    await shot(page, '07-epilogue');
  } else if (label === 'ending:credits') {
    await expect(page.getByTestId('party-credits')).toBeVisible();
    await expect(page.getByTestId('party-credits-track')).toContainText('Open-Kirrberg');
    expect(await page.evaluate(() => window.kq!.party!.state().variant)).toBe('keep');
    expect((await story(page)).name).toBe('Mara');
    await shot(page, '08-credits');
  }
}

export async function expectFinished(page: Page): Promise<void> {
  await expectCompletedBeats(page, 'enden');
  expect(await story(page)).toMatchObject({ ending: 'keep', finished: true });
  expect((await savedSnapshot(page))?.chapter).toBe('enden');
}
