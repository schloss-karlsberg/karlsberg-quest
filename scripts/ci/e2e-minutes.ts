import caseMinutes from './e2e-case-minutes.json' with { type: 'json' };

/** Measured successful attempts, keyed by the exact Playwright filter. */
export const CASE_MINUTES: Readonly<Record<string, number>> = caseMinutes;

/**
 * Minutes each e2e spec file takes on a hosted runner (SwiftShader, one worker).
 *
 * The shard planner uses exact case measurements first, then this file mean. A spec missing
 * here counts DEFAULT_TEST_MINUTES per runnable test.
 *
 * Historical fallback: run 46104995434. Quick, Tour and synthetic endings: run 46422156978.
 * Rebalanced heavy cases: 46423236153. Campaign cases: 46427867686, 46432330994, 46439737434.
 * First full pull-request sample and updated measurements for 43 complete specs: 46445096531.
 * Keep the earlier estimates for files that lost cases to the encoder setup failure. Each run
 * prints a "Spec timings" table and uploads `e2e-case-timings-*`. Hosted runner speeds vary,
 * so treat small differences as noise.
 */
export const SPEC_MINUTES: Readonly<Record<string, number>> = {
  accessibility: 0.7,
  animals: 3.5,
  art: 3.5,
  'avatar-mpfb': 1.9,
  bauwagen: 1.2,
  camera: 8,
  campaign: 23.2,
  'campaign-endings': 2.3,
  'campaign-handoffs': 16,
  'chapter-k1': 4.6,
  'chapter-k1-disguise': 3.6,
  'chapter-k1-quelle': 2.9,
  'chapter-k2': 4.7,
  'chapter-k3': 5.3,
  'chapter-k3-autosave': 1,
  'chapter-k4': 4.7,
  'chapter-prolog': 1.5,
  chronik: 3.3,
  cinematic: 0.9,
  combat: 2.2,
  'combat-variety': 2.2,
  court: 3.4,
  'enge-save': 0.6,
  'epilogue-resume': 3.9,
  flaschen: 4.5,
  framerate: 6.6,
  'fun-combat': 1.5,
  fx: 7.3,
  hunt: 0.9,
  'hunt-ext': 3.4,
  integration: 2.9,
  interiors: 3.9,
  'jaguar-quest': 0.8,
  'k3-stage': 2.3,
  kastanien: 0.6,
  minimap: 3,
  notes: 1.5,
  npc: 1.9,
  pacing: 4.9,
  party: 4.7,
  perf: 9.9,
  photo: 5.2,
  'pikeur-credit': 0.2,
  pilot: 0.9,
  'pol-flow': 4.7,
  'polish-art': 4.2,
  progression: 3.1,
  quelle: 0.8,
  quests: 4.2,
  quick: 0.7,
  readability: 6.6,
  scenery: 3.4,
  setpieces: 4,
  skills: 3.9,
  smoke: 8.4,
  'stage-k2k4': 5.8,
  story: 9,
  touch: 17.8,
  'tour-slice': 3.6,
  'travel-paths': 0.8,
  'travel-session': 0.2,
  'turn-light': 2.8,
  'twins-echo': 1.9,
  voice: 0.3,
  walk: 1.9,
  world: 4.3,
};

/** Estimate for a runnable test in a spec file without a measured time. */
export const DEFAULT_TEST_MINUTES = 1.5;
