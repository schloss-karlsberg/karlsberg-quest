import { expect, it } from 'vitest';
import { t } from '../src/i18n';
import { SIEZT, topicsPrompt } from '../src/systems/npc';
import '../src/systems/story/strings';
import k1 from '../content/packs/kapitel-1.pack.json';
import k2 from '../content/packs/kapitel-2.pack.json';
import k3 from '../content/packs/kapitel-3.pack.json';
import k4 from '../content/packs/kapitel-4.pack.json';

it('the topic question uses the form the speaker addresses the player with (round 14 R14-8)', () => {
  expect(topicsPrompt('hanne')).toBe('Worüber möchten Sie sprechen?');
  expect(topicsPrompt('laub')).toBe('Worüber möchten Sie sprechen?');
  expect(topicsPrompt('soll')).toBe('Worüber möchten Sie sprechen?');
  expect(topicsPrompt('marlene')).toBe('Worüber möchtest du sprechen?');
  expect(topicsPrompt('jost')).toBe('Worüber möchtest du sprechen?');
});

it('the speakers who say „Sie“ never switch to „du“ with the player in their own lines', () => {
  const du = /(^|[^„\w])(du|dich|dir|dein\w*)\b/i;
  const offenders: string[] = [];
  for (const pack of [k1, k2, k3, k4] as unknown as { dialogue?: { id: string; speaker?: string; text_de?: string }[] }[]) {
    for (const l of pack.dialogue ?? []) {
      const who = l.speaker ?? l.id.split('.')[0];
      if (!['hanne', 'soll', 'laub'].includes(who) || !l.text_de) continue;
      // quoted speech („…“) may say du to someone else
      const own = l.text_de.replace(/„[^“]*“/g, '');
      if (du.test(own)) offenders.push(`${l.id}: ${l.text_de}`);
    }
  }
  expect(SIEZT.has('hanne')).toBe(true);
  expect(offenders).toEqual([]);
});

it('fiction is labelled „Fiktion“ everywhere, on the talk panel too (round 14 R14-10)', () => {
  expect(t('npc.tag.fiction')).toBe('Fiktion');
  expect(t('npc.tag.fiction')).toBe(t('story.tag.fiction'));
});

it('Marlene says the Rohrbach and brother-in-law idea once at the start of chapter 2 (round 14 R14-17)', () => {
  const lines = (k2 as unknown as { dialogue: { id: string; text_de: string }[] }).dialogue.filter((l) => l.id === 'marlene.k2.pfeiffer' || l.id === 'marlene.k2.rohrbach');
  expect(lines).toHaveLength(2);
  expect(lines.filter((l) => /Rohrbach/.test(l.text_de))).toHaveLength(1);
  expect(lines.filter((l) => /Schwager/.test(l.text_de))).toHaveLength(1);
});

it('a standing person pushes the player out to arm\'s length (round 14 R14-14)', async () => {
  const { pushOutOf, PERSON_CLEAR } = await import('../src/systems/npc');
  // 0.16 m from Soll's centre, as in the Registratur
  const out = pushOutOf(1198.96, -1152.6, 1198.8, -1152.6, PERSON_CLEAR)!;
  expect(Math.hypot(out.x - 1198.8, out.z + 1152.6)).toBeCloseTo(PERSON_CLEAR, 5);
  expect(out.x).toBeGreaterThan(1198.8);
  expect(pushOutOf(1200, -1152.6, 1198.8, -1152.6, PERSON_CLEAR)).toBeNull();
  expect(pushOutOf(1198.8, -1152.6, 1198.8, -1152.6, PERSON_CLEAR)).not.toBeNull();
});
