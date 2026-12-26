# Contributing to Karlsberg Quest

Thanks for your interest. Karlsberg Quest is a German-language action RPG for the browser, built
with Vite, TypeScript (strict) and three.js. This guide is in English; **everything the player sees
in the game is German**.

By contributing you agree that your code and texts are released under the MIT License (see
[`LICENSE`](LICENSE)) and that you follow the [Code of Conduct](CODE_OF_CONDUCT.md).

**Looking for something to work on?** Open tasks (tagged `community` or `bug`) live in
[`.mc/tasks/`](.mc/tasks/) (MissionControl: `mc list tasks --open --tag community`,
or just read the Markdown files). With Claude Code or Codex, say "I want to contribute" or run
`/contribute`: the `contribute` skill (`.claude/skills/contribute/`, `.agents/skills/contribute/`)
lists the ones nobody has claimed yet, claims yours with a draft pull request when you start, and
guides you through plan, implementation and pull request. Agents also read
[`AGENTS.md`](AGENTS.md).

## Setup

You need **Node.js 24** and **pnpm** (the version is pinned in `package.json` → `packageManager`;
`corepack enable` picks it up).

```sh
pnpm install
pnpm dev          # http://localhost:5280
```

Useful URL flags for development: `?notitle`, `?nosave`, `?fresh`, `?q=low|med|high`,
`?cam=first|third`.

### Testing aids

These are intentionally **on in production** too, so you can reproduce a bug on the live site:

| Aid | What it does |
| --- | --- |
| `?debug` | Stats panel and validation. Implies `?notitle`. |
| `?notitle` | Skip the title. Without a loaded save or a story, chapter or party shortcut, start in free roam. |
| `?kapitel=2\|3\|4\|5` | A new game starts at that chapter, with matching skills and level. Chapter 2 starts at the spring in 1789 with the tour equipment and three chestnuts. From the title, the name starts the game (no tour route card). With `?notitle` a fresh game jumps immediately. Continue restores the saved chapter |
| `?era=1789` | Start in that era: `today`, `1789`, `1793-02`, `1793-07`, `1796` |
| `?x=…&z=…&yaw=…` | Start at a local position. Both coordinates must be finite and nonblank. The optional heading is in degrees. |
| `?party=museum\|burn\|keep` | Start at the end-of-game party on the plateau at dusk, credits rolling. From the title, the name starts the party (no tour route card, no tour) |
| `?manual` | Bullet time: the game advances only when stepped. `kq.step(n)` advances skill and level cards by fixed ticks (60 per second). In e2e, use `e2e/helpers/cards.ts` to advance shared UI holds too. |
| `?manual&faststep` | Campaign test mode. Dialogue uses subtitle timing on fixed steps. `kq.step(n)` and `kq.press(code, n)` update frame-driven prompts and cameras. A browser frame requested just to show that view draws it without advancing presentation again. Use `await kq.screenshotReady()` before a capture. |
| `?nosave` | Makes save slots read-only. Saved settings are loaded, and settings changes apply only for this session. „Neues Spiel“ opens the content warning directly. The title hides saved-game actions. |
| `?fresh` | Skip the boot-time autosave load and hide saved-game actions on the title. Add `&nosave` to preserve the stored game and settings when starting a test. |
| `?q=low\|med\|high`, `?cam=first\|third` | Override the graphics tier or camera for this session. |
| `window.kq` | Debug API in the browser console: teleport, set the era, step, press keys, combat hooks |
| `kq.pilot` | Scripted play on top of `window.kq`: act, observe, choose, `bulletTime(true)`, `showStrip(true)` |
| F8 (in game) | Write a playtest note with the current position and state; export it from the pause menu |

