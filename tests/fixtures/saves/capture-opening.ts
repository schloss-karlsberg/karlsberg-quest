import { writeFileSync } from 'node:fs';
import { PerspectiveCamera, Scene } from 'three';
import { expect, vi } from 'vitest';
import { loadBundledContent } from '../../../src/content/db';
import type { GameContext } from '../../../src/core/context';
import { ERA_INFO } from '../../../src/core/era';
import { EventBus } from '../../../src/core/events';
import { MemoryStorage, SAVE_KEY, SaveManager } from '../../../src/core/save';
import { createInitialState, GameStateStore } from '../../../src/core/state';
import story from '../../../src/systems/story';
import { Waymark } from '../../../src/ui/waymark';
import { t } from '../../../src/i18n';

const noop = () => {};

class Element {
  text = '';
  readonly classList = { add: noop, remove: noop, toggle: noop };
  readonly style = { setProperty: noop };
  readonly dataset = {};
  readonly content = { firstElementChild: this };
  readonly addEventListener = noop;
  readonly setAttribute = noop;
  readonly removeAttribute = noop;
  readonly append = noop;
  readonly appendChild = noop;
  readonly prepend = noop;
  readonly replaceChildren = noop;
  readonly remove = noop;
  querySelector(selector: string): Element | null {
    return selector === '.kqs-b-needle' ? this : null;
  }
}

/** Run the archived checkout’s story runtime through its first authored autosave. */
export async function captureOpening(output: string): Promise<void> {
  vi.stubGlobal('Node', Element);
  vi.stubGlobal('document', { createElement: () => new Element(), createTextNode: (text: string) => Object.assign(new Element(), { text }), querySelector: () => null,
    querySelectorAll: () => [], addEventListener: noop, removeEventListener: noop, body: new Element() });
  vi.stubGlobal('window', { innerWidth: 1280, innerHeight: 720, addEventListener: noop, removeEventListener: noop,
    setInterval: noop, setTimeout: noop, clearTimeout: noop, clearInterval: noop });
  vi.stubGlobal('requestAnimationFrame', noop);
  vi.stubGlobal('fetch', undefined);
  const events = new EventBus();
  const state = new GameStateStore(createInitialState());
  const storage = new MemoryStorage();
  const save = new SaveManager(state, storage, events, () => 0);
  const player = {
    position: { ...state.state.player },
    yaw: state.state.player.yaw,
    frozen: false,
    stance: 'stand',
    stats: { lanternLit: false, speed: 0 },
    teleport(x: number, z: number, yaw?: number) { Object.assign(this.position, { x, z }); if (yaw !== undefined) this.yaw = yaw; },
    writeState(pose: typeof state.mutable.player) { Object.assign(pose, this.position, { yaw: this.yaw }); },
  };
  const ctx = {
    events, state, save, player, t, scene: new Scene(), camera: new PerspectiveCamera(), params: new URLSearchParams('faststep&story&name=Mara'),
    era: { current: 'today', info: ERA_INFO.today },
    content: loadBundledContent(),
    audio: { ctx: null, bindVoiceEmitter: () => noop, createSource3D: () => null, bus: () => null, noise: () => null },
    assets: { licences: async () => null },
    data: { footprints: { buildings: [] } },
    world: { look: {}, applyLook: noop, heightAt: () => 0, water: {}, forest: { invalidate: noop, addClearing: noop }, nature: { props: { addClearing: noop } } },
    ui: {
      layer: () => new Element(),
      hud: { el: new Element(), questBannerDock: new Element(), questBannerVisible: noop, stack: noop, dock: noop, waymark: new Waymark(), acting: () => false,
        prompt: noop, show: noop, setEraLabel: noop, setMarker: noop, subtitle: noop, busy: noop },
      toast: noop,
      modals: { count: 0, closeAll: noop },
      cards: { soft: noop, hold: noop, modal: noop, claim: () => false, release: noop },
    },
    input: { releaseLock: noop, wasPressed: () => false, wasCancelled: () => false, isDown: () => false, bindings: {} },
    settings: { state: { reducedMotion: true } },
    pause: { paused: false, reasons: new Set() },
    loop: { manual: true, time: 0 },
    systems: { get: () => undefined },
  } as unknown as GameContext;
  await story.init(ctx);
  events.emit('game:start', { resumed: false });
  player.writeState(state.mutable.player);
  story.update(1 / 60);
  const bytes = storage.getItem(SAVE_KEY('auto'));
  expect(bytes).toBeTruthy();
  writeFileSync(output, bytes!);
  story.dispose();
  vi.unstubAllGlobals();
}
