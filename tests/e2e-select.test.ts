import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ALWAYS_SPECS, AREA_RULES, FULL_LABEL, FULL_ONLY_SPECS } from '../scripts/ci/e2e-areas';
import { SPEC_MINUTES } from '../scripts/ci/e2e-minutes';
import { caseTimings, specTimings, toTsv } from '../scripts/ci/e2e-timings';
import { checkout, findRule, globToRegExp, planSelection, relativeImports, selectE2e, specsImporting, type RepoView } from '../scripts/ci/select-e2e';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** A made-up checkout: spec and helper sources by path. */
function fakeRepo(files: Record<string, string>): RepoView {
  const specs = Object.keys(files).flatMap((path) => /^e2e\/([^/]+)\.spec\.ts$/.exec(path)?.[1] ?? []).sort();
  return { specs, read: (path) => files[path] ?? null };
}

const repo = fakeRepo({
  'e2e/quick.spec.ts': '',
  'e2e/smoke.spec.ts': `import { ready } from './helpers/common';`,
  'e2e/minimap.spec.ts': `import { openPause } from './helpers/pause';`,
  'e2e/photo.spec.ts': `import { ready } from './helpers/common';\nimport { openPause } from './helpers/pause';`,
  'e2e/quelle.spec.ts': `import { ready } from './helpers/common';\nimport { TROUGH } from '../src/systems/quelle/layout';`,
  'e2e/photo-fixture.spec.ts': `const save = readFileSync(new URL('../tests/fixtures/saves/v1.json', import.meta.url), 'utf8');`,
  'tests/fixtures/saves/v1.json': '{}',
  'tests/fixtures/saves/v0.json': '{}',
  'e2e/fx.spec.ts': '',
  'e2e/skills.spec.ts': '',
  'e2e/animals.spec.ts': '',
  'e2e/tour-slice.spec.ts': '',
  'e2e/touch.spec.ts': '',
  'e2e/campaign.spec.ts': `import { walkTour } from './helpers/tour';`,
  'e2e/helpers/common.ts': `import { slotDir } from '../../scripts/dev/heavy-env.mjs';`,
  'e2e/helpers/pause.ts': `import { ready } from './common';`,
  'e2e/helpers/tour.ts': `import { openPause } from './pause';`,
  'e2e/helpers/unused.ts': '',
  'src/systems/quelle/layout.ts': `import { ERA } from './eras';`,
  'src/systems/quelle/eras.ts': '',
  'scripts/dev/heavy-env.mjs': '',
});

const pr = (changed: string[] | null, labels: string[] = []) => selectE2e({ event: 'pull_request', changed, labels, repo });

describe('glob matching', () => {
  it('keeps * inside a path segment and lets ** cross directories', () => {
    expect(globToRegExp('docs/**').test('docs/design/tour/README.md')).toBe(true);
    expect(globToRegExp('docs/**').test('src/docs/x.ts')).toBe(false);
    expect(globToRegExp('**/*.md').test('README.md')).toBe(true);
    expect(globToRegExp('**/*.md').test('content/story/README.md')).toBe(true);
    expect(globToRegExp('**/*.md').test('src/ui/md.ts')).toBe(false);
    expect(globToRegExp('content/story/01-*').test('content/story/01-kapitel-1.story.json')).toBe(true);
    expect(globToRegExp('content/story/01-*').test('content/story/01-x/deep.json')).toBe(false);
    expect(globToRegExp('scripts/dev/heavy-env.*').test('scripts/dev/heavy-env.d.mts')).toBe(true);
    expect(globToRegExp('src/boot.ts').test('src/bootXts')).toBe(false);
  });
});