For e2e gameplay waits, boot with `?manual` and use `kq.step(n)` up to a fixed game-tick budget.
Assert the resulting state when the budget ends. Use `&idle` when the test owns the render
schedule. Each `kq.step(n)` advances `n` fixed ticks and presents one frame. It draws that frame
on the GPU only when the GPU has finished the previous stepped draw, so in a loop within one task
only the first step draws. The other steps prepare the frame (camera, HUD, frame-driven systems)
and the next animation frame paints it. Unpaced synchronous draws let software WebGL fall minutes
behind, and the browser then grows until a hosted runner runs out of memory (TASK-075). Use
`kq.step(n, { draw: true })` only when the test measures each draw (draw calls, triangles).
Use readiness assertions for asynchronous work such as asset loading and browser UI transitions.

In the normal e2e suite, check fixed work such as draw calls, triangles or ticks. Check the
active render cap in the browser and test the cadence with synthetic animation-frame timestamps.
Check held and resumed drawing over a fixed number of browser animation callbacks after queued
render requests drain. Allow a couple of draws from asynchronous requests (a streamed asset, a
delayed settings save) in a held view; a redraw on every callback must still fail. For workload deltas, load the fixture first and pair measurements at the
same camera pose and simulation tick.
If a check needs elapsed time, calibrate against a baseline from the same run or log why the
check is skipped under load. Absolute fps targets belong in dedicated GPU benchmarks.

## The four gates

