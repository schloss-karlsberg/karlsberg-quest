import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DialoguePresenter, MAX_QUEUE, PAGE_CHARS, phoneSubtitlePages, subtitlePages, type DialogueItem, type PresenterOptions } from '../src/systems/story/dialogue/presenter';
import hofPack from '../content/packs/kapitel-1.pack.json';
import julyPack from '../content/packs/kapitel-3.pack.json';
import fluchtPack from '../content/packs/kapitel-2.pack.json';
import hofQuests from '../content/quests/01-kapitel-1.quests.json';
import tour from '../content/story/00-tour.story.json';
import type { SayAction, StoryFile } from '../src/systems/story/types';
import { speakerMeta } from '../src/systems/story/dialogue/speakers';
import '../src/systems/story/strings';

class ElementStub {
  classList = { add() {}, remove() {}, toggle() {} };
  dataset = {};
  style = {};
  content = { firstElementChild: null };
  append() {}
  appendChild() {}
  setAttribute() {}
  addEventListener() {}
  replaceChildren() {}
}

beforeEach(() => {
  vi.stubGlobal('Node', ElementStub);
  const createElement = () => new ElementStub();
  vi.stubGlobal('document', { body: createElement(), createElement, createTextNode: createElement });
});
afterEach(() => vi.unstubAllGlobals());

function setup(touch = false, held?: (item: DialogueItem) => boolean, options?: Partial<PresenterOptions>) {
  const shown: Array<string | undefined> = [];
  const presenter = new DialoguePresenter({
    layer: new ElementStub() as unknown as HTMLElement,
    meta: speakerMeta,
    voice: null,
    reducedMotion: () => true,
    name: () => '',
    touch: () => touch,
    held,
    onShow: (item) => shown.push(item.id),
    ...options,
  });
  return { presenter, shown };
}

const line = (id: string, extra: Partial<DialogueItem> = {}): DialogueItem => ({
  id, speaker: 'laub', text: `Weiter geht es. ${id}`, ...extra,
});

const briefings = [...hofPack.dialogue, ...fluchtPack.dialogue, ...julyPack.dialogue];
function authored(id: string): DialogueItem {
  const spoken = briefings.find((line) => line.id === id)!;
  return { id, speaker: spoken.speaker, text: spoken.text_de, required: true };
}

const gateTurnIn = hofQuests.quests.find((quest) => quest.id === 'q.k1.ankunft')!.turnin_lines![0]!;

it.each([
  ['letter', authored('laub.k1.brief'), authored('laub.k1.erlaubnis')],
  ['gate', authored('laub.k1.fluegel'), { ...gateTurnIn, id: 'gate-turn-in', required: true }],
  // the shipped Tschifflik line is an ordinary required line (no 'now')
  ['Q return', authored('laub.k1.flug'), authored('laub.k1.karlslust')],
  ['chapter handoff', authored('marlene.k2.pfeiffer'), authored('marlene.k2.rohrbach')],
] as const)('reads both authored lines in order when they arrive together during %s', (_moment, first, second) => {
  const { presenter, shown } = setup();
  // The first line shares its frame with a page; the second line must wait behind it.
  presenter.enqueue({ ...first, deferStart: true });
  presenter.enqueue({ ...first, id: 'routine', text: 'Eine Nebenbemerkung.', required: false, optional: true });
  presenter.enqueue(second);
  expect(shown).toEqual([]);
  presenter.update(0.1);
  expect(shown).toEqual([first.id]);
  presenter.update(1);
  expect(presenter.current?.id).toBe(first.id);
  presenter.update(12);
  expect(shown).toEqual([first.id, second.id]);
  presenter.update(1);
  expect(presenter.current?.id).toBe(second.id);
  presenter.update(12);
  expect(presenter.current).toBeNull();
});