describe('e2e selection for a pull request', () => {
  it('runs the quick check for unit tests and an empty diff', () => {
    const selection = pr(['.mc/tasks/todo/TASK-094-x.md', 'docs/PRD.md', 'CONTRIBUTING.md', 'tests/photo.test.ts', '.github/pull_request_template.md']);
    expect(selection).toMatchObject({ mode: 'selected', specs: ['quick'] });
    expect(selection.rows.map((row) => row.run)).toEqual(['none', 'none', 'none', 'none', 'none']);
    expect(pr([])).toMatchObject({ mode: 'selected', specs: ['quick'] });
  });

  it('skips Playwright for documentation-only and task-only pull requests', () => {
    for (const paths of [['docs/PRD.md'], ['.mc/tasks/todo/TASK-094-x.md'], ['CONTRIBUTING.md', '.github/pull_request_template.md']]) {
      expect(pr(paths)).toMatchObject({ mode: 'none', specs: [] });
    }
  });

  it('runs the specs of the changed area plus smoke', () => {
    const selection = pr(['docs/PRD.md', 'src/systems/ambience/index.ts', 'tests/ambience.test.ts']);
    expect(selection).toMatchObject({ mode: 'selected', specs: ['fx', 'quick', 'skills', 'smoke'] });
    expect(pr(['src/systems/minimap/draw.ts', 'src/systems/photo/data.ts']).specs)
      .toEqual(['animals', 'minimap', 'photo', 'quick', 'smoke', 'touch', 'tour-slice']);
  });

  it('runs the full suite for shared code, the workflow, unmapped paths and the label', () => {
    for (const path of [
      'src/boot.ts', 'src/core/save.ts', 'src/player/player.ts', 'src/render/quality.ts', 'src/debug/hooks.ts', 'src/world/terrain.ts',
      'scripts/content-build/kapitel1.mjs', 'playwright.config.ts', '.github/workflows/e2e.yml', '.github/workflows/pages.yml', 'scripts/ci/e2e-areas.ts',
      'scripts/dev/plan-e2e-shards.ts', 'scripts/dev/heavy-env.mjs', 'package.json', 'pnpm-lock.yaml', 'vite.config.ts', 'index.html',
      'src/systems/brand-new/index.ts', 'some/new/place.ts',
    ]) {
      expect(pr(['docs/PRD.md', path, 'src/systems/minimap/draw.ts']), path).toMatchObject({ mode: 'full', specs: [] });
    }
    expect(pr(['src/boot.ts']).reason).toContain('src/boot.ts');
    expect(pr(['some/new/place.ts']).rows[0].why).toContain('e2e-areas.ts');
    expect(pr(['docs/PRD.md'], [FULL_LABEL])).toMatchObject({ mode: 'full' });
    expect(pr(null)).toMatchObject({ mode: 'full' });
  });

  it('runs the full suite for every pull request from a fork', () => {
    const fork = (changed: string[] | null) => selectE2e({ event: 'pull_request', changed, fork: true, repo });
    expect(fork(['docs/PRD.md'])).toMatchObject({ mode: 'full', specs: [], reason: 'pull request from a fork' });
    expect(fork(['src/systems/minimap/draw.ts'])).toMatchObject({ mode: 'full' });
    expect(fork([])).toMatchObject({ mode: 'full' });
    expect(selectE2e({ event: 'pull_request', changed: ['docs/PRD.md'], fork: false, repo })).toMatchObject({ mode: 'none', specs: [] });
  });

  it('runs the specs that read a fixture, although unit tests run nothing', () => {
    expect(specsImporting('tests/fixtures/saves/v1.json', repo)).toEqual(['photo-fixture']);
    // Read by a spec: that spec, plus the rule's specs that exist here, plus smoke.
    expect(pr(['tests/fixtures/saves/v1.json']).specs).toEqual(['photo-fixture', 'quick', 'smoke']);
    // Not read by any spec: the fixtures rule still runs smoke.
    expect(pr(['tests/fixtures/saves/v0.json'])).toMatchObject({ mode: 'selected', specs: ['quick', 'smoke'] });
    expect(pr(['tests/photo.test.ts'])).toMatchObject({ mode: 'selected', specs: ['quick'] });
    // A `none` rule never hides a file that a spec loads.
    const reads = fakeRepo({ 'e2e/smoke.spec.ts': '', 'e2e/a.spec.ts': '', 'e2e/b.spec.ts': '', 'e2e/c.spec.ts': `import data from '../docs/numbers.json';`, 'docs/numbers.json': '{}' });
    const selection = selectE2e({ event: 'pull_request', changed: ['docs/numbers.json', 'docs/PRD.md'], repo: reads });
    expect(selection).toMatchObject({ mode: 'selected', specs: ['c', 'smoke'] });
    expect(selection.rows[0]).toMatchObject({ run: 'c', why: 'loaded by these specs' });
  });

  it('keeps a bundled Markdown file out of the docs rule', () => {
    // The fake checkout has no accessibility spec: a path of the game still runs smoke.
    expect(pr(['content/release-notes/v0.9.0.md'])).toMatchObject({ mode: 'selected', specs: ['quick', 'smoke'] });
    expect(pr(['content/bible/01-prolog.md'])).toMatchObject({ mode: 'none', specs: [] });
  });

  it('selects a changed spec, and for a helper every spec that imports it', () => {
    expect(pr(['e2e/minimap.spec.ts']).specs).toEqual(['minimap', 'quick', 'smoke']);
    expect(specsImporting('e2e/helpers/pause.ts', repo)).toEqual(['campaign', 'minimap', 'photo']);
    expect(pr(['e2e/helpers/pause.ts']).specs).toEqual(['campaign', 'minimap', 'photo', 'quick', 'smoke']);
    expect(pr(['e2e/helpers/tour.ts']).specs).toEqual(['campaign', 'quick', 'smoke']);
    expect(pr(['e2e/helpers/unused.ts'])).toMatchObject({ mode: 'full' });
    expect(pr(['e2e/removed.spec.ts'])).toMatchObject({ mode: 'selected', specs: ['quick'] });
    expect(pr(['e2e/helpers/removed.ts'])).toMatchObject({ mode: 'full' });
    expect(pr(['e2e/gpu/look.gpu.ts', 'e2e/mobile/tour.pw.ts'])).toMatchObject({ mode: 'selected', specs: ['quick'] });
    expect(pr(['e2e/fixtures/save.json'])).toMatchObject({ mode: 'full' });
  });

  it('adds the specs that import a changed game module', () => {
    expect(specsImporting('src/systems/quelle/eras.ts', repo)).toEqual(['quelle']);
    expect(pr(['src/systems/minimap/draw.ts']).specs).toEqual(['minimap', 'quick', 'smoke']);
    // No rule lists `quelle` for the minimap; this fake spec imports the file.
    const importing = fakeRepo({
      'e2e/smoke.spec.ts': '', 'e2e/minimap.spec.ts': '', 'e2e/fx.spec.ts': '', 'e2e/skills.spec.ts': '', 'e2e/photo.spec.ts': '',
      'e2e/quelle.spec.ts': `import '../src/systems/minimap/draw';`,
      'src/systems/minimap/draw.ts': '',
    });
    expect(selectE2e({ event: 'pull_request', changed: ['src/systems/minimap/draw.ts'], repo: importing }).specs).toEqual(['minimap', 'quelle', 'smoke']);
  });

  it('turns a selection that covers most of the suite into a full run', () => {
    // helpers/common reaches 5 of the 10 fake specs: still a selection.
    expect(pr(['e2e/helpers/common.ts']).mode).toBe('selected');
    const small = fakeRepo({ 'e2e/smoke.spec.ts': `import './helpers/common';`, 'e2e/photo.spec.ts': `import './helpers/common';`, 'e2e/helpers/common.ts': '' });
    expect(selectE2e({ event: 'pull_request', changed: ['e2e/helpers/common.ts'], repo: small })).toMatchObject({ mode: 'full', specs: [] });
  });

  it('reads imports written in the usual forms', () => {
    const source = [
      `import a from './a';`, `import type { T } from './types';`, `import { type U, b } from "../b";`, `export { c } from './c.ts';`,
      `export type { V } from './more-types';`, `const d = await import('./d');`, `import './e';`, `import x from 'vitest';`,
      `import {\n  f,\n  g,\n} from './f';`,
      `const save = readFileSync(new URL('../../tests/fixtures/saves/v0.8.0.json', import.meta.url), 'utf8');`,
      `const page = new URL('./?nosave', baseURL);`,
    ].join('\n');
    expect(relativeImports('e2e/helpers/k1.ts', source))
      .toEqual(['e2e/helpers/a', 'e2e/b', 'e2e/helpers/c.ts', 'e2e/helpers/d', 'e2e/helpers/e', 'e2e/helpers/f', 'tests/fixtures/saves/v0.8.0.json']);
  });
});