Run all four before you open a pull request. On code pull requests and merge groups, four
hosted Vitest shards run beside the typecheck, validation and production build job. The
final `Gates` check reports the combined result and the unit test counts. Pages uses the
same unit shards and waits for every gate before deploying. Local `pnpm test` runs the whole
suite. See the [hosted measurements](docs/e2e-ci-coverage.md#round-13-unit-gates-baseline)
for the baseline and the cost of the longest files.

```sh
pnpm typecheck    # tsc --noEmit
pnpm test         # vitest unit tests
pnpm validate     # content validation (packs, quests, story)
pnpm build        # production build
```

### How a pull request merges

The intended merge path is GitHub's merge queue. The workflow supports it on `merge_group`.
Live activation of the branch rules is tracked in TASK-098.

**As an outside contributor, this is all you do:**

1. Open the pull request against `main` with a Conventional Commits title (see below), as a
   draft as soon as you start a task. The draft names the task (`Task: TASK-00X`) and claims it, so
   nobody else picks it; closing it releases the task. Mark it ready for review when you are done.
2. Wait for the checks. On your first pull request a maintainer has to approve the workflows
   before they run. Fork pull requests get the full merge suite and its separate early "Quick
   browser checks" result.
3. A maintainer reviews it. Push fixes to the same branch; each push runs the checks again.
4. When the review has passed and both checks are green, a maintainer queues it. You are done.

**What happens on its own after that:**

- The merge queue puts your change together with `main` and the pull requests queued ahead of
  it, and runs "Gates" and the full merge suite on the combined commit.
- If it passes, `main` moves to exactly the commit that was tested, the game is deployed, and
  your pull request shows as merged.
- If it fails, your pull request leaves the queue and stays open. The failed run says why. Push a
  fix and it is queued again, or say in the pull request that the failure is not yours.

Each queue entry plans the full suite on up to 18 runners; a second entry waits for free runners in the
20-runner pool rather than running on too few.
See the [CI measurements](docs/e2e-ci-coverage.md) for timings excluding runner queue time.

**The label `full-e2e`** makes a pull request run the full suite on the pull request itself,
before it is queued. A maintainer adds it when the selected specs look too narrow for a change.
Pull requests from forks run the full suite anyway.

**Rules for maintainers and agents:**

- **Ready** means: "Gates" and "End-to-end tests" are green on the latest commit, and a reviewer
  other than the author has passed it.
- **Review.** A pull request from an outside contributor is reviewed and approved on GitHub by a
  maintainer. A pull request written by an agent gets an independent review, posted on the pull
  request as a comment that ends with a verdict, by another agent session or Codex and never by
  the session that wrote the change. All agents use the owner's GitHub account, and GitHub does
  not let an account approve its own pull request, so no setting can check this. It is a rule of
  the project.
- **Queue it** with `gh pr merge <number> --auto --merge`. If the checks are still running, GitHub
  queues it when they are green. The reviewer queues it; a session never queues its own change.
- **What the ruleset enforces when active** ("main: tested merges"): both checks are required,
  merges go through the queue, and nobody can push, force-push or delete `main`. Organisation
  admins can merge one pull request past these rules. That exists for the release pull request:
  the Actions bot opens it, so its workflows wait for "Approve workflows to run". Agents never use
  it (`gh pr merge --admin` is off limits).
- **Few open pull requests.** Bundle related changes into one pull request. Starting a task opens
  a draft pull request that claims it; it is marked ready for review at the end. About five agent
  pull requests are ready for review at once at most. Claim drafts don't count, but each
  contributor or session holds one claim at a time. Before you mark another one ready, get an open
  one merged by reviewing it.
- **A pile of ready pull requests** goes in as one train. Branch `integrate/<name>` from
  `origin/main`, merge each reviewed head with `scripts/release/train-merge.sh <N> [<head-sha>]`,
  resolve the seams, run the four gates, push, and open one pull request from that branch. It is
  one queue entry with one full run, and GitHub marks every pull request in it as merged.
- **Train merge commits feed the changelog.** The script's merge commit is titled
  `<PR title> (#N)` (a Conventional Commit, never "Merge pull request …") and lists, in
  release-please's nested-commit blocks, the PR's `feat`/`fix`/`perf`/`docs` commits that are
  committed (committer date) before the latest release commit. release-please reads `main` newest first by date and stops at
  the last release commit, so without these two parts a branch that lived across a release loses
  its older commits from `CHANGELOG.md` and from the version bump (v0.12.1 lost 24 changelog commits
  this way). If a release lands while a train is open, rebuild the train from the new `origin/main`;
  merging `main` into it is not enough. `docs/RELEASE.md` §0b has the details.
- **A failed queue run is never re-run.** Its branch is gone, so the result would count for
  nothing. Fix the pull request and queue it again. GitHub removes the failing entry and rebuilds
  the entries behind it, so the first one that fails is the one to look at.

### What runs on a pull request

**The checks "Gates" and "End-to-end tests" must be green on the latest commit before a pull
request can be queued.** Both
report on every pull request, also when no spec had to run, so there is never a check to wait for
that does not arrive. The browser selection depends on the
changed paths. `scripts/ci/e2e-areas.ts` holds the rules, and the first rule that matches a path
decides:

| The pull request changes | Browser coverage |
| --- | --- |
| Only `.mc/` task files or Markdown at the root or in `.github/`, `.claude/`, `.agents/` | Gates, Quick browser checks and End-to-end tests report success without starting Vitest or Chromium |
| Only other docs (`docs/`, the story bible, Markdown under `scripts/`) | Gates in full (unit tests read some docs); both browser checks report success without Chromium |
| Only unit tests or developer tooling | Quick browser checks |
| A feature system, content, a spec or an e2e helper | Quick browser checks, smoke and covering tests |
| Shared code, a workflow, CI scripts or a path without a rule | Full merge suite, with quick checks reporting first |
| Anything, from a fork | Full merge suite and quick checks |

Documentation bypass applies to pull requests with a known, nonempty diff
(`scripts/ci/docs-only.ts`). Bundled release notes and other Markdown in game or test inputs
still use the applicable checks. A pull request that changes `scripts/ci/` or a workflow
always runs every gate. The `full-e2e` label and fork policy keep their full browser coverage.

- See what your branch will run, before you push: `node scripts/ci/select-e2e.ts` (committed
  changes against `origin/main`; `--base <ref>` picks another base). On the pull request, the
  summary of the job "Select specs and build" lists every changed path with its rule.
- Force the full suite on a pull request: add the label `full-e2e`, then push or re-run the run
  (`gh run rerun <run-id>`). Or start it by hand on the branch: `gh workflow run e2e.yml --ref <branch>`.
- The merge suite plays through the Tour, K1–K4 and the earned ending, using Continue at
  each boundary with the autosave from the preceding leg. The chapter and ending specs can
  also run independently. The uninterrupted campaign runs after pushes to `main`, opens
  or updates an issue on failure and closes it when `main` is green again. Dispatch it with `gh workflow run e2e.yml -f campaign=true --ref <branch>`.
- A changed spec selects itself. A changed file in `e2e/helpers/` selects every spec that imports it.
  A file that a spec imports or reads with `new URL('../…', import.meta.url)` (a game module, a
  save fixture in `tests/fixtures/`) selects that spec too. Load files in specs only in these two
  ways, never by a path relative to the working directory: the selection cannot see those.
- Only a green "End-to-end tests" on the latest commit counts. A cancelled run does not pass.
  Seen on #143, where a run was cancelled by hand while one shard ran and eleven waited: all
  shards ended as cancelled within 20 seconds, "End-to-end tests" stayed pending until its job
  got a runner (11 minutes that night) and then reported a failure. `gh pr checks` exits with 8
  while it is pending and with 1 afterwards, and the checks API shows `completed / failure`.
  `gh run rerun <run-id>` runs a cancelled run again.
- A newer push cancels the old run's jobs, and shards that are still running stop themselves
  within about a minute, so an older commit ends with a red "End-to-end tests".
- A pull request that changes `scripts/ci/`, the shard planner or a workflow always runs the full
  suite. The workflow decides that itself, before it runs the selection script, and it checks that
  a full run contains every spec file. A pull request can still edit the workflow file it is
  tested with. That is how `pull_request` workflows work, and it is what review is for.
- A new directory needs no rule to be safe: an unknown path runs the full suite. New files below
  `src/` need a rule (`tests/e2e-select.test.ts` says which), so that later changes stay cheap.
- A failed shard: `gh run rerun <run-id> --failed` repeats only the failed shards.

The full suite runs before every merge:

- **In the merge queue** (`merge_group`), on up to 18 runners, once for every queued pull request together
  with the ones ahead of it. GitHub does not combine these builds: three queued pull requests are
  three full runs. A train (see "How a pull request merges") is how several pull requests share
  one run.
- **On a push to `main`**, on up to 18 runners, when the commit did not come through the queue (the
  release pull request, merged by an admin). A commit that already passed in the queue or in a
  manual full run is not tested again. Each push and merge group has its own concurrency group.
- **By hand**: `gh workflow run e2e.yml --ref <branch>` without `specs`.

#### When main is red

`main` deploys to the live game, so a red run on `main` comes first.

- `main` moves only to commits that passed the full suite in the merge queue, so a red `main` is
  rare: a merge past the queue, or a test that fails only some of the time.
  `gh run list --workflow e2e.yml --branch main --limit 5` shows the runs.
- A failed run opens the issue "End-to-end tests are red on main" with the failed shards and the
  commits since the previous push. Later red runs comment on it, and the first green run closes it.
- Find the merge in that commit range, then fix forward or revert it. Until `main` is green, merge
  only the fix or the revert.
- The run on `main` does not retry: a flaky test turns `main` red, and the issue links its shard.
  On a pull request a test that failed and then passed on its retry leaves the check green, but
  the run carries the warning "Flaky e2e tests" and its summary lists them. Treat each as a bug:
  fix it or file a task, and say so in the pull request.

### End-to-end tests

The GitHub Actions e2e workflow builds `dist/` once, reuses the pnpm store and caches full
Chromium. Test-level shards each use one Chromium worker with SwiftShader. The planner sizes
the matrix by estimated work. Every full suite (pull request, `merge_group`, push to `main`,
manual) can use 18 of the 20 hosted slots. Path-selected runs can use ten. Full runs aim
for seven minutes of measured tests per shard to leave room for setup and worker overhead
within the eight-minute job target (TASK-094). The heaviest individual case sets the lower
bound for shard size.
It checks the generated test filters through Playwright discovery before scheduling runners.
The job "Quick browser checks" runs in parallel with the other shards. It covers the title,
first play, dialogue, era shift, combat, Continue and a reduced-motion touch boot.

`scripts/ci/e2e-minutes.ts` and `scripts/ci/e2e-case-minutes.json` contain the spec and case
weights used by the planner. The result job joins shard reports into a timing table. Full runs also report wall time,
the longest regular shard and the five slowest specs, and annotate shards over nine minutes.
The result job uploads
`e2e-case-timings-*`; every shard uploads its report as `e2e-timings-*`. After tests were added or
got slower, recalibrate from two or three full runs (`gh run download <id> -p 'e2e-timings-*'`,
then `node scripts/ci/e2e-calibrate.ts`, usage in its header). The planner warns when a shard is
planned above 27 of its 36 minutes. A shard that reaches its budget anyway reports the tests that
did not run as a planning failure ("Tests that did not run" in the run summary), not as a test
failure; the run still fails, because that coverage did not run.
Hosted tests default to 640×360 and SwiftShader selects Niedrig, which
uses pixel ratio 1, shorter terrain and tree LOD distances, and no shadows. Touch layouts,
reference screenshots and render checks can specify their own viewport or graphics tier.
A check that raises the tier in `?manual` also boots with `&idle`: a Hoch frame takes tens of
seconds on a hosted runner, and each wait or screenshot otherwise queues behind several of them.
A newer run cancels the previous run for the same PR. Failed shards upload their HTML report,
the JSON report and screenshots as an `e2e-results-*` artifact.

A regular hosted test gets one retry on pull requests and manual selections. The early check,
the campaign cases and tests on `main` run once. A test that passes on its retry is reported as flaky (see "When main is red"). Local
runs never retry. The default test and
assertion timeouts and explicit test and screenshot timeouts are tripled through `ciScale` in
`e2e/helpers/ci.ts`. The quick tier has a four-minute Playwright deadline. The remaining merge-suite shards
have 36 minutes, and the uninterrupted campaign has 115 minutes.

Hosted shards differ from a local run in two ways that tests must allow for. Full Chromium grants
pointer lock without a click, while the local headless shell never does. A test that needs to run
without the lock calls `kq.ctx.input.releaseLock()` and waits for `document.pointerLockElement` to
clear. Software frames also take up to a second, so wall-clock waits stretch:

- Poll frame-driven state with `expect.poll` and a `ciScale` timeout, not a fixed `waitForTimeout`.
- Measure HUD lines with wall-clock timers in the `page.evaluate` that shows them.
- Give CDP touch events their own `timestamp` (`Finger` in `e2e/touch.spec.ts`). Otherwise a slow
  acknowledgement stretches a tap past the 450 ms tap window.

Run the quick check or a targeted selection on a pushed branch when local Chromium is
unavailable. Quick took about 2 minutes and a small targeted selection takes several minutes,
excluding runner queues. Check the selection estimate with `node scripts/ci/select-e2e.ts`.

```sh
gh workflow run e2e.yml -f specs=quick --ref <branch>
gh workflow run e2e.yml -f specs="quick chapter-k2" --ref <branch>
```

Omit `specs` for the full suite when shared code or multiple systems change. A full run
takes about 12.5 minutes excluding queues (docs/e2e-ci-coverage.md). A targeted dispatch reports as
"End-to-end tests (manual selection)".

Wall-clock framerate checks and the walk performance sample run locally on a quiet machine.
The real-GPU suite and mobile UI tour have their own local configs. CI still runs the walk
behaviour, graphics settings, render budgets and first-input transfer budget checks.

Logic-only campaign legs use `?manual&faststep&idle` to advance gameplay and prepare UI
without painting every step. K4 keeps the animation clock for the kennel finale. Pixel checks
can request frames explicitly.

**Frames on request.** A case that asserts game state or DOM layout, not pixels, loads
`e2e/helpers/logic-page.ts` (`await logicPage(page)` before the first `goto`, or
`import { logicTest as test }`). On hosted runs the game then prepares every frame but paints
only when the case asks (`kq.screenshotReady(n)`, `kq.step(n, { draw: true })`). This made
the campaign chain ten times faster and most such cases three to five times faster
(docs/e2e-ci-coverage.md, "Frames on request"). Keep painting for anything that reads pixels,
counts draw calls or measures frame pacing (photo grading, `party`, `framerate`, `art`). Every
view the case would photograph still draws one real frame on hosted runs (`drawOnce(page)` or
`kq.screenshotReady(1)`), so render errors keep failing it. Locally `logicPage` does nothing
(review screenshots are on); prefix the command with `CI=1` to reproduce a hosted run. Recorded voice
and frame-pacing tests use their own settings. Optional review images are enabled locally
and can be enabled with `KQ_E2E_SCREENSHOTS=1` when running with `CI=1`. Use ordinary `?manual` for recorded audio.

The chapter transitions in `campaign-handoffs.spec.ts` open Continue on a fresh page and
check the saved story, position, inventory, discoveries, quests, XP, equipment and choices.
The on-demand uninterrupted run also uploads diagnostic saves at the chapter boundaries.

```sh
pnpm e2e --workers=1
```

Always use `--workers=1`: the game is GPU-heavy, and parallel workers produce flaky timings.
The preview server uses port 5281 by default (5281 + k inside `heavy.sh` slot k, see below). To
run suites from several checkouts at the same time, give each its own port, e.g.
`KQ_E2E_PORT=5301 pnpm e2e --workers=1`.

On a machine shared by several sessions, wrap heavy jobs (e2e, real-GPU screenshots, local model
runs) in `scripts/dev/heavy.sh`. It is a machine-wide lock with three slots (`KQ_HEAVY_SLOTS`,
default 3) and a first-come-first-served queue, so up to three normal jobs, such as SwiftShader
e2e specs, run at once. `scripts/dev/heavy.sh --status` shows each slot's holder and the queue.
Hold a slot for one spec file or one screenshot set at a time, never a whole multi-spec batch, so
short jobs can interleave:

```sh
for s in e2e/a.spec.ts e2e/b.spec.ts; do scripts/dev/heavy.sh -- pnpm exec playwright test "$s" --workers=1; done
```

Jobs that need a quiet machine pass `--exclusive`, which takes every slot: the walk, framerate
and perf specs, the real-GPU config (`playwright.gpu.config.ts`), real-GPU screenshot sets and
local model runs (MOSS / TTS). An exclusive job waits until all slots are free, and jobs queued
behind it wait as well, so it cannot starve:

```sh
scripts/dev/heavy.sh --exclusive --max-hold 10 -- pnpm exec playwright test e2e/framerate.spec.ts --workers=1
scripts/dev/heavy.sh --exclusive --max-hold 15 -- pnpm exec playwright test -c playwright.gpu.config.ts --workers=1
```

The real-GPU and fixed-port tools refuse a normal slot (exit 2), so run them `--exclusive`:
`scripts/dev/mobile-tour.ts` (mobile UI tour, port 5340), `scripts/dev/storyboard.mjs` (5370) and
`scripts/dev/look.mjs` (5602). Each also takes its port from the slot (base + k in slot k) unless
`KQ_MOBILE_PORT`, `KQ_STORYBOARD_PORT` or `KQ_LOOK_PORT` is set. `heavy.sh` passes the job
`KQ_HEAVY_SLOT` and `KQ_HEAVY_MODE` (`exclusive` or `normal`). The walk "d" perf, framerate and perf specs and
`playwright.gpu.config.ts` print a warning, but don't fail, when they run in a normal slot while other
slots are busy. In slot k ≥ 1 the Playwright artifacts and screenshots go to
`test-results/artifacts-slot<k>` and `test-results/screens-slot<k>`, so two jobs from the same checkout
never wipe or overwrite each other's files. Slot 0 and exclusive jobs keep `test-results/artifacts`
and `test-results/screens`.

Pass `--max-hold 15` or less. The merge gate (`KQ_HEAVY_OWNER=kq-integrate` or `kq-integrate-*`)
has a priority lane: it goes ahead of the queue, but after 2 priority holds in a row the oldest
waiting normal job gets the next hold. A priority job without `--max-hold` of 15 or less is refused
(exit 2); for everyone else a larger value only prints a warning. `--status` marks priority tickets
with `P` and exclusive tickets with `X`, and shows who is next.

To compare campaign timings, build once and run both modes with the same machine,
browser and port. Use Playwright’s reported durations so time in the lock queue is excluded.
Leave `CAMPAIGN_FROM` and `CAMPAIGN_TO` unset for an uninterrupted run and fixture capture.

```sh
pnpm build
for fast in 0 1; do
  KQ_E2E_CAMPAIGN=1 CAMPAIGN_FASTSTEP=$fast KQ_E2E_PORT=5405 scripts/dev/heavy.sh --max-hold 15 pnpm exec playwright test e2e/campaign.spec.ts --workers=1 --reporter=line || exit 1
done
```

Vitest prints a `FAIL` line with the file and case name for each failed test.
Capture both output streams when investigating a load flake, for example
`pnpm test --maxWorkers=1 >/tmp/kq-vitest.log 2>&1`.

## Project rules

These are not negotiable; pull requests that break them cannot be merged.

### Art assets: CC0, or licensed AI-generated

- Use only **CC0 1.0** assets, downloaded from the official sites: [Poly Haven](https://polyhaven.com),
  [ambientCG](https://ambientcg.com), [Kenney](https://kenney.nl),
  [Quaternius](https://quaternius.com) and [poly.pizza](https://poly.pizza) (with the CC0 filter).
- Your own models are welcome as CC0: model them in Blender, put the source in `art/<track>/`
  (the `.blend` with packed textures and no local paths, best with the script that builds it),
  and credit the file with your name and the exact GitHub `blob/main/art/<track>/…` URL in this
  repository. Use a canonical path with no empty, `.` or `..` segments, query or fragment.
  The URL must point to a Git-tracked regular file that resolves inside `art/`. See
  [docs/ART-DIRECTION.md §8](docs/ART-DIRECTION.md#8-assets) („Own models“),
  [`art/weapons/README.md`](art/weapons/README.md) and
  [`art/treasures/README.md`](art/treasures/README.md).
- AI-generated assets are allowed when the generating tool's licence permits public redistribution of
  the output. Credit each file in `LICENSES.json` with the tool, model and version, date and licence;
  our own generated files are released as CC0. No likeness of a real living person without that
  person's consent; historical figures may be modelled from public-domain portraits.
- Sound clips in `public/sfx/` are credited in the `sounds` list of `LICENSES.json` (model, prompt, seed,
  date); generated output is CC0.
- Voice clips in `public/voice/` use MOSS-TTS-v1.5 (OpenMOSS, Apache-2.0 model). Credit each voice in
  the `voices` list of `LICENSES.json`. Synthetic output is CC0. A real-person voice requires a
  named credit, written public consent in moss-service and an output licence limited to this game.
  `tests/voice-assets.test.ts` enforces the asset rules, including the exclusion of ElevenLabs output.
- Credit **every file** in [`public/assets/LICENSES.json`](public/assets/LICENSES.json) with its
  name, author and source URL. The entry then appears in the game under „Lizenzen & Quellen“.
- Treat downloaded archives as untrusted data: unpack them into a fresh, empty directory and never
  run scripts that come with them. Pack models and textures with the `pnpm assets:*` scripts.

### Facts and fiction

- Every historical or regional fact in the game needs a source.
- Invented parts are labelled **FIKTION** (in the codex and the Chronik). Real people only say and
  do what is documented.

### Original work only

No names, characters, lore, mechanics-by-name or assets from existing games or other franchises.
Inspiration is fine; copying is not.

### German in-game text

All player-facing strings (UI, dialogue, quests, codex) are German. Code, comments and commit
messages are English.

### Brands and trademarks

- Do **not** name the brewery brand that shares the Karlsberg name anywhere: not in code, content,
  docs, commit messages or issues. Write around it ("any brewery", "the real beer label").
- The only exception: the hidden bottle collectibles may carry the real beer label as a
  **swappable placeholder**: one constant or texture, plain text only, **no logo artwork**. It never
  appears in the codex, quests or dialogue. Don't name the brand anywhere else, and don't add any
  other brand logos or artwork to the repository.

## Story content

Edit chapter beats in `content/story/` directly. The generated content is committed alongside the
builders in [`scripts/content-build/`](scripts/content-build/). Edit the builders for generated packs
(for example, `kapitel1.mjs` or `codex.mjs`), the K1/K2 quest files, and the generated objective and
fallback epilogue in `05-enden.story.json`. Edit the tour and party packs, other quest files and
`99-test` files directly.

```sh
node scripts/content-build/build.mjs
node scripts/content-build/routes.mjs  # separately, after changing a route spec
```

The regular build updates the ending objective. Add `--story` to sync the ending's fallback
epilogue as well. The route builder writes the routes with a spec in `scripts/content-build/routes/`.
Run `pnpm validate` and `pnpm test` and commit changed builder inputs with the outputs.

## Documentation

[`docs/PRD.md`](docs/PRD.md) and the other files in [`docs/`](docs/) are living documents; the current game
concept (the guided tour with time travel) is in [`docs/design/tour/README.md`](docs/design/tour/README.md). When you change
behaviour, content or design, update them in the same pull request:

- add a row to the log in [`docs/ACTION-RPG.md`](docs/ACTION-RPG.md) §14, and
- add an entry to the changelog table at the top of [`docs/PRD.md`](docs/PRD.md).

## Commit messages: Conventional Commits

Commit messages and pull request titles follow [Conventional Commits](https://www.conventionalcommits.org/):
`type(scope): summary`, in English, imperative, lower case after the colon.

```
feat(quelle): touching the spring starts the first time travel
fix(combat): Irrlichter stay hittable after a Bannlicht
docs(release): how to cut a release
```

- **Types:** `feat` (new for players), `fix` (bug fix), `perf` (faster or lighter), `refactor`,
  `docs`, `test`, `build`, `ci`, `chore`. A breaking change (e.g. old saves no longer load) gets a
  `!` after the type or scope, or a `BREAKING CHANGE:` footer.
- **Scopes** (optional): `story`, `quelle`, `combat`, `camera`, `touch`, `render`, `content`, `ui`,
  `release`, `env` (`main` is reserved for release-please's release PR). Pick the closest one or
  leave it out.
- **Merges into `main`** use `git merge --no-ff`, and the merge commit's summary is itself a
  conventional summary for the whole branch (e.g. `feat(touch): touch controls phase 1`), not
  "Merge branch …". In a train, `scripts/release/train-merge.sh` writes it from the PR title
  (see "How a pull request merges"). On GitHub, use "Squash and merge" or keep the PR title as
  the merge summary.
  That summary is what release-please reads for `CHANGELOG.md` and the GitHub Release: `feat`,
  `fix`, `perf` and `docs` appear there; `refactor`, `test`, `build`, `ci` and `chore` stay hidden.
- The PR title is checked by the "PR title" workflow (`.github/workflows/pr-lint.yml`).

## Pull requests

- Open pull requests against `main`, with a Conventional Commits title (see above). Bundle related
  changes into one pull request. Open it as a draft when you start the task (it claims the task)
  and mark it ready for review when you are done.
- "How a pull request merges" says what happens next: checks, review, the merge queue.
- Fill in the pull request template: gates, asset credits, FIKTION labels.
- For bugs, include the browser, GPU and URL flags, and if you can, the F8 note from the game.

## Reporting bugs and ideas

Use the issue forms (bug report or idea). For security issues, see [`SECURITY.md`](SECURITY.md);
do not open a public issue.
