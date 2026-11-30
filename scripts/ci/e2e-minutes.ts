import caseMinutes from './e2e-case-minutes.json' with { type: 'json' };

/** Measured successful attempts, keyed by the exact Playwright filter. */
export const CASE_MINUTES: Readonly<Record<string, number>> = caseMinutes;

/** Specs without measured cases in e2e-case-minutes.json: the campaign runs in campaign.yml. */
const UNMEASURED_SPEC_MINUTES: Readonly<Record<string, number>> = { campaign: 44 };

/**
 * Minutes each e2e spec file takes on a hosted runner (SwiftShader, one worker): the sum of its
 * measured cases. The shard planner uses the exact case first, then this file mean for a case
 * that has no measurement yet, then DEFAULT_TEST_MINUTES. Recalibrate the cases with
 * scripts/ci/e2e-calibrate.ts from the `e2e-timings-*` reports of full runs.
 */
export const SPEC_MINUTES: Readonly<Record<string, number>> = (() => {
  const sums: Record<string, number> = { ...UNMEASURED_SPEC_MINUTES };
  for (const [name, minutes] of Object.entries(CASE_MINUTES)) {
    const spec = name.slice(0, name.indexOf('.spec.ts'));
    sums[spec] = Math.round(((sums[spec] ?? 0) + minutes) * 10) / 10;
  }
  return sums;
})();

/** Estimate for a runnable test in a spec file without a measured time. */
export const DEFAULT_TEST_MINUTES = 1.5;
