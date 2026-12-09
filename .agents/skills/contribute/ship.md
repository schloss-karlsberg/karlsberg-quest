# Phase 3: Ship

<!-- Identical copy in .claude/skills/contribute/ and .agents/skills/contribute/. Change both. -->

Goal: a reviewed, well-described PR, and the task file pointing at it.

## Final check

- Four gates green again on the final state (`pnpm typecheck`, `pnpm test`, `pnpm validate`, `pnpm build`).
- Relevant e2e specs green, always one worker:
  `pnpm build && pnpm exec playwright test e2e/<spec>.spec.ts --workers=1`
  (`pnpm e2e --workers=1` runs everything and can take about an hour). If the repo's shared-machine
  lock `scripts/dev/heavy.sh` is present and needed on your machine, wrap each spec in it.
  `node scripts/ci/select-e2e.ts` lists the specs CI will run for the branch's committed changes.
- Self-review the full diff: `git diff main...HEAD`. Look for bugs, leftovers, debug code
  (`console.log`, `debugger`, commented-out code), stray files, English text in the UI (must be German),
  missing asset credits.

## Commits

Conventional Commits, English, imperative, lower case after the colon: `type(scope): summary`.
release-please builds the changelog from them (`feat`, `fix`, `perf`, `docs` appear there).
Types: `feat`, `fix`, `perf`, `refactor`, `docs`, `test`, `build`, `ci`, `chore`. Scopes (optional):
`story`, `quelle`, `combat`, `camera`, `touch`, `render`, `content`, `ui`, `release`, `env`
(never `main`). Several logical commits, not one blob, each with the task ID in the body:

```
fix(story): deer stay visible until the player reaches them

Refs: TASK-001
```

Task-file updates ride along in those commits; a commit that only touches `.mc/` is `chore: ...` (`mc` is not a lint scope).

## Screenshots (visible changes)

Before shots are taken in the plan phase on the unchanged code; after shots now, same views.
Tooling in the repo, with `pnpm dev` running:

```sh
mkdir -p test-results/contribute/TASK-00X
node scripts/dev/shot.mjs "http://localhost:5280/?debug&nosave&fresh&x=704&z=-779" test-results/contribute/TASK-00X/after-1.png
```

`scripts/dev/shot.mjs <url> <out.png> [js]` (one view; the optional js runs against `window.kq`
first); `scripts/dev/shots.mjs <outdir>` takes several views from `VIEWS='[{"name":..,"x":..,"z":..}]'`.
`?notitle` skips the title but starts **no story** (free roam): for a chapter opening, a story card
or a new-game path, start it in the js (e.g. `kq.story.start('Gast')`) and check the chapter/beat in
the log before trusting the shot. Look at every before shot once: it must show the view the plan names.
Both render with SwiftShader (software). For the real-GPU look, `e2e/gpu/*.gpu.ts` with
`playwright.gpu.config.ts`. `test-results/` is gitignored: **never commit screenshots.**

## Pull request

1. `git push`. Related changes go into one PR. At most about five agent PRs are ready for review at
   once (claim drafts don't count; each contributor or session holds one claim at a time): if more
   are ready, help one of them merge (review it) before you mark yours ready.
2. The claim draft exists (plan.md step 1): set the final title and body with
   `gh pr edit <number> --title "<conventional summary>" --body-file <tmp file>`, then
   `gh pr ready <number>`. No PR yet (a task started before claim PRs)?
   `gh pr create --base main --title "<conventional summary>" --body-file <tmp file>`. The title is
   checked by `.github/workflows/pr-lint.yml`. Keep `## Status` with every box ticked, then follow
   `.github/pull_request_template.md`:
   - **What and why:** summary, `Task: TASK-00X` (task IDs are not GitHub issues, so no "Fixes #"),
     what changed and why.
   - **How to test:** URL with flags, steps, what to expect.
   - **Gates:** the template's checklist, ticked; which e2e specs ran.
   - **Content and assets:** the template's checklist.
   - **Screenshots / notes:** `gh` cannot upload images and the repo has no image convention, so
     put the placeholder `<!-- images below: before / after -->` and tell the contributor exactly
     which files to drag into the PR description on GitHub (full paths under `test-results/contribute/TASK-00X/`;
     in a git worktree, use the main checkout's `test-results/` so the paths survive removing the worktree).
     The PR is public: in its body name the files repo-relative (`test-results/contribute/TASK-00X/after-1.png`),
     never absolute machine paths; give the full paths only to the contributor.
     Don't drive their browser or desktop to upload them.
   - Risks and notes.
3. Wait for the two required checks: `gh pr checks <number> --watch`.
   - **Gates** (the four gates) reports in about a minute.
   - **End-to-end tests** runs the specs the changed paths can affect: nothing for docs, task files
     and unit tests (green at once), a few specs plus smoke for a feature system (5–20 min), the
     full suite for shared code such as `src/boot.ts`, `src/core/` or the build, and for every
     pull request from a fork (30–45 min). The summary of its job "Select specs and build" says
     which and why.
   - Green with the warning "Flaky e2e tests"? A test passed only on its retry. Name it in the PR
     and fix it or file a task.
   - Red? Read the failed shard (`gh run view <run-id> --log-failed`), fix it and push; the new push
     cancels the old run, whose commit ends red. A failure that is not yours:
     `gh run rerun <run-id> --failed` repeats only the failed shards. Say so in the PR.
   - Unsure whether the selected specs are enough? Label the PR `full-e2e` and push, or run
     `gh workflow run e2e.yml --ref <branch>`.
4. Review and merge (CONTRIBUTING.md "How a pull request merges").
   - The PR is ready when both checks are green and a reviewer other than its author has passed
     it. An outside contributor's PR is reviewed and approved by a maintainer on GitHub. An agent's
     PR gets an independent review as a PR comment ending with a verdict, from another agent
     session or Codex, never from the session that wrote the change.
   - The reviewer queues it: `gh pr merge <number> --auto --merge`. Never queue or merge your own
     change, never `--admin`, never push to `main`. The merge queue runs the full suite on the
     merge result (about 50 min) and moves `main`.
   - Out of the queue with a failure? Don't re-run that run. Read it, fix the PR and have it
     queued again.

## Close out

- Mark the `PR: <url>` line in `## Progress` ready (drop "(draft)") and move the task to **`review`**
  (`mc task move TASK-00X review`). It stays there until the PR is merged; the maintainer moves it to
  `done` after the merge. (This repo uses `review` so open PRs are visible on `mc task board`.)
  Commit and push that task-file change on the branch.
- Epics: keep the task `in-progress` (only `updated` changes) until the last slice ships.
- Collection tasks: append a line to "Models so far" (`- [x] <German name> (<English>) · <file> · @author · PR <url>`),
  keep the task `todo`.
- `mc validate` if `mc` is installed.
- Offer to add the contributor to the credits: one entry in `content/credits.json` (name, German role, optional links), with their consent (once that file exists, TASK-013).
- Thank the contributor, then offer the next task (back to the Welcome menu).
