import { globSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { docsOnly } from '../scripts/ci/docs-only.ts';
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
    const slow = ['hunt', 'indoor', 'k3', 'k2'].map((name) => `tests/campaign-wayfinding-${name}.test.ts`);
    expect(balanceUnitFiles([...slow, 'tests/new.test.ts'], 4).map((shard) => shard[0])).toEqual(slow);
  });

  it('bypasses checks only for a known, nonempty documentation or task diff', () => {
    expect(docsOnly(['docs/guide.txt', '.mc/tasks/new.md', 'README.md', 'content/bible/00-overview.md'])).toBe(true);
    expect(docsOnly([])).toBe(false);
    for (const path of ['src/main.ts', 'tests/new.test.ts', 'pnpm-lock.yaml', '.github/workflows/e2e.yml',
      'content/release-notes/v1.md', 'public/assets/README.md', 'tests/fixtures/example.md']) {
      expect(docsOnly(['docs/guide.md', path]), path).toBe(false);
    }
  });
});
