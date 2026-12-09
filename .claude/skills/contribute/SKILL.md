---
name: contribute
description: Guided contributor workflow for Karlsberg Quest - welcome, pick an open task, plan it, implement it, ship a PR. Use when someone says "I want to contribute", runs /contribute (optionally with a task ID like TASK-001 and a phase plan|implement|ship), asks "what can I work on", asks for a good first issue, or asks about community or bug tasks.
---

# Contribute

<!-- Kept in sync by hand: everything in .claude/skills/contribute/ (Claude) and
     .agents/skills/contribute/ (Codex) is an identical copy. Change both. -->

A guided workflow, one task at a time: **Welcome → Plan → Implement → Ship**. The task file in
`.mc/tasks/` is the shared memory between sessions, so a contributor can stop after any phase and
resume later in a fresh session. Phase details: [plan.md](plan.md), [implement.md](implement.md),
[ship.md](ship.md). Read the one for the current phase before acting.

Speak to the contributor directly and neutrally ("you", "the contributor", they/them).

## Arguments

| Call | What happens |
| --- | --- |
| `/contribute` | Exactly one open PR of yours names a task (see *Claims*) → offer to switch to its branch and resume it (say which). No PR, but a local branch of yours has a task `in-progress` (started before claim PRs) → offer to resume it and open the claim (plan.md step 1). Otherwise → Welcome. |
| `/contribute TASK-00X` | Check its claim first (*Claims*): someone else's open PR → say so, link it, offer the Welcome list instead; your own → ask first (*Claims*), then switch to its branch. Then jump to the task's current phase (see *Detect the phase*). |
| `/contribute TASK-00X plan\|implement\|ship` | Force that phase (warn if earlier phases look unfinished). |

In Codex the same calls start with `$contribute` instead of `/contribute`.

## Tasks and the mc tool

Tasks are Markdown files with YAML frontmatter in `.mc/tasks/todo/` (open) and `.mc/tasks/done/`,
managed by MissionControl (`mc`). Run it from the repo (or worktree) root, without `--root`.

| Need | With `mc` | Without `mc` (fallback) |
| --- | --- | --- |
| list open | `mc list tasks --open --tag bug --json`, same with `--tag community` | read frontmatter of `.mc/tasks/todo/*.md` |
| show | `mc show TASK-00X` | read the file |
| set status | `mc task move TASK-00X in-progress` (`review`, `done`) | edit `status:` and `updated: <today>` in the frontmatter |
| checklist | `mc check TASK-00X` / `mc check TASK-00X <n>` | edit the `- [ ]` lines |

Statuses: `backlog`, `todo`, `in-progress`, `review`, `done`, `cancelled`. Finish with `mc validate`
when `mc` is installed. Task file edits are committed together with the work.

## Claims

The claim on a task is an **open PR that names it**: in the title, as `Task: TASK-00X` in the body,
or as `task-00x` in the branch name (case-insensitive). The task stays `todo` on `main` until the PR
merges (`in-progress` lives on its branch), so closing the PR releases the claim. Check:

```sh
gh pr list --state open --limit 200 --json number,title,body,headRefName,isDraft,author,updatedAt \
  --jq '.[] | ([(.title, .headRefName | scan("task-[0-9]+\\b"; "i")), ((.body // "") | scan("(?m)^[^a-zA-Z0-9\\n]*task:[^a-zA-Z0-9\\n]*(task-[0-9]+)\\b"; "i")[0])] | map(ascii_upcase) | unique[]) as $t | [$t, "#\(.number)", .author.login, (if .isDraft then "draft" else "ready" end), .updatedAt[:10]] | @tsv'
gh api user -q .login   # your own login
```

**From a fork:** run `gh repo set-default schloss-karlsberg/karlsberg-quest` once, so every `gh pr`
command in these files acts on the main repo; add `--head <your-login>:<branch>` to `gh pr create`;
and use the main repo's `main` (usually the `upstream` remote: `git pull upstream main`,
`upstream/main`) wherever these files say `git pull` on `main` or `origin/main`.

- Claimed by someone else → hidden from the Welcome list, with one line under it per hidden task:
  `TASK-00X → #N, @author, draft|ready, updated YYYY-MM-DD`.
- Your own PR → offered as "resume", not as a new task. Agents of the core team share one GitHub
  account, so "your own" can be another live session's: ask before resuming, never auto-resume.
- Collection tasks are never hidden (open to many contributors).
- **Stale:** a draft not updated for more than 14 days. List the task again with a note (PR, author,
  last update). Taking it over needs a comment on that PR first and an answer from its author or a
  maintainer.
- No `gh`, no network or a sandbox: never skip the check silently. Fall back to `git ls-remote
  --heads https://github.com/schloss-karlsberg/karlsberg-quest.git | grep -io 'task-[0-9]*' | tr a-z A-Z` and mark
  matching tasks "maybe taken (branch only)" (branches can outlive their PR; fork branches don't
  show). If that fails too, show the list with a clear warning that claims could not be checked.