it.each([
  ['a fight holds his lore', (item: DialogueItem) => item.lore === true],
  ['a payout holds his ordinary line', (item: DialogueItem) => item.priority !== 'now' && !item.turninQuest],
] as const)('plays an urgent lesson at once when %s from the same tick', (_why, held) => {
  const { presenter, shown } = setup(false, held);
  // a Laub line that must wait, then the dodge lesson at the first wind-up, in the same tick
  presenter.enqueue({ ...authored('laub.k1.fluegel'), lore: true });
  presenter.enqueue(line('laub.tut.dodge', { priority: 'now', ms: 2600, text: 'Er duckt sich, gleich springt er. Leertaste – zur Seite!' }));
  presenter.update(0.1);
  expect(shown).toEqual(['laub.tut.dodge']);
});

it('gives a fresh required line its initial reading window before a scripted interruption', () => {
  const { presenter, shown } = setup();
  presenter.enqueue(authored('laub.k1.brief'));
  presenter.enqueue(line('laub.tut.dodge', { priority: 'now', interrupt: true, text: 'Weich zur Seite aus!' }));
  expect(shown).toEqual(['laub.k1.brief']);
  for (let i = 0; i < 13; i++) presenter.update(0.25);
  expect(shown).toEqual(['laub.k1.brief', 'laub.tut.dodge']);
  expect(presenter.current?.id).toBe('laub.tut.dodge');
});

it('drops ambient repeats of a line said in the last three minutes of game time', () => {
  const { presenter, shown } = setup();
  presenter.enqueue(line('opening', { text: 'Am Weg.' }));
  presenter.enqueue(line('westblick', { text: 'Steine haben kein Zuhause. Nur eine Adresse auf Zeit.' }));
  presenter.enqueue(line('remark', { text: 'Steine haben kein Zuhause, nur eine Adresse auf Zeit.', priority: 'low' }));
  presenter.skip();
  presenter.skip();
  expect(shown).toEqual(['opening', 'westblick']);
  presenter.update(179);
  presenter.enqueue(line('bark', { text: 'Steine haben kein Zuhause. Nur eine Adresse auf Zeit.', priority: 'low' }));
  expect(shown).toHaveLength(2);
  presenter.update(1.1);
  presenter.enqueue(line('bark', { text: 'Steine haben kein Zuhause. Nur eine Adresse auf Zeit.', priority: 'low' }));
  expect(shown.at(-1)).toBe('bark');
});

it('allows a deliberate quest recap and a story instruction on a retry', () => {
  const { presenter, shown } = setup();
  // The same quest giver opened twice in a row, and a beat line on a retry.
  for (let attempt = 0; attempt < 2; attempt++) {
    presenter.enqueue(line('soll.offer', { speaker: 'soll', text: 'Drei sind es, am Stapel bei der Straße.', repeatable: true }));
    presenter.enqueue(line('laub.k2.augen', { text: 'Nicht bewegen. Laterne aus.', priority: 'now', repeatable: true }));
    presenter.skip();
    presenter.skip();
  }
  expect(shown).toEqual(['soll.offer', 'laub.k2.augen', 'soll.offer', 'laub.k2.augen']);
});

it('can give an ambient prompt again when the action needs it', () => {
  const { presenter, shown } = setup();
  for (let attempt = 0; attempt < 2; attempt++) {
    presenter.enqueue(line('guard', { text: 'Licht aus!', priority: 'low', repeatable: true }));
    presenter.skip();
  }
  expect(shown).toEqual(['guard', 'guard']);
});

it('lets a priority hint wait behind an ordinary radio line already on screen', () => {
  const { presenter, shown } = setup();
  presenter.enqueue(line('laub', { ms: 6000 }));
  presenter.update(0.3);
  presenter.enqueue(line('map', { priority: 'now' }));
  expect(shown).toEqual(['laub']);
  presenter.update(5.71);
  expect(shown).toEqual(['laub', 'map']);
});

