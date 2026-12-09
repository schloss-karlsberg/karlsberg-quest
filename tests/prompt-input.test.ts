import { afterEach, expect, it, vi } from 'vitest';
import { fillText } from '../src/content/triggers';
import type { Action as InputAction } from '../src/player/input';
import { DEFAULT_BINDINGS } from '../src/player/input';
import { TOUCH_BUTTON_ACTIONS, touchPromptIcon } from '../src/player/touchMap';
import { hasString, t, tInput } from '../src/i18n';
import '../src/systems/chronik/strings';
import '../src/systems/combat/strings';
import '../src/systems/fx/strings';
import '../src/systems/quests/strings';
import '../src/systems/tools/strings';
import { growlHintText } from '../src/systems/hunt/alertMeter';
import { cutHintText } from '../src/systems/forage';
import '../src/systems/court/strings';
import '../src/systems/hunt/strings';
import '../src/systems/menagerie/strings';
import '../src/systems/npc';
import '../src/systems/scenery/strings';
import '../src/systems/story/strings';
import '../src/systems/animals';
import '../src/systems/quelle';
import { FLASCHEN_DE } from '../src/systems/flaschen/strings';
import { FESTSAAL_LABELS } from '../src/systems/interiors/festsaal';
import { storiesInPlay, loadBundledStories } from '../src/systems/story/stories';
import type { Action, PromptAction } from '../src/systems/story/types';
import { actionHintText, actionLabel, objectiveInputText } from '../src/ui/actionLabel';
import { playerFixture } from './player-fixture';

afterEach(() => vi.unstubAllGlobals());

const controlPlaceholders = /\{(?:key|control|interact|lantern|crouch|prone|listen|dodge)\}/;
const duplicateControl = /(?<![\p{L}\p{N}])([\p{L}\p{N}]+)(?:\s+\p{L}+)?\s+\(\1(?:[\s)]|$)/iu;
const touchInput = { touchMode: true };
// Touch button names stand without quotes.
const quotedControl = /„(?:Hieb|Ausweichen|Bannlicht|Aktion|Ducken|Hinlegen|Laterne)“|„Epoche“ (?=antippen|halten)/;

it('resolves shipped player-facing templates on keyboard and touch', () => {
  const shipped = import.meta.glob(['/content/credits.json', '/content/{cinematics,collectibles,packs,party,photo,quests,routes,story}/**/*.json'],
    { eager: true, import: 'default' });
  expect(shipped).toHaveProperty('/content/story/00-tour.story.json');
  const unresolved: string[] = [];
  for (const [file, data] of Object.entries(shipped)) {
    if (/\/99-test\./.test(file)) continue;
    for (const touchMode of [false, true]) {
      const input = { touchMode, bindings: DEFAULT_BINDINGS };
      const shift = actionLabel(input, 'shift');
      function visit(value: unknown, path: string[], context: Record<string, unknown> = {}) {
        const field = path.at(-1);
        if (typeof value === 'string') {
          // Legacy case templates are no longer rendered in the journal. Check their
          // authored blanks against the template, too.
          const blanks = field === 'text_de' && Array.isArray(context.blanks) ? context.blanks as { id: string }[] : [];
          let text = value;
          for (const { id } of blanks) text = text.replaceAll(`{${id}}`, '…');
          if ((context.do === 'objective' || context.do === 'toast' && context.action === undefined) && field === 'text' ||
            (context.do === 'choice' && field === 'note') ||
            file.includes('/quests/') && (field === 'text_de' || field === 'hint_de')) {
            text = objectiveInputText(text, shift, input);
          } else if (context.do === 'toast' && field === 'text' && typeof context.action === 'string') {
            text = actionHintText(text, input, context.action as InputAction);
          } else if (context.do === 'say' || typeof context.speaker === 'string' && field === 'text_de') {
            text = fillText(text, { name: 'Mara', year: 2026 });
          }
          if (touchMode && controlPlaceholders.test(value) && duplicateControl.test(text)) unresolved.push(`Duplicate control in ${file} ${path.join('.')}: ${text}`);
          if (touchMode && quotedControl.test(text)) unresolved.push(`Quoted touch control in ${file} ${path.join('.')}: ${text}`);
          if (/\{[^{}]+\}/.test(text)) unresolved.push(`${file} ${path.join('.')} ${touchMode ? 'touch' : 'keyboard'}: ${text}`);
        } else if (Array.isArray(value)) {
          value.forEach((child, i) => visit(child, [...path, String(i)], context));
        } else if (value && typeof value === 'object') {
          const record = value as Record<string, unknown>;
          const owner = field === 'text_by_era' ? context : record;
          for (const [key, child] of Object.entries(record)) visit(child, [...path, key], owner);
        }
      }
      visit(data, []);
    }
  }
  expect(unresolved).toEqual([]);
  expect(touchPromptIcon('Relief', 'VAT wählen')).toBe('relief');
});

