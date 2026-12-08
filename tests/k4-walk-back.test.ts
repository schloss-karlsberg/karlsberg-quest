/**
 * Chapter 4, the way back from the Westblick (playtest round 22, R22-14): k4_3 leads 300 m west to
 * the Kuppe and k4_4 the same road back to Soll at the Taleingang. The order of the two beats
 * stays (swapping them saves nothing, see the numbers below); after the view Laub offers the map
 * and the story makes the travel point beside the Baumagazin known, so the way back is one trip.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import chapter from '../content/story/04-kapitel-4.story.json';
import quests from '../content/quests/04-kapitel-4.quests.json';
import type { QuestFile } from '../src/rpg/types';
import type { Action, NpcAction, StoryFile } from '../src/systems/story/types';
import { pointById } from '../src/systems/travel/points';
import { actionHintText } from '../src/ui/actionLabel';
import { DEFAULT_BINDINGS } from '../src/player/input';
import { CAMPAIGN_WALKS } from '../src/systems/walk/campaign';
import { disposeTravel, setupTravel } from './travel-fixture';

const story = chapter as StoryFile;
const leg = (id: string) => CAMPAIGN_WALKS.find((walk) => walk.id === id)!;
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

const kuppe = (quests as QuestFile).quests.find((q) => q.id === 'q.k4.karren')!.objectives.find((o) => o.id === 'kuppe')!.where!;
const soll = story.beats.find((b) => b.id === 'k4_4')!.enter!.find((a): a is NpcAction => a.do === 'npc' && a.op === 'spawn' && a.npc === 'soll')!;
const sollAt = { x: soll.x!, z: soll.z! };
const tripod = pointById('taleingang')!;

describe('the walking between the Taleingang, the Kuppe and the Baumagazin', () => {
  const west = leg('k4-westblick').path.length;
  const back = leg('k4-magazin').path.length;
  const uphill = leg('k4-steinplatz').path.length;

  it('measures the legs a marker-following player walks', () => {
    expect(Math.round(west)).toBe(308);
    expect(Math.round(back)).toBe(333);
    expect(uphill).toBeGreaterThan(780);
    expect(uphill).toBeLessThan(830);
  });

  it('swapping the two beats would not save a metre: the Kuppe is a spur either way', () => {
    // Taleingang → Baumagazin next door → Kuppe → back past the Taleingang and up to the Ehrenhof
    const taleingang = leg('k4-westblick').path.pointAt(0);
    const toMagazin = dist(taleingang, sollAt);
    const swapped = toMagazin + back + (back - toMagazin + uphill);
    expect(Math.round(toMagazin)).toBe(59);
    expect(Math.abs(swapped - (west + back + uphill))).toBeLessThan(30);
    // and the longest leg of the chapter would grow from about 800 m to over a kilometre
    expect(back - toMagazin + uphill).toBeGreaterThan(1050);
  });

  it('with the map the way back is the last 53 m from the travel point to Soll', () => {
    expect(dist(tripod, kuppe)).toBeGreaterThan(290);
    expect(Math.round(dist(tripod, sollAt))).toBe(53);
    expect(dist(tripod, sollAt) / back).toBeLessThan(0.2);
  });
});

describe('Laub offers the map after the view from the Kuppe', () => {
  const exit = story.beats.find((b) => b.id === 'k4_3')!.exit!;
  const at = (match: (a: Action) => boolean) => exit.findIndex(match);

  it('makes the travel point known and says so, once the view is over and before the walk begins', () => {
    const returned = at((a) => a.do === 'shift' && a.to === '1796');
    const known = at((a) => a.do === 'cue' && a.id === 'travel:announce');
    const line = at((a) => a.do === 'say' && a.id === 'laub.k4.x.rueckweg');
    const tip = at((a) => a.do === 'toast' && a.action === 'map');
    const barks = at((a) => a.do === 'flag' && a.set['barks.quiet'] === false);
    expect(returned).toBeGreaterThan(0);
    expect([returned, known, line, tip, barks]).toEqual([...[returned, known, line, tip, barks]].sort((a, b) => a - b));
    expect(exit[known]).toMatchObject({ data: { point: 'taleingang' } });
    const said = exit[line] as Extract<Action, { do: 'say' }>;
    expect(said.text).toMatch(/Soll.*Taleingang.*Baumagazin.*Karte/);
    // the tip names the key (or the touch button) and the point by its name on the map
    const toast = exit[tip] as Extract<Action, { do: 'toast' }>;
    expect(toast.text).toContain('{key}');
    expect(toast.text).toContain(`„${tripod.name}“`);
    expect(toast.text).toContain('„Hinreisen“');
    // on touch the key is the map button itself: it is named once, not „Karte öffnet die Karte“
    for (const touchMode of [false, true]) {
      const shown = actionHintText(toast.text, { touchMode, bindings: DEFAULT_BINDINGS } as never, 'map');
      expect(shown.match(/Karte/g)?.length ?? 0, shown).toBeLessThanOrEqual(1);
      expect(shown, shown).not.toContain('{');
    }
    // the order of the story stays: the carts' echo, the view west, then Soll
    const ids = story.beats.map((b) => b.id);
    expect(ids.indexOf('k4_3')).toBe(ids.indexOf('k4_2') + 1);
    expect(ids.indexOf('k4_4')).toBe(ids.indexOf('k4_3') + 1);
  });
});

describe('the trip itself, in the travel system', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }));
  afterEach(() => {
    disposeTravel();
    vi.useRealTimers();
  });

  it('takes a player who never touched the tripod from the Kuppe to the Baumagazin in 1796', () => {
    const { hooks, events, player, shift, step } = setupTravel();
    shift('1796');
    player.teleport(kuppe.x + 2, kuppe.z + 1);
    step();
    // unknown: the map has no trip to offer
    expect(hooks.points().find((p) => p.id === 'taleingang')).toMatchObject({ known: false });
    expect(hooks.go('taleingang')).toBe(false);

    const cue = story.beats.find((b) => b.id === 'k4_3')!.exit!.find((a): a is Extract<Action, { do: 'cue' }> => a.do === 'cue' && a.id === 'travel:announce')!;
    events.emit('story:cue', { id: cue.id, data: cue.data });
    events.emit('story:cue', { id: cue.id, data: cue.data });
    expect(hooks.state().announced).toEqual(['taleingang']);
    expect(hooks.points().find((p) => p.id === 'taleingang')).toMatchObject({ known: true, activated: false });

    expect(hooks.mapBlock()).toBeNull();
    expect(hooks.go('taleingang')).toBe(true);
    vi.advanceTimersByTime(2000);
    step();
    expect(dist(player.position, tripod)).toBeLessThan(5);
    expect(dist(player.position, sollAt)).toBeLessThan(60);
    expect(dist(player.position, kuppe)).toBeGreaterThan(290);
  });

  it('leaves a point the player already knows alone and ignores a name that is no point', () => {
    const { hooks, events } = setupTravel();
    events.emit('story:cue', { id: 'travel:announce', data: { point: 'karlsbergquelle' } });
    events.emit('story:cue', { id: 'travel:announce', data: { point: 'nirgendwo' } });
    events.emit('story:cue', { id: 'travel:announce' });
    expect(hooks.state().announced).toEqual([]);
  });
});
