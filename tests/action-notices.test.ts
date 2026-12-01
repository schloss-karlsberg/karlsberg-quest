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

it('shows an award whole and once: a caption that comes up meanwhile does not cut it (F-A2)', () => {
  explorationSession();
  let caption = true;
  const notices = new ActionNotices(() => false, () => caption);
  notices.award('Wegvorrat eingepackt (+2 Kräuterbalsam).', 4200);
  // it waits while a telegraph caption holds the band
  notices.tick(1 / 60, false);
  expect(notices.el.hidden).toBe(true);
  expect(notices.awardPending).toBe(true);
  caption = false;
  const seen: boolean[] = [];
  for (let t = 0; t < 6; t += 0.1) {
    // captions come and go every second or so; once up the award stays up
    caption = Math.floor(t) % 2 === 1;
    notices.tick(0.1, false);
    seen.push(!notices.el.hidden);
  }
  const shown = seen.filter(Boolean).length;
  expect(shown).toBeGreaterThanOrEqual(41);
  expect(shown).toBeLessThanOrEqual(43);
  // one stretch, never in pieces
  expect(seen.join('').replace(/(true)+/g, 'T').replace(/(false)+/g, 'F')).toBe('TF');
  expect(notices.awardPending).toBe(false);
});

it('lets a response wait while a combat caption has the phone slot, then shows it whole', () => {
  explorationSession();
  let caption = true;
  const notices = new ActionNotices(() => false, () => caption, () => caption);
  notices.feedback('Hier ist kein Ankerpunkt. Geh zur Markierung.', 2200);
  notices.tick(0.5, false);
  expect(notices.el.hidden).toBe(true);
  caption = false;
  notices.tick(0.1, false);
  expect(notices.el.textContent).toBe('Hier ist kein Ankerpunkt. Geh zur Markierung.');
  caption = true;
  notices.tick(2, false);
  expect(notices.el.hidden).toBe(false);
  notices.tick(0.3, false);
  expect(notices.el.hidden).toBe(true);
});
