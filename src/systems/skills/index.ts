/**
 * Skills (PRD §6.1, bible 00-overview §4): Relief-Blick, Kartograf, Baumeister, Röntgenblick,
 * Spurenleser. Levels live in `state.skills` (numbers); the rules are in logic.ts.
 *
 * - `skill:grant {skill, level, quiet?}` (contracts.ts) raises a level (never lowers it). Story's
 *   `{do:'skill'}` action writes `state.skills` directly; both paths end in the same place: this
 *   system watches `state.skills` and shows an unlock card for every increase (not on load / new
 *   game), plays a stamp + chime and lets Laub comment (`dialogue:say`, only once
 *   `flags['story.laub']` is set, or without a running story). Emits `skill:unlocked`.
 * - The gating itself is applied by the tools that use the skills: survey (scan 1–3, M map
 *   layers) and tools (3 measure, 4 Röntgenblick, 5 plans, pack routes). Hunt reads
 *   `skills.spurenleser` for the horn captions.
 * - Settings rows (Rauhnacht, sound captions, sound indicators, graphics quality) and the key
 *   help entries are registered here (see settings.ts).
 *
 * Debug: window.kq.skills (see SkillsHooks). URL: `?skills=all` (every tool open),
 * `?skills=strict` (gating even without a story).
 */
import type { KqHooks } from '../../debug/hooks';
import './strings';
import './skills.css';
import type { GameContext } from '../../core/context';
import { defineSystem } from '../../core/systems';
import { hasString } from '../../i18n';
import { stampChime } from './audio';
import { captionCoversCard, SHORT_LAYOUT_MAX_H } from '../../ui/cards';
import { UnlockCards } from './card';
import { type Gate, SKILL_IDS, SKILL_MAX, SKILL_REMARK_LATER, type SkillId, gateFrom, levelOf, parseSkill, remarkDue, remarkLater, roman, setFreeOverride, skillIncreases } from './logic';
import { installSettings } from './settings';

export interface SkillsHooks {
  /** Raise a skill ('kartograf', 3) or ('kartograf:3'); shows the card unless quiet. */
  grant(skill: string, level?: number, quiet?: boolean): void;
  /** Set every skill to its maximum (quiet by default). */
  all(quiet?: boolean): void;
  /** Reset all skills to 0 (debug). */
  reset(): void;
  levels(): Record<string, number>;
  /** Current gate (skills + free survey flag). */
  gate(): Gate;
  /** Force free survey on/off (null = automatic). */
  free(on: boolean | null): void;
  /** The card currently on screen. */
  card(): { skill: string; level: number } | null;
  /** Includes unlocks still settling or waiting for the shared slot. */
  cardsBusy(): boolean;
  /** Lines Laub said for unlocks (debug/tests). */
  said(): string[];
}

declare module '../../debug/hooks' {
  interface KqHooks {
    skills?: SkillsHooks;
  }
}

let cards: UnlockCards | null = null;
const dismissCard = () => cards?.dismiss();

function tickCards(dt: number, ctx: GameContext): void {
  if (!cards?.busy) {
    ctx.ui.cards.release('skill');
    return;
  }
  // Match the short touch layout in touch.css, where the stick can cover the notice band.
  const stickCoversCard = ctx.input.touchMode && ctx.input.touchStickActive && window.innerHeight <= SHORT_LAYOUT_MAX_H;
  // There, a caption in the same band would be covered: the card steps aside until it has gone.
  const captionCovered = ctx.input.touchMode && captionCoversCard(true, window.innerHeight, ctx.ui.hud?.captionLines ?? 0);
  let hold = stickCoversCard || captionCovered || ctx.pause.paused;
  // One centre card at a time. A tap on the touch surface dismisses it like a level card.
  if (cards.wants && !hold && !ctx.ui.cards.claim('skill', ctx.input.touchMode ? dismissCard : undefined)) hold = true;
  cards.frame(dt, ctx.settings.state.reducedMotion, hold || ctx.ui.cards.held);
  if (!cards.wants) ctx.ui.cards.release('skill');
}
let skillHooks: SkillsHooks | null = null;
let snapshot: Record<string, number> = {};
const said: string[] = [];

/** Is the story running (prologue started, not finished)? */
function storyRunning(ctx: GameContext): boolean {
  const s = (ctx.state.state.systems as Record<string, unknown>)['story'] as { active?: boolean } | undefined;
  return !!s?.active;
}

const skillGate = (ctx: GameContext): Gate => gateFrom(ctx.state.state, ctx.params);

function copySkills(ctx: GameContext): Record<string, number> {
  return { ...ctx.state.state.skills };
}

