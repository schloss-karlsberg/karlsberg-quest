import { afterEach, expect, it, vi } from 'vitest';
import { HuntOverlay } from '../src/systems/hunt/overlay';

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

function setupOverlay() {
  const write = vi.fn();
  const query = vi.fn();
  class FakeElement {
    readonly style = new Proxy<Record<string, string>>({}, {
      set(target, key: string, value: string) {
        write(key, value);
        target[key] = value;
        return true;
      },
    });
    readonly dataset = {};
    readonly classList = { remove() {} };
    readonly children: FakeElement[] = [];
    textContent = '';
    className = '';
    svg: FakeElement | null = null;

    constructor(readonly remove = () => {}) {}

    append(...children: FakeElement[]) { this.children.push(...children); }
    setAttribute() {}

    querySelector(selector: string) {
      query(selector);
      return selector === 'svg' ? this.svg : null;
    }

    insertAdjacentHTML(position: string, markup: string) {
      if (position === 'afterbegin' && markup.startsWith('<svg ')) {
        this.svg = new FakeElement(() => { this.svg = null; });
      }
    }
  }
  const viewport = { innerWidth: 800, innerHeight: 600 };
  vi.stubGlobal('window', viewport);
  const head = new FakeElement();
  const blockers: { selector?: string; checkVisibility: () => boolean; getBoundingClientRect: () => object }[] = [];
  const queryBlockers = (selectors: string) => blockers.filter((box) => !box.selector || selectors.split(', ').includes(box.selector));
  vi.stubGlobal('document', { head, querySelectorAll: queryBlockers, getElementById: () => null, createElement: () => new FakeElement() });
  const layer = new FakeElement();
  const overlay = new HuntOverlay(layer as unknown as HTMLElement, { caught: '', caughtSub: '' });
  const frame = { dt: 1 / 60, alert: 0, caught: -1, reducedMotion: true, showArrows: true };
  return { overlay, root: layer.children[0]!, frame, viewport, blockers, query, write, css: head.children[0]!.textContent };
}

it('keeps the chase warning neutral and outside the centre of the frame', () => {
  const { css } = setupOverlay();
  const vignette = css.match(/\.kq-hunt-vignette\s*\{([^}]+)\}/)?.[1];
  expect(vignette).toContain('rgba(0,0,0,0) 68%');
  expect(vignette).not.toMatch(/rgba\((?!0,0,0,)/);
});

it('keeps idle frames free of style writes and updates an inserted arrow on hide, resume and resize', () => {
  const { overlay, root, frame, viewport, query, write } = setupOverlay();
  overlay.frame(frame);
  write.mockClear();
  for (let i = 0; i < 60; i++) overlay.frame(frame);
  expect(write).not.toHaveBeenCalled();

  const arrow = root.children.find((el) => el.className === 'kq-hunt-arrow')!;
  expect(arrow.svg).toBeNull();
  overlay.arrow('sound', 'horn', 90, '', 1);
  const svg = arrow.svg;
  query.mockClear();
  overlay.frame(frame);
  expect(write).toHaveBeenCalledWith('left', '720.0px');
  expect(svg?.style.transform).toBe('rotate(90.0deg)');
  write.mockClear();
  overlay.frame(frame);
  expect(write).not.toHaveBeenCalled();
  frame.showArrows = false;
  overlay.frame(frame);
  expect(write).toHaveBeenCalledWith('opacity', '0.00');
  viewport.innerWidth = 1000;
  frame.showArrows = true;
  overlay.frame(frame);
  expect(write).toHaveBeenCalledWith('left', '900.0px');
  expect(write).toHaveBeenCalledWith('opacity', '1.00');
  expect(query).not.toHaveBeenCalled();

  frame.caught = 2;
  overlay.frame(frame);
  expect(write).toHaveBeenCalledWith('opacity', '1.000');
  frame.caught = -1;
  overlay.frame(frame);
  expect(write).toHaveBeenCalledWith('opacity', '0.000');
});

it('writes the reduced-motion vignette only when its displayed opacity changes', () => {
  const { overlay, root, frame, write } = setupOverlay();
  const vignette = root.children.find((el) => el.className === 'kq-hunt-vignette')!;
  frame.alert = 0.9996;
  overlay.frame(frame);
  expect(vignette.style.opacity).toBe('0.750');
  write.mockClear();

  overlay.beat();
  for (let i = 0; i < 180; i++) {
    frame.alert += (1 - frame.alert) * frame.dt * 4;
    overlay.frame(frame);
  }
  expect(write).not.toHaveBeenCalled();
  expect(vignette.style.opacity).toBe('0.750');

  frame.alert = 0.9994;
  overlay.frame(frame);
  expect(vignette.style.opacity).toBe('0.749');
  expect(write.mock.calls).toEqual([['opacity', '0.749']]);
});

