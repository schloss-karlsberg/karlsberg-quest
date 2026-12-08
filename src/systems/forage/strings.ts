/** German UI text of the forage system (throwing chestnuts, cutting plants). */
import { addStrings } from '../../i18n';

addStrings('de', {
  'ui.keys.throw': 'Kastanie werfen (halten: Flugbahn zeigen)',
  'forage.hud.name': 'Kastanie',
  // one hint, the first time a chestnut is picked up; {key} is the key cap
  'forage.hint.throw': 'Kastanien kannst du werfen: {key} drücken. Halten zeigt die Flugbahn.',
  'forage.hint.throw.touch': 'Kastanien kannst du werfen: Tippe auf die Kastanie. Halten zeigt die Flugbahn.',
  // one hint, the first time the staff is in the hand
  // round 14 (R14-12): the hint names the key (or the touch button), like the throw hint
  'forage.hint.cut': 'Mit dem Stab ({key}) schlägst du Farn und Gestrüpp ab. Manchmal liegt eine Kastanie darunter.',
  'forage.hint.cut.touch': 'Hieb antippen, um Farn und Gestrüpp abzuschlagen. Manchmal liegt eine Kastanie darunter.',
  'forage.hint.cut.nokey': 'Mit dem Stab schlägst du Farn und Gestrüpp ab. Manchmal liegt eine Kastanie darunter.',
  'forage.none': 'Keine Kastanie mehr.',
});
