/**
 * Which end-to-end specs a changed path can affect (pull requests only; see select-e2e.ts).
 *
 * The first rule that matches a path decides. A path that matches no rule runs the full suite, so
 * a new directory is safe before anyone maps it. Spec names are file names without `.spec.ts`.
 *
 * - `none`: the path cannot reach the built game or the hosted Playwright run (docs, task files,
 *   unit tests, tooling). The Gates workflow still covers it.
 * - `full`: shared code. Everything can break, so everything runs.
 * - a spec list: the specs that exercise the area. Every PR selection adds quick checks and smoke.
 *   The uninterrupted campaign runs separately after a merge or on demand.
 *
 * `e2e/*.spec.ts` and `e2e/helpers/**` are handled in select-e2e.ts: a spec selects itself, and a
 * helper selects every spec that imports it. A file that a spec imports or reads (a game module,
 * a save fixture) also selects that spec, even below a `none` rule.
 * A pull request from a fork always runs the full suite.
 *
 * tests/e2e-select.test.ts checks the names and globs here against the repository.
 */

export type AreaTarget = 'none' | 'full' | readonly string[];
export type AreaRule = { paths: readonly string[]; run: AreaTarget; why: string };

/** Added to every selection that runs at least one spec. */
export const ALWAYS_SPECS: readonly string[] = ['quick', 'smoke'];

/** The uninterrupted campaign is outside the merge suite. */
export const FULL_ONLY_SPECS: readonly string[] = ['campaign'];

/** A pull request with this label always runs the full suite. */
export const FULL_LABEL = 'full-e2e';

const handoffs = 'campaign-handoffs';
const tour = [handoffs, 'tour-slice', 'chapter-prolog', 'walk', 'animals', 'kastanien', 'pacing', 'integration'];
const k1 = [handoffs, 'chapter-k1', 'chapter-k1-quelle', 'chapter-k1-disguise', 'quelle', 'pol-flow', 'twins-echo', 'setpieces'];
const k2 = [handoffs, 'chapter-k2', 'pikeur-credit', 'stage-k2k4', 'twins-echo', 'readability', 'pilot'];
const k3 = [handoffs, 'chapter-k3', 'chapter-k3-autosave', 'festsaal-choice', 'k3-stage', 'jaguar-quest', 'setpieces'];
const k4 = [handoffs, 'chapter-k4', 'enge-save', 'stage-k2k4', 'setpieces', 'touch'];
const endings = [handoffs, 'campaign-endings', 'endings-pictures', 'epilogue-resume', 'party', 'story', 'chapter-k4', 'pol-flow', 'stage-k2k4', 'setpieces'];
/** Every chapter playthrough and story check except the campaign. */
const playthroughs = [...tour, ...k1, ...k2, ...k3, ...k4, ...endings, 'quests', 'npc', 'voice'];
/** The placeholder story, quests and packs that feature specs boot instead of the real chapters. */
const testContent = ['quests', 'pacing', 'npc', 'chronik', 'court', 'progression', 'hunt-ext', 'interiors', 'pol-flow', 'photo', 'touch', 'voice', 'integration'];
const hudAndMenus = [
  'accessibility', 'pacing', 'pol-flow', 'readability', 'desktop-layout', 'touch', 'touch-layout', 'hunt-meter', 'minimap', 'perf', 'skills', 'chronik', 'notes',
  'progression', 'story', 'photo', 'party', 'quests', 'npc', 'tour-slice', 'chapter-prolog', 'kastanien', 'bauwagen', 'framerate',
];
const touchUi = ['touch', 'touch-layout', 'cinematic', 'animals', 'minimap', 'photo', 'party', 'tour-slice', 'chapter-prolog', 'kastanien', 'bauwagen', 'pol-flow', 'readability'];
const fights = [
  handoffs, 'chapter-k2', 'chapter-k3', 'touch', 'touch-layout',
  'combat', 'combat-variety', 'fun-combat', 'steinfresser-crust', 'readability', 'camera', 'pilot', 'progression', 'enge-save', 'jaguar-quest',
  'pikeur-credit', 'world', 'pacing', 'chapter-k1', 'chapter-k4', 'epilogue-resume', 'forage',
];
const models = [
  'art', 'polish-art', 'scenery', 'perf', 'avatar-mpfb', 'interiors', 'flaschen', 'readability', 'animals', 'world', 'party', 'walk',
  // enemy models
  'combat', 'combat-variety', 'fun-combat', 'steinfresser-crust',
  // tree models and their shadows
  'turn-light',
];

