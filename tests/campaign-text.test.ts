import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { collectLines, loadContent, prepareTtsText, speechFor } from '../scripts/voice/lib';
import { fillText } from '../src/content/triggers';
import { de } from '../src/i18n/de';
import { deContent } from '../src/i18n/de.content';
import { DEFAULT_BINDINGS } from '../src/player/input';
import { ENEMIES } from '../src/rpg/enemies';
import { ITEMS } from '../src/rpg/items';
import { textHash } from '../src/systems/story/dialogue/voiceManifest';
import { actionLabel, objectiveInputText } from '../src/ui/actionLabel';

type RecordValue = Record<string, unknown>;
const isRecord = (value: unknown): value is RecordValue =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

function* objects(value: unknown, path: string): Generator<[string, RecordValue]> {
  if (Array.isArray(value)) {
    for (const [index, child] of value.entries()) yield* objects(child, `${path}[${index}]`);
  } else if (isRecord(value)) {
    yield [path, value];
    for (const [key, child] of Object.entries(value)) yield* objects(child, `${path}.${key}`);
  }
}

const content = import.meta.glob<unknown>('/content/{story,quests,packs,cinematics,collectibles,examples,photo,routes,test}/*.json',
  { eager: true, import: 'default' });
const records = Object.entries(content).flatMap(([file, value]) => [...objects(value, file)]);
const lines = collectLines(loadContent('content'));
const dialogue = new Map(lines.map(line => [line.id, line]));
const published = [...records, ...objects([...ITEMS, ...ENEMIES], 'items and enemies')];
const displayField = /(?:_de$|^(?:text|caption|title|sub|prompt|message|toast|touch)$)/;
const texts: [string, string][] = [
  ...published.flatMap(([path, record]) => Object.entries(record).flatMap(([key, value]): [string, string][] =>
    displayField.test(key) && typeof value === 'string' ? [[`${path}.${key}`, value]] : [])),
  ...lines.map((line): [string, string] => [line.id, line.text]),
  ...Object.entries({ ...de, ...deContent }),
];

function germanQuotes(value: string): boolean {
  let outer = false;
  let inner = false;
  for (const char of value) {
    if (char === '„' && !outer) outer = true;
    else if (char === '‚' && outer && !inner) inner = true;
    else if (char === '‘' && inner) inner = false;
    else if (char === '“' && outer && !inner) outer = false;
    else if ('"„“‚‘”«»'.includes(char)) return false;
  }
  return !outer && !inner;
}

const normalizeLine = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

