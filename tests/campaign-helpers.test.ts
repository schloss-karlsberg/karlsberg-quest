import type { Page } from '@playwright/test';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('node:fs', async (importOriginal) => ({
  ...await importOriginal<typeof import('node:fs')>(),
  mkdirSync: () => { throw new Error('checkout is read-only'); },
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('imports the chapter helper in a read-only checkout', async () => {
  await expect(import('../e2e/helpers/k3')).resolves.toHaveProperty('playK3', expect.any(Function));
});

it('leaves the K3 station with a skill card still visible when chapter shots are disabled', async () => {
  const { playK3 } = await import('../e2e/helpers/k3');
  vi.stubEnv('K3_FROM', undefined);
  const reachedEhrenhof = new Error('reached the next station');
  const step = vi.fn();
  const card = vi.fn(() => ({ id: 'baumeister' }));
  vi.stubGlobal('window', {
    k3h: { settle: vi.fn() },
    kq: {
      ctx: { params: new URLSearchParams('manual&faststep'), events: { onAny() {} } },
      combat: { god() {} },
      story: { state: () => ({ chapter: 'k3', beat: 'k3_0' }) },
      state: () => ({ inventory: { clues: ['clue.k3.marlene'] } }),
      quests: { state: () => ({ quests: { 'q.k3.nachmittag': { state: 'active' } } }) },
      skills: { card },
      step,
      teleport: () => { throw reachedEhrenhof; },
    },
  });
  const page = {
    evaluate: async (fn: (arg?: unknown) => unknown, arg?: unknown) => fn(arg),
    waitForFunction: vi.fn(async (fn: () => unknown) => fn()),
    screenshot: vi.fn(),
  };

  // Stop at the first gameplay action after the shot, before simulating the rest of the chapter.
  await expect(playK3(page as unknown as Page, { shots: false })).rejects.toBe(reachedEhrenhof);
  expect(page.waitForFunction).not.toHaveBeenCalled();
  expect(page.screenshot).not.toHaveBeenCalled();
  expect(card).not.toHaveBeenCalled();
  expect(step).not.toHaveBeenCalled();
});

it('steps the finale until the actual fade and stops advancing once it is recorded', async () => {
  const { waitForFinaleFade } = await import('../e2e/helpers/k4');
  const log = [['hunt:finale', { outcome: 'calmed' }]];
  let ticks = 0;
  const step = vi.fn((count: number) => {
    ticks += count;
    if (ticks >= 240) log.push(['hunt:finale', { outcome: 'faded' }]);
  });
  vi.stubGlobal('window', { k4Events: log, kq: { step } });
  const page = { evaluate: async (fn: (arg: number) => unknown, arg: number) => fn(arg) } as unknown as Page;

  expect(await waitForFinaleFade(page)).toBe(true);
  expect(step.mock.calls).toEqual([[120], [120]]);
  expect(await waitForFinaleFade(page)).toBe(true);
  expect(step).toHaveBeenCalledTimes(2);
});

it('bounds the game time spent waiting for a missing finale fade', async () => {
  const { waitForFinaleFade } = await import('../e2e/helpers/k4');
  const step = vi.fn<(ticks: number) => void>();
  vi.stubGlobal('window', { k4Events: [['hunt:finale', { outcome: 'gathered' }]], kq: { step } });
  const page = { evaluate: async (fn: (arg: number) => unknown, arg: number) => fn(arg) } as unknown as Page;

  expect(await waitForFinaleFade(page)).toBe(false);
  expect(step.mock.calls.flat().reduce((sum, ticks) => sum + ticks, 0)).toBe(24 * 60);
});

it('combines dialogue readiness and fixed steps without advancing past the wanted line or idle', async () => {
  const { untilLine, drainLines } = await import('../e2e/helpers/k4');
  let ticks = 0;
  const step = vi.fn((n: number) => { ticks += n; });
  const story = { state: () => ({ dialogue: ticks === 30 ? { id: 'target' } : null,
    pendingLines: ticks < 150 ? 1 : 0, scheduled: ticks < 150 ? 1 : 0 }) };
  vi.stubGlobal('window', { kq: { step, story } });
  const page = { evaluate: async (fn: (arg?: unknown) => unknown, arg?: unknown) => fn(arg) } as unknown as Page;

  expect(await untilLine(page, 'target', 3)).toBe(true);
  expect(step.mock.calls).toEqual([[30]]);
  await drainLines(page, 4);
  expect(step.mock.calls).toEqual([[30], [120]]);
});
