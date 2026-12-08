/**
 * The wandering stones of the campaign (k1 gallery, k4 Westblick, cart and photo): finding one
 * shows the story's receipt „Wandernde Steine n/4 – …“ (story/index.ts `noticeStone`). That receipt
 * is the find's note: the Chronik leaves no second one for it (review of PR 222: two receipts in a
 * row). Clue id → string key of the detail.
 */
export const WANDERING_STONES: Readonly<Record<string, string>> = {
  'clue.k1.zeichen': 'story.stones.galerie',
  'echo.k4.rueckwaerts': 'story.stones.westblick',
  'clue.k4.stein_karren': 'story.stones.karren',
  'clue.k4.foto': 'story.stones.foto',
};
