import { describe, expect, it, vi } from 'vitest';
import { LevelCards, dismissedClock } from '../src/systems/progression/levelup-card';
import { CARD_GAP, CardDirector, SOFT_LINGER, SOFT_MAX, subtitlesCoverToast } from '../src/ui/cards';
import type { ModalHandle } from '../src/ui/modal';

/** Card discipline (playtest round 4): one centre card at a time, held in fights and conversations. */
function rig(worldPromptOwner?: () => string | null) {
  let toast: string | null = null;
  let toastHeld = false;
  const hud = {
    inAction: false,
    showToast(text: string) { toast = text; toastHeld = false; },
    holdToast(held: boolean) { toastHeld = held; },
    closeToast() { toast = null; },
  };
  const open: ModalHandle[] = [];
  const modals = { get count() { return open.filter((m) => !m.closed).length; } };
  const d = new CardDirector(hud, modals, worldPromptOwner);
  const card = (log: string[], name: string) => () => {
    let closed = false;
    const m: ModalHandle = {
      el: null as unknown as HTMLElement,
      setBody() {},
      close() { closed = true; },
      get closed() { return closed; },
    };
    open.push(m);
    log.push(name);
    return m;
  };
  const top = () => open.filter((m) => !m.closed).at(-1)!;
  return { hud, d, card, top, toast: () => toastHeld ? null : toast };
}