function grant(ctx: GameContext, spec: string, level?: number, quiet = false): void {
  const g = parseSkill(spec, level);
  if (!g) {
    console.warn(`[skills] unknown skill '${spec}'`);
    return;
  }
  if (levelOf(ctx.state.state.skills, g.skill) >= g.level) return;
  if (quiet) {
    ctx.state.mutable.skills[g.skill] = g.level;
    snapshot = copySkills(ctx);
    ctx.state.notify('skills-quiet');
    return;
  }
  ctx.state.update((st) => (st.skills[g.skill] = g.level), 'skill');
  ctx.save.autosave('skill');
}

function onUnlocked(ctx: GameContext, skill: SkillId, level: number): void {
  cards?.push({ skill, level });
  ctx.events.emit('skill:unlocked', { skill, level });
}

/** Laub's comment on an unlock; skipped when that skill level has no line (exported for tests). */
export function laubLine(ctx: GameContext, skill: SkillId, level: number, used = false): void {
  // Kept for the tool's first use (story `skill` action with `remark: "use"`): see `useRemark`.
  if (!used && remarkLater(ctx.state.state.flags, skill) >= level) return;
  const laubTalks = ctx.state.state.flags['story.laub'] === true || !storyRunning(ctx);
  if (!laubTalks) return;
  const key = `skills.laub.${skill}.${level}`;
  // t() returns a German placeholder for a missing key, never the key itself
  if (!hasString(key)) return;
  said.push(key);
  ctx.events.emit('dialogue:say', { speaker: 'laub', text: ctx.t(key), id: `laub.skill.${skill}.${level}`, fiction: true });
}

/** A tool in use for the first time: Laub says what he kept back at the unlock, once. */
export function useRemark(ctx: GameContext): void {
  const due = remarkDue(ctx.state.state.flags, { scan: ctx.world?.scanMode ?? 0, map: (ctx.world?.mapMix ?? 0) > 0.5 });
  if (!due) return;
  ctx.state.update((st) => delete st.flags[`${SKILL_REMARK_LATER}${due.skill}`], 'skills-remark');
  laubLine(ctx, due.skill, due.level, true);
}

export default defineSystem({
  id: 'skills',
  init(ctx) {
    installSettings(ctx);
    const layer = ctx.ui.layer('skills');
    layer.classList.remove('kq-hidden');
    layer.style.pointerEvents = 'none';
    cards = new UnlockCards(layer);
    cards.onStamp = (req) => stampChime(ctx.audio, req.level);
    cards.onRemark = (req) => laubLine(ctx, req.skill, req.level);
    // a level card coming up takes the waiting unlocks along (one card, not two: src/ui/cards.ts)
    ctx.ui.cards.source('skill', () =>
      (cards?.drain() ?? []).map((req) => {
        laubLine(ctx, req.skill, req.level);
        return {
          name: ctx.t(`skills.name.${req.skill}`),
          tier: roman(req.level),
          key: ctx.t(`skills.key.${req.skill}.${req.level}`),
          desc: ctx.t(`skills.desc.${req.skill}.${req.level}`),
        };
      }),
    );
    snapshot = copySkills(ctx);

    // any writer of state.skills (story action, skill:grant, chronik) → card for each increase
    ctx.state.subscribe((st, reason) => {
      if (reason === 'new' || reason === 'load' || reason === 'replace' || reason === 'skills-quiet') {
        if (reason !== 'skills-quiet') cards?.clear();
        snapshot = { ...st.skills };
        return;
      }
      const ups = skillIncreases(snapshot, st.skills);
      if (!ups.length) return;
      snapshot = { ...st.skills };
      for (const u of ups) onUnlocked(ctx, u.skill, u.level);
    });
    ctx.events.on('skill:grant', ({ skill, level, quiet }) => grant(ctx, skill, level, quiet));
    ctx.events.on('save:loaded', () => {
      snapshot = copySkills(ctx);
      cards?.clear();
    });

    {
      skillHooks = {
        grant: (skill, level, quiet) => grant(ctx, skill, level, quiet),
        all: (quiet = true) => {
          for (const id of SKILL_IDS) grant(ctx, id, SKILL_MAX[id], quiet);
        },
        reset: () => {
          ctx.state.mutable.skills = {};
          snapshot = {};
          cards?.clear();
          ctx.state.notify('skills-quiet');
        },
        levels: () => ({ ...ctx.state.state.skills }),
        gate: () => skillGate(ctx),
        free: (on) => setFreeOverride(on),
        card: () => cards?.showing ?? null,
        cardsBusy: () => cards?.busy ?? false,
        said: () => said.slice(),
      };
    }
  },
  update(dt, ctx) {
    useRemark(ctx);
    tickCards(ctx.pause.paused ? 0 : dt, ctx);
  },
  attachDebug(kq: KqHooks) {
    if (skillHooks) kq.skills = skillHooks;
  },
  frame(_dt, ctx) {
    if (ctx.pause.paused) tickCards(0, ctx);
  },
  dispose() {
    cards?.clear();
    cards = null;
  },
});
