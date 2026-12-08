import type { Page } from '@playwright/test';
import loadouts from './campaign-hud-loadouts.json' with { type: 'json' };

export type HudBeat = keyof typeof loadouts;

export const campaignHudLoadout = (beat: HudBeat) => loadouts[beat];

/** Apply the marker follower's kit while leaving the test in charge of the scene and main lead. */
export async function applyCampaignHud(page: Page, beat: HudBeat): Promise<void> {
  await page.waitForFunction(() => window.kq?.progression && window.kq?.quests && window.kq?.lantern);
  await page.evaluate((loadout) => {
    const k = window.kq!;
    const state = k.ctx.state.mutable;
    const progression = k.progression!;
    const slice = state.systems.progression!;
    // Sync through the level hook so the combat buttons and XP bar both see the change.
    if (slice.level > loadout.level) progression.level(loadout.level, true);
    slice.xp = loadout.xp;
    progression.level(loadout.level, true);
    k.ctx.state.update((mutable) => Object.assign(mutable.skills, loadout.skills), 'skills-quiet');
    for (const [item, count] of Object.entries(loadout.consumables)) {
      const current = slice.inventory[item] ?? 0;
      if (count > current) k.ctx.events.emit('item:grant', { item, count: count - current, quiet: true, reason: 'debug' });
      else if (count < current) k.ctx.events.emit('item:take', { item, count: current - count });
    }
    if (loadout.bussole && !state.inventory.items.includes('item.bussole')) state.inventory.items.push('item.bussole');
    const quests = state.systems.quests!;
    for (const id of loadout.sideQuests) {
      // The player already accepted these quests. Seed the tracker without replaying the offer,
      // acceptance banner or radio line when the case is about another HUD state.
      const current = quests.quests[id];
      if (!current || current.state === 'hidden' || current.state === 'offered') {
        quests.quests[id] = { state: 'active', counts: {}, t: state.meta.playSeconds };
        state.flags[`quest.${id}`] = 'active';
      }
      if (quests.quests[id]!.state === 'active' && !quests.tracked.includes(id) && quests.tracked.length < 3) {
        quests.tracked.push(id);
      }
    }
    if (loadout.sideQuests.length) k.quests!.stall(0);
    k.lantern!.toggle(loadout.lantern.lit);
    k.lantern!.setOil(loadout.lantern.oil);
    k.step(1, { draw: false });
  }, campaignHudLoadout(beat));
}
