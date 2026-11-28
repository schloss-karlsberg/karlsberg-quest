import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ASSETS } from '../src/assets/manifest';
import { ASSET_BUDGET, type LicencesFile, OWN_WORK_SOURCE, checkManifest, ownWorkPath } from '../src/assets/types';

const REPO = path.resolve(__dirname, '..');
const ROOT = path.join(REPO, 'public/assets');
const licences = JSON.parse(fs.readFileSync(path.join(ROOT, 'LICENSES.json'), 'utf8')) as LicencesFile;

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]));
}

const hasGitCheckout = fs.existsSync(path.join(REPO, '.git'));
const ownWork = licences.assets.filter((r) => r.source.startsWith(OWN_WORK_SOURCE));

function checkOwnWorkFile(repo: string, file: string): void {
  const real = fs.realpathSync(path.join(repo, file));
  const art = path.join(fs.realpathSync(repo), 'art');
  if (!real.startsWith(art + path.sep)) throw new Error(`${file} resolves outside art/`);
  if (!fs.lstatSync(path.join(repo, file)).isFile()) throw new Error(`${file} is not a regular file`);
}

function checkTracked(repo: string, file: string): void {
  const entries = execFileSync('git', ['--literal-pathspecs', 'ls-files', '--stage', '-z', '--', file], {
    cwd: repo, encoding: 'utf8',
  });
  const tracked = entries.split('\0').some((entry) => {
    const tab = entry.indexOf('\t');
    if (tab === -1 || entry.slice(tab + 1) !== file) return false;
    const [mode, , stage] = entry.slice(0, tab).split(' ');
    return stage === '0' && (mode === '100644' || mode === '100755');
  });
  expect(tracked, `${file} is not tracked as a regular stage-0 file`).toBe(true);
}

function withGitFixture(run: (repo: string, file: string) => void): void {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'kq-own-work-'));
  try {
    execFileSync('git', ['init', '--quiet'], { cwd: repo });
    fs.mkdirSync(path.join(repo, 'art/weapons'), { recursive: true });
    run(repo, 'art/weapons/source.blend');
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
}

