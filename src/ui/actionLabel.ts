import type { Action } from '../player/input';
import { touchName } from '../player/touchMap';
import { keyLabel } from './settings';

/** What `actionLabel` needs of the input (src/player/input.ts `Input` fits). */
export interface ActionLabelInput {
  touchMode: boolean;
  bindings?: Record<Action, string[]>;
}

/**
 * The text that names how to do `action`, for `{key}` in captions, toasts and prompts:
 * the key label of binding `slot` (or `fallback` code) on desktop, the touch button's German name
 * in touch mode (`touchName`; actions without a button keep the key label).
 */
export function actionLabel(input: ActionLabelInput, action: Action, slot = 0, fallback = ''): string {
  if (input.touchMode) {
    const name = touchName(action);
    if (name) return name;
  }
  const code = input.bindings?.[action]?.[slot] ?? fallback;
  return code ? keyLabel(code) : '';
}

/** Prefer a bound keyboard key for instructions, with the pointer binding as a fallback. */
export function bannlichtKey(input: ActionLabelInput): string {
  const keys = input.bindings?.bannlicht;
  const code = keys?.find((key) => !key.startsWith('Mouse')) ?? keys?.[0] ?? 'KeyG';
  return keyLabel(code);
}

/** A stick tutorial uses all four movement bindings on desktop. Its touch key routes it to the stick. */
export function storyPromptKey(input: ActionLabelInput, prompt: { action?: Action; key?: string | null }): string | null {
  if (!prompt.action || (input.touchMode && (prompt.action === 'forward' || prompt.action === 'sprint'))) {
    return prompt.key ?? null;
  }
  if (prompt.action === 'forward') {
    const directions = ['forward', 'left', 'back', 'right'] as const;
    return directions.map((action) => actionLabel(input, action)).filter(Boolean).join(' ');
  }
  return actionLabel(input, prompt.action);
}

/** The player's state an objective's „do X (key)“ step may already satisfy. */
export interface ObjectiveState {
  lanternLit?: boolean;
  stance?: string;
}

let objectiveState: () => ObjectiveState = () => ({});

/** The game registers where objective text reads the player's state (boot / the quests system). */
export function setObjectiveStateSource(source: () => ObjectiveState): void {
  objectiveState = source;
}

/**
 * A step the player has already done is left out of the line, with its joiner: with the lantern lit
 * „Am Parkzaun Laterne anzünden (L), Wollfetzen untersuchen“ reads „Am Parkzaun Wollfetzen
 * untersuchen“ (round thirteen R13-6: pressing L as told put the lantern out). „Laterne aus (L).“
 * with the lantern out and „Hinlegen (X), …“ lying down go the same way; crouching, „Geduckt (C)“
 * keeps its word and loses the key.
 */
export function dropDoneSteps(text: string, state: ObjectiveState): string {
  let out = text;
  if (state.lanternLit) out = out.replace(/(?:die )?Laterne anzünden \(\{lantern\}\)(?:,? (?:dann |und )?)?/g, '');
  // „Laterne aus (L).“ with the lantern already out: pressing L would light it
  if (state.lanternLit === false) out = out.replace(/(?:die )?Laterne (?:aus|löschen) \(\{lantern\}\)(?:[.,] ?| und )?/g, '');
  if (state.stance === 'prone') out = out.replace(/Hinlegen \(\{prone\}\)(?:,? (?:dann |und )?)?/g, '');
  // „Geduckt (C) am Rand“ while crouching: the word stays, the key that would stand up goes
  if (state.stance === 'crouch') out = out.replace(/ \(\{crouch\}\)/g, '');
  if (out === text) return text;
  out = out.replace(/\s{2,}/g, ' ').replace(/[,\s]+$/, '').trim();
  return out.charAt(0).toLocaleUpperCase('de') + out.slice(1);
}

/** Resolve a toast's bound action without treating touch buttons as physical keys. */
export function actionHintText(text: string, input: ActionLabelInput, action: Action): string {
  const key = actionLabel(input, action);
  return input.touchMode
    ? text.replace(/Halte \{key\}/g, () => `Halte „${key}“ gedrückt`)
      .replace(/\{key\} drücken/g, () => `„${key}“ antippen`)
      .replaceAll('{key}', () => `„${key}“`)
    : text.replace('{key}', () => key);
}

/** Convert the authored verb-and-key fragments before substituting the names of touch buttons. */
function touchObjectiveText(text: string): string {
  return text
    .replace(/\b(?:Schleichen|[Dd]ucken) \(\{crouch\}\)/g, '„{crouch}“ antippen')
    .replace(/\bGeduckt \(\{crouch\}\) /g, '„{crouch}“ antippen, dann ')
    .replace(/\b[Hh]inlegen \(\{prone\}\)/g, '„{prone}“ antippen')
    .replace(/(?:\bdie )?Laterne (?:anzünden|an) \(\{lantern\}\)/g, 'mit „{lantern}“ das Licht einschalten')
    .replace(/(?:\bdie )?Laterne (?:löschen|aus) \(\{lantern\}\)/g, 'mit „{lantern}“ das Licht löschen')
    .replace(/\bLaterne \(\{lantern\}\)/g, '„{lantern}“ antippen, falls sie brennt')
    .replace(/\bmit „\{lantern\}“/g, (copy, offset: number, source: string) =>
      offset === 0 || /[.!?] $/.test(source.slice(0, offset)) ? copy.replace('mit', 'Mit') : copy)
    .replace(/ \(\{listen\} halten\)/g, ' · „{listen}“ gedrückt halten')
    .replace(/ \(\{listen\}\)/g, ' mit „{listen}“')
    .replace(/Weich Hundesprüngen aus \(\{dodge\}\)/g, 'Bei einem Hundesprung „{dodge}“ antippen');
}

/** Resolve controls in authored objective text using the active input mode. */
export function objectiveInputText(text: string, shiftLabel: string, input: ActionLabelInput = { touchMode: false }, state: ObjectiveState = objectiveState()): string {
  const remaining = dropDoneSteps(text, state);
  const copy = input.touchMode ? touchObjectiveText(remaining) : remaining;
  return copy.replace(/\bQ drücken\b/g, () => input.touchMode ? `„${shiftLabel}“ antippen` : `${shiftLabel} drücken`)
    .replace(/\bQ\b(?: \/ „Epoche“)?/g, () => shiftLabel)
    .replace(/\{lantern\}/g, () => actionLabel(input, 'lantern', 0, 'KeyL'))
    .replace(/\{listen\}|\bE(?= halten\b)/g, () => actionLabel(input, 'listen', 0, 'KeyE'))
    .replace(/\{prone\}/g, () => actionLabel(input, 'prone', 0, 'KeyX'))
    .replace(/\{crouch\}/g, () => actionLabel(input, 'crouch', 0, 'KeyC'))
    .replace(/\{dodge\}/g, () => actionLabel(input, 'dodge', 0, 'Space'));
}
