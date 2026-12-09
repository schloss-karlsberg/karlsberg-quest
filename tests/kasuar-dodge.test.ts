import { expect, it } from 'vitest';
import story from '../content/story/01-kapitel-1.story.json';
import quests from '../content/quests/01-kapitel-1.quests.json';
import { EventBus } from '../src/core/events';
import type { Input } from '../src/player/input';
import { Player } from '../src/player/player';
import { deriveStats } from '../src/rpg/stats';
import { headingOf } from '../src/systems/combat/rules';
import { CombatSim, type SimInput } from '../src/systems/combat/sim';
import { Menagerie, type MenagerieEvent } from '../src/systems/menagerie/logic';
import { grounds } from './campaign-wayfinding-fixture';

const dt = 1 / 60;
const errand = quests.quests.find((quest) => quest.id === 'q.k1.kasuar')!;
const cue = story.on.find((reaction) => reaction.id === 'kasuar-los')!.do
  .find((a) => 'data' in a && a.data?.animal === 'cassowary')!;
if (!('data' in cue) || !cue.data || typeof cue.data.x !== 'number' || typeof cue.data.z !== 'number') {
  throw new Error('Missing the authored cassowary spawn');
}
const home = { x: cue.data.x, z: cue.data.z };
const world = () => grounds('1789', true, undefined, false);

function attempt(ground: ReturnType<typeof world>, seed: number, obey: boolean) {
  const menagerie = new Menagerie({
    walkable: (x, z) => ground.collider.footprintAt(x, z) < 0 && !ground.collider.hits(x, z, 0.35) &&
      ground.water.depthInside(x, z) < 0 && ground.heightfield.slopeDeg(x, z) < 36,
  });
  const bird = menagerie.add({ id: `kasuar.${seed}`, kind: 'cassowary', ...home })[0]!;
  const stats = deriveStats({ level: 5, equipped: { weapon: 'item.stab.eisen', charms: [] }, talents: {} });
  const combat = new CombatSim({ heightAt: (x, z) => ground.heightAt(x, z) }, {}, {
    stats, gentle: false, reducedMotion: true, sweep: false, konter: false, waerme: false, dritter: false,
  });
  const player = new Player({
    heightAt: (x, z) => ground.heightAt(x, z),
    collide: (x, z, radius) => ground.collider.resolve(x, z, radius),
    waterDepth: (x, z) => ground.water.depthInside(x, z),
    bounds: () => ground.heightfield.bounds,
    coverAt: () => 0, surfaceAt: () => 'meadow', canFly: () => false,
  }, { isDown: () => false, wasPressed: () => false } as unknown as Input, new EventBus());
  const angle = -Math.PI / 3 + seed * Math.PI / 24;
  player.teleport(home.x + Math.cos(angle) * 7, home.z + Math.sin(angle) * 7);
  const startedAt = player.position.clone();
  let nextRoll = Infinity;
  let downUntil = 0;
  let lastDown = -Infinity;
  let restartedIn = Infinity;
  let dodgeCount = 0;
  let missCount = 0;
  let knockedDown = false;
  const log: MenagerieEvent[] = [];
  for (let tick = 0; tick < 60 * 34; tick++) {
    const now = tick * dt;
    const { x, y, z } = player.position;
    const yaw = headingOf(bird.x - x, bird.z - z);
    const dodgePressed = obey && now >= nextRoll && now - nextRoll < dt;
    const side = seed % 2 ? 1 : -1;
    const input: SimInput = { x, y, z, yaw, moveX: Math.cos(yaw) * side, moveZ: -Math.sin(yaw) * side,
      attackPressed: false, attackDown: false, bannPressed: false, dodgePressed, running: false, blocked: false,
      safe: null, era: '1789', time: 'day' };
    for (const action of combat.step(dt, input)) {
      if (action.type !== 'dodge') continue;
      dodgeCount++;
      player.impulse(action.vx, action.vz, action.dur);
    }
    player.update(dt);
    const encounter: Parameters<Menagerie['update']>[1] = {
      x: player.position.x, z: player.position.z, speed: player.stats.speed, stance: 'stand', lanternLit: false,
      lightRadius: 4, down: now < downUntil, training: errand.kind === 'side', dodgeInvulnerable: combat.dodgeInvulnerable,
    };
    for (const event of menagerie.update(dt, encounter)) {
      log.push(event);
      if (event.type === 'charge') {
        nextRoll = now + 0.4;
        if (knockedDown) restartedIn = Math.min(restartedIn, now - lastDown);
      }
      if (event.type === 'knockdown') {
        downUntil = now + event.seconds;
        lastDown = now;
        knockedDown = true;
      }
      if (event.type === 'miss') missCount++;
    }
    if ((obey && (knockedDown || missCount === 3)) || (!obey && restartedIn < Infinity)) break;
  }
  return { knockedDown, dodgeCount, missCount, restartedIn, charges: bird.charges, start: startedAt.toArray(), events: log.filter((e) => e.type !== 'step').map((e) => e.type) };
}

it('lets a visitor reacting after 0.4 seconds roll across the Kasuar charge in at least 13 of 15 trials', () => {
  const ground = world();
  const results = Array.from({ length: 15 }, (_, seed) => attempt(ground, seed, true));
  const finished = results.filter((r) => !r.knockedDown && r.missCount >= 3 && r.dodgeCount >= 3);
  expect(finished.length, JSON.stringify(results)).toBeGreaterThanOrEqual(13);
});

it('cues another charge within eight seconds of a knockdown during the errand', () => {
  const result = attempt(world(), 3, false);
  expect(result.knockedDown).toBe(true);
  expect(result.restartedIn).toBeLessThanOrEqual(8);
  expect(result.charges).toBeGreaterThanOrEqual(2);
});
