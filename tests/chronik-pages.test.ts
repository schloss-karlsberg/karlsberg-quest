/**
 * Round 22, R22-5: a pause page after nearly every echo and examine broke the flow (about 8 pages
 * in „Die Flucht“, 10 in „Der Nachmittag“; „Das graue Buch“ alone five in four minutes). Now a page
 * opens for what the player reads, and once each for the first thing examined and the first memory
 * heard. Everything else is noted with a receipt and stays readable in the Codex under „Chronik“.
 *
 * Built from the shipped packs, stories and quest files and the real Chronik system.
 */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadBundledContent } from '../src/content/db';
import type { Clue } from '../src/content/types';
import { t } from '../src/i18n';
import type { QuestFile } from '../src/rpg/types';
import chronik, { PAGE_FRESH_S } from '../src/systems/chronik';
import { buildContent, echoTranscript, hasSpokenText, isReadingMatter, opensPage } from '../src/systems/chronik/logic';
import type { ChronikClue } from '../src/systems/chronik/types';
import { openClueCard } from '../src/systems/chronik/ui/card';
import { chronikSession } from './chronik-fixture';

vi.mock('../src/systems/chronik/ui/card', () => ({
  openClueCard: vi.fn(() => ({ el: null, setBody() {}, close() {}, closed: false })),
}));

afterEach(() => {
  chronik.dispose();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.mocked(openClueCard).mockClear();
});

const content = buildContent(loadBundledContent().packs);
const clue = (id: string): ChronikClue => {
  const found = content.clues.get(id);
  if (!found) throw new Error(`unknown clue ${id}`);
  return found;
};
const transcriptOf = (id: string) => echoTranscript(content.echoLines.get(id) ?? [], (speaker) => speaker);
const later = { firstFind: false, firstEcho: false };