const prompts = (actions: Action[] | undefined): PromptAction[] =>
  (actions ?? []).filter((action): action is PromptAction => action.do === 'prompt');
const authored = storiesInPlay(loadBundledStories(), new URLSearchParams()).flatMap((story) => [
  ...prompts(story.leave), ...story.on?.flatMap(({ do: actions }) => prompts(actions)) ?? [],
  ...story.beats.flatMap((beat) => [
    ...prompts(beat.enter), ...prompts(beat.exit),
    ...beat.on?.flatMap(({ do: actions }) => prompts(actions)) ?? [],
  ]),
]).filter((prompt) => prompt.key || prompt.action);

const defaultKey = (code: string) => code === 'ShiftLeft' ? 'Umschalt' : code.replace(/^Key/, '');
const heldKeys = new Set(['W A S D', 'Umschalt']);
const namesHold = (text: string) => /\b(?:gedrückt )?halten\b/i.test(text);

it.each(authored)('matches the input gesture for the story prompt $text', (prompt) => {
  const key = prompt.key ?? defaultKey(DEFAULT_BINDINGS[prompt.action!][0]!);
  expect(namesHold(prompt.text ?? '')).toBe(heldKeys.has(key));
  if (prompt.touch) expect(namesHold(prompt.touch)).toBe(false);
  if (!heldKeys.has(key) && key !== 'Maus') {
    expect(Object.values(DEFAULT_BINDINGS).flat().map(defaultKey)).toContain(key);
  }
});

it.each([
  ['crouch', 'KeyC', 'crouch'],
  ['prone', 'KeyX', 'prone'],
] as const)('accepts a keyboard and touch tap or hold for %s exactly once', (action, code, stance) => {
  const { input, win, player, step } = playerFixture();
  const key = (type: string, repeat = false) => win.dispatchEvent(
    Object.assign(new Event(type), { code, repeat, shiftKey: false }));
  player.frozen = true;
  expect(player.canChangeStance()).toBe(false);
  player.frozen = false;
  expect(player.canChangeStance()).toBe(true);
  key('keydown');
  key('keyup'); // Both edges land before the next fixed update.
  step();
  expect(player.stance).toBe(stance);
  key('keydown');
  step(20);
  key('keydown', true);
  step(20);
  expect(player.stance).toBe('stand');
  key('keyup');

  const actions = TOUCH_BUTTON_ACTIONS[action];
  for (const virtual of actions) input.press(virtual, true);
  for (const virtual of actions) input.press(virtual, false);
  step();
  expect(player.stance).toBe(stance);
  for (const virtual of actions) input.press(virtual, true);
  step(40);
  for (const virtual of actions) input.press(virtual, false);
  expect(player.stance).toBe('stand');
});

it('names the finale controls on both keyboards and touch', () => {
  const objective = 'Hinlegen ({prone}) und die Laterne an ({lantern}). Nicht weglaufen';
  expect(objectiveInputText(objective, 'Q')).toBe('Hinlegen (X) und die Laterne an (L). Nicht weglaufen');
  expect(objectiveInputText(objective, 'Epoche', { touchMode: true }))
    .toBe('Hinlegen antippen und Laterne einschalten. Nicht weglaufen');
});

const runtimeHold = ['chronik.prompt.listen', 'chronik.prompt.both', 'action.regroup.hold', 'court.inspect.prompt'];
const runtimeTap = [
  'animals.hint.nut.touch', 'bauwagen.examine', 'chronik.prompt.examine',
  'chronik.prompt.dark', 'chronik.prompt.light', 'chronik.prompt.scan.1',
  'chronik.prompt.scan.2', 'chronik.prompt.scan.3',
  'hunt.kennel.prompt', 'hunt.finale.prompt.fly', 'hunt.finale.prompt.prone',
  'hunt.finale.prompt.lantern', 'menagerie.cassowary.lead', 'npc.prompt',
  'npc.prompt.handIn', 'quelle.touch', 'story.shift.backPast', 'story.shift.toPresent',
];
it.each([...runtimeHold, ...runtimeTap])('matches the named input gesture of %s', (label) => {
  expect(hasString(label)).toBe(true);
  expect(namesHold(t(label, { name: 'Hanne' }))).toBe(runtimeHold.includes(label));
});
it.each(Object.values(FESTSAAL_LABELS).concat(FLASCHEN_DE.prompt))('uses a tap for %s', (text) => {
  expect(namesHold(text)).toBe(false);
});
it.each(['fly.prompt', 'fly.prompt.touch'])('distinguishes the landing tap from movement holds in %s', (label) => {
  const [landing, ...movement] = t(label).split(' · ');
  expect(namesHold(landing!)).toBe(false);
  expect(namesHold(movement.join(' '))).toBe(true);
});