it('caches compact blocker bounds and keeps a sound visible when every slot is obstructed', () => {
  const { overlay, root, frame, viewport, blockers } = setupOverlay();
  Object.assign(viewport, { innerWidth: 640, innerHeight: 360 });
  let visible = true;
  const full = vi.fn(() => ({ left: 0, right: viewport.innerWidth, top: 0, bottom: viewport.innerHeight }));
  blockers.push({ checkVisibility: () => visible, getBoundingClientRect: full });
  let now = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const draw = () => { overlay.frame({ ...frame, dt: 0 }); now += 1000 / 60; };
  const arrow = root.children.find((el) => el.className === 'kq-hunt-arrow')!;
  overlay.arrow('sound', 'horn', 90, 'Horn', 4);
  draw();
  expect(arrow.style.opacity).toBe('1.00');
  for (let i = 0; i < 60; i++) draw();
  expect(full).toHaveBeenCalledTimes(1);
  visible = false;
  for (let i = 0; i < 20; i++) draw();
  expect(arrow.style.left).toBe('576.0px');
  visible = true;
  for (let i = 0; i < 20; i++) draw();
  expect(full).toHaveBeenCalledTimes(2);
  viewport.innerWidth = 680;
  draw();
  expect(full).toHaveBeenCalledTimes(3);
  expect(arrow.style.opacity).toBe('1.00');
});

it('uses a free spot on the other edge when the preferred side is full', () => {
  const { overlay, root, frame, viewport, blockers } = setupOverlay();
  Object.assign(viewport, { innerWidth: 640, innerHeight: 360 });
  blockers.push({
    checkVisibility: () => true,
    getBoundingClientRect: () => ({ left: 320, right: 640, top: 0, bottom: 360 }),
  });
  const arrow = root.children.find((el) => el.className === 'kq-hunt-arrow')!;
  overlay.arrow('sound', 'horn', 90, 'Horn', 4);
  overlay.frame(frame);
  expect(Number.parseFloat(arrow.style.left ?? '')).toBeLessThan(320);
  expect(arrow.svg?.style.transform).toBe('rotate(90.0deg)');
});

it('reserves the bounding box of the rotated cue beside a short-screen radio card', () => {
  const { overlay, root, frame, viewport, blockers } = setupOverlay();
  Object.assign(viewport, { innerWidth: 640, innerHeight: 360 });
  const radio = { left: 215, right: 537, top: 198, bottom: 278 };
  blockers.push({ checkVisibility: () => true, getBoundingClientRect: () => radio });
  const arrow = root.children.find((el) => el.className === 'kq-hunt-arrow')!;
  overlay.arrow('sound', 'hound', 135, 'Hund', 4);
  overlay.frame(frame);
  const x = Number.parseFloat(arrow.style.left ?? '');
  const y = Number.parseFloat(arrow.style.top ?? '');
  const radius = 22 * Math.SQRT2; // The rotated 44 px square SVG includes its transparent corners.
  expect(x - radius >= radio.right || x + radius <= radio.left || y - radius >= radio.bottom || y + radius <= radio.top).toBe(true);
});

it('lets the controls and reading bands keep their space when a short touch screen has no cue slot', () => {
  const { overlay, root, frame, viewport, blockers } = setupOverlay();
  Object.assign(viewport, { innerWidth: 568, innerHeight: 320 });
  Object.assign(document, { documentElement: { hasAttribute: (name: string) => name === 'data-kq-touch' } });
  let crowded = true;
  blockers.push({
    checkVisibility: () => crowded,
    getBoundingClientRect: () => ({ left: 0, right: 568, top: 0, bottom: 320 }),
  });
  const now = vi.spyOn(performance, 'now').mockReturnValue(0);
  const arrow = root.children.find((el) => el.className === 'kq-hunt-arrow')!;
  overlay.arrow('sound', 'hound', 90, 'Hund', 4);
  overlay.frame(frame);
  expect(arrow.style.opacity).toBe('0.00');
  expect(arrow.style.visibility).toBe('hidden');
  crowded = false;
  now.mockReturnValue(251);
  overlay.frame(frame);
  expect(arrow.style.opacity).toBe('1.00');
  expect(arrow.style.visibility).toBe('');
});

it('reserves the reading lane on the first frame of a caption fade', () => {
  const { overlay, root, frame, viewport, blockers } = setupOverlay();
  Object.assign(viewport, { innerWidth: 640, innerHeight: 360 });
  blockers.push({
    checkVisibility: (options?: CheckVisibilityOptions) => !options?.opacityProperty,
    getBoundingClientRect: () => ({ left: 320, right: 640, top: 0, bottom: 360 }),
  });
  const arrow = root.children.find((el) => el.className === 'kq-hunt-arrow')!;
  overlay.arrow('sound', 'hound', 90, 'Hund', 4);
  overlay.frame(frame);
  expect(Number.parseFloat(arrow.style.left ?? '')).toBeLessThan(320);
});

it('keeps the horn label clear of vitals that extend past their dock', () => {
  const { overlay, root, frame, viewport, blockers } = setupOverlay();
  Object.assign(viewport, { innerWidth: 640, innerHeight: 360 });
  const bannlicht = { left: 18, right: 215.1, top: 160.7, bottom: 185.7 };
  blockers.push({
    selector: '.kq-dock-vitals > *',
    checkVisibility: () => true,
    getBoundingClientRect: () => bannlicht,
  });
  const arrow = root.children.find((el) => el.className === 'kq-hunt-arrow')!;
  overlay.arrow('sound', 'horn', -80, 'Horn', 4);
  overlay.frame(frame);
  const x = Number.parseFloat(arrow.style.left ?? '');
  const y = Number.parseFloat(arrow.style.top ?? '');
  expect(x - 32 >= bannlicht.right || x + 32 <= bannlicht.left || y + 48 <= bannlicht.top || y - 34 >= bannlicht.bottom).toBe(true);
});