describe('page or note, by what the packs say a find is', () => {
  it('opens a page for reading matter and notes things that are only looked at', () => {
    // documents, and things with writing on them (the clue's prop)
    for (const id of ['clue.k2.wachbuch', 'clue.k3.chronik', 'clue.k4.pacht', 'clue.k4.anschlag', 'clue.k4.marlene', 'clue.k1.brief',
      'clue.k1.rechenbrett', 'clue.k1.gegenbuch', 'clue.k2.koehler', 'clue.k4.graben_heute']) {
      expect(isReadingMatter(clue(id)), id).toBe(true);
      expect(opensPage(clue(id), later), id).toBe(true);
    }
    // „Das graue Buch“ in July 1793: the empty racks, the crates and the loose board are noted
    for (const id of ['clue.k3.waffen', 'clue.k3.kisten', 'clue.k3.falltuer', 'clue.k3.lehnstuhl', 'clue.k2.zaun', 'clue.k4.stein_karren', 'clue.k1.zeichen']) {
      expect(isReadingMatter(clue(id)), id).toBe(false);
      expect(opensPage(clue(id), later), id).toBe(false);
    }
  });

  it('opens the first thing examined and the first memory heard once, to show what the Chronik keeps', () => {
    expect(opensPage(clue('clue.k1.rock'), { firstFind: true, firstEcho: true })).toBe(true);
    expect(opensPage(clue('clue.k1.rock'), later)).toBe(false);
    const wache = clue('clue.k1.wache');
    expect(opensPage(wache, { firstFind: true, firstEcho: true, spoken: hasSpokenText(transcriptOf(wache.id)) })).toBe(true);
    expect(opensPage(wache, { firstFind: true, firstEcho: false, spoken: true })).toBe(false);
  });

  it('never opens a page for an entry with nothing to read: the Kuppe echo is one sound caption', () => {
    const transcript = transcriptOf('echo.k4.rueckwaerts');
    expect(transcript).toEqual([{ speaker: null, text: '[Die Bussole tickt rückwärts]' }]);
    expect(hasSpokenText(transcript)).toBe(false);
    expect(opensPage(clue('echo.k4.rueckwaerts'), { firstFind: true, firstEcho: true, spoken: hasSpokenText(transcript) })).toBe(false);
    expect(opensPage({ kind: 'document', text_de: '  ' }, { firstFind: true, firstEcho: true })).toBe(false);
    // every other campaign echo has somebody speaking in it
    for (const echo of content.clues.values()) {
      if (echo.kind !== 'echo' || echo.id === 'echo.k4.rueckwaerts' || !/^k[1-4]$/.test(echo.chapter ?? '')) continue;
      expect(hasSpokenText(transcriptOf(echo.id)), echo.id).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// pages per chapter for a player who follows the marker

const ROOT = new URL('..', import.meta.url);
const json = <T>(path: string) => JSON.parse(readFileSync(new URL(path, ROOT), 'utf8')) as T;

/**
 * The finds on the main route of a chapter, in story order: clues of its main quests' examine and
 * echo objectives (from the beat that offers the quest), clues a beat waits for, and echoes the story
 * plays. Clues the story grants and things somebody tells (`dialogue`) never opened a page.
 */
function routeFinds(n: number): Clue[] {
  const story = json<{ beats: { enter?: unknown; on?: unknown; complete: unknown; exit?: unknown }[] }>(`content/story/0${n}-kapitel-${n}.story.json`);
  const quests = new Map(json<QuestFile>(`content/quests/0${n}-kapitel-${n}.quests.json`).quests.map((q) => [q.id, q]));
  const order: string[] = [];
  const granted = new Set<string>();
  const add = (id: unknown) => {
    if (typeof id === 'string' && content.clues.has(id) && !order.includes(id)) order.push(id);
  };
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== 'object') return;
    const a = node as Record<string, unknown>;
    if (a.do === 'grant') {
      if (typeof a.clue === 'string') granted.add(a.clue);
      return;
    }
    const quest = a.do === 'quest' && (a.op === 'offer' || a.op === 'start') ? quests.get(String(a.id)) : undefined;
    if (quest?.kind === 'main') {
      for (const o of quest.objectives) if ((o.type === 'examine' || o.type === 'echo') && !o.optional) add(o.clue);
    }
    if (a.do === 'echo') add(a.id);
    if (a.have && typeof a.have === 'object') add((a.have as { clue?: string }).clue);
    Object.values(a).forEach(walk);
  };
  for (const beat of story.beats) for (const part of [beat.enter, beat.on, beat.complete, beat.exit]) walk(part);
  return order.filter((id) => !granted.has(id)).map((id) => content.clues.get(id)!).filter((c) => c.kind !== 'dialogue');
}

it('counts the pause pages of a marker-following player per chapter, before and after', () => {
  let firstFind = true;
  let firstEcho = true;
  const table = [1, 2, 3, 4].map((n) => {
    const finds = routeFinds(n);
    const pages = finds.filter((c) => {
      if (c.kind === 'echo') {
        const page = opensPage(c, { firstFind, firstEcho, spoken: hasSpokenText(transcriptOf(c.id)) });
        firstEcho = false;
        return page;
      }
      const page = opensPage(c, { firstFind, firstEcho });
      firstFind = false;
      return page;
    });
    // Before round 22 every examined thing and every echo heard out opened its page.
    return { chapter: `k${n}`, before: finds.length, after: pages.length, pages: pages.map((c) => c.id) };
  });
  const tour = loadBundledContent().packs.find(({ pack }) => pack.pack === 'tour')?.pack.clues ?? [];
  console.log(['chapter | pages before | pages after', `tour | ${tour.length} | ${tour.length}`,
    ...table.map((row) => `${row.chapter} | ${row.before} | ${row.after}`)].join('\n'));
  expect(tour).toEqual([]);
  expect(table.map(({ chapter, before, after }) => [chapter, before, after])).toEqual([
    ['k1', 9, 6], ['k2', 8, 1], ['k3', 9, 1], ['k4', 8, 3],
  ]);
  // „Die Flucht“ keeps the Wachbuch, „Der Nachmittag“ the grey book, „Der Steinbruch“ its three papers.
  expect(table[1]!.pages).toEqual(['clue.k2.wachbuch']);
  expect(table[2]!.pages).toEqual(['clue.k3.chronik']);
  expect(table[3]!.pages).toEqual(['clue.k4.marlene', 'clue.k4.pacht', 'clue.k4.anschlag']);
  // „Der Hof“ teaches and is about papers: the letter, the gate (first echo), the Registratur's slate,
  // deed and booklet, the page on the steps. (With the coat taken from the line instead of lent by
  // Liese, the coat is the first find and opens a page too: 10 before, 7 after.)
  expect(table[0]!.pages).toEqual(['clue.k1.brief', 'clue.k1.wache', 'clue.k1.rechenbrett', 'clue.k1.kaufbrief', 'clue.k1.schloezer', 'clue.k1.seite']);
});

// ---------------------------------------------------------------------------------------------
// the running Chronik system

function session() {
  const game = chronikSession();
  Object.assign(game.ctx, { t });
  chronik.frame(0, game.ctx);
  const hooks = (window as unknown as { kq: { chronik: { examine(id: string): boolean; skipEcho(): void } } }).kq.chronik;
  const pages = vi.mocked(game.ctx.ui.cards.modal);
  const toast = vi.mocked(game.ctx.ui.toast);
  const hear = (id: string) => {
    game.ctx.era.set([clue(id).where.era].flat()[0]!);
    game.events.emit('echo:play', { id });
    hooks.skipEcho();
  };
  const note = (id: string) => [`Notiert · Chronik · ${clue(id).title_de} (Esc → Codex)`, 4200, undefined, 'receipt'];
  return { ...game, hooks, pages, toast, hear, note };
}

describe('the Chronik system files a find as a page or as a note', () => {
  it('examined: the first find and documents open a page, later things leave a receipt', () => {
    const { hooks, pages, toast, note, state } = session();
    expect(hooks.examine('clue.k2.zaun')).toBe(true);
    expect(pages.mock.calls.map(([token]) => token)).toEqual(['clue:clue.k2.zaun']);
    expect(toast).not.toHaveBeenCalled();

    hooks.examine('clue.k2.gaertnerei');
    expect(pages).toHaveBeenCalledTimes(1);
    expect(toast.mock.calls).toEqual([note('clue.k2.gaertnerei')]);

    hooks.examine('clue.k2.wachbuch');
    expect(pages.mock.calls.map(([token]) => token)).toEqual(['clue:clue.k2.zaun', 'clue:clue.k2.wachbuch']);
    expect(toast).toHaveBeenCalledTimes(1);
    expect(state.state.inventory.clues).toEqual(['clue.k2.zaun', 'clue.k2.gaertnerei', 'clue.k2.wachbuch']);
  });

  it('heard: the first memory opens its transcript, later ones leave a receipt and are found all the same', () => {
    const { pages, toast, hear, note, state, events } = session();
    const found: string[] = [];
    events.on('clue:found', ({ id }) => found.push(id));
    hear('clue.k2.orangerie');
    expect(pages.mock.calls.map(([token]) => token)).toEqual(['clue:clue.k2.orangerie']);
    expect(toast).not.toHaveBeenCalled();

    hear('clue.k2.wache');
    hear('clue.k2.warnung');
    expect(pages).toHaveBeenCalledTimes(1);
    expect(toast.mock.calls).toEqual([note('clue.k2.wache'), note('clue.k2.warnung')]);
    expect(found).toEqual(['clue.k2.orangerie', 'clue.k2.wache', 'clue.k2.warnung']);
    expect(state.state.systems.chronik!.echoes).toEqual(found);
  });

  it('heard: an echo with no speech in it opens no page even as the first memory of a save', () => {
    const { pages, toast, hear, state } = session();
    hear('echo.k4.rueckwaerts');
    expect(pages).not.toHaveBeenCalled();
    expect(state.state.inventory.clues).toContain('echo.k4.rueckwaerts');
    // it is a wandering stone: the story's „Wandernde Steine n/4“ is its receipt, not a second one here
    expect(toast).not.toHaveBeenCalled();
  });

  it('leaves no second receipt for a wandering stone (the story names it „Wandernde Steine n/4“)', () => {
    const { hooks, toast, note } = session();
    hooks.examine('clue.k2.zaun');
    hooks.examine('clue.k4.stein_karren');
    expect(toast).not.toHaveBeenCalled();
    hooks.examine('clue.k2.gaertnerei');
    expect(toast.mock.calls).toEqual([note('clue.k2.gaertnerei')]);
  });

  it('a page that had to wait is not opened late over something else: it becomes the receipt', () => {
    const { ctx, pages, toast, hear, note } = session();
    hear('clue.k2.orangerie');
    const [, open, background] = pages.mock.calls[0]!;
    // an echo the story played by itself: its page waits behind what the player does next
    expect(background!()).toBe(true);
    for (let time = 0; time < PAGE_FRESH_S - 1; time += 0.5) chronik.update(0.5, ctx);
    expect(open().closed).toBe(false);
    expect(openClueCard).toHaveBeenCalledTimes(1);

    for (let time = 0; time < 2; time += 0.5) chronik.update(0.5, ctx);
    expect(open().closed).toBe(true);
    expect(openClueCard).toHaveBeenCalledTimes(1);
    expect(toast.mock.calls).toEqual([note('clue.k2.orangerie')]);
  });

  it('a document the player asked for still opens at its place, however long the slot was held', () => {
    const { ctx, hooks, pages, toast } = session();
    hooks.examine('clue.k2.zaun');
    hooks.examine('clue.k2.wachbuch');
    const [, open, background] = pages.mock.calls[1]!;
    expect(background!()).toBe(false);
    for (let time = 0; time < 60; time += 0.5) chronik.update(0.5, ctx);
    expect(open().closed).toBe(false);
    expect(toast).not.toHaveBeenCalled();
  });
});
