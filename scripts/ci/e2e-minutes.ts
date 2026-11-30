import caseMinutes from './e2e-case-minutes.json' with { type: 'json' };

/** Measured successful attempts, keyed by the exact Playwright filter. */
export const CASE_MINUTES: Readonly<Record<string, number>> = caseMinutes;

/**
 * Minutes each e2e spec file takes on a hosted runner (SwiftShader, one worker).
 *
 * The shard planner uses exact case measurements first, then this file mean. A spec missing
 * here counts DEFAULT_TEST_MINUTES per runnable test.
 *
 * The values are the sums of the case times in e2e-case-minutes.json: the slowest successful
 * attempt of each case across the push runs 46500009387, 46501237645 and 46511777612 on main
 * (scripts/ci/e2e-calibrate.ts). `campaign` (campaign.yml) keeps its earlier estimate.
 * Each run prints a "Spec timings" table and uploads `e2e-timings-*` (per shard) and
 * `e2e-case-timings-*` (merged). Hosted runner speeds differ by up to a third.
 */
export const SPEC_MINUTES: Readonly<Record<string, number>> = {
  accessibility: 0.9,
  animals: 7.4,
  art: 3.6,
  'avatar-mpfb': 2.3,
  bauwagen: 1.2,
  camera: 10.3,
  campaign: 23.2,
  'campaign-endings': 2.1,
  'campaign-handoffs': 26.1,
  'chapter-k1': 3.4,
  'chapter-k1-disguise': 3.5,
  'chapter-k1-quelle': 3.6,
  'chapter-k2': 5.6,
  'chapter-k3': 5.4,
  'chapter-k3-autosave': 1.4,
  'chapter-k4': 9.6,
  'chapter-prolog': 2.2,
  chronik: 2.9,
  cinematic: 1.7,
  combat: 2.7,
  'combat-variety': 2.3,
  court: 3.4,
  'enge-save': 1.2,
  'epilogue-resume': 5.4,
  flaschen: 4.3,
  forage: 1.7,
  framerate: 3.2,
  'fun-combat': 1.4,
  fx: 6.7,
  hunt: 1.6,
  'hunt-ext': 4.6,
  integration: 4.7,
  interiors: 4.8,
  'jaguar-quest': 1.5,
  'k3-stage': 2.2,
  kastanien: 0.8,
  minimap: 3.4,
  notes: 1.6,
  npc: 3.4,
  pacing: 5.9,
  party: 6.2,
  perf: 10.8,
  photo: 8.4,
  'pikeur-credit': 0.5,
  pilot: 0.9,
  'pol-flow': 5,
  'polish-art': 5.4,
  progression: 3.2,
  quelle: 1.4,
  quests: 4.6,
  quick: 1.2,
  readability: 7.6,
  scenery: 3,
  setpieces: 6.7,
  skills: 5.9,
  smoke: 5.4,
  'stage-k2k4': 7.1,
  story: 6.3,
  touch: 30.6,
  'touch-layout': 11.8,
  'tour-slice': 3.9,
  'travel-paths': 0.6,
  'travel-session': 0.3,
  'turn-light': 3.5,
  'twins-echo': 1.9,
  voice: 0.3,
  walk: 1.8,
  world: 4.7,
};

/** Estimate for a runnable test in a spec file without a measured time. */
export const DEFAULT_TEST_MINUTES = 1.5;
