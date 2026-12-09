# Phase 2: Implement

<!-- Identical copy in .claude/skills/contribute/ and .agents/skills/contribute/. Change both. -->

Goal: every plan step done, tests added, the four gates green. Resumable at any point.

1. **Re-read** the task file: `## Plan` (approved) and `## Progress`. Say where you resume.
2. **Branch:** check you are on the task's branch from the claim (`## Progress`, plan.md step 1).
   No branch or draft PR yet (a task started before claim PRs)? Do plan.md step 1 now.
3. **Work step by step.** For each plan step: implement, run the narrowest useful check
   (`pnpm exec vitest run tests/<file>.test.ts`, `pnpm typecheck`), tick the step in the task file
   (`- [x]`), and add one line to the log, right after that step, not in one batch at the end:

   ```markdown
   ## Progress
   - Branch: `fix/task-001-deer-visible`
   - YYYY-MM-DD: step 1 done - spawn moved to t10 enter; tests/animals-deer.test.ts extended.
   ```

   Plan turns out wrong (including the test plan)? Update the plan and say so in `## Progress`
   rather than drifting silently.
4. **Commit as you go** in logical pieces (see ship.md "Commits"); include the task file update.
   Push after each batch of commits and keep the PR's `## Status` current (ticked steps, then
   "Implemented") with `gh pr edit <number> --body-file <tmp file>`: at pushes and at the pause
   point, not after every step. From a fork every push runs the full e2e suite: push less often.
5. **Tests:** add or adjust unit tests (vitest, `tests/`) for the logic you changed; extend an e2e
   spec in `e2e/` when gameplay flow changes. Content changes: `pnpm validate`.
   Pick the specs to run by grepping `e2e/` (specs and `e2e/helpers/`) for every selector, test id,
   `window.kq` hook and helper you changed or removed, not only the obvious spec.
   `node scripts/ci/select-e2e.ts` lists the specs the hosted run will pick for your committed
   changes. Can't run them (sandbox)? List them all in `## Progress` as unverified.
   Renaming a UI string? Grep the key in every `strings.ts` too: systems override `src/i18n/de.ts`
   (e.g. `src/systems/story/strings.ts` overrides `title.*`), so a rename there may never show.
6. **Gates**, all four:

   ```sh
   pnpm typecheck
   pnpm test
   pnpm validate
   pnpm build
   ```

   Fix failures before moving on. When green, log `gates green` with the date in `## Progress` and
   tick "Gates green" in the PR.
7. Docs: behaviour or design changed → a row in `docs/ACTION-RPG.md` §14 and the `docs/PRD.md` changelog.
   Never link a task file from docs or code (`.mc/` files move between folders); name the task ID.
8. **Pause point:** if the session is getting long, make sure `## Progress` is current, pushed and
   reflected in the PR's `## Status`, and tell the contributor they can compact or start fresh and
   run `/contribute TASK-00X` to resume.
   When all steps are ticked and gates are green → ship.md.
