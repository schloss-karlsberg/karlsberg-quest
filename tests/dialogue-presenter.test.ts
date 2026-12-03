import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DialoguePresenter, MAX_QUEUE, type DialogueItem, type PresenterOptions } from '../src/systems/story/dialogue/presenter';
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

it('drops queued and fresh repeats across line IDs for three minutes of game time', () => {
  const { presenter, shown } = setup();
  presenter.enqueue(line('opening', { text: 'Am Weg.' }));
  presenter.enqueue(line('westblick', { text: 'Steine haben kein Zuhause. Nur eine Adresse auf Zeit.' }));
  presenter.enqueue(line('turn-in', { text: 'Steine haben kein Zuhause, nur eine Adresse auf Zeit.', priority: 'low' }));
  presenter.skip();
  presenter.skip();
  expect(shown).toEqual(['opening', 'westblick']);
  presenter.update(179);
  presenter.enqueue(line('bark', { text: 'Steine haben kein Zuhause. Nur eine Adresse auf Zeit.' }));
  expect(shown).toHaveLength(2);
  presenter.update(1.1);
  presenter.enqueue(line('bark', { text: 'Steine haben kein Zuhause. Nur eine Adresse auf Zeit.' }));
  expect(shown.at(-1)).toBe('bark');
});

it('can give a prompt again when the action needs it', () => {
  const { presenter, shown } = setup();
  for (let attempt = 0; attempt < 2; attempt++) {
    presenter.enqueue(line('guard', { text: 'Licht aus!', repeatable: true }));
    presenter.skip();
  }
  expect(shown).toEqual(['guard', 'guard']);
});

describe('urgent dialogue presentation', () => {
  it('shows the dodge tutorial immediately with all waiting slots holding active continuations', () => {
    const { presenter, shown } = setup();
    const continuations = Array.from({ length: MAX_QUEUE }, (_, i) => `continuation-${i + 1}`);
    presenter.enqueue(line('opening', { group: 1 }));
    for (const id of continuations.slice(0, -1)) presenter.enqueue(line(id, { group: 1 }));
    presenter.enqueue(line(continuations.at(-1)!, { group: 1, priority: 'low' }));
    expect(presenter.pending).toBe(MAX_QUEUE);

    presenter.enqueue(line('laub.tut.dodge', { priority: 'now', text: 'Weich zur Seite aus!' }));

    expect(shown).toEqual(['opening', 'laub.tut.dodge']);
    expect(presenter.current?.id).toBe('laub.tut.dodge');
    expect(presenter.pending).toBe(MAX_QUEUE);
    expect(presenter.dropped).toBe(0);
    presenter.enqueue(line('competing-story-line'));
    expect(presenter.pending).toBe(MAX_QUEUE);
    expect(presenter.dropped).toBe(1);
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
    presenter.enqueue(line('laub.tut.dodge', { priority: 'now' }));
    presenter.enqueue(line(story.at(-1)!));

    expect(presenter.pending).toBe(MAX_QUEUE);
    expect(presenter.dropped).toBe(1);
    for (let i = 0; i <= MAX_QUEUE; i++) presenter.skip();
    expect(shown).toEqual(['oil-warning', 'laub.tut.dodge', ...story.slice(1)]);
  });

  it('drops waiting barks on interruption and lets later urgent lines wait their turn', () => {
    const { presenter, shown } = setup();
    presenter.enqueue(line('opening'));
    presenter.enqueue(line('bark', { priority: 'low' }));
    presenter.enqueue(line('story'));
    presenter.enqueue(line('first-tip', { priority: 'now' }));
    presenter.enqueue(line('second-tip', { priority: 'now' }));
    expect(shown).toEqual(['opening', 'first-tip']);
    expect(presenter.dropped).toBe(1);
    presenter.skip();
    presenter.skip();
    expect(shown).toEqual(['opening', 'first-tip', 'second-tip', 'story']);
  });

  it.each([false, true])('restarts a cut-short line once with its group and completion marker (touch: %s)', (touch) => {
    const { presenter, shown } = setup(touch);
    const briefing = line('briefing', { beat: 'arrival', group: 1, completesBeat: true });
    const followup = line('followup', { beat: 'arrival', group: 1 });
    presenter.enqueue(briefing);
    presenter.enqueue(followup);
    presenter.update(1);
    presenter.setSuspended(true);
    presenter.enqueue(line('liese', { priority: 'now', interrupt: true, group: 2, ms: 7000 }));
    presenter.update(10);
    expect(shown).toEqual(['briefing']);

    presenter.setSuspended(false);
    expect(presenter.current?.id).toBe('liese');
    expect(presenter.hasLine('briefing', 'arrival')).toBe(true);
    presenter.retireBeat('coat');
    presenter.update(4);
    presenter.skip();
    expect(presenter.current).toBe(briefing);
    expect(presenter.current).toMatchObject({ group: 1, completesBeat: true });
    presenter.skip();
    expect(presenter.current).toBe(followup);
    expect(presenter.hasLine('briefing', 'arrival')).toBe(false);
    presenter.skip();
    expect(presenter.busy).toBe(false);
    expect(shown).toEqual(['briefing', 'liese', 'briefing', 'followup']);
  });

  it.each([false, true])('ends a delivered line and keeps its completing group in order (touch: %s)', (touch) => {
    const { presenter, shown } = setup(touch);
    const briefing = line('briefing', { beat: 'arrival', group: 1, ms: 8915 });
    const followup = line('followup', { beat: 'arrival', group: 1, priority: 'low' });
    presenter.enqueue(briefing);
    presenter.enqueue(followup);
    presenter.keepCompletingGroup(1);
    presenter.update(2.2);
    expect(presenter.current).toBe(briefing);
    presenter.setSuspended(true);
    presenter.enqueue(line('liese', { priority: 'now', interrupt: true, group: 2 }));
    presenter.setSuspended(false);

    expect(presenter.current?.id).toBe('liese');
    expect(presenter.hasLine('briefing', 'arrival')).toBe(false);
    presenter.retireBeat('coat');
    presenter.skip();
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
      questSpeech: true, ms: 3000, text: 'Gehen Sie in den Ehrenhof und hören Sie zu.',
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
    expect(presenter.dropped).toBe(1);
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

describe('a history line that a fight holds (round 14 R14-7)', () => {
  it('plays again after the fight when it was cut short, but not when it had already been read', () => {
    let fight = false;
    const { presenter, shown } = setup(false, (item) => fight && !!item.lore);
    const long = 'Das Stroh ist vom Feind, das Feuer ist vom Feind, und die Leute, die die Löffel heraustragen, sind von hier.';
    // read: the fight starts after the whole line has been up for a while
    presenter.enqueue(line('read', { lore: true, text: long }));
    for (let i = 0; i < 20; i++) presenter.update(0.25);
    fight = true;
    presenter.update(0.3);
    fight = false;
    for (let i = 0; i < 80; i++) presenter.update(0.25);
    expect(shown.filter((id) => id === 'read')).toHaveLength(1);
    // cut short: the fight starts at once
    presenter.enqueue(line('cut', { lore: true, text: 'Die Flammen beugen sich über den Hof. Hinter der Mauer tragen sie die Löffel hinaus.' }));
    presenter.update(0.05);
    fight = true;
    presenter.update(0.3);
    fight = false;
    for (let i = 0; i < 80; i++) presenter.update(0.25);
    expect(shown.filter((id) => id === 'cut')).toHaveLength(2);
  });
});
