import { afterEach, expect, it, vi } from 'vitest';
import { BossBand } from '../src/ui/bossBand';

afterEach(() => {
  vi.unstubAllGlobals();
});

type Box = { left: number; top: number; right: number; bottom: number };
const rect = (b: Box) => ({ ...b, width: b.right - b.left, height: b.bottom - b.top }) as DOMRect;

interface El {
  hidden: boolean;
  children: El[];
  box: Box;
  classList: { contains(name: string): boolean };
  getBoundingClientRect(): DOMRect;
}

function el(box: Box, classes: string[] = []): El {
  return {
    hidden: false,
    children: [],
    box,
    classList: { contains: (name: string) => classes.includes(name) },
    getBoundingClientRect() { return rect(this.box); },
  };
}

function setup(opts: { touch?: boolean; phone?: boolean; boss?: boolean } = {}) {
  const { touch = true, phone = true, boss = true } = opts;
  const vars = new Map<string, string>();
  const attrs = new Set<string>(touch ? ['data-kq-touch'] : []);
  vi.stubGlobal('document', {
    documentElement: {
      style: { setProperty: (k: string, v: string) => vars.set(k, v), removeProperty: (k: string) => vars.delete(k) },
      hasAttribute: (name: string) => attrs.has(name),
      toggleAttribute: (name: string, on: boolean) => (on ? attrs.add(name) : attrs.delete(name)),
    },
  });
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: phone && query.includes('max-height: 500px') }));
  // 640×360: the pill under the band, 4 px kept above it
  const pill = el({ left: 275, top: 218, right: 431, bottom: 265 });
  const bar = el({ left: 233, top: 85, right: 423, bottom: 144 });
  const root = {
    querySelector: (selector: string) => selector.includes('touch-interact') ? pill : selector.includes('kqc-boss') && boss ? bar : null,
  } as unknown as ParentNode;
  const notice = el({ left: 233, top: 153, right: 424, bottom: 196 });
  notice.hidden = true;
  const tell = el({ left: 233, top: 153, right: 424, bottom: 153 });
  const band = new BossBand(notice as unknown as HTMLElement, () => root);
  band.watch(tell as unknown as HTMLElement);
  return { band, vars, attrs, notice, tell, pill };
}

it('publishes the caption edge only while a caption is up, so a refusal moves under it (round thirteen)', () => {
  const { band, vars, tell, attrs } = setup();
  expect(vars.has('--kq-tell-bottom')).toBe(false);
  tell.box.bottom = 195;
  tell.children.push(el({ left: 233, top: 153, right: 424, bottom: 195 }));
  band.fit();
  expect(vars.get('--kq-tell-bottom')).toBe('195px');
  expect(attrs.has('data-kq-band-full')).toBe(false);
  // a caption fading out no longer holds the slot
  tell.children[0] = el({ left: 233, top: 153, right: 424, bottom: 195 }, ['gone']);
  band.fit();
  expect(vars.has('--kq-tell-bottom')).toBe(false);
});

it('steps the Aktion pill back while a pinned lesson of three or more lines reaches it', () => {
  const { band, attrs, tell } = setup();
  // two telegraph lines end 23 px above the pill: it stays
  tell.children.push(el({ left: 233, top: 153, right: 424, bottom: 195 }));
  band.fit();
  expect(attrs.has('data-kq-band-full')).toBe(false);
  // a five-line lesson runs past the pill's top
  tell.children.push(el({ left: 233, top: 153, right: 424, bottom: 272 }, ['pin']));
  band.fit();
  expect(attrs.has('data-kq-band-full')).toBe(true);
  tell.children.length = 0;
  band.fit();
  expect(attrs.has('data-kq-band-full')).toBe(false);
});

it('counts a refusal stacked under a caption, and only in the phone band', () => {
  const { band, attrs, notice } = setup();
  notice.hidden = false;
  notice.box = { left: 233, top: 202, right: 424, bottom: 245 };
  band.fit();
  expect(attrs.has('data-kq-band-full')).toBe(true);
  for (const opts of [{ phone: false }, { touch: false }, { boss: false }]) {
    const other = setup(opts);
    other.notice.hidden = false;
    other.notice.box = { left: 233, top: 202, right: 424, bottom: 245 };
    other.band.fit();
    expect(other.attrs.has('data-kq-band-full'), JSON.stringify(opts)).toBe(false);
  }
});
