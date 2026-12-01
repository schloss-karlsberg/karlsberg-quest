/**
 * The conversation panel's advance hint (kq-mobile phone pass): „E weiter“ on desktop, „Tippen: weiter“
 * in touch mode (the Aktion button hides during a talk, R13-5), read at render time.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_BINDINGS } from '../src/player/input';
import { talkHintKey } from '../src/systems/npc/ui';

describe('conversation advance hint', () => {
  const input = { touchMode: false, bindings: structuredClone(DEFAULT_BINDINGS) };

  it('names the E key on desktop (the panel key, not the mouse interact binding)', () => {
    expect(talkHintKey({ ...input, touchMode: false })).toEqual({ label: 'E', touch: false });
    expect(talkHintKey(null)).toEqual({ label: 'E', touch: false });
  });

  it('asks for a tap on the panel in touch mode (the Aktion button hides in a talk), and follows a mode switch', () => {
    const live = { ...input };
    live.touchMode = true;
    expect(talkHintKey(live)).toEqual({ label: 'Tippen', touch: true });
    live.touchMode = false;
    expect(talkHintKey(live).label).toBe('E');
  });
});
