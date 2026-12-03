import { expect, it } from 'vitest';
import { t } from '../src/i18n';
import type { ContentPack } from '../src/content/types';
import type { QuestFile } from '../src/rpg/types';
import { giverId, turninOf } from '../src/systems/quests/logic';
import { MENU_ADDRESS, topicsPrompt } from '../src/systems/npc';
import { topicLabel } from '../src/systems/npc/roster';
import '../src/systems/story/strings';
import k2 from '../content/packs/kapitel-2.pack.json';

it('the topic question uses the form the speaker addresses the player with (round 14 R14-8)', () => {
  expect(topicsPrompt('hanne')).toBe('Worüber möchten Sie sprechen?');
  expect(topicsPrompt('peter')).toBe('Worüber möchten Sie sprechen?');
  expect(topicLabel('warten')).toBe('Worauf warten Sie?');
  expect(topicsPrompt('laub')).toBe('Worüber möchten Sie sprechen?');
  expect(topicsPrompt('soll')).toBe('Worüber möchten Sie sprechen?');
  expect(topicsPrompt('marlene')).toBe('Worüber möchtest du sprechen?');
  expect(topicsPrompt('jost')).toBe('Worüber möchtest du sprechen?');
});

it('uses the speaker’s address in the Bleiche, court and tour topic menus', () => {
  for (const npc of ['liese', 'hofgaertner']) expect(topicsPrompt(npc), npc).toBe('Worüber möchte Er sprechen?');
  for (const npc of ['diener', 'gardist', 'gardist-tor', 'herzogd']) expect(topicsPrompt(npc), npc).toBe('Worüber möchten Sie sprechen?');
  for (const npc of ['gaertner', 'liesed', 'mannd', 'pikeur']) expect(topicsPrompt(npc), npc).toBe('Worüber möchtest du sprechen?');
});

it('requires a declared form for every topic speaker and checks their direct address', () => {
  const packs = Object.values(import.meta.glob<ContentPack>('/content/packs/*.pack.json', { eager: true, import: 'default' }));
  const quests = Object.values(import.meta.glob<QuestFile>('/content/quests/*.quests.json', { eager: true, import: 'default' })).flatMap((f) => f.quests);
  const speakers = new Set<string>();
  const addressed: { id: string; speaker: string; text: string }[] = [];
  for (const pack of packs) for (const line of pack.dialogue ?? []) {
    const trigger = line.trigger;
    if (trigger?.event === 'npc:talk' && typeof trigger.npc === 'string') speakers.add(trigger.npc);
    if ((trigger?.event === 'npc:talk' && line.speaker === trigger.npc) || line.speaker === 'hanne' || line.speaker === 'peter') addressed.push({ id: line.id, speaker: line.speaker, text: line.text_de });
  }
  for (const quest of quests) {
    const turnin = turninOf(quest);
    if ('npc' in quest.giver) speakers.add(quest.giver.npc);
    if (typeof turnin === 'object' && 'npc' in turnin) speakers.add(turnin.npc);
    for (const objective of quest.objectives) if (objective.type === 'talk' && objective.npc) speakers.add(objective.npc);
    for (const lines of [quest.offer, quest.progress, quest.turnin_lines]) for (const line of lines ?? []) {
      if (line.speaker === giverId(quest) || line.speaker === 'hanne' || line.speaker === 'peter') addressed.push({ id: quest.id, speaker: line.speaker, text: line.text });
    }
  }

  const prompts = { du: 'Worüber möchtest du sprechen?', Sie: 'Worüber möchten Sie sprechen?', Er: 'Worüber möchte Er sprechen?' };
  for (const speaker of speakers) {
    const form = MENU_ADDRESS[speaker];
    expect(form, speaker).toBeDefined();
    expect(topicsPrompt(speaker), speaker).toBe(prompts[form!]);
  }
  const informal = /\b(?:du|dich|dir|dein(?:e|en|em|er|es)?|frag ihn|tu ihm)\b/i;
  const formal = /\b(?:Ihnen|Ihr(?:e|en|em|er|es)?)\b|\p{Ll}\s+Sie\b/u;
  const third = /\b(?:Ihm|Sein(?:e|en|em|er|es))\b|\p{Ll}\s+Er\b/u;
  const offenders = addressed.flatMap(({ id, speaker, text }) => {
    const form = MENU_ADDRESS[speaker];
    const own = text.replace(/„[^“]*“/g, '');
    const expected = { du: informal, Sie: formal, Er: third };
    return !form ? [] : Object.entries(expected).filter(([f, pattern]) => f !== form && pattern.test(own)).map(([f]) => `${id} (${speaker}, ${f}): ${text}`);
  });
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
