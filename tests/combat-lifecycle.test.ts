import { describe, expect, it } from 'vitest';
import { createInitialState, deserializeState, serializeState } from '../src/core/state';
import type { EnemyGroupState } from '../src/rpg/types';
import { BAUMAGAZIN_WAVE } from '../src/systems/combat/packs';
import { CombatSim, type SimEvent, type SimInput } from '../src/systems/combat/sim';
import { upsertGroup } from '../src/systems/combat/rules';
import { contentEncounters } from './combat-encounters';

const DT = 1 / 60;
const input: SimInput = {
  x: 0, y: 0, z: 0, yaw: 0, moveX: 0, moveZ: 0,
  attackDown: false, attackPressed: false, dodgePressed: false, bannPressed: false,
  running: false, blocked: false, noDodge: false, safe: null, era: '1789', time: 'night',
};

const scripted = contentEncounters();

describe('scripted encounter retries', () => {
  it.each(scripted)('$id keeps defeated members out after knockout, era shift and Continue', ({ enc }) => {
    const state = createInitialState();
    const sim = new CombatSim({ heightAt: () => 0 }, {}, undefined, state.flags);
    const location = { x: enc.field?.x || 0, z: enc.field?.z || 0 };
    const request = {
      ...enc.extra, group: enc.group!, kind: enc.kind, count: enc.count, tier: enc.tier,
      era: enc.era as EnemyGroupState['era'], ...location,
    };
    upsertGroup(sim.groups, request);
    const at = { ...input, ...location, era: request.era };
    const sync = () => sim.sync(at.era, at.time, at.x, at.z);
    const escorts = () => sim.live().filter((e) => e.escort);
    const primary = () => sim.live().filter((e) => !e.add);
    sync();
    if (request.group === BAUMAGAZIN_WAVE) {
      for (let frame = 0; frame < 361; frame++) sim.step(DT, at);
    }
    const original = primary().length;
    expect(original).toBeGreaterThan(0);
    const company = escorts().length;
    const escort = escorts()[0];
    if (escort) expect(sim.killNow(escort.id)).toBe(1);
    // At the Wachhaus, the playtest killed the escort with both opening Irrlichter alive.
    if (request.group !== 'k2.wache') expect(sim.killNow(primary()[0]!.id)).toBe(1);
    const group = sim.groups[request.group]!;
    const expectedPrimary = original - group.killed;
    const expectedCompany = expectedPrimary === 0 ? 0 : company - Number(!!escort);
    const check = () => {
      expect(primary()).toHaveLength(expectedPrimary);
      expect(escorts()).toHaveLength(expectedCompany);
    };

    sim.hurtPlayer(10_000, 'test', location);
    expect(sim.step(DT, at)).toContainEqual(expect.objectContaining({ type: 'died' }));
    sim.dematerialise();
    const other = at.era === 'today' ? '1789' : 'today';
    sim.sync(other, at.time, at.x, at.z);
    expect(sim.live()).toEqual([]);
    sim.restore();
    // The resumed beat or quest can re-declare the same group.
    upsertGroup(sim.groups, request);
    sync();
    check();
    sim.dematerialise();
    sim.sync(other, at.time, at.x, at.z);
    sync();
    check();

    state.systems.combat = { groups: sim.groups, hp: 100, stamina: 100, bann: 1, deaths: 1 };
    const saved = deserializeState(serializeState(state));
    sim.loadGroups(saved.systems.combat!.groups, saved.flags);
    upsertGroup(sim.groups, request);
    sync();
    check();

    sim.loadGroups(structuredClone(saved.systems.combat!.groups), {});
    upsertGroup(sim.groups, request);
    sync();
    expect(primary()).toHaveLength(expectedPrimary);
    // Older and current saves only store the objective's primary kills.
    expect(escorts()).toHaveLength(expectedPrimary > 0 ? company : 0);
  });

  it('does not bring back a defeated second-wave member or double the survivors', () => {
    const state = createInitialState();
    const sim = new CombatSim({ heightAt: () => 0 }, {}, undefined, state.flags);
    const group = sim.spawnAt('irrlicht', 0, 0, { group: 'wave', era: input.era, count: 3 })!;
    group.aggro = true;
    group.escorts = [];
    group.wave = [{ kind: 'nebelling', n: 2 }];
    sim.p.god = true;
    const waves = () => sim.live().filter((e) => e.wave);
    const fight = () => {
      const announced: number[] = [];
      for (let i = 0; i < 960; i++) {
        for (const event of sim.step(DT, input)) if (event.type === 'waveIncoming') announced.push(event.n);
      }
      return announced;
    };
    expect(fight()).toEqual([2]);
    expect(waves()).toHaveLength(2);
    expect(sim.killNow(waves()[0]!.id)).toBe(1);
    sim.dematerialise();
    expect(fight()).toEqual([1]);
    expect(waves()).toHaveLength(1);
    expect(sim.groups.wave?.killed).toBe(0);
    expect(sim.killNow(waves()[0]!.id)).toBe(1);
    state.systems.combat = { groups: sim.groups, hp: 100, stamina: 100, bann: 1, deaths: 0 };
    const saved = deserializeState(serializeState(state));
    sim.loadGroups(saved.systems.combat!.groups, saved.flags);
    expect(fight()).toEqual([]);
    expect(waves()).toHaveLength(0);
    // Resetting the encounter starts a fresh attempt.
    sim.despawn('wave');
    upsertGroup(sim.groups, group);
    expect(fight()).toEqual([2]);
    expect(waves()).toHaveLength(2);
  });
});