describe('asset manifest (CC0 pipeline)', () => {
  it('every entry has a CC0 licence record from an allowed site', () => {
    expect(checkManifest(ASSETS, licences)).toEqual([]);
  });

  it('every entry points at an existing file with the recorded size', () => {
    for (const e of ASSETS) {
      const f = path.join(ROOT, e.url);
      expect(fs.existsSync(f), e.url).toBe(true);
      expect(fs.statSync(f).size, `${e.id} bytes`).toBe(e.bytes);
    }
  });

  it('every art file in public/assets is listed in LICENSES.json (decoders under libs/ excepted)', () => {
    const listed = new Set(licences.assets.flatMap((r) => r.files));
    const libs = new Set((licences.libraries ?? []).flatMap((l) => l.files));
    for (const abs of walk(ROOT)) {
      const rel = path.relative(ROOT, abs).split(path.sep).join('/');
      if (rel === 'LICENSES.json' || rel.endsWith('.md') || rel.endsWith('.gitkeep')) continue;
      if (rel.startsWith('libs/')) expect(libs.has(rel), rel).toBe(true);
      else expect(listed.has(rel), `${rel} has no licence record`).toBe(true);
    }
  });

  it.each(['palace-plateau', 'castle-understory'])('credits the procedural %s geometry as own-work CC0', (id) => {
    const source = `src/systems/scenery/${id}.ts`;
    expect(licences.procedural).toContainEqual(expect.objectContaining({
      name: expect.stringContaining('FIKTION'),
      author: 'Karlsberg Quest',
      licence: 'CC0-1.0',
      source,
    }));
    expect(fs.existsSync(path.resolve(ROOT, '../..', source))).toBe(true);
  });

  it.each([
    OWN_WORK_SOURCE,
    OWN_WORK_SOURCE + 'art/../package.json',
    OWN_WORK_SOURCE + 'art/weapons/./source.blend',
    OWN_WORK_SOURCE + 'art/weapons//source.blend',
    OWN_WORK_SOURCE + 'art/source.blend',
    OWN_WORK_SOURCE + 'art/weapons/source.blend/',
    OWN_WORK_SOURCE + 'art/weapons/%2e%2e/source.blend',
    OWN_WORK_SOURCE + 'art/weapons/x%2Fsource.blend',
    OWN_WORK_SOURCE + 'art/weapons/source.blend?raw=1',
    OWN_WORK_SOURCE + 'art/weapons/source.blend#source',
    OWN_WORK_SOURCE.replace('github.com', 'github.com.example.org') + 'art/weapons/source.blend',
    OWN_WORK_SOURCE.replace('/main/', '/main-copy/') + 'art/weapons/source.blend',
  ])('checkManifest rejects own-work source %s', (source) => {
    const record = { ...ownWork[0]!, source };
    expect(checkManifest([], { policy: '', assets: [record] })).toContainEqual(
      expect.stringMatching(/not an allowed site/),
    );
  });

  it('own-work records (TASK-003) name regular source files inside art/', () => {
    expect(ownWork.length).toBeGreaterThan(0);
    for (const r of ownWork) {
      const file = ownWorkPath(r.source);
      expect(file, r.id).toBeDefined();
      checkOwnWorkFile(REPO, file!);
      expect(r.author.trim(), r.id).not.toBe('');
    }
  });

  it.skipIf(!hasGitCheckout)(
    'own-work source files are tracked (requires a Git checkout)', () => {
      for (const r of ownWork) checkTracked(REPO, ownWorkPath(r.source)!);
    },
  );

  it('rejects a directory and a symlink escape as own-work sources', () => {
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'kq-own-work-'));
    try {
      const track = path.join(repo, 'art/weapons');
      fs.mkdirSync(path.join(track, 'sources'), { recursive: true });
      fs.writeFileSync(path.join(repo, 'outside.blend'), '');
      fs.symlinkSync(path.join(repo, 'outside.blend'), path.join(track, 'escape.blend'));
      const file = 'art/weapons/source.blend';
      fs.writeFileSync(path.join(repo, file), '');

      expect(() => checkOwnWorkFile(repo, 'art/weapons/sources')).toThrow(/regular file/);
      expect(() => checkOwnWorkFile(repo, 'art/weapons/escape.blend')).toThrow(/outside art/);
      expect(() => checkOwnWorkFile(repo, file)).not.toThrow();
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });

  it.skipIf(!hasGitCheckout)('rejects an untracked own-work source (requires a Git checkout)', () => {
    withGitFixture((repo, file) => {
      fs.writeFileSync(path.join(repo, file), '');
      expect(() => checkTracked(repo, file)).toThrow(/not tracked/);
      execFileSync('git', ['add', '--', file], { cwd: repo });
      expect(() => checkTracked(repo, file)).not.toThrow();
    });
  });

  it.skipIf(!hasGitCheckout)('rejects an indexed symlink checked out as a regular file', () => {
    withGitFixture((repo, file) => {
      execFileSync('git', ['config', 'core.symlinks', 'false'], { cwd: repo });
      const blob = execFileSync('git', ['hash-object', '-w', '--stdin'], {
        cwd: repo, input: 'target.blend', encoding: 'utf8',
      }).trim();
      execFileSync('git', ['update-index', '--add', '--cacheinfo', `120000,${blob},${file}`], { cwd: repo });
      execFileSync('git', ['checkout-index', '--', file], { cwd: repo });

      expect(() => checkOwnWorkFile(repo, file)).not.toThrow();
      expect(() => checkTracked(repo, file)).toThrow(/not tracked/);
    });
  });

  it.skipIf(!hasGitCheckout)('rejects an untracked own-work source with a tracked child path', () => {
    withGitFixture((repo, file) => {
      const dir = path.join(repo, file);
      const child = `${file}/child.blend`;
      fs.mkdirSync(dir);
      fs.writeFileSync(path.join(repo, child), '');
      execFileSync('git', ['add', '--', child], { cwd: repo });
      fs.rmSync(dir, { recursive: true });
      fs.writeFileSync(dir, '');

      expect(() => checkOwnWorkFile(repo, file)).not.toThrow();
      expect(() => checkTracked(repo, file)).toThrow(/not tracked/);
    });
  });

  it('stays inside the download budgets (whole folder, first playable load)', () => {
    const total = walk(ROOT).reduce((s, f) => s + fs.statSync(f).size, 0);
    expect(total).toBeLessThan(ASSET_BUDGET.total);
    const core = ASSETS.filter((e) => e.area === 'core').reduce((s, e) => s + e.bytes, 0);
    expect(core).toBeLessThan(ASSET_BUDGET.core);
  });

  it('textures are browser formats (webp / ktx2), models are GLB', () => {
    for (const e of ASSETS) {
      if (e.kind === 'model') expect(e.url).toMatch(/\.glb$/);
      else expect(e.url).toMatch(/\.(webp|ktx2|png|jpg)$/);
    }
  });

  it('checkManifest catches missing records, foreign licences and bad sources', () => {
    const bad = checkManifest(
      [{ id: 'x.y', kind: 'texture', url: 'textures/x.webp', area: 'core', bytes: 1, licence: 'nope' }],
      { policy: '', assets: [{ id: 'r', name: 'R', author: 'A', source: 'https://example.com/r', licence: 'CC-BY-4.0', files: [], retrieved: '2026-01-01' }] },
    );
    expect(bad.join('\n')).toMatch(/texture options missing/);
    expect(bad.join('\n')).toMatch(/licence record 'nope' missing/);
    expect(bad.join('\n')).toMatch(/not an allowed site/);
    expect(bad.join('\n')).toMatch(/CC-BY-4.0 is not CC0/);
  });
});