describe('e2e selection for the other events', () => {
  it('runs the full suite in the merge queue, on main and for a manual run without specs', () => {
    expect(selectE2e({ event: 'merge_group', repo })).toMatchObject({ mode: 'full' });
    expect(selectE2e({ event: 'push', repo })).toMatchObject({ mode: 'full' });
    expect(selectE2e({ event: 'workflow_dispatch', requested: '  ', repo })).toMatchObject({ mode: 'full' });
    expect(selectE2e({ event: 'schedule', repo })).toMatchObject({ mode: 'full' });
    // Changed paths and labels only count for pull requests.
    expect(selectE2e({ event: 'push', changed: ['docs/PRD.md'], repo })).toMatchObject({ mode: 'full' });
  });

  it('skips a push whose commit already passed the full suite', () => {
    const selection = selectE2e({ event: 'push', verifiedBy: 'https://example.invalid/runs/1', repo });
    expect(selection).toMatchObject({ mode: 'none', specs: [] });
    expect(selection.reason).toContain('https://example.invalid/runs/1');
  });

  it('runs exactly the requested specs for a manual selection', () => {
    expect(selectE2e({ event: 'workflow_dispatch', requested: ' photo  e2e/minimap.spec.ts photo ', repo }))
      .toMatchObject({ mode: 'selected', specs: ['minimap', 'photo'] });
    expect(() => selectE2e({ event: 'workflow_dispatch', requested: 'nope', repo })).toThrow('Unknown e2e spec "nope".');
  });
});

