/** The generated sound clips: committed files, their credits, and loading with a fallback. */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { LicencesFile } from '../src/assets/types';
import { CLIPS, type ClipName, HOUND_CLIPS, SoundClips } from '../src/audio/clips';

const PUBLIC = path.resolve(__dirname, '../public');
const wanted = (Object.keys(CLIPS) as ClipName[])
  .flatMap((k) => Array.from({ length: CLIPS[k].takes }, (_, i) => `sfx/${CLIPS[k].dir}/${k}-${i + 1}`))
  .flatMap((f) => [`${f}.webm`, `${f}.m4a`]).sort();

/** A context that "decodes" a response into its URL, and refuses what `bad` matches. */
function setup(opus: boolean, bad = /$^/) {
  const fetchFn = vi.fn(async (url: string) => ({ ok: true, arrayBuffer: async () => url }));
  const decodeAudioData = vi.fn(async (url: string) => {
    if (bad.test(url)) throw new Error('not decodable');
    return { url };
  });
  const am: { ctx: unknown } = { ctx: { decodeAudioData } };
  const clips = new SoundClips(am as never, '/', fetchFn as never, () => opus);
  const take = (k: ClipName) => (clips.take(k) as unknown as { url: string } | null)?.url;
  return { am, clips, fetchFn, take };
}

describe('generated sound clips', () => {
  it('ships exactly the credited clips, all CC0 from MOSS-SoundEffect', () => {
    const sfx = fs.readdirSync(path.join(PUBLIC, 'sfx'), { recursive: true, withFileTypes: true })
      .filter((d) => d.isFile()).map((d) => path.relative(PUBLIC, path.join(d.parentPath, d.name)).split(path.sep).join('/')).sort();
    const { sounds = [] } = JSON.parse(fs.readFileSync(path.join(PUBLIC, 'assets/LICENSES.json'), 'utf8')) as LicencesFile;
    expect(sfx).toEqual(wanted);
    expect(sounds.flatMap((s) => s.files).sort()).toEqual(wanted);
    for (const s of sounds) expect(s).toMatchObject({ tool: 'MOSS-SoundEffect-v2.0 (OpenMOSS)', toolLicence: 'Apache-2.0', outputLicence: 'CC0-1.0' });
  });

  it('waits for the audio context, then loads each asked-for clip once and never repeats a take in a row', async () => {
    const { am, clips, fetchFn, take } = setup(true);
    const { ctx } = am;
    am.ctx = null;
    await clips.load(HOUND_CLIPS);
    expect(fetchFn).not.toHaveBeenCalled();
    expect(take('bark')).toBeUndefined();
    am.ctx = ctx;
    await clips.load(HOUND_CLIPS);
    await clips.load(['howl', 'bark']);
    expect(fetchFn).toHaveBeenCalledTimes(HOUND_CLIPS.reduce((n, k) => n + CLIPS[k].takes, 0));
    for (const k of HOUND_CLIPS) expect(take(k)).toMatch(new RegExp(`^/sfx/hounds/${k}-\\d\\.webm$`));
    expect(clips.has('fire')).toBe(false);
    let prev = take('howl');
    for (let i = 0; i < 6; i++) {
      const next = take('howl');
      expect(next).not.toBe(prev);
      prev = next;
    }
  });

  it('falls back to AAC, and to no clip when nothing decodes', async () => {
    const aac = setup(true, /webm$/);
    await aac.clips.load(['growl']);
    expect(aac.take('growl')).toMatch(/m4a$/);
    const none = setup(false, /./);
    await none.clips.load(['growl']);
    expect(none.take('growl')).toBeUndefined();
  });
});
