import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { GameState } from '../../src/core/state.ts';

const CHAPTERS = { k1: 'k1_0', k2: 'k2_0', k3: 'k3_0', k4: 'k4_0', enden: 'e1' };

export function normalizeCampaignSave(raw: string, chapter: keyof typeof CHAPTERS): string {
  const save = JSON.parse(raw) as GameState;
  const story = save.systems?.story;
  if (!save.meta?.savedAt || story?.name !== 'Mara' || !story.active || story.chapter !== chapter || story.beat !== CHAPTERS[chapter]) {
    throw new Error(`Expected a campaign save at ${chapter}/${CHAPTERS[chapter]} from the full Mara run.`);
  }
  const previous = ['tour', ...Object.keys(CHAPTERS)];
  if (JSON.stringify(story.completed) !== JSON.stringify(previous.slice(0, previous.indexOf(chapter)))) {
    throw new Error(`${chapter} is missing natural campaign completions. Run without CAMPAIGN_FROM and CAMPAIGN_TO.`);
  }
  save.meta.savedAt = '2000-01-01T00:00:00.000Z';
  return JSON.stringify(save, null, 2) + '\n';
}

if (import.meta.main) {
  const source = process.argv[2] ?? 'test-results/campaign-saves';
  const dest = new URL('../../e2e/fixtures/campaign/', import.meta.url);
  // Read and validate every save before replacing any fixture.
  const files = Object.keys(CHAPTERS).map((name) => {
    const raw = readFileSync(resolve(source, `${name}.json`), 'utf8');
    return [name, normalizeCampaignSave(raw, name as keyof typeof CHAPTERS)] as const;
  });
  mkdirSync(dest, { recursive: true });
  for (const [name, save] of files) {
    writeFileSync(new URL(`${name}.json`, dest), save);
    console.log(`Updated ${name}.json`);
  }
}