describe('combat encounter lifecycle', () => {
  it.each(['despawn', 'dematerialise'] as const)('%s clears the encounter’s airborne attack', (remove) => {
    const sim = new CombatSim({ heightAt: () => 0 }, {});
    const caster = sim.spawnAt('irrlicht', 0, -8, { group: 'caster', era: input.era })!;
    caster.time = 'night';
    const bystander = sim.spawnAt('irrlicht', 0, 8, { group: 'bystander', era: input.era })!;
    sim.sync(input.era, input.time, input.x, input.z);
    // Start both at the end of their windups so the shared attack cadence cannot stagger the shots.
    for (const enemy of sim.live()) {
      enemy.state = 'windup';
      enemy.attack = enemy.def.attacks[0]!;
      enemy.windup = enemy.attack.telegraph;
      enemy.t = enemy.windup;
    }
    sim.step(DT, input);
    const casterId = sim.live().find((enemy) => enemy.group === caster.group)!.id;
    const bystanderId = sim.live().find((enemy) => enemy.group === bystander.group)!.id;
    const removed = sim.projectiles.find((shot) => shot.owner === casterId);
    const surviving = sim.projectiles.find((shot) => shot.owner === bystanderId);
    expect(removed).toBeDefined();
    expect(surviving).toBeDefined();

    sim[remove](caster.group);
    expect(sim.live().map((enemy) => enemy.group)).toEqual(['bystander']);
    expect(sim.groups[caster.group]).toBe(remove === 'despawn' ? undefined : caster);
    expect(sim.projectiles.map((shot) => shot.id)).toEqual([surviving!.id]);

    // Stay in the line of fire. Daytime keeps the dematerialised caster from respawning.
    const events: SimEvent[] = [];
    for (let n = 0; n < 90; n++) events.push(...sim.step(DT, { ...input, time: 'day' }));
    expect(events).toContainEqual(expect.objectContaining({ type: 'impact', p: expect.objectContaining({ id: surviving!.id }), hitPlayer: true }));
    expect(events.filter((event) => event.type === 'playerHit')).toEqual([expect.objectContaining({ src: bystanderId })]);
    expect(events).not.toContainEqual(expect.objectContaining({ type: 'impact', p: expect.objectContaining({ id: removed!.id }) }));
  });

  it.each(['despawn', 'dematerialise', 'despawn all'] as const)('%s cancels a pack’s pending falling stone', (remove) => {
    const sim = new CombatSim({ heightAt: () => 0 }, {});
    const stoneInput = { ...input, era: '1796' };
    const pack = sim.spawnAt('grusling', 0, -8, { group: 'pack', era: stoneInput.era, count: 4 })!;
    pack.time = 'night';
    sim.p.god = true;
    sim.step(DT, stoneInput);
    sim.live().find((enemy) => enemy.group === pack.group)!.engaged = true;
    for (let n = 0; n < 720 && !sim.hazards.length; n++) sim.step(DT, stoneInput);
    expect(sim.hazards).toHaveLength(1);
    const hazard = sim.hazards[0]!;
    expect(hazard.kind).toBe('stone');
    expect(sim.rings).toContainEqual(expect.objectContaining({ id: hazard.ring }));
    expect(sim.projectiles).toContainEqual(expect.objectContaining({ kind: 'hazard.stein' }));

    // Removing an unrelated, materialised encounter leaves the warning active.
    sim.spawnAt('grusling', 0, -30, { group: 'bystander', era: stoneInput.era });
    sim.sync(stoneInput.era, stoneInput.time, stoneInput.x, stoneInput.z);
    expect(sim.live().some((enemy) => enemy.group === 'bystander')).toBe(true);
    sim.despawn('bystander');
    expect(sim.hazards).toEqual([hazard]);
    expect(sim.rings).toContainEqual(expect.objectContaining({ id: hazard.ring }));
    expect(sim.projectiles).toContainEqual(expect.objectContaining({ kind: 'hazard.stein' }));

    if (remove === 'dematerialise') {
      const other = sim.spawnAt('grusling', 0, -14, { group: 'other-pack', era: stoneInput.era, count: 3 })!;
      other.time = 'night';
      other.aggro = true;
      other.escorts = [];
      sim.sync(stoneInput.era, stoneInput.time, stoneInput.x, stoneInput.z);
      expect(sim.live().filter((enemy) => enemy.group === other.group && enemy.aggro)).toHaveLength(3);
    }

    if (remove === 'despawn all') sim.despawn('*');
    else sim[remove](pack.group);
    expect(new Set(sim.live().map((enemy) => enemy.group))).toEqual(new Set(remove === 'dematerialise' ? ['other-pack'] : []));
    const pending = { hazards: [...sim.hazards], rings: [...sim.rings], projectiles: [...sim.projectiles] };

    sim.p.god = false;
    const hp = sim.p.hp;
    const events: SimEvent[] = [];
    for (let n = 0; n < 120; n++) events.push(...sim.step(DT, { ...stoneInput, time: 'day' }));
    expect(sim.p.hp).toBe(hp);
    expect(events.some((event) => event.type === 'hazardHit' || event.type === 'playerHit')).toBe(false);
    expect(pending).toEqual({ hazards: [], rings: [], projectiles: [] });
  });

  it.each(['owner', 'other'] as const)('fire rings stay with the triggering pack when %s despawns first', (removed) => {
    const sim = new CombatSim({ heightAt: () => 0 }, {});
    const fireInput = { ...input, era: '1793-07' };
    for (const [group, x] of [['owner', -8], ['other', 8]] as const) {
      const pack = sim.spawnAt('glutling', x, 0, { group, era: fireInput.era, count: 3 })!;
      pack.aggro = true;
      pack.escorts = [];
      pack.wave = [];
    }
    sim.sync(fireInput.era, fireInput.time, fireInput.x, fireInput.z);
    // Keep each pack in range on its side so the rings are the only attacks during the test.
    for (const enemy of sim.live()) {
      enemy.state = 'stagger';
      enemy.stagger = 10;
    }
    for (let n = 0; n < 720 && !sim.hazards.length; n++) sim.step(DT, fireInput);
    expect(sim.hazards).toHaveLength(2);
    const ring = sim.hazards[1]!;
    expect(ring).toMatchObject({ kind: 'fire', group: 'owner' });
    expect(ring.x).toBeLessThan(-4);

    const remaining = removed === 'owner' ? 'other' : 'owner';
    sim.despawn(removed);
    expect(sim.live().map((enemy) => enemy.group)).toEqual([remaining, remaining, remaining]);
    const survives = removed === 'other';
    expect(sim.hazards.includes(ring)).toBe(survives);
    expect(sim.rings.some((warning) => warning.id === ring.ring)).toBe(survives);

    const hp = sim.p.hp;
    const events: SimEvent[] = [];
    for (let n = 0; n < 120; n++) events.push(...sim.step(DT, { ...fireInput, x: ring.x, z: ring.z }));
    const hits = events.filter((event) => event.type === 'hazardHit');
    if (survives) {
      expect(hits).toContainEqual(expect.objectContaining({ kind: 'fire', x: ring.x, z: ring.z, player: true }));
      expect(sim.p.hp).toBeLessThan(hp);
    } else {
      expect(hits).toHaveLength(0);
      expect(sim.p.hp).toBe(hp);
    }
  });

  it('reloads earned kills and a reached boss phase while clearing an airborne shot', () => {
    const sim = new CombatSim({ heightAt: () => 0 }, {});
    sim.spawnAt('nebelling', 0, -8, { group: 'quest-pack', era: input.era, count: 2 });
    const boss = sim.spawnAt('schuldbuch', 0, -2.5, { group: 'boss', era: input.era })!;
    sim.sync(input.era, input.time, 0, 0);
    const member = sim.live().find((enemy) => enemy.group === 'quest-pack')!;
    expect(sim.killNow(member.id)).toBe(1);

    const book = sim.live().find((enemy) => enemy.group === boss.group)!;
    const phaseThreshold = book.def.phases![0]!;
    expect(book.phase).toBe(1);
    // Skip the intro and start just above the phase threshold with the seal open.
    book.state = 'stagger';
    book.stagger = 1;
    book.hp = Math.ceil(book.maxHp * phaseThreshold) + 1;
    book.sealOpen = 3;
    const events = sim.step(DT, { ...input, attackPressed: true });
    for (let n = 0; n < 27; n++) events.push(...sim.step(DT, input));
    expect(events).toContainEqual(expect.objectContaining({ type: 'phase', e: book, phase: 2 }));
    expect(boss.bossPhase).toBe(2);

    book.z = -8;
    book.state = 'windup';
    book.attack = book.def.attacks.find((attack) => attack.kind === 'ranged')!;
    book.windup = book.attack.telegraph;
    book.t = book.windup;
    sim.step(DT, input);
    expect(sim.projectiles).toContainEqual(expect.objectContaining({ owner: book.id }));
    const saved = JSON.parse(JSON.stringify(sim.groups)) as Record<string, EnemyGroupState>;

    // Mirror the combat system's group reload and reuse the active simulation.
    sim.groups = saved;
    sim.dematerialise();
    sim.sync('today', input.time, 0, 0);
    expect(sim.live()).toHaveLength(0);
    sim.sync(input.era, input.time, 0, 0);
    expect(sim.live().filter((enemy) => enemy.group === 'quest-pack')).toHaveLength(1);
    expect(sim.groups['quest-pack']?.killed).toBe(1);
    const rebuiltBoss = sim.live().find((enemy) => enemy.group === boss.group)!;
    expect(rebuiltBoss).toMatchObject({ phase: 2, attack: null });
    expect(rebuiltBoss.hp).toBe(Math.round(rebuiltBoss.maxHp * phaseThreshold));
    expect(sim.projectiles).toHaveLength(0);
  });

  it.each(['schuldbuch', 'pikeur', 'strohmann', 'steinbrecher'])(
    '%s restarts the reached phase after body removal, era return and Continue',
    (kind) => {
      const sim = new CombatSim({ heightAt: () => 0 }, {});
      const at = { ...input, era: '1793-07' as const };
      sim.spawnAt(kind, 0, -2.5, { group: 'boss', era: at.era });
      sim.sync(at.era, at.time, 0, 0);
      const boss = sim.live()[0]!;
      const threshold = boss.def.phases![0]!;
      boss.state = 'stagger';
      boss.stagger = 10;
      boss.sealOpen = 10;
      boss.openingsThisPhase = 2;
      boss.hp = Math.floor(boss.maxHp * threshold) + 1;
      sim.step(DT, { ...at, attackPressed: true });
      for (let i = 0; i < 26; i++) sim.step(DT, at);
      expect(boss.phase).toBe(2);
      const check = () => {
        sim.sync(at.era, at.time, 0, 0);
        expect(sim.live()[0]).toMatchObject({ phase: 2, hp: Math.round(boss.maxHp * threshold) });
      };
      // A retreat inside the materialisation range also returns to the same phase.
      sim.p.god = true;
      boss.aggro = true;
      for (let i = 0; i < 60 * 15; i++) sim.step(DT, { ...at, x: boss.home.x + boss.leash + 20 });
      expect(sim.bossFightActive()).toBe(false);
      check();
      sim.dematerialise(); // Combat removes runtime bodies when the player is knocked out.
      check();
      sim.sync('today', at.time, 0, 0); // Forces the body out without changing saved progress.
      expect(sim.live()).toHaveLength(0);
      check();
      const fresh = new CombatSim({ heightAt: () => 0 }, {});
      fresh.loadGroups(JSON.parse(JSON.stringify(sim.groups)));
      fresh.sync(at.era, at.time, 0, 0);
      const resumed = fresh.live()[0]!;
      const events = fresh.step(DT, at);
      expect(resumed).toMatchObject({ phase: 2, state: 'notice', aggro: true, hp: Math.round(boss.maxHp * threshold) });
      expect(events.some(({ type }) => type === 'intro')).toBe(false);
      fresh.loadGroups({ boss: { ...sim.groups.boss!, bossPhase: 1 } });
      fresh.sync(at.era, at.time, 0, 0);
      expect(fresh.step(DT, at).some(({ type }) => type === 'intro')).toBe(true);
    },
  );

  it('cancels the defeated caster’s airborne lob and landing ring together', () => {
    const sim = new CombatSim({ heightAt: () => 0 }, {});
    sim.spawnAt('nebelweber', 0, -8, { group: 'caster', era: input.era });
    sim.sync(input.era, input.time, 0, 0);
    const caster = sim.live()[0]!;
    caster.state = 'windup';
    caster.attack = caster.def.attacks.find((a) => a.id === 'frostkugel')!;
    caster.windup = caster.t = caster.attack.telegraph;
    sim.step(DT, input);
    const lob = sim.projectiles.find((shot) => shot.owner === caster.id)!;
    expect(lob?.lob).toBe(true);
    expect(sim.rings).toContainEqual(expect.objectContaining({ id: lob.ring }));
    const hp = sim.p.hp;

    expect(sim.killNow(caster.id)).toBe(1);
    expect(sim.projectiles).not.toContain(lob);
    expect(sim.rings.some((ring) => ring.id === lob.ring)).toBe(false);
    const events: SimEvent[] = [];
    for (let n = 0; n < Math.ceil(lob.life / DT) + 1; n++) events.push(...sim.step(DT, input));
    expect(events).not.toContainEqual(expect.objectContaining({ type: 'impact', p: lob }));
    expect(sim.p.hp).toBe(hp);
  });
});