it('finishes reading the Wachhaus caption before its longer recording ends', () => {
  const id = 'laub.k2.irrlichter';
  const clip = { playing: true, done: false, stop: vi.fn() };
  const clips = {
    preload: vi.fn(),
    take: () => ({ id, seconds: 13.5, buffer: {} }),
  } as unknown as PresenterOptions['clips'];
  const voice = { playClip: () => clip } as unknown as PresenterOptions['voice'];
  const { presenter } = setup(false, undefined, { voice, clips, reducedMotion: () => false });
  presenter.enqueue(line(id, { ms: 5600, text: 'Und um das Feuer tanzt, was kein Funke ist. Solange die Lichter da sind, erinnert sich hier niemand. Löschen Sie sie.' }));
  for (let i = 0; i < 7 * 60; i++) presenter.update(1 / 60);
  expect(presenter.reading).toBe(true);
  for (let i = 0; i < 2 * 60; i++) presenter.update(1 / 60);
  expect(presenter.reading).toBe(false);
  expect(presenter.current?.id).toBe(id);
  expect(clip.stop).not.toHaveBeenCalled();
});

it('keeps a short recording visible for the full reading time with other speakers waiting', () => {
  const clip = { playing: true, done: false, stop: vi.fn() };
  const clips = {
    preload: vi.fn(),
    take: (id: string) => id === 'laub' ? { id, seconds: 1, buffer: {} } : null,
  } as PresenterOptions['clips'];
  const voice = { playClip: () => clip } as unknown as PresenterOptions['voice'];
  const { presenter, shown } = setup(false, undefined, { voice, clips });
  presenter.enqueue(line('laub', { ms: 7000 }));
  presenter.update(1);
  clip.playing = false;
  clip.done = true;
  presenter.enqueue(line('marlene', { speaker: 'marlene' }));
  presenter.enqueue(line('reply'));
  presenter.update(4.5);
  expect(shown).toEqual(['laub']);
  presenter.update(1.51);
  expect(shown).toEqual(['laub', 'marlene']);
});

it('shows whole silent text after a warning when a short recording already ended', () => {
  const clip = { playing: true, done: false, state: 'playing', pause: vi.fn(), stop: vi.fn() };
  const clips = {
    preload: vi.fn(),
    take: (id: string) => id === 'laub' ? { id, seconds: 1, buffer: {} } : null,
  } as PresenterOptions['clips'];
  const voice = { playClip: () => clip } as unknown as PresenterOptions['voice'];
  const { presenter, shown } = setup(false, undefined, { voice, clips });
  presenter.enqueue(line('laub', { ms: 7000, required: true }));
  presenter.update(2.4);
  clip.playing = false;
  clip.done = true;
  clip.state = 'ended';
  presenter.enqueue(line('liese', { priority: 'now', interrupt: true }));
  presenter.enqueue(line('marlene'));
  presenter.skip();
  expect(presenter.current?.id).toBe('laub');
  presenter.update(6.9);
  expect(presenter.current?.id).toBe('laub');
  presenter.update(0.11);
  expect(shown).toEqual(['laub', 'liese', 'marlene']);
});