describe('CardDirector', () => {
  it('a quest payout waiting goes before the level card it pays for (train 29: „Aufgabe erfüllt“ 6–8 s late)', () => {
    const { d } = rig();
    let waiting = true;
    d.rewardWaiting = () => waiting;
    // the turn-in levels the player up: both cards ask on the first update after the conversation
    expect(d.claim('level', undefined, true)).toBe(false);
    expect(d.claim('reward')).toBe(true);
    waiting = false;
    expect(d.showing).toBe('reward');
    d.release('reward');
    d.tick(CARD_GAP);
    expect(d.claim('level', undefined, true)).toBe(true);
  });

  it('drops a Bussole notice that was covered for its full lifetime on a short phone', () => {
    const { d, toast } = rig();
    let radio = true;
    d.pickupsCovered = () => radio;
    d.enqueueToast('Bussole erhalten', 4200, undefined, 'pickup');
    for (let frame = 0; frame < 60; frame++) d.tick(0.1);
    expect(toast()).toBeNull();
    radio = false;
    d.tick(0.1);
    expect(toast()).toBeNull();
  });

  it('shows the full pickup notice when radio clears before its lifetime expires', () => {
    const { d, toast } = rig();
    let radio = true;
    d.pickupsCovered = () => radio;
    d.enqueueToast('Bussole erhalten', 4200, undefined, 'pickup');
    d.tick(3);
    expect(toast()).toBeNull();
    radio = false;
    d.tick(0.1);
    for (let frame = 0; frame < 41; frame++) d.tick(0.1);
    expect(toast()).toBe('Bussole erhalten');
    d.tick(0.2);
    expect(toast()).toBeNull();
  });

  it('lets an overdue level follow the first of several ready payouts', () => {
    const { d } = rig();
    d.rewardWaiting = () => true;
    expect(d.claim('level', undefined, true)).toBe(false);
    expect(d.claim('reward')).toBe(true);
    d.release('reward');
    d.tick(CARD_GAP);
    expect(d.claim('reward')).toBe(false);
    expect(d.claim('level', undefined, true)).toBe(true);
  });

  it('can show an overdue level while an echo keeps a queued payout off screen', () => {
    const { d } = rig();
    d.rewardWaiting = () => true;
    d.hold('echo', true);
    expect(d.claim('reward')).toBe(false);
    expect(d.claim('level', undefined, true)).toBe(true);
  });

  it('gives an authored pickup receipt its full turn before a new payout', () => {
    const { d, toast } = rig();
    d.dialogueOpen = () => true;
    d.enqueueToast('Genommen.', 2200, undefined, 'acknowledgement');
    expect(d.claim('reward')).toBe(false);
    d.tick(0.1);
    expect(toast()).toBe('Genommen.');
    d.tick(2.1);
    expect(d.claim('reward')).toBe(false);
    expect(toast()).toBe('Genommen.');
    d.tick(0.11);
    expect(toast()).toBeNull();
    d.tick(CARD_GAP);
    expect(d.claim('reward')).toBe(true);
  });

  it('opens modal cards one after the other, never two at once', () => {
    const { d, card, top } = rig();
    const log: string[] = [];
    d.modal('clue:a', card(log, 'a'));
    d.modal('clue:b', card(log, 'b'));
    expect(log).toEqual(['a']);
    expect(d.showing).toBe('clue:a');
    expect(d.pending).toBe(1);
    top().close();
    d.tick(0.1);
    expect(log).toEqual(['a']); // a short beat between two cards
    d.tick(CARD_GAP);
    expect(log).toEqual(['a', 'b']);
    top().close();
    d.tick(1);
    expect(d.showing).toBeNull();
  });

  it('holds cards during a fight and a conversation', () => {
    const { hud, d, card } = rig();
    const log: string[] = [];
    hud.inAction = true;
    d.modal('clue:a', card(log, 'a'));
    expect(log).toEqual([]);
    expect(d.claim('level')).toBe(false);
    hud.inAction = false;
    d.hold('talk', true);
    d.tick(1);
    expect(log).toEqual([]);
    d.hold('talk', false);
    d.tick(1);
    expect(log).toEqual(['a']);
  });

  it.each([false, true])('defers a clue page while an NPC prompt is shown (conversation opened: %s)', (talk) => {
    let prompt = true;
    const { d, card } = rig(() => prompt ? 'npc' : null);
    const log: string[] = [];
    d.modal('clue:a', card(log, 'a'));
    d.tick(CARD_GAP);
    expect(d.pending).toBe(1);
    expect(log).toEqual([]);

    if (talk) d.hold('talk', true);
    prompt = false;
    d.tick(CARD_GAP);
    expect(log).toEqual(talk ? [] : ['a']);
    if (talk) d.hold('talk', false);
    expect(log).toEqual(['a']);
  });

  it('keeps two queued clues off a world prompt and lets an intentional examination through', () => {
    let prompt: string | null = null;
    const { d, card, top } = rig(() => prompt);
    const log: string[] = [];
    d.modal('clue:note', card(log, 'note'), () => true);
    d.modal('clue:memory', card(log, 'memory'), () => true);
    // The interaction is published later in the update that queued the pages.
    prompt = 'chronik';
    d.tick(1);
    expect(log).toEqual([]);
    expect(d.pending).toBe(2);
    expect(d.holdReasons()).toContain('world-prompt');

    d.modal('clue:examined', card(log, 'examined'));
    expect(log).toEqual(['examined']);
    top().close();
    d.tick(1);
    expect(log).toEqual(['examined']);

    prompt = null;
    d.tick(1);
    expect(log).toEqual(['examined', 'note']);
    top().close();
    prompt = 'shift-anchor';
    d.tick(1);
    expect(log).toEqual(['examined', 'note']);
    prompt = null;
    d.tick(1);
    expect(log).toEqual(['examined', 'note', 'memory']);
  });

  it.each(['level', 'reward'])('a %s card on screen never delays the page the player asked for at a prompt (round ten)', (token) => {
    // CI, chapter 2: „Stufe VI“ was up while E at the fence was pressed. Background pages yield to
    // an active prompt; a slide-in card must not hold back the page the press asked for either.
    const { d, card, top } = rig(() => 'chronik');
    const log: string[] = [];
    expect(d.claim(token)).toBe(true);
    d.modal('clue:k2.zaun', card(log, 'zaun'), () => false);
    expect(log).toEqual(['zaun']);
    // the card steps aside while the page is up, and keeps its slot for afterwards
    expect(d.held).toBe(true);
    top().close();
    d.tick(CARD_GAP + 0.01);
    expect(d.claim(token)).toBe(true);
    // the card leaving at the moment of the press only delays the page by the short gap
    d.release(token);
    d.modal('clue:k2.fetzen', card(log, 'fetzen'), () => false);
    d.tick(CARD_GAP + 0.01);
    expect(log).toEqual(['zaun', 'fetzen']);
  });

  it('delivers an explicitly examined page at its source even after another world prompt appears', () => {
    let prompt: string | null = 'chronik';
    let moved = false;
    const { d, hud, card, top } = rig(() => prompt);
    const log: string[] = [];
    hud.inAction = true;
    d.modal('clue:document', card(log, 'document'), () => moved);
    expect(log).toEqual([]);
    hud.inAction = false;
    d.tick(1);
    expect(log).toEqual(['document']);

    d.modal('clue:note', card(log, 'note'), () => moved);
    moved = true;
    top().close();
    d.tick(1);
    expect(log).toEqual(['document']);
    prompt = null;
    d.tick(1);
    expect(log).toEqual(['document', 'note']);
  });

  it('rechecks queued page priority when the first world prompt appears after examination', () => {
    let prompt: string | null = null;
    const { d, card, top, hud } = rig(() => prompt);
    const log: string[] = [];
    hud.inAction = true;
    d.modal('clue:background', card(log, 'background'), () => true);
    d.modal('clue:examined', card(log, 'examined'));
    hud.inAction = false;
    prompt = 'chronik';
    d.tick(1);
    expect(log).toEqual(['examined']);
    top().close();
    const other = card(log, 'pause')();
    prompt = null;
    d.tick(1);
    expect(log).toEqual(['examined', 'pause']);
    other.close();
    d.tick(1);
    expect(log).toEqual(['examined', 'pause', 'background']);
  });

  it('waits for a chapter card and lets awards through while an NPC prompt defers a clue', () => {
    let prompt = false;
    let chapterCard = true;
    const { d, card, top } = rig(() => prompt ? 'npc' : null);
    const opened: string[] = [];
    d.extraHold = () => chapterCard;
    d.modal('clue:a', card(opened, 'Clue'));
    d.tick(4);
    expect(opened).toEqual([]);

    chapterCard = false;
    prompt = true;
    d.tick(4);
    expect(d.claim('reward')).toBe(true);
    expect(d.pending).toBe(1);

    prompt = false;
    d.tick(0.1);
    expect(opened).toEqual(['Clue']);
    expect(d.showing).toBe('clue:a');
    top().close();
    expect(d.showing).toBe('reward');
  });

  it('lets a quest banner through at a dialogue boundary and resumes the toast it interrupted', () => {
    const { d, toast } = rig();
    let line = true;
    d.dialogueOpen = () => line;
    d.soft('dialogue', true, 'first');
    expect(d.claim('quest-banner')).toBe(false);
    d.tick(13);
    d.soft('dialogue', true, 'second');
    d.tick(0.1);
    expect(d.claim('quest-banner')).toBe(true);
    d.release('quest-banner');

    line = false;
    d.soft('dialogue', false);
    d.enqueueToast('Walk');
    d.tick(2);
    expect(toast()).toBe('Walk');
    d.toastHold = () => true;
    d.tick(2);
    expect(toast()).toBeNull();
    expect(d.claim('quest-banner')).toBe(true);
    d.release('quest-banner');
    d.toastHold = () => false;
    d.tick(CARD_GAP);
    expect(toast()).toBe('Walk');
  });

  it('a slide-in card owns the slot until it releases it; a page the player asked for goes in front', () => {
    const { d, card, top } = rig();
    const log: string[] = [];
    expect(d.claim('level')).toBe(true);
    expect(d.claim('skill')).toBe(false);
    expect(d.claim('level')).toBe(true);
    expect(d.held).toBe(false);
    d.modal('clue:a', card(log, 'a'));
    // E on a clue: the page opens at once, the level card steps aside (held) and keeps its slot
    expect(log).toEqual(['a']);
    expect(d.showing).toBe('clue:a');
    expect(d.held).toBe(true);
    expect(d.claim('level')).toBe(true);
    top().close();
    d.tick(0.01);
    expect(d.held).toBe(false);
    expect(d.showing).toBe('level');
    d.release('level');
    expect(d.claim('reward')).toBe(false); // the beat between two cards
    d.tick(CARD_GAP + 0.01);
    expect(d.claim('reward')).toBe(true);
  });

  it('a climax beat keeps level, payout and skill cards back; pages, banners and notices go on (R22-12)', () => {
    const { d, card, top, toast } = rig();
    const log: string[] = [];
    d.climax = true;
    for (const token of ['level', 'reward', 'skill']) expect(d.claim(token), token).toBe(false);
    expect(d.holdReasons()).toEqual(['climax']);
    // A waiting card neither holds a routine notice back nor counts as a card on the slot.
    d.enqueueToast('Drei Dinge sind zu retten.', 2000, undefined, 'instruction');
    d.tick(0.05);
    expect(toast()).toBe('Drei Dinge sind zu retten.');
    d.tick(2);
    expect(toast()).toBeNull();
    d.tick(CARD_GAP);
    // A page the player asked for and a quest banner are not what the climax holds.
    d.modal('clue:a', card(log, 'a'));
    expect(log).toEqual(['a']);
    top().close();
    d.tick(CARD_GAP + 0.01);
    d.tick(CARD_GAP + 0.01);
    expect(d.claim('quest-banner')).toBe(true);
    d.release('quest-banner');
    d.tick(CARD_GAP);
    // Pause: nothing moves and nothing is dropped.
    for (let i = 0; i < 60; i++) d.tick(1 / 60, true);
    expect(d.claim('level')).toBe(false);
    d.climax = false;
    expect(d.holdReasons()).toEqual([]);
    expect(d.claim('level')).toBe(true);
    expect(d.showing).toBe('level');
  });

  it('a card that is up when the climax starts stays and is shown whole', () => {
    const { d } = rig();
    expect(d.claim('reward')).toBe(true);
    d.climax = true;
    expect(d.claim('reward')).toBe(true);
    expect(d.held).toBe(false);
    expect(d.claim('level')).toBe(false);
    d.release('reward');
    d.tick(CARD_GAP + 0.01);
    expect(d.claim('level')).toBe(false);
    d.climax = false;
    expect(d.claim('level')).toBe(true);
  });

  it('skill unlocks ride along on the level card (drain)', () => {
    const { d } = rig();
    let waiting = ['relief 2', 'kartograf 1'];
    d.source('skill', () => waiting.splice(0));
    expect(d.drain<string>('skill')).toEqual(['relief 2', 'kartograf 1']);
    expect(d.drain<string>('skill')).toEqual([]);
    waiting = [];
    expect(d.drain<string>('nothing')).toEqual([]);
  });
});

