# Phase 1: Plan

<!-- Identical copy in .claude/skills/contribute/ and .agents/skills/contribute/. Change both. -->

Goal: the task claimed by a draft PR, and an approved plan in the task file. No code changes yet.

1. **Claim it** (the claim is the open PR, see SKILL.md "Claims"):
   1. Re-run the claim check for this task. Someone else's open PR → stop, link it, back to Welcome.
      Your own open PR → don't open another: after asking (SKILL.md "Claims"), switch to its branch
      and continue at the first unticked `## Status` box.
   2. `git fetch origin && git switch -c fix/task-00x-short-slug origin/main` (`feat/...`, `docs/...`,
      `refactor/...` as fits). Already on a branch for this task (e.g. a worktree)? Keep it.
   3. `mc task move TASK-00X in-progress` (collection tasks keep `todo`; epics: SKILL.md "Epics"),
      add `## Progress` (collection tasks: `## Progress: <contributor> - <model>`) with
      `- Branch: <branch>`, and commit only the task file:
      `chore: claim TASK-00X` with the body `Refs: TASK-00X`.
   4. `git push -u origin <branch>`, then
      `gh pr create --draft --base main --title "<type>(<scope>): <working summary>" --body-file <tmp file>`.
      pr-lint checks draft titles too; Ship finalises it. Body: the PR template (ship.md "Pull
      request") with `Task: TASK-00X` under "What and why", and on top:

      ```markdown
      ## Status
      - [ ] Plan approved
      - [ ] Implemented
      - [ ] Gates green
      - [ ] Ready for review
      ```

   5. Add `- PR: <url> (draft)` to `## Progress`. Re-run the claim check: two open PRs for the task
      (opened at the same moment) → the higher number yields: `gh pr close <number> --comment "Claimed in #<lower>."`.
   Blocked from pushing or `gh` (SKILL.md "Sandboxed agents")? Hand the contributor these commands:
   the task is not claimed until the draft PR exists.
2. **Show the task:** summarise context and acceptance criteria in a few lines.
3. **Setup check** (first time only): Node.js 24, `corepack enable`, `pnpm install`;
   `pnpm dev` serves http://localhost:5280. Useful URL flags: `?debug`, `?nosave`, `?fresh`,
   `?x=…&z=…`, `?era=…`; `window.kq` is the debug API (see CONTRIBUTING.md "Testing aids").
4. **Explore:** open every file the task points at, follow the code paths, find the related tests
   (`tests/*.test.ts`, `e2e/*.spec.ts`). Check `git status` is clean.
5. **Write the plan** into the task file, under the Acceptance Criteria, using this template and its
   bold headings as they are:

   ```markdown
   ## Plan
   _Status: draft_ <!-- becomes "approved YYYY-MM-DD" -->

   **Approach:** two to five sentences.

   **Files to touch:** `path` - why, one line each.

   **Steps:**
   - [ ] 1. ...
   - [ ] 2. ...

   **Test plan:** unit tests to add/change, e2e specs to run, manual check (URL + what to look at).
   Visible change? List the screenshot views (URL flags / position) for before/after.

   **Risks:** ...

   **Open questions:** ...
   ```

   Keep steps small enough to tick off one at a time. More than about ten steps or many systems?
   Propose a smaller first cut and list the rest as follow-ups (epics: see SKILL.md "Epics"). Use the real commands (`pnpm typecheck`,
   `pnpm test`, `pnpm validate`, `pnpm build`, `pnpm exec playwright test e2e/<spec>.spec.ts --workers=1`).
6. **Ask for approval:** show the plan, ask the contributor to approve or adjust. Edit until approved,
   then set `_Status: approved <today>_`, commit the task file (`chore: plan TASK-00X`, `Refs: TASK-00X`)
   and push. In the PR body tick "Plan approved" and copy the plan's steps under `## Status`:
   `gh pr view <number> --json body -q .body > <tmp file>`, edit, `gh pr edit <number> --body-file <tmp file>`.
7. **Before screenshots** (visible changes only): take them now, while the code is unchanged; see
   ship.md "Screenshots" for the how and where. Blocked (see SKILL.md "Sandboxed agents")? Ask the
   contributor to take them now.
8. **Hand-off:** tell the contributor clearly:

   > The plan is saved in the task file. You can now compact the conversation (`/compact` in Claude
   > Code) or start a fresh session (Codex, or any agent), then run `/contribute` again
   > (or `/contribute TASK-00X`; `$contribute` in Codex) to continue with the implementation.

   If they want to keep going right away, continue with implement.md.
