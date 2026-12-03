import { expect, it } from 'vitest';
import { DEFAULT_BINDINGS, type Action } from '../src/player/input';
import { keyLabel } from '../src/ui/settings';
import { legacyPrologueQuests } from '../src/core/legacy-prologue-quests';

const binding = (action: Action) => keyLabel(DEFAULT_BINDINGS[action][0]!);

function textFields(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(textFields);
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, child]) =>
    typeof child === 'string' && /^(text(_de)?|hint_de|prompt|summary_de)$/.test(key) ? [child] : textFields(child));
}

it('matches key instructions in dialogue, quest hints and Codex to the action they describe', () => {
  const sources = import.meta.glob('../content/{packs,quests,story}/[!9]*.json', { eager: true, import: 'default' });
  const instructions = [...Object.values(sources), legacyPrologueQuests].flatMap(textFields);
  const checks: [Action, RegExp][] = [
    ['fly', /fliegen Sie\. Taste (\w+)/g],
    ['scan', /Taste (\w+) \((?:Lokales Relief|VAT)\)/g],
    ['shift', /\b([A-Z]) (?:halten|drücken)(?=[:.,]|\b)|Halten Sie ([A-Z]), bevor|\b([A-Z]) \/ „Epoche“/g],
    ['map', /Karte verglichen\? ([A-Z])\./g],
    ['crouch', /\[(\w+)\]: Schleichen/g],
    ['prone', /\[(\w+)\]: Hinlegen/g],
    ['lantern', /\[(\w+)\]: Laterne/g],
    ['up', /Aufstehen: \[(\w+)\]/g],
    ['sprint', /Rennen: \[(\w+)\]/g],
    ['dodge', /\[(\w+)\] zur Seite/g],
  ];
  for (const [action, pattern] of checks) {
    const matches = instructions.filter((line) => action !== 'shift' || !/Kommissär, [A-Z] halten/.test(line))
      .flatMap((line) => [...line.matchAll(pattern)].map((match) => ({ line, key: match.slice(1).find(Boolean) })));
    expect(matches.length, action).toBeGreaterThan(0);
    for (const { line, key } of matches) expect(key, line).toBe(binding(action));
  }
  expect(instructions.flatMap((s) => [...s.matchAll(/Kommissär, ([A-Z]) halten|Halten Sie ([A-Z])\. Ich halte die Luft/g)])
    .map((m) => m[1] ?? m[2])).toEqual([binding('listen'), binding('listen')]);
});
