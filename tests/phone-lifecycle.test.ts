import { expect, it, vi } from 'vitest';
import { FixedStepLoop } from '../src/core/loop';
import { bindPhoneLifecycle } from '../src/ui/phoneLifecycle';

it('reads initial visibility and leaves hidden and graphics interruptions independent', () => {
  const page = Object.assign(new EventTarget(), { hidden: true });
  const canvas = new EventTarget();
  const visibility = vi.fn();
  const contextLost = vi.fn();
  bindPhoneLifecycle(page, canvas, { visibility, contextLost });
  expect(visibility).toHaveBeenCalledExactlyOnceWith(true);

  const lost = new Event('webglcontextlost', { cancelable: true });
  expect(canvas.dispatchEvent(lost)).toBe(false);
  expect(contextLost).toHaveBeenLastCalledWith(true);
  canvas.dispatchEvent(new Event('webglcontextrestored'));
  expect(contextLost).toHaveBeenLastCalledWith(false);
  expect(visibility).toHaveBeenCalledTimes(1);

  page.hidden = false;
  page.dispatchEvent(new Event('visibilitychange'));
  expect(visibility).toHaveBeenLastCalledWith(false);
});

it('drops the interrupted time before repainting and resuming the fixed steps', () => {
  const render = vi.fn();
  const loop = new FixedStepLoop({ update: vi.fn(), render });
  loop.frame(1);
  loop.paused = true;
  loop.frame(1.005);
  const before = loop.tick;
  loop.paused = false;
  loop.resetFrameClock();
  loop.frame(300);
  expect(loop.tick).toBe(before + 1);
  expect(render).toHaveBeenLastCalledWith(loop.dt, 0, 'full');
});
