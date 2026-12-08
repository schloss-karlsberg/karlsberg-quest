import { readFileSync } from 'node:fs';

/** Markdown used as game content or as a test fixture still needs the checks. */
export function docsOnly(paths: readonly string[]): boolean {
  return paths.length > 0 && paths.every((path) =>
    path.startsWith('docs/') || path.startsWith('.mc/')
    || (path.endsWith('.md') && !/^(?:src|public|tests\/fixtures|content\/release-notes)\//.test(path)),
  );
}

if (import.meta.main) {
  const paths = readFileSync(0, 'utf8').split('\0').filter(Boolean);
  console.log(docsOnly(paths));
}