describe('HUD toast slot', () => {
  it('counts a toast’s reading time in game time only (fixed updates), never in rendered frames', () => {
    // A toast used to be charged the wall-clock time between frames. Under ?manual stepping and on
    // a slow software renderer that was unrelated to the game: now 2.6 s means 156 fixed updates.
    const { d, toast } = rig();
    d.enqueueToast('Read this', 2600);
    d.tick(1 / 60); // shown
    for (let i = 0; i < 154; i++) d.tick(1 / 60);
    expect(toast()).toBe('Read this');
    for (let i = 0; i < 3; i++) d.tick(1 / 60);
    expect(toast()).toBeNull();
  });

  it('a paused frame re-checks the slot but moves no clock (toast, gap, soft linger)', () => {
    const { d, toast } = rig();
    d.enqueueToast('First', 250);
    d.enqueueToast('Second', 250);
    d.tick(0.25);
    d.tick(0.25);
    expect(toast()).toBeNull();
    // paused for a long time (menu, hidden tab): frames call tick(0, true)
    for (let i = 0; i < 600; i++) d.tick(0, true);
    expect(toast()).toBeNull();
    d.tick(CARD_GAP);
    expect(toast()).toBe('Second');
    for (let i = 0; i < 600; i++) d.tick(0.1, true); // a stray dt while suspended counts nothing
    expect(toast()).toBe('Second');
    d.tick(0.25);
    expect(toast()).toBeNull();
    d.soft('hunt', true);
    d.soft('hunt', false);
    for (let i = 0; i < 600; i++) d.tick(0.1, true);
    expect(d.holdReasons()).toEqual(['soft:hunt']);
    d.tick(SOFT_LINGER);
    expect(d.holdReasons()).toEqual([]);
  });

  it('resumes a toast after a HUD action hold with the reading time it had left', () => {
    const { d, hud, toast } = rig();
    d.enqueueToast('Read this', 500);
    d.tick(0.25);
    d.tick(0.25);
    hud.inAction = true;
    d.tick(10);
    hud.inAction = false;
    d.tick(0.2);
    expect(toast()).toBe('Read this');
    d.tick(0.05);
    expect(toast()).toBeNull();
  });

  it.each([true, false])('shows the pickup ahead of old notices at the first clear frame (line running: %s)', (line) => {
    const { d, toast } = rig();
    let box = false;
    d.dialogueOpen = () => box;
    let shown = 0;
    d.enqueueToast('Old notice', 2000, () => ++shown === 1 ? 'Old notice with a key' : null);
    d.tick(0);
    d.tick(0.75);
    box = line;
    d.soft('dialogue', line, 'a');
    d.enqueueToast('Eine Messing-Bussole', 4200, undefined, 'pickup');
    if (line) {
      d.tick(1);
      expect(toast()).toBeNull();
      box = false;
      d.soft('dialogue', false);
    }
    d.tick(0);
    expect(toast()).toBe('Eine Messing-Bussole');
    expect(d.claim('skill')).toBe(false);
    d.retireShownPickup(); // era change
    expect(toast()).toBeNull();
    d.tick(2);
    expect(toast()).toBe('Old notice with a key');
    d.tick(1.25);
    expect(toast()).toBeNull();
  });

  it('shows a time-sensitive receipt beside a long line within three game seconds', () => {
    const { d, toast } = rig();
    d.dialogueOpen = () => true;
    d.soft('dialogue', true, 'long line');
    d.enqueueToast('Gezählt: 19 Häuschen im Rund', 3500, undefined, 'receipt');
    d.tick(2.9);
    expect(toast()).toBeNull();
    d.tick(0.1);
    expect(toast()).toBe('Gezählt: 19 Häuschen im Rund');
    d.tick(3.4);
    expect(toast()).toBe('Gezählt: 19 Häuschen im Rund');
    d.tick(0.2);
    expect(toast()).toBeNull();
  });

  it('keeps a visible Chronik receipt whole when captions and a payout arrive', () => {
    const { d, hud, toast } = rig();
    const text = 'Notiert · Chronik';
    const show = vi.spyOn(hud, 'showToast');
    let caption = true;
    d.toastHold = () => caption;
    d.enqueueToast(text, 4200, undefined, 'receipt');
    d.tick(1);
    expect(toast()).toBeNull();
    caption = false;
    d.tick(0);
    expect(toast()).toBe(text);
    caption = true;
    expect(d.claim('reward')).toBe(false);
    d.tick(2);
    expect(toast()).toBe(text);
    d.tick(20, true);
    expect(toast()).toBe(text);
    d.tick(2.1);
    expect(toast()).toBe(text);
    d.tick(0.11);
    expect(toast()).toBeNull();
    expect(show).toHaveBeenCalledExactlyOnceWith(text, 'receipt');
  });

  it('drops an unseen receipt after twenty game seconds behind a screen hold', () => {
    const { d, toast } = rig();
    d.hold('cinematic', true);
    d.enqueueToast('Wandernde Steine 1/4', 4200, undefined, 'receipt');
    d.tick(19);
    d.tick(100, true);
    d.hold('cinematic', false);
    d.tick(0);
    expect(toast()).toBe('Wandernde Steine 1/4');
    d.dismissNotice();
    d.hold('cinematic', true);
    d.enqueueToast('Der Türgriff', 4200, undefined, 'receipt');
    d.tick(20);
    d.hold('cinematic', false);
    d.tick(0);
    expect(toast()).toBeNull();
  });

  it('puts a skill card aside for the pickup and gives it back the slot afterwards', () => {
    const { d, toast } = rig();
    const dismiss = () => d.release('skill');
    expect(d.claim('skill', dismiss)).toBe(true);
    d.enqueueToast('Eine Messing-Bussole', 4200, undefined, 'pickup');
    expect(d.held).toBe(true);
    d.tick(0.1);
    expect(d.showing).toBe('toast');
    expect(toast()).toBe('Eine Messing-Bussole');
    expect(d.dismissNotice()).toBe(true);
    expect(d.showing).toBe('skill');
    expect(d.held).toBe(false);
    expect(d.dismissNotice()).toBe(true);
  });

  it('shows the unseen Bussole after the jump when the curtain first clears', () => {
    const { d, toast } = rig();
    let curtain = true;
    d.extraHold = () => curtain;
    d.enqueueToast('Eine Messing-Bussole', 4200, undefined, 'pickup');
    d.tick(0);
    expect(toast()).toBeNull();
    d.retireShownPickup(); // era change before display
    d.tick(1);
    expect(toast()).toBeNull();
    curtain = false;
    d.tick(0);
    expect(toast()).toBe('Eine Messing-Bussole');
  });

  it('drops interrupted and queued notices and clue requests when replacing the game', () => {
    const { d, toast, hud, card } = rig();
    const opened: string[] = [];
    d.enqueueToast('First'); d.enqueueToast('Waiting'); d.tick(0);
    expect(toast()).toBe('First');
    // The notice on screen keeps the slot until its time is up (round-twelve retest F-A1).
    expect(d.claim('level')).toBe(false);
    hud.inAction = true;
    d.modal('clue:old', card(opened, 'Old clue'));
    d.clear(); hud.inAction = false; d.tick(5);
    expect(opened).toEqual([]);
    expect(toast()).toBeNull();
    expect(d.dismissNotice()).toBe(false);
    d.enqueueToast('Waiting'); d.tick(0);
    expect(toast()).toBe('Waiting');
  });

  it('deduplicates the active and waiting text, bounds the queue, and observes the gap', () => {
    const { d, toast } = rig();
    d.enqueueToast('First', 2000);
    d.tick(0);
    expect(toast()).toBe('First');
    expect(d.claim('travel:banner')).toBe(false);
    d.enqueueToast('First');
    d.enqueueToast('Old');
    for (let i = 1; i <= 6; i++) d.enqueueToast(`Queued ${i}`);
    d.enqueueToast('Queued 6');
    expect(d.dismissNotice()).toBe(true);
    expect(d.dismissNotice()).toBe(false);
    d.tick(CARD_GAP / 2);
    expect(toast()).toBeNull();
    for (let i = 1; i <= 6; i++) {
      d.tick(CARD_GAP);
      expect(toast()).toBe(`Queued ${i}`);
      d.dismissNotice();
    }
    d.tick(CARD_GAP);
    expect(toast()).toBeNull();
    expect(d.claim('reward')).toBe(true);
  });

  it('keeps held awards and evicts the oldest routine notice under queue pressure', () => {
    const { d, toast } = rig();
    d.dialogueOpen = () => true;
    d.enqueueToast('Neue Fähigkeit: Ausfall', 2600, undefined, 'award');
    d.enqueueToast('Ein Dukat', 2600, undefined, 'award');
    for (let i = 0; i <= 6; i++) d.enqueueToast(`Routine ${i}`);
    d.dialogueOpen = () => false;

    for (const expected of ['Neue Fähigkeit: Ausfall', 'Ein Dukat', 'Routine 3', 'Routine 4', 'Routine 5', 'Routine 6']) {
      d.tick(CARD_GAP);
      expect(toast()).toBe(expected);
      expect(d.dismissNotice()).toBe(true);
    }
    d.tick(CARD_GAP);
    expect(toast()).toBeNull();
  });

  it('keeps every award if the waiting queue consists entirely of awards', () => {
    const { d, toast } = rig();
    d.dialogueOpen = () => true;
    for (let i = 0; i < 7; i++) d.enqueueToast(`Award ${i}`, 2600, undefined, 'award');
    d.enqueueToast('Routine');
    d.dialogueOpen = () => false;

    for (let i = 0; i < 7; i++) {
      d.tick(CARD_GAP);
      expect(toast()).toBe(`Award ${i}`);
      expect(d.dismissNotice()).toBe(true);
    }
    d.tick(CARD_GAP);
    expect(toast()).toBeNull();
  });

  it('holds waiting toasts through fights and talk, and resumes the active one with its time left', () => {
    const { d, hud, card, top, toast } = rig();
    d.enqueueToast('Read this', 2000);
    hud.inAction = true;
    d.tick(4);
    expect(toast()).toBeNull();
    hud.inAction = false;
    d.hold('talk', true);
    d.tick(4);
    expect(toast()).toBeNull();
    d.hold('talk', false);
    d.tick(0);
    d.tick(0.75);
    expect(toast()).toBe('Read this');

    const open = card([], 'Map');
    open(); // a regular modal that does not own the card director's slot
    d.tick(10);
    expect(toast()).toBeNull();
    expect(d.dismissNotice()).toBe(false);
    top().close();
    d.modal('clue:a', card([], 'Clue'));
    expect(d.showing).toBe('clue:a');
    d.tick(10);
    expect(toast()).toBeNull();
    top().close();
    d.tick(1);
    expect(toast()).toBe('Read this');
    d.tick(0.25);
    expect(toast()).toBeNull();
    expect(d.showing).toBeNull();
  });

  it('lets a waiting skill unlock go ahead of room toasts when a long dialogue reaches its limit', () => {
    const { d, toast } = rig();
    d.soft('dialogue', true);
    d.enqueueToast('Durchfahrt zum Küchenhof', 2000);
    d.enqueueToast('Korridor', 2000);
    d.tick(0);
    expect(d.claim('skill')).toBe(false);
    expect(toast()).toBeNull();

    // Past the limit the cards still wait for the break after the line on screen (TASK-085).
    // The skills system asks for the slot on every update while its card waits.
    for (let t = 0; t < SOFT_MAX; t += 0.5) {
      expect(d.claim('skill')).toBe(false);
      d.tick(0.5);
    }
    expect(toast()).toBeNull();
    expect(d.claim('skill')).toBe(false);
    d.soft('dialogue', false);
    // The waiting card goes first: the toast does not come up only to be pushed out again (F-A1).
    d.tick(0);
    expect(toast()).toBeNull();
    expect(d.claim('skill')).toBe(true);
    expect(d.showing).toBe('skill');
    expect(toast()).toBeNull();
    expect(d.dismissNotice()).toBe(false);
    d.tick(6);
    expect(toast()).toBeNull();

    d.release('skill');
    d.tick(CARD_GAP / 2);
    expect(toast()).toBeNull();
    d.tick(CARD_GAP / 2);
    expect(toast()).toBe('Durchfahrt zum Küchenhof');
    // it never came up before the card, so it gets its whole reading time now
    d.tick(1.75);
    expect(toast()).toBe('Durchfahrt zum Küchenhof');
    d.tick(0.25);
    expect(toast()).toBeNull();
    d.tick(CARD_GAP);
    expect(toast()).toBe('Korridor');
  });
});