export const AREA_RULES: readonly AreaRule[] = [
  // --- Bundled into the game although it looks like documentation -------------------------------
  { paths: ['content/release-notes/**'], run: ['accessibility'], why: 'player notes shown in the game' },

  // --- No effect on the built game or the hosted run ---------------------------------------------
  { paths: ['.mc/**', 'docs/**', 'research/**', '.claude/**', '.agents/**'], run: 'none', why: 'tasks, docs and agent notes' },
  { paths: ['**/*.md', 'LICENSE', '.gitignore', '.env.example'], run: 'none', why: 'text files outside the build' },
  { paths: ['content/bible/**', 'content/schema/**'], run: 'none', why: 'story bible and schemas (not bundled)' },
  { paths: ['tests/fixtures/**'], run: ['chapter-prolog'], why: 'save fixtures that specs load' },
  { paths: ['tests/**'], run: 'none', why: 'unit tests (Gates)' },
  { paths: ['e2e/gpu/**', 'e2e/mobile/**', 'playwright.gpu.config.ts'], run: 'none', why: 'local-only Playwright configs' },
  // The workflow decides these two itself, before it runs the selection (see e2e.yml).
  { paths: ['.github/workflows/**'], run: 'full', why: 'a workflow' },
  { paths: ['.github/**'], run: 'none', why: 'issue and pull request templates' },
  { paths: ['.release-please-manifest.json', 'release-please-config.json'], run: 'none', why: 'release tooling' },
  { paths: ['scripts/dev/heavy-env.*'], run: 'full', why: 'imported by the Playwright config and specs' },
  { paths: ['scripts/dev/plan-e2e-shards.ts', 'scripts/ci/**'], run: 'full', why: 'e2e selection and shard planning' },
  { paths: ['scripts/content-build/**'], run: 'full', why: 'content builders' },
  {
    paths: [
      'scripts/dev/**', 'scripts/assets/**', 'scripts/chars/**', 'scripts/voice/**', 'scripts/release/**', 'scripts/lib/**',
      'scripts/content-validation/**', 'scripts/validate-content.ts', 'scripts/sim-combat.ts', 'scripts/bench-minimap.ts',
      'scripts/prepare-data.ts',
    ],
    run: 'none',
    why: 'developer tooling (not bundled, not used by the hosted run)',
  },

  // --- Shared code: the full suite ---------------------------------------------------------------
  {
    paths: ['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'tsconfig.json', 'vite.config.ts', 'playwright.config.ts', 'index.html'],
    run: 'full',
    why: 'build, dependencies or Playwright config',
  },
  { paths: ['src/boot.ts', 'src/main.ts', 'src/buildInfo.ts'], run: 'full', why: 'boot' },
  { paths: ['src/core/**', 'src/player/**', 'src/render/**', 'src/debug/**'], run: 'full', why: 'core, player, render pipeline or test hooks' },
  { paths: ['src/content/**', 'src/data/**', 'src/i18n/**'], run: 'full', why: 'content database, terrain data or shared strings' },
  { paths: ['src/systems/index.ts', 'src/systems/contracts.ts'], run: 'full', why: 'system registry and contracts' },
  { paths: ['src/world/crowd.ts'], run: ['walk', 'tour-slice', 'party', 'k3-stage'], why: 'tour crowd' },
  { paths: ['src/world/**', 'public/data/**'], run: 'full', why: 'terrain, collision and world rendering' },
  { paths: ['src/assets/loader.ts', 'src/assets/manifest.ts', 'src/assets/types.ts'], run: 'full', why: 'asset loader' },

  {
    paths: ['src/systems/story/validate.ts', 'src/systems/story/validate-cli.ts', 'src/systems/quests/validate.ts', 'src/systems/quests/validate-cli.ts'],
    run: 'none',
    why: 'story and quest validators used by pnpm validate and unit tests',
  },

  // --- Story spine: every playthrough except the campaign ----------------------------------------
  { paths: ['src/systems/story/title/**'], run: [handoffs, 'story', 'accessibility', 'touch', 'chapter-prolog', 'party', 'epilogue-resume'], why: 'title screen' },
  { paths: ['src/systems/story/endings/**'], run: endings, why: 'endings' },
  { paths: ['src/systems/story/**', 'src/systems/quests/**'], run: playthroughs, why: 'story engine and quests' },
  { paths: ['content/story/00-tour.story.json', 'content/packs/tour.pack.json'], run: [...tour, 'story', 'npc'], why: 'tour content' },
  { paths: ['content/story/01-*', 'content/packs/kapitel-1.pack.json', 'content/quests/01-*'], run: [...k1, 'integration', 'tour-slice'], why: 'chapter 1 content' },
  { paths: ['content/story/02-*', 'content/packs/kapitel-2.pack.json', 'content/quests/02-*'], run: k2, why: 'chapter 2 content' },
  { paths: ['content/story/03-*', 'content/packs/kapitel-3.pack.json', 'content/quests/03-*'], run: k3, why: 'chapter 3 content' },
  { paths: ['content/story/04-*', 'content/packs/kapitel-4.pack.json', 'content/quests/04-*'], run: k4, why: 'chapter 4 content' },
  { paths: ['content/story/05-*', 'content/packs/enden.pack.json'], run: endings, why: 'endings content' },
  { paths: ['content/story/99-*', 'content/quests/99-*', 'content/test/**', 'content/examples/**'], run: testContent, why: 'placeholder and example content' },
  { paths: ['content/packs/codex.pack.json'], run: ['chronik', 'bauwagen', 'twins-echo', 'npc', 'integration'], why: 'codex' },
  { paths: ['content/packs/speakers.pack.json', 'content/packs/voices.pack.json'], run: ['voice', 'npc', 'story', 'tour-slice', 'pol-flow', 'quests'], why: 'speakers and voices' },
  { paths: ['content/packs/party.pack.json', 'content/party/**', 'content/credits.json'], run: endings, why: 'party and credits' },
  { paths: ['content/photo/**'], run: ['photo', 'animals', 'tour-slice'], why: 'photo targets' },
  { paths: ['content/cinematics/**'], run: ['cinematic', 'animals', 'tour-slice'], why: 'cinematics' },
  { paths: ['content/routes/**'], run: ['walk', 'tour-slice', 'integration', 'travel-paths'], why: 'routes' },
  { paths: ['content/collectibles/**'], run: ['flaschen'], why: 'collectibles' },

  // --- Shared presentation -----------------------------------------------------------------------
  { paths: ['src/ui/releaseNotes.ts', 'src/ui/news.ts'], run: ['accessibility'], why: 'release notes page' },
  { paths: ['src/ui/touch.ts', 'src/ui/touch.css', 'src/ui/touchIcons.ts', 'src/ui/pointerTap.ts'], run: touchUi, why: 'touch controls' },
  { paths: ['src/ui/bossBand.ts'], run: ['touch-layout', 'touch', 'readability'], why: 'phone boss band and action controls' },
  { paths: ['src/ui/**'], run: hudAndMenus, why: 'HUD, menus and settings' },
  { paths: ['src/rpg/**'], run: fights, why: 'items, enemies and stats' },
  { paths: ['src/audio/**'], run: ['voice', 'fx', 'hunt', 'tour-slice', 'notes'], why: 'audio' },
  { paths: ['src/assets/manifests/**', 'public/assets/models/**', 'public/assets/textures/**', 'public/assets/hdri/**'], run: models, why: 'models and textures' },
  { paths: ['public/assets/LICENSES.json'], run: ['art', 'story'], why: 'licence credits page' },
  { paths: ['public/voice/**'], run: ['voice', 'tour-slice', 'quests'], why: 'voice clips' },
  { paths: ['public/sfx/hounds/**'], run: ['hunt', 'k3-stage'], why: 'hound voices' },
  { paths: ['public/sfx/dogs/**'], run: ['tour-slice'], why: 'tour dogs' },
  { paths: ['public/sfx/fire/**'], run: ['fx', 'k3-stage'], why: 'fire' },
  { paths: ['public/sfx/horn/**'], run: ['hunt', 'hunt-ext', 'story'], why: 'horn' },

  // --- Feature systems ---------------------------------------------------------------------------
  { paths: ['src/systems/ambience/**'], run: ['fx', 'skills'], why: 'ambience' },
  { paths: ['src/systems/animals/**', 'src/systems/fauna/**'], run: ['animals', 'tour-slice', 'party', 'photo', 'cinematic', 'hunt-ext'], why: 'animals' },
  { paths: ['src/systems/barks/**'], run: ['npc', 'tour-slice', 'walk'], why: 'barks' },
  { paths: ['src/systems/say/**'], run: ['voice', 'skills'], why: 'the „Etwas sagen“ key' },
  { paths: ['src/systems/bleiche/**'], run: ['chapter-k1-quelle', 'quelle', 'chapter-k1'], why: 'Bleiche' },
  // characters/rig.ts also drives the enemy rigs (combat/rigged.ts), court props and the scenery.
  {
    paths: ['src/systems/characters/**'],
    run: ['polish-art', 'avatar-mpfb', 'npc', 'party', 'walk', 'readability', 'tour-slice', 'court', 'scenery', 'animals', ...fights],
    why: 'character rigs and shaders',
  },
  { paths: ['src/systems/people/**'], run: ['polish-art', 'avatar-mpfb', 'npc', 'party', 'walk', 'readability', 'tour-slice'], why: 'people' },
  { paths: ['src/systems/chronik/**'], run: [handoffs, 'chapter-k1', 'chapter-k2', 'chapter-k3', 'chapter-k4', 'photo', 'chronik', 'twins-echo', 'stage-k2k4', 'bauwagen', 'npc', 'pacing', 'minimap', 'integration'], why: 'Chronik' },
  { paths: ['src/systems/cinematic/**'], run: [handoffs, 'chapter-k2', 'chapter-k4', 'stage-k2k4', 'cinematic', 'animals', 'party', 'tour-slice', 'photo', 'touch'], why: 'cinematics' },
  { paths: ['src/systems/combat/**'], run: fights, why: 'combat' },
  { paths: ['src/systems/court/**', 'src/systems/court-k1/**'], run: ['court', 'hunt-meter', 'chapter-k1-disguise', 'chapter-k1-quelle', 'chapter-k1', 'avatar-mpfb', 'integration'], why: 'court' },
  { paths: ['src/systems/flaschen/**'], run: ['flaschen'], why: 'bottles' },
  { paths: ['src/systems/forage/**'], run: ['forage', 'kastanien', 'combat', 'touch', 'animals', 'hunt', 'tour-slice'], why: 'foraging: throwing chestnuts, cutting plants' },
  { paths: ['src/systems/footsteps/**'], run: ['notes', 'progression'], why: 'footsteps' },
  {
    paths: ['src/systems/fx/**'],
    run: [handoffs, 'fx', 'k3-stage', 'stage-k2k4', 'twins-echo', 'setpieces', 'quelle', 'skills', 'polish-art', 'interiors', 'scenery', 'integration', 'tour-slice', 'chapter-k3', 'chapter-k4'],
    why: 'effects and staged set pieces',
  },
  { paths: ['src/systems/home.ts'], run: ['story', 'chapter-k2', 'hunt-ext', 'quelle', 'world', 'progression'], why: 'homecoming' },
  {
    paths: ['src/systems/hunt/**'],
    run: [handoffs, 'chapter-k3', 'hunt', 'hunt-ext', 'hunt-meter', 'chapter-k2', 'pikeur-credit', 'setpieces', 'stage-k2k4', 'readability', 'polish-art', 'k3-stage', 'skills', 'combat', 'npc', 'touch', 'chapter-k4', 'chapter-k1', 'integration'],
    why: 'hunt and lantern',
  },
  { paths: ['src/systems/interiors/**'], run: [handoffs, 'interiors', 'chapter-k3', 'chapter-k3-autosave', 'festsaal-choice', 'setpieces', 'polish-art', 'camera', 'story', 'perf', 'integration'], why: 'interiors' },
  { paths: ['src/systems/menagerie/**'], run: ['hunt-ext', 'jaguar-quest', 'world', 'chapter-k3'], why: 'menagerie' },
  { paths: ['src/systems/minimap/**'], run: ['minimap'], why: 'minimap' },
  { paths: ['src/systems/notes/**'], run: ['notes'], why: 'F8 notes' },
  {
    paths: ['src/systems/npc/**'],
    run: [handoffs, 'chapter-k1', 'chapter-k2', 'chapter-k3', 'chapter-k4', 'npc', 'tour-slice', 'quests', 'jaguar-quest', 'camera', 'court', 'party', 'polish-art', 'stage-k2k4', 'walk', 'photo', 'animals', 'chapter-k1-disguise', 'integration'],
    why: 'NPCs and conversations',
  },
  { paths: ['src/systems/party/**'], run: [...endings, 'touch'], why: 'party' },
  { paths: ['src/systems/photo/**'], run: [handoffs, 'photo', 'animals', 'tour-slice', 'minimap', 'touch', 'chapter-k4', 'bauwagen'], why: 'photo mode' },
  {
    paths: ['src/systems/progression/**'],
    run: [handoffs, 'chapter-k1', 'chapter-k2', 'chapter-k3', 'chapter-k4', 'progression', 'kastanien', 'combat-variety', 'readability', 'minimap', 'pilot', 'pol-flow', 'jaguar-quest', 'enge-save', 'world', 'quests', 'tour-slice'],
    why: 'progression',
  },
  { paths: ['src/systems/quelle/**'], run: [handoffs, 'chapter-k1', 'chapter-k2', 'chapter-k3', 'chapter-k4', 'quelle', 'chapter-k1-quelle', 'chapter-prolog', 'tour-slice', 'touch', 'scenery', 'story', 'integration'], why: 'Karlsbergquelle' },
  { paths: ['src/systems/scenery/**'], run: [handoffs, 'scenery', 'bauwagen', 'setpieces', 'festsaal-choice', 'world', 'court', 'readability', 'chapter-k1-disguise', 'flaschen', 'perf'], why: 'scenery' },
  { paths: ['src/systems/skills/**'], run: ['skills', 'progression', 'pacing', 'pol-flow', 'photo', 'minimap', 'combat-variety', 'hunt-ext', 'chapter-k4', 'integration'], why: 'skills' },
  { paths: ['src/systems/survey/**', 'src/systems/tools/**'], run: ['skills', 'touch', 'world', 'photo', 'party', 'chronik', 'minimap', 'chapter-k3', 'integration'], why: 'survey tools' },
  { paths: ['src/systems/travel/**'], run: ['travel-paths', 'travel-session', 'world', 'court', 'bauwagen', 'minimap', 'pacing', 'party', 'photo', 'skills', 'chronik'], why: 'fast travel and Wegweiser' },
  { paths: ['src/systems/walk/**'], run: [handoffs, 'walk', 'tour-slice', 'integration', 'animals', 'party', 'chapter-prolog'], why: 'guided walk' },
];
