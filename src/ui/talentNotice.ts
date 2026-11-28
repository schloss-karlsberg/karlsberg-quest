import type { EventBus } from '../core/events';
import type { GameStateStore } from '../core/state';
import { t } from '../i18n';
import { actionLabel, type ActionLabelInput } from './actionLabel';
import type { CardDirector } from './cards';

/** Remind the player about retained points once per successful load. */
export function bindTalentPointNotice(events: EventBus, cards: CardDirector, state: GameStateStore, input: ActionLabelInput): void {
  const text = () => {
    const points = state.state.systems.progression?.points ?? 0;
    if (points <= 0) return null;
    const free = points === 1 ? '1 Talentpunkt frei' : `${points} Talentpunkte frei`;
    const open = (input.touchMode ? '' : actionLabel(input, 'inventory')) || t('pause.title');
    return `${free} · ${open} → ${t('action.inventory')}`;
  };

  events.on('save:loaded', () => {
    const notice = text();
    if (notice) cards.enqueueToast(notice, 4200, text, 'award');
  });
}
