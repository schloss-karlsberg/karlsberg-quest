import { readFileSync } from 'node:fs';

/**
 * No browser needed (e2e.yml): docs, task files and Markdown outside the bundle. Markdown used as
 * game content or as a test fixture still needs the checks.
 */
export function docsOnly(paths: readonly string[]): boolean {
  return paths.length > 0 && paths.every((path) =>
    path.startsWith('docs/') || path.startsWith('.mc/')
    || (path.endsWith('.md') && !/^(?:src|public|tests\/fixtures|content\/release-notes)\//.test(path)),
  );
}

/**
 * No code gate needed (gates.yml): task files and Markdown at the root or in `.github/`, `.claude/`
 * and `.agents/`. Narrower than docsOnly: unit tests read `docs/` (the glossary, ACTION-RPG.md) and
 * scan `docs/`, `content/` and `scripts/` for leaked label text (tests/flaschen.test.ts), so a change
 * there still runs Vitest. tests/unit-shards.test.ts fails when a test starts reading these paths.
 */
export function gatesDocsOnly(paths: readonly string[]): boolean {
  return paths.length > 0 && paths.every((path) =>
    path.startsWith('.mc/') || /^(?:[^/]+|(?:\.github|\.claude|\.agents)\/.+)\.md$/.test(path),
  );
}

if (import.meta.main) {
  const paths = readFileSync(0, 'utf8').split('\0').filter(Boolean);
  console.log(process.argv.includes('--gates') ? gatesDocsOnly(paths) : docsOnly(paths));
}