// The key is generic in a string table, so bind it to the action of its production caller.
const touchKeyActions: Record<string, InputAction | null> = {
  'ui.keys.scan.reverse': 'scan',
  'ui.keys.scan.reverseOnly': 'scan',
  'settings.keys.remove': null, // the binding editor names the physical key being removed
  'scan.exit': 'scan',
  'tools.measure.hint.end': 'measure',
  'quest.combat.bannlicht': 'bannlicht',
  'animals.hint.nut': 'throw',
  'menagerie.cassowary.dodge': 'dodge',
  'combat.tut.dodge': 'dodge',
  'combat.tut.dodge.reminder': 'dodge',
  'combat.tut.dodge.area': 'dodge',
  'combat.tut.dodge.ranged': 'dodge',
  'combat.tut.quaderwurf': 'dodge',
  'story.finale.stand.touch': 'prone',
  'combat.bannFirst': 'bannlicht',
  'combat.bannBook': 'bannlicht',
  'combat.foliant.lesson': 'attack',
  'combat.ward': 'bannlicht',
  'combat.skill.unlock': 'skill1',
  'fx.smoke.hint': 'crouch',
  'fx.smoke.hintTouch': 'crouch',
  'forage.hint.throw': 'throw',
  'forage.hint.cut': 'attack',
  // round 22: a find without a page names the way to the Codex (Pause button on touch)
  'chronik.noted': 'pause',
};
const runtimeCopy = {
  'menagerie.cassowary.dodge': () => t('menagerie.cassowary.dodgeTouch'),
  'combat.foliant.lesson': () => t('combat.foliant.lesson.touch'),
  'fx.smoke.hint': () => t('fx.smoke.hintTouch', { key: actionLabel(touchInput, 'crouch') }),
  'forage.hint.cut': () => cutHintText(touchInput),
  'hunt.meter.hint': () => growlHintText(touchInput, false),
  'hunt.meter.hint.lit': () => growlHintText(touchInput, true),
  'chronik.noted': () => t('chronik.noted', { title: 'Der Zaun', key: actionLabel(touchInput, 'pause') }),
} as Record<string, () => string>;

const tableText = Object.values(import.meta.glob<string>([
  '/src/**/strings.ts', '/src/i18n/de*.ts', '/src/systems/animals/index.ts',
], { eager: true, query: '?raw', import: 'default' }))
  .flatMap((source) => [...source.matchAll(/^\s*'([\w.]+)': '([^\n]*\{(?:key|control|interact|lantern|crouch|prone|listen|dodge)\}[^\n]*)',?$/gm)]
    .map(([, id, text]) => ({ id: id!, text: text! })));

it.each(tableText)('names the touch control once in $id', ({ id, text }) => {
  if (text.includes('{key}')) expect(touchKeyActions).toHaveProperty([id]);
  const action = touchKeyActions[id];
  const key = action ? actionLabel(touchInput, action) : 'A';
  const rendered = runtimeCopy[id]?.() ?? tInput(id, true, {
    key, name: 'Ausfall', desc: '',
    control: tInput('quest.combat.bannlicht', true, { key: actionLabel(touchInput, 'bannlicht') }),
    interact: actionLabel(touchInput, 'listen'),
    lantern: actionLabel(touchInput, 'lantern'),
    crouch: actionLabel(touchInput, 'crouch'),
  });
  expect(rendered).not.toBe(t('common.missingText'));
  expect(rendered).not.toMatch(duplicateControl);
  expect(rendered).not.toMatch(quotedControl);
});

it('names the touch era button without quotes in the shipped Parkzaun direction', () => {
  const k2 = storiesInPlay(loadBundledStories(), new URLSearchParams()).find(({ chapter }) => chapter === 'k2')!;
  const beat = k2.beats.find(({ id }) => id === 'k2_1')!;
  const prompt = beat.on!.find(({ id }) => id === 'k2_1-heim-a')!.do[0]!;
  if (prompt.do !== 'objective') throw new Error('Missing Parkzaun direction');
  expect(objectiveInputText(prompt.text!, 'Epoche', touchInput)).toContain('Epoche antippen');
  expect(objectiveInputText(prompt.text!, 'Epoche', touchInput)).not.toContain('„Epoche“');
});
