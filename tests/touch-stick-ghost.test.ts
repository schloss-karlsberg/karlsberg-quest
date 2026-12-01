import { afterEach, expect, it, vi } from 'vitest';
import { MemoryStorage, SettingsStore } from '../src/core/save';
import { TouchControls, type TouchDeps } from '../src/ui/touch';
import { playerFixture } from './player-fixture';

// Renderless elements that remember their test id and classes, so the stick hint can be read.
const made = vi.hoisted(() => new Map<string, { classes: Set<string> }>());
vi.mock('../src/ui/dom', () => {
  class Element extends EventTarget {
    classes = new Set<string>();
    classList = {
      add: (c: string) => this.classes.add(c),
      remove: (c: string) => this.classes.delete(c),
      toggle: (c: string, on?: boolean) => ((on ?? !this.classes.has(c)) ? this.classes.add(c) : this.classes.delete(c)),
      contains: (c: string) => this.classes.has(c),
    };
    style = {};
    append() {}
    replaceChildren() {}
    querySelector() { return null; }
    querySelectorAll() { return []; }
    setAttribute() {}
    setPointerCapture() {}
  }
  const h = (tag: string, attrs?: Record<string, unknown>) => {
    const el = new Element();
    for (const c of tag.split('.').slice(1)) el.classes.add(c);
    const id = attrs && !Array.isArray(attrs) && typeof attrs === 'object' ? attrs['data-testid'] : undefined;
    if (typeof id === 'string') made.set(id, el);
    return el;
  };
  return { h, svg: () => new Element() };
});

afterEach(() => vi.unstubAllGlobals());

it('shows where the stick is until it first moves the player (round thirteen R13-4)', () => {
  const fixture = playerFixture();
  Object.assign(fixture.win, { innerWidth: 1000, innerHeight: 600 });
  Object.assign(fixture.doc, { documentElement: { toggleAttribute: vi.fn() } });
  vi.stubGlobal('MutationObserver', class { observe() {} });
  const settings = new SettingsStore(new MemoryStorage());
  settings.update((s) => { s.touchControls = 'on'; });
  const touch = new TouchControls({
    input: fixture.input, settings,
    hud: { setTouchIcons: vi.fn() } as unknown as TouchDeps['hud'],
    events: fixture.events,
    root: { append() {}, querySelector: () => null } as unknown as HTMLElement,
    openPause: vi.fn(), dismissNoticeAt: vi.fn(), canFly: () => false, flying: () => false, measuring: () => false,
  });
  touch.setPlaying(true);
  const pointer = (type: string, pointerId: number, clientX: number, clientY: number) =>
    touch.el.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { pointerType: 'touch', pointerId, clientX, clientY }));
  const ghost = made.get('touch-stick-ghost')!;
  expect(ghost).toBeTruthy();
  expect(ghost.classes.has('kq-hidden')).toBe(false);
  // a look swipe on the right does not count
  pointer('pointerdown', 1, 800, 300);
  pointer('pointermove', 1, 760, 300);
  pointer('pointerup', 1, 760, 300);
  expect(ghost.classes.has('kq-hidden')).toBe(false);
  // a touch in the stick's half without a drag does not count either
  pointer('pointerdown', 2, 200, 400);
  pointer('pointerup', 2, 200, 400);
  expect(ghost.classes.has('kq-hidden')).toBe(false);
  // the first walk with the stick retires it
  pointer('pointerdown', 3, 200, 400);
  pointer('pointermove', 3, 200, 340);
  expect(fixture.input.isDown('forward')).toBe(true);
  expect(ghost.classes.has('kq-hidden')).toBe(true);
});