describe('urgent dialogue presentation', () => {
  it('shows an explicit scene warning immediately with all waiting slots holding active continuations', () => {
    const { presenter, shown } = setup();
    const continuations = Array.from({ length: MAX_QUEUE }, (_, i) => `continuation-${i + 1}`);
    presenter.enqueue(line('opening', { group: 1, required: true }));
    presenter.update(2.3);
    for (const id of continuations.slice(0, -1)) presenter.enqueue(line(id, { group: 1 }));
    presenter.enqueue(line(continuations.at(-1)!, { group: 1, priority: 'low' }));
    expect(presenter.pending).toBe(MAX_QUEUE);
    presenter.update(0.1);

    presenter.enqueue(line('laub.tut.dodge', { priority: 'now', interrupt: true, text: 'Weich zur Seite aus!' }));

    expect(shown).toEqual(['opening', 'laub.tut.dodge']);
    expect(presenter.current?.id).toBe('laub.tut.dodge');
    expect(presenter.pending).toBe(MAX_QUEUE + 1);
    expect(presenter.dropped).toBe(0);
    presenter.enqueue(line('competing-story-line'));
    expect(presenter.pending).toBe(MAX_QUEUE + 1);
    expect(presenter.dropped).toBe(1);
    presenter.skip();
    expect(presenter.current?.id).toBe('opening');
    for (const id of continuations) {
      presenter.skip();
      expect(presenter.current?.id).toBe(id);
    }
    presenter.skip();
    expect(presenter.busy).toBe(false);
  });

  it('keeps a queued dodge tutorial ahead of ordinary dialogue at capacity', () => {
    const { presenter, shown } = setup();
    presenter.enqueue(line('oil-warning', { priority: 'now' }));
    const story = Array.from({ length: MAX_QUEUE }, (_, i) => `story-${i + 1}`);
    for (const id of story.slice(0, -1)) presenter.enqueue(line(id));
    presenter.update(0.1);
    presenter.enqueue(line('laub.tut.dodge', { priority: 'now' }));
    presenter.enqueue(line(story.at(-1)!));

    expect(presenter.pending).toBe(MAX_QUEUE);
    expect(presenter.dropped).toBe(1);
    for (let i = 0; i <= MAX_QUEUE; i++) presenter.skip();
    expect(shown).toEqual(['oil-warning', 'laub.tut.dodge', ...story.slice(1)]);
  });

  it('drops unstarted barks and queues both urgent lines after the active line', () => {
    const { presenter, shown } = setup();
    presenter.enqueue(line('opening'));
    presenter.enqueue(line('bark', { priority: 'low' }));
    presenter.enqueue(line('story'));
    presenter.update(0.1);
    presenter.enqueue(line('first-tip', { priority: 'now' }));
    presenter.enqueue(line('second-tip', { priority: 'now' }));
    expect(shown).toEqual(['opening']);
    expect(presenter.dropped).toBe(1);
    presenter.skip();
    presenter.skip();
    presenter.skip();
    expect(shown).toEqual(['opening', 'first-tip', 'second-tip', 'story']);
  });

  it.each([false, true])('restarts the line after the warning with its group and completion marker (touch: %s)', (touch) => {
    const { presenter, shown } = setup(touch);
    const briefing = line('briefing', { beat: 'arrival', group: 1, completesBeat: true, ms: 4000 });
    const followup = line('followup', { beat: 'arrival', group: 1 });
    presenter.enqueue(briefing);
    presenter.enqueue(followup);
    presenter.update(1);
    presenter.setSuspended(true);
    presenter.enqueue(line('liese', { priority: 'now', interrupt: true, group: 2, ms: 7000 }));
    presenter.update(10);
    expect(shown).toEqual(['briefing']);

    presenter.setSuspended(false);
    presenter.update(0.5);
    expect(presenter.current?.id).toBe('liese');
    expect(presenter.hasLine('briefing', 'arrival')).toBe(true);
    presenter.retireBeat('coat');
    presenter.update(4);
    presenter.skip();
    expect(presenter.current).toBe(briefing);
    expect(presenter.current).toMatchObject({ group: 1, completesBeat: true });
    presenter.update(4.01);
    expect(presenter.current).toBe(followup);
    expect(presenter.hasLine('briefing', 'arrival')).toBe(false);
    presenter.skip();
    expect(presenter.busy).toBe(false);
    expect(shown).toEqual(['briefing', 'liese', 'followup']);
  });

  it.each([false, true])('restarts a line after its initial reading time and keeps its completing group in order (touch: %s)', (touch) => {
    const { presenter, shown } = setup(touch);
    const briefing = line('briefing', { beat: 'arrival', group: 1, ms: 8915 });
    const followup = line('followup', { beat: 'arrival', group: 1, priority: 'low' });
    presenter.enqueue(briefing);
    presenter.enqueue(followup);
    presenter.keepCompletingGroup(1);
    presenter.update(3);
    expect(presenter.current).toBe(briefing);
    presenter.setSuspended(true);
    presenter.enqueue(line('liese', { priority: 'now', interrupt: true, group: 2 }));
    presenter.setSuspended(false);

    expect(presenter.current?.id).toBe('liese');
    expect(presenter.hasLine('briefing', 'arrival')).toBe(true);
    presenter.retireBeat('coat');
    presenter.skip();
    expect(presenter.current).toBe(briefing);
    presenter.update(8.92);
    expect(presenter.current).toBe(followup);
    expect(presenter.current).toMatchObject({ group: 1, completesBeat: true });
    presenter.skip();
    expect(presenter.busy).toBe(false);
    expect(shown).toEqual(['briefing', 'liese', 'followup']);
  });

  it.each([false, true])('never restarts a line that finished as a waiting interruption became playable (touch: %s)', (touch) => {
    let holdShout = true;
    const { presenter, shown } = setup(touch, (item) => item.interrupt === true && holdShout);
    presenter.enqueue(line('briefing', { group: 1, completesBeat: true, ms: 100 }));
    presenter.setSuspended(true);
    presenter.enqueue(line('liese', { priority: 'now', interrupt: true, group: 2 }));
    presenter.setSuspended(false);
    expect(presenter.current?.id).toBe('briefing');

    holdShout = false;
    presenter.update(0.1);
    expect(presenter.current?.id).toBe('liese');
    presenter.skip();
    expect(presenter.busy).toBe(false);
    expect(shown).toEqual(['briefing', 'liese']);
  });

  it('keeps the voiced quest directions through a queued story line and a priority promotion', () => {
    const stop = vi.fn();
    const clip = { playing: true, done: false, stop };
    const clips = {
      preload: vi.fn(),
      take: (id: string) => id === 'laub-directions' ? { id, seconds: 4, buffer: {} } : null,
    } as PresenterOptions['clips'];
    const voice = { playClip: () => clip } as unknown as PresenterOptions['voice'];
    const { presenter, shown } = setup(false, undefined, { voice, clips });
    presenter.enqueue(line('laub-directions', {
      ms: 3000, text: 'Gehen Sie in den Ehrenhof und hören Sie zu.',
    }));
    presenter.update(0.5);
    presenter.enqueue(line('marlene-morning', { speaker: 'marlene', authored: true }));
    presenter.enqueue(line('dodge-tip', { priority: 'now' }));
    presenter.update(2.5);
    expect(shown).toEqual(['laub-directions']);
    expect(stop).not.toHaveBeenCalled();
    clip.playing = false;
    clip.done = true;
    presenter.update(1);
    expect(shown).toEqual(['laub-directions', 'dodge-tip']);
    expect(stop).toHaveBeenCalledTimes(1);
    presenter.skip();
    expect(presenter.current?.id).toBe('marlene-morning');
  });

  it('leaves the current line playing when an urgent line has expired', () => {
    const { presenter, shown } = setup();
    presenter.enqueue(line('opening'));
    presenter.enqueue(line('story'));

    presenter.enqueue(line('expired-tip', { priority: 'now', expired: () => true }));

    expect(shown).toEqual(['opening']);
    expect(presenter.pending).toBe(1);
  });
});