describe('toast vs the subtitle box (TASK-085)', () => {
  it('holds only on a short touch layout with a line in the box', () => {
    expect(subtitlesCoverToast(true, 375, 1)).toBe(true);
    expect(subtitlesCoverToast(true, 375, 0)).toBe(false);
    expect(subtitlesCoverToast(true, 820, 2)).toBe(false);
    expect(subtitlesCoverToast(false, 375, 2)).toBe(false);
  });

  it('a waiting toast waits for the caption, an up one steps aside with its clock stopped', () => {
    const { d, toast } = rig();
    let caption = true;
    d.toastHold = () => caption;
    d.enqueueToast('Laufschritt', 2000);
    d.tick(5);
    expect(toast()).toBeNull();
    expect(d.showing).toBeNull(); // the slot stays free for a level card meanwhile
    caption = false;
    d.tick(0);
    expect(toast()).toBe('Laufschritt');
    d.tick(1);
    caption = true;
    d.tick(10);
    expect(toast()).toBeNull();
    caption = false;
    d.tick(0.5);
    expect(toast()).toBe('Laufschritt');
    d.tick(0.6);
    expect(toast()).toBeNull();
  });

  it('keeps an interrupted toast hidden and the slot free until subtitles clear', () => {
    const { d, toast } = rig();
    let caption = false;
    d.toastHold = () => caption;
    d.enqueueToast('Laufschritt', 2000);
    d.tick(0);
    expect(toast()).toBe('Laufschritt');
    d.tick(0.5);
    // On screen the toast keeps the slot (F-A1); stepped aside for a caption it gives it to a card.
    expect(d.claim('level')).toBe(false);
    caption = true;
    d.tick(0);
    expect(toast()).toBeNull();
    expect(d.claim('level')).toBe(true);
    d.release('level');
    d.tick(5);
    expect(toast()).toBeNull();
    expect(d.showing).toBeNull();
    expect(d.dismissNotice()).toBe(false);
    caption = false;
    d.tick(5, true);
    expect(toast()).toBeNull();
    expect(d.showing).toBeNull();
    d.tick(5);
    expect(toast()).toBe('Laufschritt');
    d.tick(1.25);
    expect(toast()).toBe('Laufschritt');
    d.tick(0.25);
    expect(toast()).toBeNull();
  });
});