describe('combat vitals', () => {
  it('refills empty Bannlicht one charge at a time and caps at full', () => {
    const sim = new CombatSim({ heightAt: () => 0 }, {});
    sim.step(DT, { ...input, bannPressed: true });
    sim.step(DT, { ...input, bannPressed: true });
    expect(sim.p.bann).toBe(0);
    expect(sim.step(DT, { ...input, bannPressed: true })).not.toContainEqual(expect.objectContaining({ type: 'bann' }));

    const recharge = sim.opt.stats.bannRecharge;
    sim.step(recharge - sim.p.bannT - 0.25, input);
    expect(sim.p.bann).toBe(0);
    sim.step(0.25, input);
    expect(sim.p.bann).toBe(1);
    sim.step(recharge, input);
    expect(sim.p.bann).toBe(2);
    sim.step(recharge, input);
    expect(sim.p.bann).toBe(2);
    expect(sim.p.bannT).toBe(0);
  });

  it('caps healing and emits only actual healing, and ignores it while down', () => {
    const sim = new CombatSim({ heightAt: () => 0 }, {});
    expect(sim.heal(45, 'test')).toBe(0);
    expect(sim.hurtPlayer(20, 'test', { x: 0, z: 1 })).toBe(20);
    expect(sim.heal(45, 'test')).toBe(20);
    expect(sim.p.hp).toBe(sim.p.max);
    const events = sim.step(DT, input);
    expect(events.filter((event) => event.type === 'heal')).toEqual([{ type: 'heal', amount: 20, by: 'test' }]);
    sim.hurtPlayer(200, 'test', { x: 0, z: 1 });
    expect(sim.p.dead).toBe(true);
    expect(sim.heal(45, 'test')).toBe(0);
    expect(sim.p.hp).toBe(0);
  });
});
