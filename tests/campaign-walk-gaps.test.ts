import { expect, it } from 'vitest';
import { STANCES } from '../src/player/stance';
import { CAMPAIGN_WALKS, CampaignRemarkCursor } from '../src/systems/walk/campaign';

const longWalks = [
  'k1-bleiche', 'k1-zwinger', 'k1-karlslust', 'k1-rondell',
  'k2-parkzaun', 'k2-allee', 'k2-orangerie', 'k2-wachhaus',
  'k3-ehrenhof', 'k3-garten', 'k3-zwinger', 'k3-heim',
  'k4-tal', 'k4-westblick', 'k4-magazin', 'k4-steinplatz', 'k4-brunnen', 'k4-zwinger',
];

it.each(longWalks)('%s offers a remark at least every 25 seconds on the route and straight to the marker', (id) => {
  const leg = CAMPAIGN_WALKS.find((walk) => walk.id === id)!;
  const start = leg.path.pointAt(0);
  const goal = leg.path.pointAt(leg.path.length);
  const direct = Math.hypot(goal.x - start.x, goal.z - start.z);
  const flags = leg.when ? { [leg.when.flag]: leg.when.set } : {};
  for (const straight of [false, true]) {
    const cursor = new CampaignRemarkCursor();
    const length = straight ? direct : leg.path.length;
    const duration = length / STANCES.stand.speed;
    const heard = [0];
    const dt = 0.1;
    for (let t = 0; t < duration; t += dt) {
      const fraction = t / duration;
      const position = straight
        ? { x: start.x + fraction * (goal.x - start.x), z: start.z + fraction * (goal.z - start.z) }
        : leg.path.pointAt(fraction * length);
      if (cursor.update(leg.beat, leg.era, position, flags, true)) heard.push(t);
    }
    heard.push(duration);
    const longest = Math.max(...heard.slice(1).map((t, i) => t - heard[i]!));
    expect(longest, straight ? 'straight to the marker' : 'on the drawn route').toBeLessThanOrEqual(25);
  }
});

it.each(['k2-parkzaun', 'k3-ehrenhof'])('%s catches up on missed remarks one walking slot at a time', (id) => {
  const cursor = new CampaignRemarkCursor();
  const leg = CAMPAIGN_WALKS.find((walk) => walk.id === id)!;
  const [first, second, third] = leg.remarks;
  const update = (s: number, quiet: boolean) => cursor.update(leg.beat, leg.era, leg.path.pointAt(s), {}, quiet);
  let s = first!.at - 1;
  expect(update(s, true)).toBeUndefined();
  s += 2;
  expect(update(s, false)).toBeUndefined();
  const spoken: string[] = [];
  for (; s < second!.at; s++) {
    const heard = update(s, true);
    if (heard) spoken.push(heard.id);
  }
  expect(spoken).toEqual([]);
  expect(update(s, true)?.id).toBe(first!.line);
  for (; s < third!.at; s++) expect(update(s, true)).toBeUndefined();
  expect(update(s, true)?.id).toBe(second!.line);
});

it('drops the final deferred remark at the end of the leg', () => {
  const cursor = new CampaignRemarkCursor();
  const leg = CAMPAIGN_WALKS.find(({ id }) => id === 'k3-garten')!;
  const last = leg.remarks.at(-1)!;
  const update = (s: number, quiet: boolean) => cursor.update(leg.beat, leg.era, leg.path.pointAt(s), {}, quiet);
  expect(update(last.at - 1, true)).toBeUndefined();
  for (let s = last.at + 1; s < leg.path.length; s++) expect(update(s, false)).toBeUndefined();
  expect(update(leg.path.length, true)).toBeUndefined();
});

it('retires the Wachhaus remarks in the arrival circle, before the player reaches the fire', () => {
  const cursor = new CampaignRemarkCursor();
  const leg = CAMPAIGN_WALKS.find(({ id }) => id === 'k2-wachhaus')!;
  const update = (s: number, quiet: boolean) => cursor.update(leg.beat, leg.era, leg.path.pointAt(s), {}, quiet);
  const last = leg.remarks.at(-1)!;
  for (let s = last.at - 1; s <= leg.path.length - 27; s++) expect(update(s, false)).toBeUndefined();
  expect(update(leg.path.length - 25, true)).toBeUndefined();
  for (let s = leg.path.length - 26; s > last.at - 10; s--) expect(update(s, true)).toBeUndefined();
  for (let s = last.at - 10; s <= leg.path.length; s++) expect(update(s, true)).toBeUndefined();
});

it('does not narrate the ground skipped by fast travel or by a reload', () => {
  const cursor = new CampaignRemarkCursor();
  const leg = CAMPAIGN_WALKS.find(({ id }) => id === 'k4-tal')!;
  expect(cursor.update(leg.beat, leg.era, leg.path.pointAt(0), {}, true)).toBeUndefined();
  expect(cursor.update(leg.beat, leg.era, leg.path.pointAt(leg.path.length), {}, true)).toBeUndefined();
  cursor.reset();
  expect(cursor.update(leg.beat, leg.era, leg.path.pointAt(leg.path.length), {}, true)).toBeUndefined();
});

it('keeps heard remarks silent across a checkpoint retry', () => {
  const cursor = new CampaignRemarkCursor();
  const leg = CAMPAIGN_WALKS.find(({ id }) => id === 'k2-parkzaun')!;
  const update = (s: number) => cursor.update(leg.beat, leg.era, leg.path.pointAt(s), {}, true);
  const first = leg.remarks[0]!;
  expect(update(first.at - 1)).toBeUndefined();
  expect(update(first.at + 1)?.id).toBe(first.line);
  cursor.reset();
  expect(update(first.at - 1)).toBeUndefined();
  expect(update(first.at + 1)).toBeUndefined();
});
