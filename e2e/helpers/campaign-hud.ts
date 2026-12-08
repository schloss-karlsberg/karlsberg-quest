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
    Object.assign(state.skills, loadout.skills);
    for (const [item, count] of Object.entries(loadout.consumables)) {
      const current = progression.state().inventory[item] ?? 0;
      if (count > current) k.ctx.events.emit('item:grant', { item, count: count - current, quiet: true, reason: 'debug' });
      else if (count < current) k.ctx.events.emit('item:take', { item, count: current - count });
    }
    if (loadout.bussole && !state.inventory.items.includes('item.bussole')) state.inventory.items.push('item.bussole');
    for (const id of loadout.sideQuests) {
      // Model a player who accepted side work along the way and kept it open.
      k.quests!.offer(id);
      k.quests!.accept(id);
    }
    k.lantern!.toggle(loadout.lantern.lit);
    k.lantern!.setOil(loadout.lantern.oil);
    k.step(1, { draw: false });
  }, campaignHudLoadout(beat));
}
