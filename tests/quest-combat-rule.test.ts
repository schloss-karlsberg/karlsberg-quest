import { describe, expect, it } from 'vitest';
import '../src/systems/quests/strings';
import { withCombatRule } from '../src/systems/quests/combatRule';

describe('tracker row combat rule', () => {
  it('adds the Bannlicht rule to a plain kill objective', () => {
    expect(withCombatRule('Das Schuldbuch am Bauplatz bezwingen', 'schuldbuch', 'Bannlicht (G)'))
      .toBe('Das Schuldbuch am Bauplatz bezwingen · Erst Bannlicht (G), dann zuschlagen');
    expect(withCombatRule('Irrlichter über dem Schwanenweiher bannen', 'irrlicht', 'Bannlicht antippen'))
      .toBe('Irrlichter über dem Schwanenweiher bannen · Erst Bannlicht antippen, dann zuschlagen');
  });

  it('leaves a row that already names the Bannlicht as it is (Karlslust story label)', () => {
    const label = 'Über dem Schwanenweiher tanzen Lichter. Bannlicht, dann der Stab';
    expect(withCombatRule(label, 'irrlicht', 'Bannlicht (G)')).toBe(label);
    const pikeur = 'Am Damm wartet der Pikeur. Bannlicht, dann der Stab';
    expect(withCombatRule(pikeur, 'pikeur', 'Bannlicht (G)')).toBe(pikeur);
  });

  it('keeps rules that do not name the Bannlicht, and plain enemies without a rule', () => {
    expect(withCombatRule('Den Strohmann stellen', 'strohmann', 'Bannlicht (G)')).toMatch(/ · Von hinten treffen/);
    expect(withCombatRule('Die Mahnbriefe im Küchenhof zerreißen', 'mahnbrief', 'Bannlicht (G)')).toBe('Die Mahnbriefe im Küchenhof zerreißen');
  });
});
