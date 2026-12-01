import { describe, expect, it, vi } from 'vitest';
import { FixedStepLoop } from '../src/core/loop';
import { ActionNotices } from '../src/ui/actionNotices';
import { CARD_GAP, CardDirector, SOFT_LINGER } from '../src/ui/cards';
import { presentUi, tickUiGameTime } from '../src/ui/gameClock';

vi.mock('../src/ui/dom', async (original) => ({
  ...await original<typeof import('../src/ui/dom')>(),
  h: () => ({ hidden: true, textContent: '' }),
}));

/**
 * The boot wiring in miniature: the fixed update ticks the shared UI clocks after the systems, a
 * rendered frame only re-checks while paused. `kq.step(n)` (n updates, one frame) must age the card
 * slot by n ticks, and frames drawn on request must age nothing (the „Stufe IX stays forever“ and
 * „soft:hunt“ holds of the CI flakes, which advanced one frame per `kq.step` call).
 */
function rig() {
  const calm = { dt: 0 };
  const hud = { inAction: false, showToast: vi.fn(), holdToast: vi.fn(), closeToast: vi.fn(), tickCalm: (dt: number) => (calm.dt += dt) };
  const cards = new CardDirector(hud, { count: 0 });
  const actionNotices = new ActionNotices(() => false, () => false);
  const ui = { hud, cards, actionNotices };
  let paused = false;
  const loop = new FixedStepLoop({
    update: (dt) => tickUiGameTime(ui, dt, paused),
    render: () => presentUi(ui),
  }, 60, () => 0, () => {});
  return { cards, calm, loop, hud, setPaused: (p: boolean) => (paused = p) };
}

describe('shared UI clocks on game time', () => {
  it('one kq.step(n) ages the soft hold and the card gap by n ticks', () => {
    const { cards, loop } = rig();
    cards.soft('hunt', true);
    cards.soft('hunt', false);
    expect(cards.holdReasons()).toEqual(['soft:hunt']);
    loop.step(Math.ceil(SOFT_LINGER * 60) + 1, 'prepare');
    expect(cards.holdReasons()).toEqual([]);

    expect(cards.claim('reward')).toBe(true);
    cards.release('reward');
    expect(cards.claim('level')).toBe(false);
    loop.step(Math.ceil(CARD_GAP * 60) + 1, 'prepare');
    expect(cards.claim('level')).toBe(true);
  });

  it('frames drawn on request age nothing; the HUD calm counts updates only', () => {
    const { cards, calm, loop } = rig();
    cards.soft('hunt', true);
    cards.soft('hunt', false);
    for (let i = 0; i < 500; i++) loop.renderOnce(0.25);
    for (let i = 0; i < 500; i++) loop.prepareOnce(0.25);
    expect(cards.holdReasons()).toEqual(['soft:hunt']);
    expect(calm.dt).toBe(0);
    loop.step(120, 'prepare');
    expect(calm.dt).toBeCloseTo(2, 6);
    expect(cards.holdReasons()).toEqual([]);
  });

  it('shows the next toast after the same game-time gap following a long Pause', () => {
    const { cards, hud, loop, setPaused } = rig();
    cards.enqueueToast('Karte ergänzt', 500);
    cards.enqueueToast('Wegstein gefunden', 500);
    loop.step(32, 'prepare');
    expect(hud.showToast.mock.calls).toEqual([['Karte ergänzt']]);
    expect(hud.closeToast).toHaveBeenCalledOnce();

    setPaused(true);
    loop.step(10 * 60 * 60, 'prepare');
    expect(hud.showToast).toHaveBeenCalledOnce();

    setPaused(false);
    loop.step(Math.ceil(CARD_GAP * 60) + 1, 'prepare');
    expect(hud.showToast.mock.calls).toEqual([['Karte ergänzt'], ['Wegstein gefunden']]);
    expect(hud.closeToast).toHaveBeenCalledOnce();
    loop.step(31, 'prepare');
    expect(hud.closeToast).toHaveBeenCalledTimes(2);
  });

  it('a paused game moves no UI clock, even when steps run (manual stepping behind a menu)', () => {
    const { cards, calm, loop, setPaused } = rig();
    cards.soft('hunt', true);
    cards.soft('hunt', false);
    setPaused(true);
    loop.step(600, 'prepare');
    for (let i = 0; i < 100; i++) loop.renderOnce(0.25);
    expect(cards.holdReasons()).toEqual(['soft:hunt']);
    expect(calm.dt).toBe(0);
    setPaused(false);
    loop.step(Math.ceil(SOFT_LINGER * 60) + 1, 'prepare');
    expect(cards.holdReasons()).toEqual([]);
  });
});