describe('a line that has not typed a letter yet (round thirteen R13-12)', () => {
  it('keeps its card unseen until the first letter, so no empty name box sits under a page', () => {
    const classes = new Set<string>();
    vi.stubGlobal('document', {
      body: new ElementStub(), createTextNode: () => new ElementStub(),
      createElement: () => {
        const el = new ElementStub();
        el.classList = {
          add: (...c: string[]) => c.forEach((x) => classes.add(x)),
          remove: (...c: string[]) => c.forEach((x) => classes.delete(x)),
          toggle: (c: string, on?: boolean) => ((on ?? !classes.has(c)) ? classes.add(c) : classes.delete(c)),
        } as unknown as ElementStub['classList'];
        return el;
      },
    });
    const presenter = new DialoguePresenter({
      layer: new ElementStub() as unknown as HTMLElement, meta: speakerMeta, voice: null,
      reducedMotion: () => false, name: () => '', touch: () => false,
    });
    presenter.enqueue(line('laub.start', { text: 'Sehen Sie den Fetzen dort am Zaun?' }));
    expect(classes.has('kqs-show')).toBe(true);
    expect(classes.has('kqs-unstarted')).toBe(true);
    // the game is held by a page: no time passes, the card stays unseen
    presenter.update(0);
    expect(classes.has('kqs-unstarted')).toBe(true);
    presenter.update(0.2);
    expect(classes.has('kqs-unstarted')).toBe(false);
  });
});

