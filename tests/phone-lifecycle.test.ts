import { expect, it, vi } from 'vitest';
import { FixedStepLoop } from '../src/core/loop';
import { bindPhoneVisibility } from '../src/ui/phoneLifecycle';

it('reads initial visibility and follows each tab change', () => {
  const page = Object.assign(new EventTarget(), { hidden: true });
  const visibility = vi.fn();
  bindPhoneVisibility(page, visibility);
  expect(visibility).toHaveBeenCalledExactlyOnceWith(true);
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