describe('CardDirector: what the hand-over waits on (round twenty, R20-3)', () => {
  it('is idle only with no card, notice or waiting priority card, and lets a skill card follow a lone ask', () => {
    const { d } = rig();
    expect(d.idle).toBe(true);
    // a skill card alone is not held back by a level card that never asked
    expect(d.claim('skill')).toBe(true);
    expect(d.idle).toBe(false);
    d.release('skill');
    d.tick(CARD_GAP);
    expect(d.idle).toBe(true);
    d.enqueueToast('Abgeschlossen: Die Führung');
    expect(d.idle).toBe(false);
  });
});

describe('CardDirector soft holds (playtest round 5)', () => {
  it('a line being spoken keeps slide-in cards back (with a short linger), but a page asked for still opens', async () => {
    const { SOFT_LINGER } = await import('../src/ui/cards');
    const { d, card, top } = rig();
    d.soft('dialogue', true);
    expect(d.claim('level')).toBe(false);
    expect(d.held).toBe(true);
    expect(d.holdReasons()).toContain('soft:dialogue');
    const log: string[] = [];
    d.modal('clue:a', card(log, 'a'));
    expect(log).toEqual(['a']);
    top().close();
    d.tick(CARD_GAP + 0.01);
    d.soft('dialogue', false);
    d.tick(SOFT_LINGER * 0.5);
    expect(d.claim('level')).toBe(false);
    d.tick(SOFT_LINGER);
    expect(d.held).toBe(false);
    expect(d.claim('level')).toBe(true);
    // a card on the slot stays whole while a pack comes out (round-twelve retest F-A1)
    d.soft('hunt', true);
    expect(d.held).toBe(false);
    expect(d.claim('level')).toBe(true);
  });

  it('a long spell of talk does not bury a waiting card (SOFT_MAX), which still waits for a break in the lines', () => {
    const { d } = rig();
    d.soft('dialogue', true);
    d.tick(0.1);
    expect(d.claim('level')).toBe(false);
    for (let t = 0; t < SOFT_MAX; t += 0.5) d.tick(0.5);
    // TASK-085: the line on screen is not covered, the card comes in the break after it
    expect(d.claim('level')).toBe(false);
    expect(d.held).toBe(true);
    d.soft('dialogue', false);
    d.tick(0.1);
    expect(d.claim('level')).toBe(true);
    expect(d.held).toBe(false);
    // once through, it stays up over the next line of the same spell (no flicker in and out)
    d.soft('dialogue', true);
    d.tick(0.5);
    expect(d.held).toBe(false);
    expect(d.claim('level')).toBe(true);
    // after a break in the talk, the next spell keeps the next card back again
    d.release('level');
    d.soft('dialogue', false);
    for (let t = 0; t < 2; t += 0.5) d.tick(0.5);
    d.soft('dialogue', true);
    d.tick(0.1);
    expect(d.held).toBe(true);
    expect(d.claim('level')).toBe(false);
  });

  it('a card already up stays whole when a line starts or the dialogue box opens (F-A1)', () => {
    const { d } = rig();
    let box = false;
    d.dialogueOpen = () => box;
    expect(d.claim('level')).toBe(true);
    d.soft('dialogue', true);
    box = true;
    d.tick(0.1);
    expect(d.held).toBe(false);
    for (let t = 0; t < SOFT_MAX + 4; t += 0.5) {
      d.tick(0.5);
      expect(d.held).toBe(false);
    }
    // a fight still puts it aside (its clock stops), and it comes back after
    const hud = (d as unknown as { hud: { inAction: boolean } }).hud;
    hud.inAction = true;
    expect(d.held).toBe(true);
    hud.inAction = false;
    expect(d.held).toBe(false);
  });

  it('past SOFT_MAX the next line taking the place of the one on screen lets a waiting card through', () => {
    const { d } = rig();
    const a = {}, b = {};
    d.soft('dialogue', true, a);
    d.tick(0.1);
    for (let t = 0; t < SOFT_MAX + 2; t += 0.5) {
      d.soft('dialogue', true, a);
      d.tick(0.5);
    }
    expect(d.claim('level')).toBe(false);
    d.soft('dialogue', true, b);
    d.tick(0.05);
    expect(d.claim('level')).toBe(true);
    expect(d.held).toBe(false);
    // before the limit a new line does not release anything
    d.clear();
    d.soft('dialogue', true, a);
    d.tick(1);
    d.soft('dialogue', true, b);
    d.tick(0.05);
    expect(d.held).toBe(true);
  });

  it('keeps cards and notices out of successive dialogue lines past the soft hold limit', () => {
    const { d, toast } = rig();
    let box = true;
    d.dialogueOpen = () => box;
    d.enqueueToast('Abgeschlossen: Die Führung');
    d.enqueueToast('Neue Fähigkeit: Ausfall');
    d.soft('dialogue', true, 'a');
    for (let t = 0; t < SOFT_MAX + 2; t += 0.5) d.tick(0.5);
    d.soft('dialogue', true, 'b');
    d.tick(0.05);
    expect(d.held).toBe(true);
    expect(d.pending).toBe(0);
    for (const token of ['skill', 'level', 'level']) expect(d.claim(token)).toBe(false);
    expect(toast()).toBeNull();
    box = false;
    d.soft('dialogue', false);
    // The level card asked a moment ago: it goes before the skill unlock (round twenty, R20-3).
    expect(d.claim('skill')).toBe(false);
    expect(d.claim('level')).toBe(true);
    d.tick(1);
    expect(toast()).toBeNull();
    d.release('level');
    // the skill system asks on every update while its card waits: it goes before the notices
    expect(d.claim('skill')).toBe(false);
    d.tick(CARD_GAP);
    expect(d.claim('skill')).toBe(true);
    expect(toast()).toBeNull();
    d.release('skill');
    d.tick(CARD_GAP);
    expect(toast()).toBe('Abgeschlossen: Die Führung');
    d.tick(3);
    d.tick(CARD_GAP);
    expect(toast()).toBe('Neue Fähigkeit: Ausfall');
  });

  it('yields at a story line boundary after 12 seconds of waiting and drains without a modal', () => {
    const { d, hud, toast } = rig();
    d.dialogueOpen = () => true;
    d.soft('dialogue', true, 'a');
    d.tick(20); // conversation time before any notice was waiting
    d.enqueueToast('Ein Dukat', 2600, undefined, 'award');
    d.soft('dialogue', true, 'b');
    d.tick(0.1);
    expect(toast()).toBeNull();

    for (let t = 0; t < 13; t++) {
      expect(d.claim('level')).toBe(false);
      d.tick(1);
    }
    expect(toast()).toBeNull(); // the line did not change yet

    hud.inAction = true;
    d.soft('dialogue', false, 'low-priority next line');
    d.tick(0.1);
    expect(toast()).toBeNull();
    expect(d.claim('level')).toBe(false);
    hud.inAction = false;
    expect(d.claim('level')).toBe(true);
    expect(d.pending).toBe(0);
    d.release('level');
    d.tick(CARD_GAP);
    expect(toast()).toBe('Ein Dukat');
    expect(d.dismissNotice()).toBe(true);
    d.tick(CARD_GAP);
    d.enqueueToast('Later');
    d.soft('dialogue', true, 'following line');
    d.tick(CARD_GAP);
    expect(toast()).toBeNull();
  });

  it('lets a waiting skill card share the dialogue box after a line turns past 12 seconds', () => {
    const { d } = rig();
    d.dialogueOpen = () => true;
    d.soft('dialogue', true, 'a');
    expect(d.claim('skill')).toBe(false);
    d.tick(0);
    d.tick(9);
    d.soft('dialogue', true, 'b');
    d.tick(0);
    expect(d.claim('skill')).toBe(false); // the old soft limit has passed
    d.tick(4);
    expect(d.claim('skill')).toBe(false); // the current line still has the screen
    d.soft('dialogue', true, 'c');
    d.tick(0);
    expect(d.claim('skill')).toBe(true);
    expect(d.showing).toBe('skill');
    expect(d.held).toBe(false);
  });

  it('a pack out (no line) still lets cards through after SOFT_MAX', () => {
    const { d } = rig();
    d.soft('hunt', true);
    d.tick(0.1);
    expect(d.claim('level')).toBe(false);
    for (let t = 0; t < SOFT_MAX; t += 0.5) d.tick(0.5);
    expect(d.claim('level')).toBe(true);
  });

  it.each(['level', 'skill'])('dismisses a %s card claimed with a touch callback only while it is visible', (token) => {
    const { d, hud } = rig();
    let dismissed = 0;
    expect(d.claim(token, () => dismissed++)).toBe(true);
    hud.inAction = true;
    expect(d.dismissNotice()).toBe(false);
    hud.inAction = false;
    expect(d.dismissNotice()).toBe(true);
    expect(dismissed).toBe(1);
    // without a dismiss (desktop) the tap / Escape falls through
    d.release(token);
    d.tick(CARD_GAP);
    expect(d.claim(token)).toBe(true);
    expect(d.dismissNotice()).toBe(false);
  });

  it.each(['level', 'skill'])('a %s card already up follows touch mode switching on and off', (token) => {
    const { d } = rig();
    let dismissed = 0;
    // a touch laptop: the card came up before the first touch turned the touch UI on
    expect(d.claim(token)).toBe(true);
    expect(d.dismissNotice()).toBe(false);
    expect(d.claim(token, () => dismissed++)).toBe(true);
    expect(d.dismissNotice()).toBe(true);
    expect(dismissed).toBe(1);
    // touch switched off again: Escape opens the pause menu instead
    expect(d.claim(token)).toBe(true);
    expect(d.dismissNotice()).toBe(false);
    expect(dismissed).toBe(1);
  });
});

