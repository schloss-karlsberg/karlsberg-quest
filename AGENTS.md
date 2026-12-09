# Karlsberg Quest: notes for coding agents

Karlsberg Quest is a free, open-source 3D action RPG for the browser, set on the real terrain of
Schloss Karlsberg near Homburg (Saarland), with time travel between today and the 1790s. Stack:
Vite, TypeScript (strict), three.js; Node.js 24, pnpm. Entry points: `index.html` → `src/main.ts`
→ `src/boot.ts` (renderer, world, player, UI, saves, URL flags); feature systems are registered in
`src/systems/index.ts`. Everything the player sees is German; code, comments, commits and docs are English.

## Layout

| Path | What |
| --- | --- |
| `src/systems/` | Feature systems (story, quests, combat, photo, animals, interiors, ...) |
| `src/player/` | Player, avatar, camera, input, touch mapping |
| `src/rpg/` | Items, enemies, stats |
| `content/` | Story, quests, codex packs, routes, cinematics (JSON) |
| `public/assets/` | Models, textures, `LICENSES.json` (credits for every file) |
| `scripts/` | Content builders, asset packing, dev tools |
| `tests/`, `e2e/` | Vitest unit tests; Playwright end-to-end specs |
| `docs/` | Design docs (living documents); current game concept: `docs/design/tour/README.md`, PRD: `docs/PRD.md` |
| `.mc/` | Task tracking (MissionControl) |

## Commands

```sh
pnpm install && pnpm dev              # http://localhost:5280
pnpm typecheck && pnpm test && pnpm validate && pnpm build   # the four gates, run before a PR
pnpm exec vitest run tests/<file>.test.ts                    # one unit test file
pnpm build && pnpm exec playwright test e2e/<spec>.spec.ts --workers=1   # always one worker
pnpm assets:pack <in.glb> public/assets/models/<track>/<name>.glb        # pack a model
```

On a shared machine, wrap e2e and GPU runs in `scripts/dev/heavy.sh` if present.
Every PR reports "Gates", "Quick browser checks" and "End-to-end tests". "Gates" combines
four hosted unit shards and the typecheck, validate and build job. Task-only PRs and Markdown
at the root or in `.github/` pass without running the code gates or starting a browser;
`docs/` changes still run the unit tests (some read docs) but no browser. Feature changes run the
covering specs. Shared code, unknown paths and the merge queue run the full suite. Preview
a selection with `node scripts/ci/select-e2e.ts` and check the latest head with
`gh pr checks <n>`.

If the sandbox blocks Chromium, push your branch and dispatch the smallest useful selection:

```sh
gh workflow run e2e.yml -f specs=quick --ref <branch>
gh workflow run e2e.yml -f specs="quick chapter-k2" --ref <branch>
gh run list --workflow e2e.yml --branch <branch> --limit 3
gh run watch <run-id> --exit-status
```

Once a runner picks it up, quick takes about 1.5 minutes, a selection of a few specs takes 3 to 6
minutes, and the full suite targets 11 minutes on up to 18 runners. Use the full suite (omit
`specs`) for shared or cross-system changes. The separate
title-to-credits run is available with `-f campaign=true`. See
[hosted timings and coverage](docs/e2e-ci-coverage.md) for run links and queue time.
State and DOM cases may paint only on request (`e2e/helpers/logic-page.ts`); pixel, draw-call
and frame-pacing cases must keep painting (rules in that doc, "Frames on request").

## Rules

- **Conventional Commits** (`type(scope): summary`) for commits and PR titles: release-please builds
  the changelog and releases from them. Don't edit `CHANGELOG.md` by hand.
- **Merging:** a PR is ready when "Gates" and "End-to-end tests" are green on its head and a
  reviewer other than the session that wrote it has posted a review with a verdict on the PR. The
  reviewer then queues it (`gh pr merge <n> --auto --merge`); the merge queue runs the full suite
  and moves `main`. Never `--admin`, never a push to `main`. Bundle related changes, open drafts
  until ready, keep to about five open agent PRs. Details: CONTRIBUTING.md "How a pull request merges".
- **Minimise new dependencies.** Prefer a small local helper over a package.
- **Docs live in the repo** as Markdown (`docs/`, including `docs/PRD.md`); update them with behaviour changes.
- **Assets:** CC0 from the allowed sites, own work, or AI output whose licence allows redistribution;
  every file credited in `public/assets/LICENSES.json` (checked by `tests/assets.test.ts`).
  See `docs/ART-DIRECTION.md` §8 and CONTRIBUTING.md.
- **Generated content:** edit the chapter beats in `content/story/` directly. `node scripts/content-build/build.mjs`
  rebuilds the generated packs in `content/packs/` and the K1/K2 quest files, and updates the generated
  objective in `05-enden.story.json`. Pass `--story` to also sync that file's fallback epilogue.
  The tour and party packs, other quest files and `99-test` files are edited directly. Run
  `node scripts/content-build/routes.mjs` separately to rebuild routes that have a spec in
  `scripts/content-build/routes/`. Run `pnpm validate` after content changes.
- **Chapter numbers:** the player sees „Kapitel 1“ (the tour) to „Kapitel 5“; the ids in content,
  saves and code are `tour`, `k1` … `k4` (so `k1` „Der Hof“ is the player's chapter 2). Table in
  `content/story/README.md`.
- **Gameplay** is action-RPG: quest givers, collect and kill objectives, exploration. No quizzes or word puzzles.
- **Keep touch / mobile and reduced motion working** (`src/ui/touch.ts`, the `reducedMotion` setting).
- **Gameplay contracts:** objective prompts take priority over nearby talk. Followers wait outdoors.
  Echoes advance on game time. Dialogue, cinematics and boss fights hold lamp oil. Bosses retry at
  the reached phase. The tracker, map and world share the active lead. See `docs/ACTION-RPG.md`.
- **Test sessions:** `?nosave` loads saves and settings read-only. `?fresh` skips loading the
  autosave at boot. See CONTRIBUTING.md "Testing aids" for chapter shortcuts and other URL flags.
- Facts need a source; invented parts are labelled FIKTION. No brand names (see CONTRIBUTING.md).

## Work tracking

Tasks are Markdown files in `.mc/tasks/` (MissionControl `mc`; without the CLI, read and edit the
frontmatter directly). The `contribute` skill (`.claude/skills/contribute/`, `.agents/skills/contribute/`)
is the workflow: pick a task → plan (stored in the task file) → implement → ship a PR. Starting a
task opens a draft PR as the claim; the skill hides tasks that already have one.

## More

`CONTRIBUTING.md` (setup, rules, testing aids), `docs/ARCHITECTURE.md`, `docs/ACTION-RPG.md`,
`docs/ART-DIRECTION.md`, `docs/PERFORMANCE.md`, `docs/PRD.md`, `docs/design/tour/README.md`, `content/story/README.md`, `content/quests/README.md`.
