import { expect, it } from 'vitest';
import { endingChoiceKey, endingChoiceReady } from '../src/systems/story/endings/ui';

it('maps direction, keyboard activation and the bound interact key in the chooser', () => {
  for (const key of ['ArrowLeft', 'KeyA']) expect(endingChoiceKey(key, [])).toBe(-1);
  for (const key of ['ArrowRight', 'KeyD']) expect(endingChoiceKey(key, [])).toBe(1);
  for (const key of ['Enter', 'NumpadEnter', 'KeyE', 'KeyR']) expect(endingChoiceKey(key, ['KeyR'])).toBe('choose');
  expect(endingChoiceKey('Tab', [])).toBeNull();
  expect(endingChoiceKey('Escape', [])).toBeNull();
});

it('blocks all activation for the first 500 ms and while confirmation is open', () => {
  expect(endingChoiceReady(1000, 1499, false)).toBe(false);
  expect(endingChoiceReady(1000, 1500, false)).toBe(true);
  expect(endingChoiceReady(1000, 1800, true)).toBe(false);
});
