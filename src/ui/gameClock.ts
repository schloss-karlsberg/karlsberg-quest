import type { ActionNotices } from './actionNotices';
import type { CardDirector } from './cards';
import type { Hud } from './hud';

/** The shared UI pieces whose holds and reading times count game time. */
export interface UiClocks {
  hud: Pick<Hud, 'tickCalm'>;
  cards: Pick<CardDirector, 'tick' | 'present'>;
  actionNotices: Pick<ActionNotices, 'tick'>;
}

/**
 * One fixed update (`dt` s of game time) for the shared UI clocks: the HUD's action linger (a
 * fight's +3 s), its captions, the card slot (gap, soft holds, toasts) and the action notices. The fixed update
 * calls it after the systems, so a page that waits for a free screen sees this step's prompts.
 * Rendered frames never call it with time: a frame drawn on request (`?manual`, frames on request)
 * or a slow software frame does not age a card. `paused`: no clock moves and nothing new comes up.
 */
export function tickUiGameTime(ui: UiClocks, dt: number, paused: boolean): void {
  if (!paused) ui.hud.tickCalm(dt);
  ui.cards.tick(paused ? 0 : dt, paused);
  ui.actionNotices.tick(paused ? 0 : dt, paused);
}

/** Per rendered frame: what is visible follows the screen; no clock moves, nothing new comes up. */
export function presentUi(ui: UiClocks, paused = false): void {
  ui.cards.present(paused);
  ui.actionNotices.tick(0, true);
}