describe('rendered frames only follow the screen', () => {
  it('a toast steps aside for a page and back on frames alone, without aging', () => {
    const open: { closed: boolean }[] = [];
    const held: boolean[] = [];
    const hud = { inAction: false, showToast: vi.fn(), holdToast: (h: boolean) => held.push(h), closeToast: vi.fn(), tickCalm: () => {} };
    const cards = new CardDirector(hud, { get count() { return open.filter((m) => !m.closed).length; } });
    const ui = { hud, cards, actionNotices: new ActionNotices(() => false, () => false) };
    const loop = new FixedStepLoop({ update: (dt) => tickUiGameTime(ui, dt, false), render: () => presentUi(ui) }, 60, () => 0, () => {});
    cards.enqueueToast('Karte ergänzt', 500);
    loop.renderOnce();
    expect(hud.showToast).not.toHaveBeenCalled(); // a frame brings nothing new up
    loop.step(1, 'prepare');
    expect(hud.showToast).toHaveBeenCalledWith('Karte ergänzt');
    const page = { closed: false };
    open.push(page);
    loop.renderOnce();
    expect(held.at(-1)).toBe(true);
    page.closed = true;
    for (let i = 0; i < 100; i++) loop.renderOnce(0.25);
    expect(held.at(-1)).toBe(false);
    expect(hud.closeToast).not.toHaveBeenCalled(); // 25 s of frames aged nothing
    loop.step(31, 'prepare');
    expect(hud.closeToast).toHaveBeenCalled();
  });
});

describe('a paused screen between two pages', () => {
  it('opens the next waiting page on a frame while paused (pause menu, manual stepping stopped)', () => {
    const open: { closed: boolean }[] = [];
    const modals = { get count() { return open.filter((m) => !m.closed).length; } };
    const cards = new CardDirector({ inAction: false, showToast: vi.fn(), holdToast: vi.fn(), closeToast: vi.fn() }, modals, () => null);
    const page = () => {
      const m = { closed: false, el: null as unknown as HTMLElement, setBody() {}, close() { m.closed = true; } };
      open.push(m);
      return m;
    };
    cards.modal('clue:a', page, () => true);
    cards.modal('clue:b', page, () => true);
    cards.tick(1 / 60);
    expect(modals.count).toBe(1);
    open[0]!.closed = true;
    cards.present(false);
    expect(modals.count).toBe(0); // in play a frame opens nothing
    cards.present(true);
    expect(modals.count).toBe(1);
  });
});

describe('a card never swallows the E press at a prompted objective', () => {
  /**
   * CI flake (chapter 2, „Fetzen“ at the Parkzaun, campaign run 46501237918): a field-book page
   * waiting behind the era shift opened on a frame drawn for the teleport, before the clue had
   * published its prompt; the E at „Wollfetzen untersuchen“ then landed on the page. Pages now open
   * only in the fixed update, after the systems: a page that waits for a free screen sees this
   * step's prompt and stays queued, and the press reaches the prompt that asked for it.
   */
  it('a waiting page stays queued under the prompt it would cover; E examines', () => {
    const open: { closed: boolean }[] = [];
    const modals = { get count() { return open.filter((m) => !m.closed).length; } };
    let prompt: string | null = null;
    const cards = new CardDirector({ inAction: false, showToast: vi.fn(), holdToast: vi.fn(), closeToast: vi.fn() }, modals, () => prompt);
    const ui = { hud: { tickCalm: () => {} }, cards, actionNotices: new ActionNotices(() => false, () => false) };
    // frames drawn on request between the steps (teleport, screenshots) open nothing
    const player = { at: 'anchor' };
    let pressed = false;
    let found = false;
    // the clue system: its prompt and its E, read in the fixed update like src/systems/chronik
    const clue = () => {
      const available = player.at === 'fence' && modals.count === 0;
      prompt = available ? 'chronik' : null;
      if (available && pressed) found = true;
      pressed = false;
    };
    const loop = new FixedStepLoop({
      update: (dt) => {
        clue();
        tickUiGameTime(ui, dt, false);
      },
      render: () => presentUi(ui),
    }, 60, () => 0, () => {});
    cards.hold('shift', true);
    cards.modal('clue:clue.k2.marlene', () => {
      const m = { closed: false, el: null as unknown as HTMLElement, setBody() {}, close() { m.closed = true; } };
      open.push(m);
      return m;
    }, () => true);
    loop.step(4);
    cards.hold('shift', false);
    player.at = 'fence'; // kq.teleport: a frame on request, no fixed update yet
    loop.renderOnce();
    loop.step(16);
    expect(modals.count).toBe(0);
    expect(cards.pending).toBe(1);
    pressed = true;
    loop.step(2);
    expect(found).toBe(true);
    // walking on, the prompt goes and the page comes
    player.at = 'allee';
    loop.step(Math.ceil(CARD_GAP * 60) + 2);
    expect(modals.count).toBe(1);
  });
});
