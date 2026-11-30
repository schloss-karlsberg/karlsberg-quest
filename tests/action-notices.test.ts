import { afterEach, expect, it, vi } from 'vitest';
import { ActionNotices } from '../src/ui/actionNotices';
import { explorationSession } from './exploration-fixture';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('answers an action during the title and preserves the whole reading time of a queued award', () => {
  explorationSession();
  let title = false;
  let covered = false;
  const notices = new ActionNotices(() => covered, () => title);
  // The title may be created after the inventory grant in the same update.
  notices.award('Wegvorrat', 4200);
  title = true;
  notices.tick(10, false);
  expect(notices.el.hidden).toBe(true);
  notices.feedback('Die Meute ist zu nah.', 2200);
  expect(notices.el.hidden).toBe(false);
  expect(notices.el.textContent).toBe('Die Meute ist zu nah.');
  notices.tick(1.2, false);
  notices.feedback('Die Meute ist zu nah.', 2200);
  notices.tick(1.1, false);
  expect(notices.el.hidden).toBe(true);

  title = false;
  notices.tick(0.1, false);
  expect(notices.el.textContent).toBe('Wegvorrat');
  notices.tick(3, false);
  covered = true;
  notices.tick(10, false);
  expect(notices.el.hidden).toBe(true);
  covered = false;
  notices.tick(0.1, false);
  expect(notices.el.textContent).toBe('Wegvorrat');
  notices.tick(1, false);
  expect(notices.el.hidden).toBe(false);
  notices.tick(0.3, false);
  expect(notices.el.hidden).toBe(true);
});