describe('level card dismissal', () => {
  it('jumps the clock into the fade-out and never back', () => {
    const end = LevelCards.DURATION - LevelCards.FADE;
    expect(dismissedClock(0.2, LevelCards.DURATION)).toBe(end);
    expect(dismissedClock(end + 0.3, LevelCards.DURATION)).toBe(end + 0.3);
    // a card with a merged skill row runs longer; the fade still starts FADE before its end
    expect(dismissedClock(1, LevelCards.DURATION + 1.6)).toBeCloseTo(end + 1.6);
  });
});

it.each([false, true])('drops scoped notices on departure even if the card was visible (%s)', (visible) => {
  const { d, toast } = rig();
  let near = true;
  d.extraHold = () => !visible && near;
  d.enqueueToast('Am Brunnen nachsehen', 2500, undefined, 'routine', () => near);
  d.tick(0.1);
  expect(toast()).toBe(visible ? 'Am Brunnen nachsehen' : null);
  near = false;
  d.tick(0.1);
  near = true;
  d.extraHold = null;
  d.enqueueToast('Tagebuch aktualisiert', 2500, undefined, 'award');
  d.tick(CARD_GAP);
  expect(toast()).toBe('Tagebuch aktualisiert');
});

it.each([false, true])('keeps an award whose text matches a scoped notice (notice visible: %s)', (visible) => {
  const { d, toast } = rig();
  const text = 'Tagebuch aktualisiert';
  let near = true;
  d.extraHold = () => !visible && near;
  d.enqueueToast(text, 2500, undefined, 'routine', () => near);
  d.tick(0.1);
  const award = vi.fn(() => text);
  d.enqueueToast(text, 2500, award, 'award');
  near = false;
  d.tick(CARD_GAP);
  d.tick(CARD_GAP);
  expect(toast()).toBe(text);
  expect(award).toHaveBeenCalledOnce();
});
