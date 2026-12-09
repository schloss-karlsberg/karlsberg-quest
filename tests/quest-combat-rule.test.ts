import { describe, expect, it } from 'vitest';
import '../src/systems/quests/strings';
import { combatRow } from '../src/systems/quests/combatRule';

describe('tracker row combat rule', () => {
  it('adds the Bannlicht control to a plain kill objective, shortening a single row', () => {
    expect(combatRow('Das Schuldbuch am Bauplatz bezwingen', 'schuldbuch', 'Bannlicht (G)', true))
      .toEqual({ text: 'Schuldbuch bezwingen', bannFirst: 'Bannlicht (G) · oder nach seinem Hieb', bannCompact: 'Bannlicht · nach Hieb' });
    expect(combatRow('Irrlichter über dem Schwanenweiher bannen', 'irrlicht', 'Bannlicht antippen', true))
      .toEqual({ text: 'Irrlichter bannen', bannFirst: 'erst Bannlicht antippen' });
  });

  it('keeps the words of rows that differ only by place', () => {
    expect(combatRow('Das zweite Licht am Hang: die Irrlichter bannen', 'irrlicht', 'Bannlicht (G)', false))
      .toEqual({ text: 'Das zweite Licht am Hang: die Irrlichter bannen', bannFirst: 'erst Bannlicht (G)' });
  });

  it('leaves a row that already names the Bannlicht as it is (Karlslust story label)', () => {
    const label = 'Über dem Schwanenweiher tanzen Lichter. Bannlicht, dann der Stab';
    expect(combatRow(label, 'irrlicht', 'Bannlicht (G)', true, false)).toEqual({ text: label });
    const pikeur = 'Am Damm wartet der Pikeur. Bannlicht, dann der Stab';
    expect(combatRow(pikeur, 'pikeur', 'Bannlicht (G)')).toEqual({ text: pikeur });
  });

  it('keeps rules that do not name the Bannlicht, and plain enemies without a rule', () => {
    expect(combatRow('Den Strohmann stellen', 'strohmann', 'Bannlicht (G)').text).toMatch(/ · Von hinten treffen/);
    expect(combatRow('Die Mahnbriefe im Küchenhof zerreißen', 'mahnbrief', 'Bannlicht (G)')).toEqual({ text: 'Die Mahnbriefe im Küchenhof zerreißen' });
  });
});
