import { t } from '../../i18n';
import { enemyDef } from '../../rpg/enemies';

/**
 * A kill objective's tracker row with the fight's rule. A Bannlicht enemy gets the short control
 * („erst Bannlicht (G)“) as `bannFirst`, which the tracker puts on its own line on compact screens;
 * other rules follow the text („… · Von hinten treffen …“). `control` is the Bannlicht label for the
 * device in use. A row that already names the Bannlicht (the Karlslust story label „… Bannlicht,
 * dann der Stab“) keeps its own words: the rule twice made the row long and repetitive (train 29
 * play check). `alone`: the quest has no other kill row of this enemy, so a Schuldbuch or Irrlicht
 * row may shorten to its target („Irrlichter bannen“); rows that differ only by place („Das
 * erste/zweite Licht am Hang …“) keep their words.
 */
export function combatRow(text: string, enemy: string | undefined, control: string, alone = false, authored = true): { text: string; bannFirst?: string; bannCompact?: string } {
  const needsBann = !!enemy && !!enemyDef(enemy)?.needsBann;
  const namesBann = /Bannlicht/i.test(text);
  if (enemy === 'schuldbuch') {
    const goal = alone && authored ? t('quest.combat.schuldbuchGoal') : text;
    return namesBann ? { text } : { text: goal, bannFirst: t('quest.combat.schuldbuch', { control }), bannCompact: t('quest.combat.schuldbuchCompact') };
  }
  if (needsBann) {
    if (namesBann) return { text };
    const short = alone && authored && enemy === 'irrlicht' ? t('quest.combat.irrlichtGoal') : text;
    return { text: short, bannFirst: t('quest.combat.bannFirst', { control }) };
  }
  const rule = enemy === 'pikeur' && !namesBann ? t('quest.combat.pikeur', { control })
    : enemy === 'strohmann' ? t('quest.combat.strohmann')
    : enemy === 'steinbrecher' ? t('quest.combat.steinbrecher') : '';
  return { text: rule ? `${text} · ${rule}` : text };
}