describe('campaign text authoring', () => {
  it('uses German quotes, dashes and ellipses in displayed prose', () => {
    const bad = texts.filter(([, value]) => !germanQuotes(value) || /\s-\s|\.{3}|\S…\p{Lu}/u.test(value));
    expect(bad).toEqual([]);
  });

  it('uses the glossary spellings and keeps the fictional dog name distinct from the weather', () => {
    const glossary = readFileSync('docs/design/glossary.md', 'utf8');
    const canonical = ['Bussole', 'Matthes’ Zeichen', 'Carlsluster Torhaus', 'Tschifflik-Terrasse', 'Karlsbergquelle',
      'Bärenzwinger', 'Bärenkästen', 'Nebellinge', 'Rauhreif', 'Raureif', 'Karlsberg Quest'];
    for (const term of canonical) {
      expect(glossary, term).toContain(term);
      expect(texts.some(([, value]) => value.includes(term)), term).toBe(true);
    }
    expect(texts.filter(([, value]) => /\b(?:Nebelinge?|Tschiflik|Karls[lL]uster Torhaus|Bären-Kästen|Mathes|Quirinius Laub)\b/.test(value))).toEqual([]);
  });

  it('enforces the authoring limit of 72 characters with the shipped control labels', () => {
    const objectives = records.flatMap(([path, value]): [string, string][] => {
      if (value.do === 'objective' && typeof value.text === 'string') return [[path, value.text]];
      if (/\.objectives\[\d+\]$/.test(path) && typeof value.text_de === 'string') return [[path, value.text_de]];
      return [];
    });
    expect(objectives.length).toBeGreaterThan(200);
    const bad = objectives.flatMap(([path, value]) => [false, true].flatMap(touchMode => {
      const input = { touchMode, bindings: DEFAULT_BINDINGS };
      const text = objectiveInputText(value, actionLabel(input, 'shift'), input);
      return [...text].length > 72 || /[{}]/.test(text) ? [[path, text]] : [];
    }));
    expect(bad).toEqual([]);
    const bindings = { ...DEFAULT_BINDINGS, listen: ['KeyF'], dodge: ['KeyR'] };
    expect(objectiveInputText('Q drücken. Dann lauschen ({listen} halten) und ausweichen ({dodge}).', 'Z', { touchMode: false, bindings }))
      .toBe('Z drücken. Dann lauschen (F halten) und ausweichen (R).');
    expect(objectiveInputText('Q drücken oder Q halten.', 'Epoche', { touchMode: true }))
      .toBe('Epoche antippen oder Epoche halten.');
  });

  it('the hunt catch at the Brunnen says why to follow the waymarks, within 72 characters', () => {
    // Round-ten playtest: „Wieder am Brunnen. Folge den Wegpunkten …“ said what, not why.
    const k4 = JSON.parse(readFileSync('content/story/04-kapitel-4.story.json', 'utf8')) as { beats: { id: string; wake?: { text?: string } }[] };
    const text = k4.beats.find((b) => b.id === 'k4_9')?.wake?.text ?? '';
    expect(text).toMatch(/Meute/);
    expect(text).toMatch(/Wegpunkt/);
    expect([...text].length).toBeLessThanOrEqual(72);
  });

  it('resolves dialogue templates with a name and with the default name', () => {
    const bad = lines.flatMap(({ id, text }) => ['Ada', ''].some(name =>
      /[{}]/.test(fillText(text, { name, year: null, fallbackName: 'Gast' }))) ? [id] : []);
    expect(bad).toEqual([]);
  });

  it('keeps captions on every authored story sound and the ending cues', async () => {
    const { t } = await import('../src/i18n');
    await import('../src/systems/story/strings');
    const sounds = records.filter(([, value]) => value.do === 'sound');
    expect(sounds.length).toBeGreaterThan(20);
    expect(sounds.filter(([, value]) => typeof value.caption !== 'string' || !/^\[\p{Lu}[^\]]+\]$/u.test(value.caption))).toEqual([]);
    for (const ending of ['museum', 'burn', 'keep']) expect(t(`story.end.sound.${ending}`)).toMatch(/^\[.+\]$/);
  });

  it('prevents repeated lines within a beat, including pack and authored dialogue', () => {
    const duplicates: string[] = [];
    for (const [file, chapter] of Object.entries(content)) {
      if (!isRecord(chapter) || !Array.isArray(chapter.beats)) continue;
      for (const beat of chapter.beats.filter(isRecord)) {
        const key = `${chapter.chapter}:${beat.id}`;
        const seen = new Map<string, string>();
        const recordLine = (id: string, text: string) => {
          const normalized = normalizeLine(text);
          const previous = seen.get(normalized);
          if (previous !== undefined && previous !== id) duplicates.push(`${key}: ${previous} and ${id}`);
          seen.set(normalized, id);
        };
        for (const [path, action] of objects(beat, file)) {
          if (action.do !== 'say') continue;
          const id = typeof action.id === 'string' ? action.id : typeof action.line === 'string' ? action.line : path;
          const text = typeof action.text === 'string' ? action.text : dialogue.get(id)?.text;
          if (text) recordLine(id, text);
        }
        for (const line of lines.filter(line => line.beats.includes(key))) recordLine(line.id, line.text);

        // The same stable ID can be a one-shot fallback in exit or in an alternate branch.
        // Running it twice in the same action list is a duplicate, even when the IDs match.
        for (const [path, node] of objects(beat, file)) {
          for (const value of Object.values(node)) {
            if (!Array.isArray(value)) continue;
            const ids = value.filter(isRecord).filter(action => action.do === 'say').map(action => action.id ?? action.line);
            const stable = ids.filter(Boolean);
            if (stable.length !== new Set(stable).size) duplicates.push(path);
          }
        }
      }
    }
    expect(duplicates).toEqual([]);
  });

  it('aligns named prompts with both sources of the tracked objective', () => {
    const read = (name: string) => texts.find(([path, value]) => path.endsWith('.prompt_de') && value === name);
    for (const [name, objective] of [
      ['Wollfetzen untersuchen', 'Am Parkzaun Laterne anzünden ({lantern}), Wollfetzen untersuchen'],
      ['Wachbuch lesen', 'Das Wachbuch am Wachhaus lesen'],
    ]) {
      expect(read(name!)).toBeDefined();
      expect(texts.filter(([path, value]) => path.includes('/content/story/') && value === objective).length).toBeGreaterThan(0);
      expect(texts.filter(([path, value]) => path.includes('/content/quests/') && value === objective)).toHaveLength(1);
    }
  });
});

it('keeps the shipped subtitle and speech hashes matched to each recording', () => {
  const manifest = JSON.parse(readFileSync('public/voice/manifest.json', 'utf8')) as {
    lines: Record<string, { textHash: string; speechHash: string }>;
  };
  const overrides = JSON.parse(readFileSync('scripts/voice/speech.json', 'utf8')) as Parameters<typeof speechFor>[1];
  const stale: string[] = [];
  const spokenWords = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  for (const [id, entry] of Object.entries(manifest.lines)) {
    const line = dialogue.get(id);
    if (!line || entry.textHash !== textHash(line.text)) {
      stale.push(id);
      continue;
    }
    const speech = speechFor(line, overrides);
    expect(textHash(speech.text ?? ''), id).toBe(entry.speechHash);
    expect(spokenWords(prepareTtsText(line.text) ?? ''), id).toBe(spokenWords(speech.text ?? ''));
  }
  // The runtime declines stale recordings for these changed or retired directions until the voice pass.
  expect(stale).toEqual(['laub.k1.enge', 'laub.k2.augen', 'laub.k2.gitter', 'laub.k2.sicher', 'laub.k2.sichern', 'laub.k3.draussen', 'laub.k3.jaguar', 'laub.k4.x.brecher', 'laub.k4.x.kuppe', 'laub.k4.x.relief']);
});

it('names the Strohmann’s weak spot once: in the voiced line when it stands up, not again in the offer before it (round 25)', () => {
  const quests = JSON.parse(readFileSync('content/quests/03-kapitel-3.quests.json', 'utf8')) as { quests: { id: string; offer?: { text: string }[] }[] };
  const offer = quests.quests.find((quest) => quest.id === 'q.k3.strohmann')!.offer!.map((line) => line.text).join(' ');
  const story = readFileSync('content/story/03-kapitel-3.story.json', 'utf8');
  expect(story).toContain('Am Rücken, wo die Garben gebunden sind!');
  expect(offer).not.toMatch(/Garben gebunden/);
});
