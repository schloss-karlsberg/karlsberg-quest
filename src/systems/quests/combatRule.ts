import { t } from '../../i18n';
import { enemyDef } from '../../rpg/enemies';

/**
 * A kill objective's tracker row with the fight's rule after it („… · Erst Bannlicht (G), dann
 * zuschlagen“). `control` is the Bannlicht label for the device in use. A row that already names
 * the Bannlicht (the Karlslust story label „… Bannlicht, dann der Stab“) keeps its own words: the
 * rule twice made the row long and repetitive (train 29 play check).
 */
export function withCombatRule(text: string, enemy: string | undefined, control: string): string {
  const needsBann = enemy === 'schuldbuch' || (!!enemy && !!enemyDef(enemy)?.needsBann);
  const rule = needsBann ? t('quest.combat.bannFirst', { control })
    : enemy === 'pikeur' ? t('quest.combat.pikeur', { control })
    : enemy === 'strohmann' ? t('quest.combat.strohmann')
    : enemy === 'steinbrecher' ? t('quest.combat.steinbrecher') : '';
  if (!rule) return text;
  if ((needsBann || enemy === 'pikeur') && /Bannlicht/i.test(text)) return text;
  return `${text} · ${rule}`;
}