## Sandboxed agents

A sandbox (e.g. Codex `workspace-write`) can block a local server, Chromium, the network (`git
push`, `gh`) or, in a git worktree, `git commit`. Don't work around it with substitute commands or
ad-hoc configs: do everything else, note the blocked step in `## Progress`, and give the
contributor the exact command to run (Codex worktree: add `--add-dir <repo>/.git` to commit;
`codex exec resume` has no `--add-dir` and no `-C`: run it from inside the worktree and pass `-c 'sandbox_workspace_write.writable_roots=["<repo>/.git"]'`).
Even with that, `git add` can be denied on the worktree's `index.lock`: don't retry, hand over the exact
`git add` / `git commit` commands with the messages.
A gate or spec you could not run as written is not green.

## Detect the phase

Read the task file on the task's branch (on `main` it says `todo` while the claim PR is open):

- status `todo` / `backlog` → **Plan** (it has not started).
- Epic `in-progress` on `main` with no open claim PR → **Plan** for the next slice.
- `in-progress`, no `## Plan` section, or the plan is not marked approved → **Plan**.
- `in-progress`, `## Plan` approved, unticked plan steps or gates not green in `## Progress` → **Implement**.
- `in-progress`, every plan step ticked and `## Progress` says gates green → **Ship**.
- `review` → PR is open: show the PR link from the task file, offer to address review comments
  (back to Implement on the same branch) or to pick the next task.

## 0. Welcome

1. Greet briefly and warmly. One or two sentences: Karlsberg Quest is a free, open-source
   German-language action RPG in the browser (Vite, TypeScript, three.js) set on the Karlsberg, the
   ruined 18th-century palace of Duke Karl II. August near Homburg (Saar), with time travel between
   today and the 1790s.
2. Get current: `git switch main && git pull` when the tree is clean, otherwise `git fetch origin`
   and read the task files from `origin/main` (`git show origin/main:.mc/tasks/todo/<file>`).
   Then run the claim check (*Claims*). `git fetch` fails → say the list may be stale and follow
   the no-network bullet in *Claims*.
3. List open tasks (`todo` / `backlog`, plus epics `in-progress` on `main`: next slice) tagged `bug`
   or `community` that nobody else has claimed, deduped, **bugs first, then by priority** (1 critical ... 4 low). One line each with a one-line
   summary from the description; your own open PRs first as "resume", the hidden-task lines below:

   ```
   1. TASK-001  P2  Fix the deer bug                   bug, community      Roe deer in the tour are invisible; make the deer scene play.
   2. TASK-002  P3  Collect chestnuts during the tour  feature, community  Give the player something to collect while following the group.
   ```

4. The contributor picks one. If they are unsure ("you pick", "no idea"), pick yourself: prefer bugs
   and high priority, something that fits one session; say why in one line.
   Nothing open → say so and point to the issue forms on GitHub.
5. Go straight into **Plan** for that task (its step 1 opens the claim PR).

**One task at a time:** one claim per contributor or session. Finish (Ship) or park the current
task before offering another. Parking = an up-to-date `## Progress` note pushed to the draft PR,
which stays open. Stopping for good = `gh pr close <number> --comment "<one line why>"`: that
releases the task (`main` still says `todo`).

## Collection tasks

Tasks that stay open for many contributors (e.g. TASK-003 hunting weapons, TASK-004 Karlsberg
treasures: they say "Running collection task") are never moved to `in-progress` or `done` as a
whole. Keep their status `todo`. Write the contributor's plan and progress under
`## Plan: <contributor> - <model>` / `## Progress: <contributor> - <model>`, and on Ship append a
line to "Models so far" instead of closing the task. Each contribution has its own claim PR.

## Epics

Tasks marked **Epic** (a checklist across several systems, e.g. TASK-007) are done in slices: one
PR per slice, one slice at a time: an open slice PR claims the epic like any task. In the plan, pick ONE self-contained system (about five steps), skip every item the
task marks "verify with owner", and list the rest as `**Follow-up slices:**` (one line each) inside
`## Plan`; mark each acceptance criterion full / partial / follow-up. The first slice's claim commit
moves the epic to `in-progress`; it stays `in-progress` on `main` after each merge (never `review`
or `done`) until its last slice, and later slices leave the status alone. The next slice starts,
after the previous slice PR merged, with a fresh `## Plan` round from the follow-up list.

## Ground rules (from CONTRIBUTING.md)

German in-game text; English code, comments and commits. CC0 or own-work assets only, credited in
`public/assets/LICENSES.json`. Sourced facts, invented parts labelled FIKTION. No brand names. Story
packs are generated: edit `scripts/content-build/`, then `node scripts/content-build/build.mjs`
(`content/story/00-tour.story.json` has no builder and is edited directly).
