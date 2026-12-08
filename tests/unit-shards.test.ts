import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { docsOnly, gatesDocsOnly } from '../scripts/ci/docs-only.ts';
import { balanceUnitFiles } from '../scripts/ci/unit-shards.ts';

describe('hosted unit planning', () => {
  it('puts every discovered file, including new files, in exactly one shard', () => {
    const files = [...globSync('tests/**/*.test.ts'), 'tests/new/nested-case.test.ts'];
    const shards = balanceUnitFiles(files, 4);
    expect(shards.every((shard) => shard.length > 0)).toBe(true);
    expect(shards.flat().sort()).toEqual([...files].sort());
    expect(balanceUnitFiles(files.reverse(), 4)).toEqual(shards);
  });

  it('starts each of the most expensive files on a different runner', () => {
    const slow = ['hunt-july-reactive', 'hunt-july-steady', 'indoor', 'k3']
      .map((name) => `tests/campaign-wayfinding-${name}.test.ts`);
    const starts = balanceUnitFiles([...slow, 'tests/000-new.test.ts'], 4).map((shard) => shard[0]);
    expect(starts.sort()).toEqual(slow.sort());
  });

  it('bypasses checks only for a known, nonempty documentation or task diff', () => {
    expect(docsOnly(['docs/guide.txt', '.mc/tasks/new.md', 'README.md', 'content/bible/00-overview.md'])).toBe(true);
    expect(docsOnly([])).toBe(false);
    for (const path of ['src/main.ts', 'tests/new.test.ts', 'pnpm-lock.yaml', '.github/workflows/e2e.yml',
      'content/release-notes/v1.md', 'public/assets/README.md', 'tests/fixtures/example.md']) {
      expect(docsOnly(['docs/guide.md', path]), path).toBe(false);
    }
  });

  it('skips the code gates only for task files and Markdown that no gate reads', () => {
    expect(gatesDocsOnly(['.mc/tasks/todo/TASK-1-x.md', 'README.md', 'CHANGELOG.md', '.github/pull_request_template.md',
      '.claude/skills/contribute/SKILL.md', '.agents/skills/contribute/SKILL.md'])).toBe(true);
    expect(gatesDocsOnly([])).toBe(false);
    // Unit tests read these: campaign-text (glossary), quests-content-a (ACTION-RPG.md) and flaschen,
    // which scans docs/, content/ and scripts/ for leaked label text.
    for (const path of ['docs/design/glossary.md', 'docs/ACTION-RPG.md', 'docs/guide.txt', 'content/bible/01-prolog.md',
      'content/story/README.md', 'scripts/chars/README.md', 'public/assets/LICENSES.json', 'package.json',
      '.github/workflows/gates.yml', '.claude/skills/contribute/helper.ts', 'src/ui/news.md']) {
      expect(gatesDocsOnly(['README.md', path]), path).toBe(false);
    }
  });

  it('keeps every gate input out of the gate skip list', () => {
    // A test, a validator or the Vite config naming a path that gatesDocsOnly skips could break on
    // a pull request that ran no gate. The listed files only use such paths as sample strings.
    const samples = new Set(['tests/e2e-select.test.ts', 'tests/unit-shards.test.ts', 'tests/viteWatch.test.ts',
      'tests/releaseNotes.test.ts', 'vite.config.ts']);
    const sources = [...globSync('tests/**/*.ts'), ...globSync('scripts/content-validation/**/*.ts'),
      'scripts/validate-content.ts', 'vite.config.ts'].filter((file) => !samples.has(file.replaceAll('\\', '/')));
    const reads: string[] = [];
    for (const file of sources) {
      for (const [, , text] of readFileSync(file, 'utf8').matchAll(/(['"`])((?:(?!\1)[^\n\\])*)\1/g)) {
        const path = text!.replace(/^(?:\.{1,2}\/)+/, '');
        if (/^\.(?:mc|claude|agents|github)(?:\/|$)/.test(path) || gatesDocsOnly([path])) reads.push(`${file}: ${text}`);
      }
    }
    expect(reads).toEqual([]);
  });
});