describe('shard plan of a selection', () => {
  const minutes = (selection: ReturnType<typeof pr>, shardMinutes = 8) => planSelection(selection, repo, { shardMinutes });

  it('sizes a selected run by its work and excludes the uninterrupted campaign from the full plan', () => {
    expect(minutes(pr(['docs/PRD.md']))).toEqual([]);
    const minimap = pr(['src/systems/minimap/draw.ts']);
    const small = minutes(minimap, 100);
    expect(small).toHaveLength(2);
    expect(small.flatMap(({ specs }) => specs.split(' ')).sort()).toEqual(['minimap.spec.ts', 'quick.spec.ts', 'smoke.spec.ts']);
    expect(minutes(minimap, 0.1)).toHaveLength(3);
    const full = planSelection(pr(['src/boot.ts']), repo, { maxShards: 4, shardMinutes: 8 });
    expect(full).toHaveLength(4);
    expect(full.flatMap(({ specs }) => specs.split(' '))).not.toContain('campaign.spec.ts');
  });
});

// --- The rules against the real repository ---------------------------------------------------------

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    // `worktrees`: agent checkouts below .claude/ are other copies of the repository.
    if (['node_modules', 'dist', '.git', 'test-results', 'worktrees'].includes(entry.name)) continue;
    const path = dir ? posix.join(dir, entry.name) : entry.name;
    if (entry.isDirectory()) walk(path, out);
    else out.push(path);
  }
  return out;
}

