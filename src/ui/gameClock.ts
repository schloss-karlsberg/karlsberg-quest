import type { ActionNotices } from './actionNotices';
import type { CardDirector } from './cards';
import type { Hud } from './hud';

/** The shared UI pieces whose holds and reading times count game time. */
export interface UiClocks {
  hud: Pick<Hud, 'tickCalm'>;
  cards: Pick<CardDirector, 'tick'>;
  actionNotices: Pick<ActionNotices, 'tick'>;
}

/**
 * One fixed update (`dt` s of game time) for the shared UI clocks: the HUD's action linger (a
 * fight's +3 s), the card slot (gap, soft holds, toasts) and the action notices. The fixed update
 * calls it after the systems, so a page that waits for a free screen sees this step's prompts.
 * Rendered frames never call it with time: a frame drawn on request (`?manual`, frames on request)
 * or a slow software frame does not age a card. `paused`: no clock moves; the card slot and the
 * notices only re-check what may be visible (a paused frame calls it with `(0, true)`).
 */
export function tickUiGameTime(ui: UiClocks, dt: number, paused: boolean): void {
  if (!paused) ui.hud.tickCalm(dt);
  ui.cards.tick(paused ? 0 : dt, paused);
  ui.actionNotices.tick(paused ? 0 : dt, paused);
}