it('finishes a history line that had started before combat and keeps the next one waiting', () => {
  let fight = false;
  const { presenter, shown } = setup(false, (item) => fight && !!item.lore);
  presenter.enqueue(line('history', { lore: true, ms: 5000 }));
  presenter.update(0.3);
  fight = true;
  presenter.enqueue(line('waiting-history', { lore: true }));
  presenter.update(0.3);
  expect(presenter.current?.id).toBe('history');
  presenter.update(4.41);
  expect(presenter.current).toBeNull();
  expect(shown).toEqual(['history']);
  fight = false;
  presenter.update(0);
  expect(shown).toEqual(['history', 'waiting-history']);
});

it('drops an unstarted memory aside after ten seconds even in a playing sequence', () => {
  const { presenter, shown } = setup();
  presenter.enqueue(line('opening', { group: 1, ms: 11_000 }));
  presenter.enqueue(line('aside', { group: 1, aside: true }));
  presenter.enqueue(line('instruction', { group: 1 }));
  presenter.update(11.1);
  expect(shown).toEqual(['opening', 'instruction']);
});

it('retires waiting asides at the next memory while a line being typed stays whole', () => {
  const { presenter, shown } = setup(false, undefined, { reducedMotion: () => false });
  presenter.enqueue(line('reading', { aside: true, ms: 6_000 }));
  presenter.enqueue(line('waiting', { aside: true }));
  presenter.enqueue(line('instruction'));
  presenter.update(0.1);
  presenter.retireAsides();
  expect(presenter.current?.id).toBe('reading');
  for (let i = 0; i < 50; i++) presenter.update(0.1);
  expect(shown).toEqual(['reading']);
  for (let i = 0; i < 30; i++) presenter.update(0.1);
  expect(shown).toEqual(['reading', 'instruction']);
});

it('ends a fully shown aside at the next memory instead of holding it for the next card', () => {
  const { presenter, shown } = setup();
  presenter.enqueue(line('shown', { aside: true, ms: 6_000 }));
  presenter.enqueue(line('instruction'));
  expect(presenter.current?.id).toBe('shown');
  presenter.retireAsides();
  expect(presenter.current?.id).toBe('instruction');
  expect(shown).toEqual(['shown', 'instruction']);
});

it('drops a current aside that has not shown a word when the next memory starts', () => {
  const { presenter, shown } = setup(false, undefined, { reducedMotion: () => false });
  presenter.enqueue(line('unstarted', { aside: true }));
  presenter.retireAsides();
  expect(presenter.current).toBeNull();
  presenter.enqueue(line('plot'));
  expect(shown).toEqual(['unstarted', 'plot']);
  expect(presenter.current?.id).toBe('plot');
});