describe('scripts/ci/e2e-areas.ts against the repository', () => {
  const files = walk('');
  const present = new Set(files);
  const specs = files.flatMap((path) => /^e2e\/([^/]+)\.spec\.ts$/.exec(path)?.[1] ?? []);
  const listed = AREA_RULES.flatMap((rule) => (typeof rule.run === 'string' ? [] : rule.run));
  const source = (path: string) => readFileSync(join(root, path), 'utf8');

  it('names only specs that exist, and never the campaign', () => {
    expect(specs.length).toBeGreaterThan(40);
    expect([...new Set(listed)].filter((name) => !specs.includes(name))).toEqual([]);
    expect([...ALWAYS_SPECS, ...FULL_ONLY_SPECS].filter((name) => !specs.includes(name))).toEqual([]);
    expect(listed.filter((name) => FULL_ONLY_SPECS.includes(name))).toEqual([]);
  });

  it('reaches every spec from at least one rule', () => {
    const reachable = new Set([...listed, ...ALWAYS_SPECS, ...FULL_ONLY_SPECS]);
    expect(specs.filter((name) => !reachable.has(name))).toEqual([]);
  });

  it.each([
    ['content/story/02-kapitel-2.story.json', 'campaign-handoffs', 'chapter-k2'],
    ['content/story/04-kapitel-4.story.json', 'campaign-handoffs', 'chapter-k4'],
    ['src/core/loop.ts', 'framerate', 'campaign-handoffs'],
    ['src/systems/cinematic/takeover.ts', 'cinematic', 'chapter-k4'],
    ['content/story/05-enden.story.json', 'campaign-endings', 'epilogue-resume'],
    ['content/story/03-kapitel-3.story.json', 'campaign-handoffs', 'chapter-k3'],
    ['src/core/save.ts', 'epilogue-resume', 'campaign-handoffs'],
    ['src/systems/photo/index.ts', 'photo', 'chapter-k4'],
    ['src/ui/touch.ts', 'cinematic', 'touch'],
    ['src/systems/combat/bosses.ts', 'chapter-k2', 'chapter-k3', 'touch-layout', 'epilogue-resume', 'forage'],
    ['src/ui/hud.ts', 'touch-layout', 'readability'],
  ])('selects the covering specs for the sibling change %s', (path, ...covering) => {
    const view = checkout(root);
    const result = selectE2e({ event: 'pull_request', changed: [path], repo: view });
    expect(result.mode === 'full' ? view.specs : result.specs).toEqual(expect.arrayContaining(['quick', ...covering]));
  });

  it('limits phone boss-band fixes to the covering specs and the shared checks', () => {
    const result = selectE2e({ event: 'pull_request', changed: ['src/ui/bossBand.ts'], repo: checkout(root) });
    expect(result).toMatchObject({ mode: 'selected', specs: ['quick', 'readability', 'smoke', 'touch', 'touch-layout'] });
  });

  it('leaves validation-only story and quest modules to Gates and the quick check', () => {
    const changed = ['src/systems/story/validate.ts', 'src/systems/story/validate-cli.ts',
      'src/systems/quests/validate.ts', 'src/systems/quests/validate-cli.ts'];
    expect(selectE2e({ event: 'pull_request', changed, repo: checkout(root) }))
      .toMatchObject({ mode: 'selected', specs: ['quick'] });
  });

  it('has no glob that matches nothing', () => {
    const stale = AREA_RULES.flatMap((rule) => rule.paths).filter((glob) => {
      const pattern = globToRegExp(glob);
      return !files.some((path) => pattern.test(path));
    });
    expect(stale).toEqual([]);
  });

  it('has a rule for every file of the game', () => {
    const unmapped = files.filter((path) => path.startsWith('src/') && !findRule(path));
    expect(unmapped, 'Add a rule for these paths to scripts/ci/e2e-areas.ts: the specs that cover them, or "full".').toEqual([]);
  });

  it('treats nothing that the game, its build or the hosted specs load as "none"', () => {
    const isNone = (path: string) => findRule(path)?.run === 'none';
    const loaded = new Set<string>(files.filter((path) => path.startsWith('public/')));
    const code = files.filter((path) => /\.(ts|mts|mjs)$/.test(path)
      && (/^e2e\/[^/]+\.spec\.ts$/.test(path) || path.startsWith('e2e/helpers/')
        || ['src/main.ts', 'vite.config.ts', 'playwright.config.ts'].includes(path)));
    const queue = [...code];
    const seen = new Set<string>();
    for (let path = queue.pop(); path; path = queue.pop()) {
      if (seen.has(path)) continue;
      seen.add(path);
      loaded.add(path);
      if (!/\.(ts|mts|mjs)$/.test(path)) continue;
      const text = source(path);
      for (const imported of relativeImports(path, text)) {
        const hit = [imported, `${imported}.ts`, `${imported}/index.ts`].find((candidate) => present.has(candidate));
        if (hit) queue.push(hit);
      }
      // import.meta.glob('/content/**/*.pack.json') and friends bundle whole directories.
      for (const match of text.matchAll(/import\.meta\.glob(?:<[^>]*>)?\(\s*['"]([^'"]+)['"]/g)) {
        const glob = match[1].startsWith('/') ? match[1].slice(1) : posix.normalize(posix.join(posix.dirname(path), match[1]));
        const pattern = globToRegExp(glob);
        for (const file of files) if (pattern.test(file)) queue.push(file);
      }
    }
    expect(loaded.size).toBeGreaterThan(300);
    expect([...loaded].filter(isNone)).toEqual([]);
  });

  it('selects the specs that read the save fixtures', () => {
    const real = checkout(root);
    const selection = selectE2e({ event: 'pull_request', changed: ['tests/fixtures/saves/v0.8.0.json', 'tests/core.test.ts'], repo: real });
    expect(selection.mode).toBe('selected');
    expect(selection.specs).toEqual(expect.arrayContaining(['smoke', 'chapter-prolog']));
    expect(selectE2e({ event: 'pull_request', changed: ['tests/fixtures/saves/v0.6.0.json'], repo: real }).specs).toContain('smoke');
  });

  it('loads outside files in specs only in ways the selection can follow', () => {
    // An import or `new URL('../x', import.meta.url)` is followed. A path relative to the working
    // directory (readFileSync('tests/…')) is not, and a change to that file would run no spec.
    const hosted = files.filter((path) => /^e2e\/[^/]+\.spec\.ts$/.test(path) || path.startsWith('e2e/helpers/'));
    const hidden = hosted.flatMap((path) => [...source(path).matchAll(/['"`](?:\.\/)?((?:tests|content|scripts|public|docs|src)\/[^'"`\s]*)['"`]/g)].map((match) => `${path}: ${match[1]}`));
    expect(hidden, 'Read these through new URL(..., import.meta.url) or an import.').toEqual([]);
  });

  it('runs fight specs for the shared character rig and the enemy models', () => {
    const specsFor = (path: string) => findRule(path)?.run;
    expect(specsFor('src/systems/characters/rig.ts')).toEqual(expect.arrayContaining(['combat', 'combat-variety', 'fun-combat', 'npc']));
    expect(specsFor('public/assets/models/chars/enemy.glb')).toEqual(expect.arrayContaining(['combat', 'combat-variety']));
    expect(specsFor('src/assets/manifests/enemies.ts')).toEqual(expect.arrayContaining(['combat', 'combat-variety']));
  });

  it('keeps the timing table in step with the specs', () => {
    expect(Object.keys(SPEC_MINUTES).filter((name) => !specs.includes(name))).toEqual([]);
  });
});

describe('spec timings', () => {
  it('sums a file including retries and names flaky tests', () => {
    const report = {
      suites: [{
        title: 'smoke.spec.ts',
        file: 'smoke.spec.ts',
        specs: [{ title: 'boots', line: 3, tests: [{ status: 'expected', results: [{ duration: 60_000, status: 'passed' }] }] }],
        suites: [{
          title: 'world',
          specs: [
            { title: 'walks | far', line: 9, tests: [{ status: 'flaky', results: [{ duration: 90_000, status: 'failed' }, { duration: 30_000, status: 'passed' }] }] },
            { title: 'skipped', line: 12, tests: [{ status: 'skipped', results: [] }] },
            { title: 'breaks', line: 15, tests: [{ status: 'unexpected', results: [{ duration: 6_000, status: 'failed' }] }] },
          ],
        }],
      }],
    };
    const timings = specTimings(report);
    expect(timings).toEqual([{ spec: 'smoke', minutes: 3.1, tests: 3, failed: 1, flaky: ['walks | far'], slowest: 'walks | far', slowestMinutes: 2 }]);
    expect(toTsv(timings)).toBe('smoke\t3.1\t3\t1\t1\twalks   far\t2\twalks   far\n');
    expect(specTimings({})).toEqual([]);
    expect(caseTimings(report)).toEqual({
      'smoke.spec.ts › boots': 1,
      'smoke.spec.ts › world › walks | far': 0.5,
    });
    const [file] = report.suites;
    expect(specTimings({ suites: [{ ...file, suites: [] }, { ...file, specs: [] }] })).toEqual(timings);
  });
});
