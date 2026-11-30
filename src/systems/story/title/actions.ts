import type { SaveManager } from '../../../core/save';
import type { GameState } from '../../../core/state';
import { t } from '../../../i18n';
import type { TitleAction } from '../../../ui/title';
import { loadBundledStories } from '../stories';

/** Save slot with the state before the ending was chosen (bible 06-enden §7.3). */
export const ENDING_SLOT = 'ending';

const chapters = loadBundledStories().map(({ story }) => story);
const checkpointTime = new Intl.DateTimeFormat('de-DE', { dateStyle: 'short', timeStyle: 'short' });

export function saveTitleDetails(state: GameState | null): string {
  if (!state) return '';
  const chapter = chapters.find(({ chapter }) => chapter === state.systems.story?.chapter);
  const date = state.meta.savedAt ? Date.parse(state.meta.savedAt) : NaN;
  return [chapter?.title_de, Number.isFinite(date) ? checkpointTime.format(date) : null].filter(Boolean).join(' · ');
}

/** The title can lay out the replay action as soon as it can read the save slots. */
export function endingTitleActions(save: SaveManager): TitleAction[] {
  const ending = save.peek(ENDING_SLOT);
  if (!ending) return [];
  const story = save.peek()?.systems.story;
  if (!story?.ending && save.availability() !== 'empty') return [];
  return [{ label: t('ui.menu.ending_again'), testid: 'title-ending-again', details: saveTitleDetails(ending), run: () => save.load(ENDING_SLOT) }];
}