describe('long lines turn pages (round twenty, R20-7)', () => {
  const id = 'laub.t.intro.b';
  const intro = (tour as StoryFile).beats.flatMap((beat) => beat.enter ?? [])
    .find((action): action is SayAction => action.do === 'say' && action.id === id)!.text!;
  const boxOf = (presenter: DialoguePresenter): string => {
    const p = presenter as unknown as { typedEl: { textContent?: string }; restEl: { textContent?: string } };
    return `${p.typedEl.textContent ?? ''}${p.restEl.textContent ?? ''}`;
  };

  it('shows a long murmured line page by page, each page whole for a moment, as one line', () => {
    const { presenter, shown } = setup(false, undefined, { reducedMotion: () => false });
    presenter.enqueue(line('laub.t.intro.b', { text: intro }));
    const pages: string[] = [];
    const heldFor = new Map<string, number>();
    for (let t = 0; t < 40 && presenter.current; t += 0.05) {
      presenter.update(0.05);
      const box = boxOf(presenter);
      if (!presenter.current) break;
      expect(box.length).toBeLessThanOrEqual(PAGE_CHARS);
      if (box !== pages.at(-1)) pages.push(box);
      heldFor.set(box, (heldFor.get(box) ?? 0) + 0.05);
    }
    expect(shown).toEqual(['laub.t.intro.b']);
    expect(pages.join('')).toBe(intro);
    expect(pages.length).toBeGreaterThanOrEqual(2);
    // every page had time to be read: its typing, then a pause or the final hold
    for (const page of pages) expect(heldFor.get(page)!).toBeGreaterThan(page.length / 42 + 0.7);
    expect(presenter.current).toBeNull();
  });

  it('pauses the recording on its current page and resumes the same line once', () => {
    vi.useFakeTimers();
    try {
      const clip = {
        playing: true, done: false,
        pause: vi.fn(() => { clip.playing = false; }),
        start: vi.fn(() => { clip.playing = true; }),
        stop: vi.fn(),
      };
      const voice = { playClip: vi.fn(() => clip) } as unknown as PresenterOptions['voice'];
      const clips = { preload: vi.fn(), take: () => ({ id, seconds: 12, buffer: {} }) } as unknown as PresenterOptions['clips'];
      const { presenter, shown } = setup(false, undefined, { voice, clips, reducedMotion: () => false });
      presenter.enqueue(line(id, { text: intro }));
      presenter.update(0.5);
      const page = boxOf(presenter);
      expect(page.length).toBeLessThan(intro.length);
      presenter.setPaused(true);
      vi.advanceTimersByTime(30_000);
      expect(presenter.clipPlaying).toBe(false);
      expect(clip.pause).toHaveBeenCalledOnce();
      expect(boxOf(presenter)).toBe(page);
      presenter.setPaused(false);
      expect(presenter.clipPlaying).toBe(true);
      expect(clip.start).toHaveBeenCalledOnce();
      expect(boxOf(presenter)).toBe(page);
      expect(shown).toEqual([id]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('turns one page per press and then moves on', () => {
    const { presenter } = setup(false, undefined, { reducedMotion: () => false });
    presenter.enqueue(line('laub.t.intro.b', { text: intro }));
    presenter.update(0.05);
    const [first, second] = subtitlePages(intro).map(([from, to]) => intro.slice(from, to));
    presenter.skip();
    expect(boxOf(presenter)).toBe(first);
    presenter.skip();
    expect(boxOf(presenter)).toBe(second);
    for (let i = 0; i < 6 && presenter.current; i++) presenter.skip();
    expect(presenter.current).toBeNull();
  });

  it('leaves a short line and reduced motion as they were: the whole text at once', () => {
    expect(subtitlePages('Kommt, wir kürzen ab.')).toEqual([[0, 21]]);
    const { presenter } = setup();
    presenter.enqueue(line('laub.t.intro.b', { text: intro }));
    presenter.update(0.05);
    expect(boxOf(presenter)).toBe(intro);
  });
});

it('drops ordinary chapter dialogue on handoff while retaining the completing group', () => {
  const { presenter, shown } = setup();
  presenter.enqueue(line('marlene.k1.abend', { required: true }));
  presenter.enqueue(line('required-previous', { required: true }));
  presenter.enqueue(line('completing', { required: true, completesBeat: true }));
  presenter.clear(true);
  expect(presenter.current).toBeNull();
  presenter.update(0.1);
  expect(shown).toEqual(['marlene.k1.abend', 'completing']);
});

it('releases the payout only after putting the letter briefing aside', () => {
  const { presenter } = setup();
  presenter.enqueue(authored('laub.k1.brief'));
  presenter.update(3);
  expect(presenter.payoutReady).toBe(false);
  presenter.deferForPayout();
  expect(presenter.current).toBeNull();
  expect(presenter.payoutReady).toBe(true);
});

it('restarts a line put aside for a payout from its beginning, text and recording (train 30)', () => {
  const clip = { playing: true, done: false, progress: 1 / 3, pause: vi.fn(), start: vi.fn(), stop: vi.fn() };
  const clips = {
    preload: vi.fn(),
    take: (id: string) => ({ id, seconds: 6, buffer: {} }),
  } as unknown as PresenterOptions['clips'];
  const playClip = vi.fn(() => clip);
  const voice = { playClip } as unknown as PresenterOptions['voice'];
  let payout = false;
  const { presenter, shown } = setup(false, () => payout, { voice, clips, reducedMotion: () => false });
  presenter.enqueue(line('grau', { text: 'Sehen Sie das Grau am Rand? Das ist der Steinfraß. Wo er steht, lösen sich die Steine auf.' }));
  for (let i = 0; i < 2 * 60; i++) presenter.update(1 / 60);
  expect(presenter.current?.id).toBe('grau');
  payout = true;
  presenter.deferForPayout();
  expect(presenter.current).toBeNull();
  expect(clip.stop).toHaveBeenCalledOnce();
  for (let i = 0; i < 5 * 60; i++) presenter.update(1 / 60);
  expect(presenter.current).toBeNull();
  payout = false;
  presenter.update(1 / 60);
  expect(presenter.current?.id).toBe('grau');
  // the recording starts again from the top, and the typing is back at the first words
  expect(playClip).toHaveBeenCalledTimes(2);
  expect((presenter as unknown as { cur: { typed: number } }).cur.typed).toBeLessThan(5);
  expect(shown).toEqual(['grau']);
});

it('pages the shipped horn interpretation into whole rows at a phone radio width', () => {
  const text = 'Ein langer Ton. Die Jagd beginnt.';
  const chunks = phoneSubtitlePages(text, 13, (part) => part.length).map(([from, to]) => text.slice(from, to));
  expect(chunks).toEqual(['Ein langer Ton. Die Jagd ', 'beginnt.']);
});

it('brings back a situational instruction put aside for a payout while its step is open, not after (round 25 review)', () => {
  let payout = false;
  let done = false;
  const { presenter, shown } = setup(false, () => payout);
  const text = 'Augen. Gelb, auf Kniehöhe. Das ist der Jaguar. Zielen Sie auf ihn. Zweimal Bannlicht, dann zieht er ab.';
  const jaguar = () => line('laub.k3.jaguar', { text, expired: () => done });
  presenter.enqueue(jaguar());
  presenter.update(2.5);
  expect(presenter.current?.id).toBe('laub.k3.jaguar');
  payout = true;
  presenter.deferForPayout();
  expect(presenter.current).toBeNull();
  payout = false;
  presenter.update(0.1);
  // the jaguar still stands: the whole instruction comes back
  expect(presenter.current?.id).toBe('laub.k3.jaguar');
  expect(shown).toEqual(['laub.k3.jaguar']);
  presenter.clear();
  presenter.enqueue(jaguar());
  presenter.update(2.5);
  payout = true;
  presenter.deferForPayout();
  done = true;
  payout = false;
  for (let i = 0; i < 20; i++) presenter.update(0.1);
  expect(presenter.current).toBeNull();
});

it('does not start the authored Hinauf line while its entering payout is pending', () => {
  let pending = true;
  const { presenter, shown } = setup(false, undefined, { payoutPending: () => pending });
  presenter.enqueue({ ...authored('laub.k3.hinauf'), authored: true, required: false, expired: () => false });
  presenter.update(1.4);
  expect(shown).toEqual([]);
  pending = false;
  presenter.update(1 / 60);
  expect(shown).toEqual(['laub.k3.hinauf']);
});

it('does not voice Jost again when the last part of the handover was already readable', () => {
  const clip = { playing: true, done: false, progress: 0.4, pause: vi.fn(), start: vi.fn(), stop: vi.fn() };
  const clips = {
    preload: vi.fn(),
    take: (id: string) => ({ id, seconds: 4, buffer: {} }),
  } as unknown as PresenterOptions['clips'];
  const playClip = vi.fn(() => clip);
  const voice = { playClip } as unknown as PresenterOptions['voice'];
  const { presenter } = setup(false, undefined, { voice, clips });
  presenter.enqueue(authored('jost.k3.04'));
  for (let i = 0; i < 3.2 * 60; i++) presenter.update(1 / 60);
  presenter.deferForPayout();
  presenter.update(1 / 60);
  expect(playClip).toHaveBeenCalledTimes(1);
});
