import '../src/systems/hunt/strings';
import '../src/systems/court-k1';
import { t } from '../src/i18n';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RewardNotice } from '../src/systems/quests/hud';
import '../src/systems/quests/strings';
import { CARD_GAP, CardDirector, SOFT_LINGER } from '../src/ui/cards';
import { tickUiGameTime } from '../src/ui/gameClock';
import { FLASCHEN_DE } from '../src/systems/flaschen/strings';
import { growlHintText } from '../src/systems/hunt/alertMeter';
import { EventBus } from '../src/core/events';
import '../src/systems/contracts';
import { Hud, fitTrackerColumn, trackerHeight } from '../src/ui/hud';
import { blockPromptsDuringScenes } from '../src/ui/promptBlocks';

/** A DOM stub that keeps real parent/child links, so `remove()` takes a line out of the subtitle box. */
class El {
  className = '';
  id = '';
  parent: El | null = null;
  readonly children: El[] = [];
  readonly style = { setProperty: (_key: string, _value: string) => {} };
  readonly dataset: Record<string, string> = {};
  readonly classList = { add() {}, remove() {}, toggle() {}, contains: () => false };
  constructor(readonly text = '') {}

  get textContent(): string { return this.text + this.children.map((c) => c.textContent).join(''); }
  get childElementCount(): number { return this.children.length; }
  get firstElementChild(): El | null { return this.children[0] ?? null; }
  get firstChild(): El | null { return this.children[0] ?? null; }
  append(...kids: (El | string)[]): void { for (const k of kids) this.appendChild(typeof k === 'string' ? new El(k) : k); }
  appendChild(kid: El): El {
    kid.remove();
    kid.parent = this;
    this.children.push(kid);
    return kid;
  }
  remove(): void {
    if (!this.parent) return;
    this.parent.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = null;
  }
  replaceChildren(...kids: El[]): void {
    for (const k of [...this.children]) k.remove();
    this.append(...kids);
  }
  setAttribute(): void {}
  removeAttribute(): void {}
  toggleAttribute(): void {}
  hasAttribute(): boolean { return false; }
  addEventListener(): void {}
  querySelector(): null { return null; }
  querySelectorAll(): El[] { return []; }
  find(test: (el: El) => boolean): El | undefined {
    if (test(this)) return this;
    for (const c of this.children) {
      const hit = c.find(test);
      if (hit) return hit;
    }
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('Node', El);
  vi.stubGlobal('document', {
    addEventListener() {},
    querySelector: () => null,
    querySelectorAll: () => [],
    documentElement: new El(),
    createElement: (tag: string) => (tag === 'template' ? { content: { firstElementChild: new El() } } : new El()),
    createTextNode: (text: string) => new El(text),
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function subtitleBox(hud: Hud) {
  const box = (hud.el as unknown as El).find((el) => el.className === 'kq-subtitles')!;
  return () => box.children.map((line) => line.textContent);
}

it('separates the guard’s name from the gate caption', () => {
  const hud = new Hud();
  const inspection = t('court.inspect.ok');
  hud.subtitle('Ein Gardist', inspection);
  expect(subtitleBox(hud)()).toEqual([`Ein Gardist · ${inspection}`]);
});

it('allows a keyboard tracker shorter than 80 px rather than overlapping the vitals', () => {
  expect(trackerHeight(52, 14, 1)).toBe(20);
  expect(trackerHeight(22, 14, 1)).toBe(0);
});

it('names the touch control and drops progress when another prompt wins', () => {
  const hud = new Hud();
  const progress = vi.fn();
  hud.onPromptProgress = progress;
  hud.setTouchIcons((key) => key === 'Q' ? { svg: '<svg/>', name: 'Epoche' } : null);
  hud.prompt('Q', 'Zur Quelle zurückkehren', 'walk');
  const prompt = (hud.el as unknown as El).find((el) => el.className === 'kq-prompt')!;
  expect(prompt.textContent).toBe('Epoche · Zur Quelle zurückkehren');

  hud.promptProgress('walk', 0.5);
  expect(progress).toHaveBeenLastCalledWith(0.5);
  hud.prompt('E', 'Mit Liese sprechen', 'npc');
  hud.promptProgress('walk', 0.75);
  expect(progress).toHaveBeenLastCalledWith(0);
});

it('keeps a talk prompt above a hint posted while the player is near a quest giver', () => {
  const hud = new Hud();
  hud.prompt('E', 'Mit Liese sprechen', 'npc');
  hud.prompt('Q', 'Zur Quelle', 'story');
  expect(hud.promptShown()).toEqual({ owner: 'npc', key: 'E', text: 'Mit Liese sprechen' });
  hud.prompt(null, undefined, 'npc');
  expect(hud.promptOwner()).toBe('story');
});

it('lets a side quest’s talk and examine prompts show over the chapter-end return warning', () => {
  // The warning stays up for the whole last beat (story `return-deadline`); finishing the side
  // quest it warns about needs Soll's or the clue's own prompt on screen and on the touch button.
  const hud = new Hud();
  hud.prompt('Q', 'Halten: zurück zur Quelle. 1 offene Aufgabe verfällt.', 'return-deadline');
  hud.prompt('E', 'Mit Soll sprechen', 'npc');
  expect(hud.promptOwner()).toBe('npc');
  hud.prompt(null, undefined, 'npc');
  hud.prompt('E', 'Untersuchen', 'chronik');
  expect(hud.promptOwner()).toBe('chronik');
  hud.prompt(null, undefined, 'chronik');
  expect(hud.promptOwner()).toBe('return-deadline');
});

it('counts a return label as readable only when the HUD shows it', () => {
  const hud = new Hud();
  hud.prompt('Q', 'Erneut halten: Rückkehr bestätigen.', 'return-deadline', { low: true });
  expect(hud.promptVisible('return-deadline')).toBe(true);
  hud.busy('combat', true);
  expect(hud.promptVisible('return-deadline')).toBe(false);
  hud.busy('combat', false);
  expect(hud.promptVisible('return-deadline')).toBe(true);
  hud.prompt('E', 'Lauschen', 'chronik', { objective: true });
  expect(hud.promptVisible('return-deadline')).toBe(false);
});

it.each(['Q', 'Epoche'])('keeps the %s return prompt visible over a nearby talk offer', (key) => {
  const hud = new Hud();
  hud.prompt(key, 'Zurück in die Vergangenheit', 'shift-anchor', { objective: true });
  hud.prompt('E', 'Untersuchen', 'chronik', { objective: true });
  hud.prompt('E', 'Mit Peter sprechen', 'npc');
  expect(hud.promptShown()).toEqual({ owner: 'shift-anchor', key, text: 'Zurück in die Vergangenheit' });
  hud.prompt(null, undefined, 'shift-anchor');
  expect(hud.promptOwner()).toBe('chronik');
  hud.prompt(null, undefined, 'chronik');
  expect(hud.promptOwner()).toBe('npc');
});

describe('Hud subtitles', () => {
  it.each([
    [null, FLASCHEN_DE.card, 5200],
    ['', growlHintText({ touchMode: false }, true), 7000],
  ] as const)('freezes the remaining three seconds of %s %s', (speaker, text, duration) => {
    const hud = new Hud();
    const ui = { hud, cards: new CardDirector(hud, { count: 0 }), actionNotices: { tick() {} } };
    hud.subtitle(speaker, text, duration);
    const shown = subtitleBox(hud);
    const step = (ms: number) => {
      vi.advanceTimersByTime(ms);
      tickUiGameTime(ui, ms / 1000, false);
    };
    step(duration - 3000);
    vi.advanceTimersByTime(30_000);
    tickUiGameTime(ui, 30, true);
    expect(shown()).toEqual([text]);
    step(2999);
    expect(shown()).toEqual([text]);
    step(1);
    expect(shown()).toEqual([]);
  });

  it('marks only the requested caption for the viewfinder and expires it normally', () => {
    const hud = new Hud();
    hud.subtitle(null, '[Vögel zwitschern.]', 4000);
    hud.subtitle(null, '[Die Rehe flüchten.]', 2800, false, true);
    const box = (hud.el as unknown as El).find((el) => el.className === 'kq-subtitles')!;
    expect(box.children.map((line) => line.className)).toEqual(['kq-sub-sound', 'kq-finder-caption']);
    hud.tickCalm(2800 / 1000);
    expect(subtitleBox(hud)()).toEqual(['[Vögel zwitschern.]']);
  });

  it('counts only sound captions (no speaker) as caption lines, so a conversation does not hold a card (TASK-074)', () => {
    const hud = new Hud();
    hud.subtitle('Imhoff', 'Hier stand das Schloss.', 4000);
    expect(hud.captionLines).toBe(0);
    const off = hud.subtitle(null, '[Diane und Bijou bellen]', 20_000);
    expect(hud.captionLines).toBe(1);
    off();
    expect(hud.captionLines).toBe(0);
    hud.subtitle('Jost', 'Diane! Bijou!', 4000);
    expect(hud.captionLines).toBe(0);
  });

  it('marks sound captions, so the phone boss band can fold older ones away but never a spoken line', () => {
    const hud = new Hud();
    hud.subtitle('Imhoff', 'Hier stand das Schloss.', 4000);
    hud.subtitle(null, '[Hitze. Das Feuer brüllt ganz nah]', 4000);
    const box = (hud.el as unknown as El).find((el) => el.className.includes('kq-subtitles'))!;
    expect(box.children.map((line) => line.className)).toEqual(['', 'kq-sub-sound']);
  });

  it('separates a fictional ambient caption from its label with a space', () => {
    const hud = new Hud();
    hud.subtitle(null, 'In der Ferne klappern Hufe.', 4000, true);
    expect(subtitleBox(hud)()).toEqual(['In der Ferne klappern Hufe. (Fiktion)']);
  });

  it('keeps a sound caption up for a minimum time when a burst of dialogue lines follows it', () => {
    const hud = new Hud();
    const shown = subtitleBox(hud);
    hud.subtitle('Jost', 'Hier lang.', 4000);
    hud.subtitle('Imhoff', 'Gleich sind wir da.', 4000);
    hud.tickCalm(2000 / 1000);
    hud.subtitle(null, '[Diane und Bijou bellen]', 3500);
    hud.subtitle('Du', 'Was war das denn?', 4000);
    hud.subtitle('Jost', 'Diane! Bijou!', 4000);
    hud.subtitle('Jost', 'Da ist doch nix.', 4000);

    // The two older dialogue lines have had their minimum time and make room; the caption stays and
    // the last line waits for a free slot.
    expect(shown()).toEqual(['[Diane und Bijou bellen]', 'Du · Was war das denn?', 'Jost · Diane! Bijou!']);
    hud.tickCalm(1499 / 1000);
    expect(shown()).toEqual(['[Diane und Bijou bellen]', 'Du · Was war das denn?', 'Jost · Diane! Bijou!']);
    // After 1.5 s the caption yields to the queued line, which is shown in order, not lost.
    hud.tickCalm(1 / 1000);
    expect(shown()).toEqual(['Du · Was war das denn?', 'Jost · Diane! Bijou!', 'Jost · Da ist doch nix.']);
  });

  it('queues lines in order while every visible line is still inside its minimum time', () => {
    const hud = new Hud();
    const shown = subtitleBox(hud);
    for (const n of [1, 2, 3, 4, 5]) hud.subtitle('A', `${n}`, 4000);
    expect(shown()).toEqual(['A · 1', 'A · 2', 'A · 3']);
    hud.tickCalm(1500 / 1000);
    expect(shown()).toEqual(['A · 3', 'A · 4', 'A · 5']);
    hud.tickCalm(4000 / 1000);
    expect(shown()).toEqual([]);
  });

  it('shows a repeated line once and extends its time instead of stacking it (TASK-093)', () => {
    const hud = new Hud();
    const shown = subtitleBox(hud);
    hud.subtitle(null, '[Glas klirrt leise, vorn]', 2200);
    hud.tickCalm(1000 / 1000);
    const cancel = hud.subtitle(null, '[Glas klirrt leise, vorn]', 2200);
    expect(shown()).toEqual(['[Glas klirrt leise, vorn]']);
    // the repeat's own 2.2 s count from its call, not from the first line
    hud.tickCalm(2000 / 1000);
    expect(shown()).toEqual(['[Glas klirrt leise, vorn]']);
    hud.tickCalm(200 / 1000);
    expect(shown()).toEqual([]);

    // a shorter repeat does not cut the first line short; cancelling it removes the one line
    hud.subtitle(null, '[Messing klirrt auf Stein]', 5000);
    const short = hud.subtitle(null, '[Messing klirrt auf Stein]', 1000);
    hud.tickCalm(1500 / 1000);
    expect(shown()).toEqual(['[Messing klirrt auf Stein]']);
    short();
    expect(shown()).toEqual([]);
    cancel();
  });

  it('keeps the same text from different speakers, and does not queue a waiting line twice', () => {
    const hud = new Hud();
    const shown = subtitleBox(hud);
    hud.subtitle('Laub', 'Ja.', 4000);
    hud.subtitle('Du', 'Ja.', 4000);
    hud.subtitle(null, '[1]', 4000);
    hud.subtitle(null, '[2]', 4000);
    hud.subtitle(null, '[2]', 4000);
    expect(shown()).toEqual(['Laub · Ja.', 'Du · Ja.', '[1]']);
    hud.tickCalm(1500 / 1000);
    expect(shown()).toEqual(['Du · Ja.', '[1]', '[2]']);
    hud.tickCalm(1500 / 1000);
    expect(shown()).toEqual(['Du · Ja.', '[1]', '[2]']);
  });

  it('hides prompts during a conversation and brings the story prompt back afterwards (TASK-093)', () => {
    const hud = new Hud();
    const events = new EventBus();
    blockPromptsDuringScenes(events, hud);
    hud.prompt('E', 'bei Gerold: zuhören', 'story');
    events.emit('npc:conversation', { npc: 'imhoff', open: true });
    expect(hud.promptShown()).toBeNull();
    // a prompt set while talking waits too
    hud.prompt('E', 'Untersuchen', 'chronik');
    expect(hud.promptShown()).toBeNull();
    events.emit('npc:conversation', { npc: 'imhoff', open: false });
    expect(hud.promptShown()).toEqual({ owner: 'chronik', key: 'E', text: 'Untersuchen' });
    hud.prompt(null, undefined, 'chronik');
    expect(hud.promptShown()?.text).toBe('bei Gerold: zuhören');
    // a cinematic still blocks as before
    events.emit('cinematic:start', { id: 'x' } as never);
    expect(hud.promptShown()).toBeNull();
    events.emit('cinematic:end', { id: 'x' } as never);
    expect(hud.promptShown()?.owner).toBe('story');
  });

  it('does not keep prompts blocked in a new game after a parked cinematic', () => {
    const hud = new Hud();
    const events = new EventBus();
    blockPromptsDuringScenes(events, hud);
    events.emit('cinematic:start', { id: 'tour.reh', seconds: 6 });
    events.emit('game:title', {});
    events.emit('game:start', { resumed: false });
    hud.prompt('E', 'Ansprechen', 'story');
    expect(hud.promptShown()).toMatchObject({ owner: 'story', text: 'Ansprechen' });
  });

  it.each(['shift:done', 'shift:cancel'] as const)('hides prompts during an era shift until %s', (end) => {
    const hud = new Hud();
    const events = new EventBus();
    blockPromptsDuringScenes(events, hud);
    hud.prompt('E', 'Untersuchen', 'chronik');
    events.emit('shift:begin', { from: 'today', to: '1789' });
    expect(hud.promptShown()).toBeNull();
    // A slot load during the crossing cancels it: no 'shift:done' follows.
    if (end === 'shift:done') events.emit(end, { from: 'today', to: '1789' });
    else events.emit(end, {});
    expect(hud.promptShown()).toMatchObject({ owner: 'chronik', text: 'Untersuchen' });
  });

  it('shows at most two sound captions at once; a third waits its turn (TASK-085)', () => {
    const hud = new Hud();
    const shown = subtitleBox(hud);
    hud.subtitle(null, 'Wind rauscht.', 4000);
    hud.subtitle(null, 'Ein Bach plätschert.', 4000);
    hud.subtitle(null, 'Vögel zwitschern.', 4000);
    expect(shown()).toEqual(['Wind rauscht.', 'Ein Bach plätschert.']);
    // a spoken line still finds the free third slot
    hud.subtitle('Laub', 'Willkommen.', 4000);
    expect(shown()).toEqual(['Wind rauscht.', 'Ein Bach plätschert.']);
    hud.tickCalm(1500 / 1000);
    expect(shown()).toEqual(['Ein Bach plätschert.', 'Vögel zwitschern.', 'Laub · Willkommen.']);
    expect(hud.captionLines).toBe(2);
  });

  it('a third sound caption waits for the oldest sound in a full box with dialogue', () => {
    const hud = new Hud();
    const shown = subtitleBox(hud);
    hud.subtitle('Laub', 'Hier.', 8000);
    hud.tickCalm(500 / 1000);
    hud.subtitle(null, 'Wind rauscht.', 8000);
    hud.subtitle(null, 'Ein Bach plätschert.', 8000);
    hud.subtitle(null, 'Vögel zwitschern.', 8000);
    hud.tickCalm(1499 / 1000);
    expect(shown()).toEqual(['Laub · Hier.', 'Wind rauscht.', 'Ein Bach plätschert.']);
    hud.tickCalm(1 / 1000);
    expect(shown()).toEqual(['Laub · Hier.', 'Ein Bach plätschert.', 'Vögel zwitschern.']);
    expect(hud.captionLines).toBe(2);
    hud.tickCalm(8000 / 1000);
    expect(shown()).toEqual([]);
  });

  it('shows the fight cue first and caps background captions while the fight and banner take turns', () => {
    const hud = new Hud();
    const shown = subtitleBox(hud);
    hud.ambientCaption('Wind rauscht.', 4000);
    hud.ambientCaption('Ein Bach plätschert.', 4000);
    expect(shown()).toHaveLength(2);

    hud.busy('combat', true);
    expect(shown()).toEqual([]);
    for (const n of [1, 2, 3, 4]) hud.ambientCaption(`[Wind ${n}]`, 4000);
    hud.subtitle(null, '[Ein Angriff!]', 1000);
    expect(shown()).toEqual(['[Ein Angriff!]']);
    hud.tickCalm(1000 / 1000);
    hud.busy('combat', false);
    hud.questBannerVisible(true);
    hud.tickCalm(3);
    expect(shown()).toEqual([]);

    hud.questBannerVisible(false);
    expect(shown()).toEqual(['[Wind 3]', '[Wind 4]']);
  });

  it('removes a queued line when its owner cancels it, and lets a freed slot take the next line', () => {
    const hud = new Hud();
    const shown = subtitleBox(hud);
    const cancel1 = hud.subtitle('A', '[1]', 4000);
    hud.subtitle('A', '[2]', 4000);
    hud.subtitle('A', '[3]', 4000);
    const cancel4 = hud.subtitle('A', '[4]', 4000);
    hud.subtitle('A', '[5]', 4000);
    cancel4();
    cancel1();
    expect(shown()).toEqual(['A · [2]', 'A · [3]', 'A · [5]']);
    hud.tickCalm(4000 / 1000);
    expect(shown()).toEqual([]);
  });
});

it('lets receipts and payouts use the patrol dock, then gives a held tip its full time', () => {
  const hud = new Hud();
  const cards = new CardDirector(hud, { count: 0 });
  const reward = new RewardNotice(hud.noticeDock, cards);
  vi.spyOn(document.documentElement, 'hasAttribute').mockReturnValue(true);
  const dockText = () => (hud.noticeDock as unknown as El).textContent;
  // The Hunt system publishes a soft hold while a patrol is out. An actual chase adds a
  // hard HUD hold. Reading clocks are shared by the same dock used for the receipts.
  cards.soft('hunt', true);
  cards.enqueueToast(FLASCHEN_DE.toast(1, 21), 2600, undefined, 'receipt');
  cards.enqueueToast('Laufschritt', 2600);
  cards.tick(0.1);
  expect(dockText()).toContain('Fläschchen 1/21');
  expect(dockText()).not.toContain('Laufschritt');
  expect(cards.claim('level')).toBe(false);
  expect(cards.claim('skill')).toBe(false);
  expect(cards.claim('quest-banner')).toBe(false);
  expect(cards.dismissNotice()).toBe(true);
  cards.tick(CARD_GAP);

  reward.push({ title: 'Die Karlslust bei Nacht', xp: 80, items: [], codex: 0, skills: [], more: false });
  hud.busy('hunt', true);
  reward.tick(0.1);
  expect(reward.open).toBe(false);
  hud.busy('hunt', false, 0);
  reward.tick(0.1);
  expect(cards.showing).toBe('reward');
  expect(dockText()).toContain('Aufgabe erfüllt');
  reward.tick(4.99);
  cards.tick(4.99);
  expect(reward.open).toBe(true);
  reward.tick(0.02);
  expect(reward.open).toBe(false);
  cards.tick(CARD_GAP);
  expect(dockText()).not.toContain('Laufschritt');

  cards.soft('hunt', false);
  cards.tick(SOFT_LINGER + 0.01);
  expect(dockText()).toContain('Laufschritt');
  cards.tick(2.59);
  expect(dockText()).toContain('Laufschritt');
  cards.tick(0.02);
  expect(dockText()).not.toContain('Laufschritt');
});

it('changes the HUD mode when a staged reason starts or ends without linger, not one tick later', () => {
  // under frames on request no rendered frame follows a test's busy() call; the mode is set at once
  const hud = new Hud();
  hud.busy('stage-door-crack', true);
  expect(hud.el.dataset.kqMode).toBe('staged');
  hud.busy('stage-door-crack', false, 0);
  expect(hud.el.dataset.kqMode).toBeUndefined();
});

it('waits out readable patrol cues even after the soft hold yields, while required notices pass', () => {
  const hud = new Hud();
  const cards = new CardDirector(hud, { count: 0 });
  const reward = new RewardNotice(hud.noticeDock, cards);
  vi.spyOn(document.documentElement, 'hasAttribute').mockReturnValue(true);
  const dockText = () => (hud.noticeDock as unknown as El).textContent;
  cards.patrolReading = true;
  cards.soft('hunt', true);
  cards.enqueueToast('Stab ziehen', 2600);
  cards.tick(0.1);
  cards.tick(9);
  expect(dockText()).not.toContain('Stab ziehen');

  cards.enqueueToast('Fläschchen 1/21', 2600, undefined, 'receipt');
  cards.tick(0.1);
  expect(dockText()).toContain('Fläschchen 1/21');
  cards.dismissNotice();
  cards.tick(CARD_GAP);
  reward.push({ title: 'Die Karlslust bei Nacht', xp: 80, items: [], codex: 0, skills: [], more: false });
  reward.tick(0.1);
  expect(dockText()).toContain('Aufgabe erfüllt');
  reward.tick(5.1);
  cards.tick(CARD_GAP);
  expect(dockText()).not.toContain('Stab ziehen');

  cards.patrolReading = false;
  cards.tick(0.1);
  cards.tick(2.59);
  expect(dockText()).toContain('Stab ziehen');
  cards.tick(0.02);
  expect(dockText()).not.toContain('Stab ziehen');
});

it('fits the lead as a whole and restores quest titles when the vitals leave room', () => {
  const classes = new Set<string>();
  const classList = {
    add: (...values: string[]) => values.forEach((value) => classes.add(value)),
    remove: (...values: string[]) => values.forEach((value) => classes.delete(value)),
    toggle: (value: string, on: boolean) => { if (on) classes.add(value); else classes.delete(value); },
  } as unknown as DOMTokenList;
  const column = {
    classList,
    clientHeight: 65,
    get scrollHeight() {
      if (classes.has('kq-tl-lead-only')) return 60;
      if (classes.has('kq-tl-priority')) return 75;
      if (classes.has('kq-tl-tight')) return 125;
      return 240;
    },
  };
  fitTrackerColumn(column);
  expect([...classes]).toEqual(['kq-tl-tight', 'kq-tl-priority', 'kq-tl-lead-only']);
  column.clientHeight = 50;
  fitTrackerColumn(column);
  expect(classes.has('kq-tl-clipped')).toBe(true);
  column.clientHeight = 65;
  fitTrackerColumn(column);
  expect(classes.has('kq-tl-clipped')).toBe(false);
  column.clientHeight = 130;
  fitTrackerColumn(column);
  expect([...classes]).toEqual(['kq-tl-tight']);
  column.clientHeight = 260;
  fitTrackerColumn(column);
  expect([...classes]).toEqual([]);
});
