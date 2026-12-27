/**
 * The lines of the „Etwas sagen“ key: a fun extra that replays recorded player lines out of
 * context. Only clips that already ship in public/voice/ (speaker `player`); id and text must
 * match the content and the recording (tests/say.test.ts).
 *
 * Left out: `player.q.laub` („… Hat der Kompass gerade geredet?“), which gives away the turn at
 * the end of the tour.
 */
export const SAY_LINES: readonly { id: string; text: string }[] = [
  { id: 'player.t.fuehrer', text: 'Hm. Das wusste ich nicht.' },
  { id: 'player.t.wind', text: 'Was war das denn?' },
  { id: 'player.t.hunde', text: 'Die haben irgendwas gesehen.' },
  { id: 'player.photo.gut', text: 'Das ist es.' },
  { id: 'player.photo.weg', text: 'Und weg.' },
  { id: 'player.q.fund', text: 'Was liegt denn da im Wasser?' },
  { id: 'player.q.wo', text: 'Wo sind die alle hin?' },
];
