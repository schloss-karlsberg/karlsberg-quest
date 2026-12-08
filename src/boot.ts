import { NoToneMapping, PerspectiveCamera, Scene, SRGBColorSpace, Vector3, WebGLRenderer } from 'three';
import { AssetLoader } from './assets/loader';
import { AudioManager } from './audio/audio';
import { loadBundledContent } from './content/db';
import type { EraController, GameContext, PauseController } from './core/context';
import { slideThroughCrowd, type CrowdCircle, type TourCrowd } from './world/crowd';
import { ERA_INFO, type Era, isEra } from './core/era';
import { EventBus } from './core/events';
import { FreezeGuard, liveSystemHoldsFreeze } from './core/freeze-guard';
import { FixedStepLoop, frameCap, renderRate } from './core/loop';
import { motionTime, screenFlashScale } from './core/motion';
import { SaveManager, SettingsStore, defaultStorage } from './core/save';
import { DEFAULT_SPAWN, GameStateStore, createInitialState } from './core/state';
import { SystemRegistry } from './core/systems';
import { loadGameData } from './data/loader';
import { installDebug } from './debug/hooks';
import { testPrepareOnly } from './debug/testDraw';
import { spawnFromParams } from './debug/spawn';
import { t } from './i18n';
import { AVATAR_MODELS, Avatar, type AvatarModelId, avatarModelParam } from './player/avatar';
import { cameraHints } from './player/camera';
import { Input, isTyping } from './player/input';
import { Player } from './player/player';
import { actionPose } from './player/pose';
import { applySeeThrough, type SeeInput } from './player/seeThrough';
import { bindRenderContext, renderWorldMaps } from './render/context';
import { PerfMonitor } from './render/perf';
import { PostFX } from './render/post';
import { QualityManager, gpuName, isSoftwareGpu, parseQualityParam, suggestLevel } from './render/quality';
import { EnvLight } from './render/standard';
import { bindViewport } from './render/viewport';
import { SYSTEM_LOADERS } from './systems';
import { actionLabel, setObjectiveStateSource } from './ui/actionLabel';
import { bindShiftNotices } from './ui/cards';
import { type BootLoader, LoaderView, type LoadingRequest } from './ui/loader';
import { manualSave, openLicences, openPause, setAssetLicences } from './ui/menus';
import { openPausePage } from './ui/pause-pages';
import { bindPhoneVisibility } from './ui/phoneLifecycle';
import { blockPromptsDuringScenes } from './ui/promptBlocks';
import { openNews } from './ui/news';
import { createPlayDismissal } from './ui/playDismissal';
import { bindTalentPointNotice } from './ui/talentNotice';
import { TitleScreen } from './ui/title';
import { TouchControls } from './ui/touch';
import { fitTouchEyes } from './ui/touch-eye';
import { SKILL_IDS, skillsForLevel } from './systems/combat/rules';
import { CameraTakeover, OverrideSlot } from './systems/cinematic/takeover';
import { endingTitleActions, saveTitleDetails } from './systems/story/title/actions';
import { kapitelJump, startAtChapter } from './systems/story/devstart';
import { mobileLevel } from './render/mobileDefaults';
import { UI } from './ui/ui';
import { atmosphere } from './world/atmosphere';
import { ArchitectureSurfaces } from './world/surfaces';
import { World } from './world/world';

/**
 * Wires everything together. main.ts only calls `boot()`.
 * Order: renderer + UI (title visible at once) → data → world → state/save → player →
 * feature systems → loop. A new game starts on "Tour starten" (or at once with ?debug).
 */
export async function boot(container: HTMLElement, loader: BootLoader): Promise<GameContext> {
  const params = new URLSearchParams(location.search);
  const debug = params.has('debug');
  // Set by Playwright before navigation for cases that assert game state or DOM, never pixels.
  const prepareOnly = testPrepareOnly(navigator, window);
  // load timeline (ms since navigation start) for docs/PERFORMANCE.md and e2e/perf.spec.ts
  const ready: Record<string, number> = { boot: Math.round(performance.now()) };
  (window as unknown as { __kqReady: Record<string, number> }).__kqReady = ready;
  const mark = (k: string) => (ready[k] = Math.round(performance.now()));
  const skipTitle = debug || params.has('notitle');
  const kapitel = kapitelJump(params);
  const readOnly = params.has('nosave');
  const storage = defaultStorage();
  const settings = new SettingsStore(storage, !readOnly);
  document.documentElement.toggleAttribute('data-kq-reduced-motion', settings.state.reducedMotion);

  // ---- renderer, scene, camera
  const renderer = new WebGLRenderer({ antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: params.has('preserve') });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NoToneMapping;
  renderer.domElement.tabIndex = 0;
  renderer.domElement.inert = true;
  renderer.domElement.setAttribute('aria-label', t('game.field'));
  container.append(renderer.domElement);
  const scene = new Scene();
  const camera = new PerspectiveCamera(70, 1, 0.2, 7000);
  const post = new PostFX(params.has('nomsaa') ? 0 : 4);
  const perf = new PerfMonitor(renderer);
  // CC0 art assets (src/assets): models / textures by id, lazy per area or era
  const assets = new AssetLoader(renderer);
  void assets.licences().then(setAssetLicences);
  // the loop is created below; resize and pause need a late reference
  let loopRef: FixedStepLoop | null = null;
  let quality: QualityManager;
  const resize = bindViewport(renderer, post, camera,
    () => quality?.pixelRatio ?? Math.min(window.devicePixelRatio, 1.25),
    () => loopRef?.requestRender());

  // ---- core services
  const events = new EventBus();
  const state = new GameStateStore(createInitialState());
  const save = new SaveManager(state, storage, events);
  save.enabled = !readOnly;
  const audio = new AudioManager();
  const ui = new UI(document.body, loader.compass, () => loopRef?.requestRender());
  assets.onAreaLoad = () => ui.loading.begin(t('loader.area'));
  const content = loadBundledContent();
  const systems = new SystemRegistry();

  let started = false;
  let freezeGuard: FreezeGuard | null = null;
  let modalOpen = 0;
  let renderLost = false;
  /** performance.now() of the last change of the modal stack (render pacing: a live modal settles at the cap). */
  let modalChanged = 0;
  const reasons = new Set<string>();
  const pause: PauseController = {
    push(r) {
      const changed = !reasons.has(r);
      reasons.add(r);
      sync();
      if (changed) events.emit('game:pause-reason', { reason: r, active: true });
    },
    pop(r) {
      const changed = reasons.delete(r);
      sync();
      if (changed) events.emit('game:pause-reason', { reason: r, active: false });
    },
    get paused() {
      return reasons.size > 0;
    },
    reasons,
  };
  const sync = () => {
    const was = loopRef?.paused ?? false;
    if (loopRef) loopRef.paused = reasons.size > 0;
    if (loopRef && was !== loopRef.paused) {
      events.emit('game:pause', { paused: loopRef.paused });
      audio.setPaused(loopRef.paused);
    }
    // a new pause state (title, menu, travel) starts from a fresh frame, then the pacing takes over
    loopRef?.requestRender();
  };
  pause.push('title');
  let onInterruption = () => {};
  bindPhoneVisibility(document, (hidden) => {
    if (hidden && started) save.flushAutosave('hidden');
    audio.setHidden(hidden || renderLost);
    setInterruption('hidden', hidden);
  });

  function setInterruption(reason: 'hidden' | 'render-context' | 'portrait', active: boolean): void {
    if (reasons.has(reason) === active) return;
    if (active) pause.push(reason);
    else pause.pop(reason);
    onInterruption();
  }

  // ---- title screen (shown immediately while data loads)
  let ctxRef: GameContext | null = null;
  const title = new TitleScreen({
    save, params,
    onStart: (mode) => {
      if (mode === 'continue') applyStartOverrides();
      startGame(mode === 'new' ? 'new' : 'restore');
    },
    onLicences: () => openLicences({ modals: ui.modals, attribution: () => ctxRef?.data.attribution.items ?? [] }),
    onNews: () => openNews(ui.modals, () => title.refreshNews(), !readOnly),
    confirm: (text) => ui.modals.confirm(text),
    extraActions: () => endingTitleActions(save),
    continueDetails: () => saveTitleDetails(save.peek()),
  }, skipTitle ? undefined : loader);
  if (!skipTitle) {
    ui.add(title.el);
    title.adoptLoader();
  }

  // ---- data + world
  const data = await loadGameData(undefined, (done, total) => loader.setProgress(done, total));
  loader.show(t('loader.starting'));
  mark('data');
  const world = new World(data, scene, post);
  mark('world');
  quality = new QualityManager({
    post,
    world,
    settings,
    resize,
    notify: (level) => ui.toast(t('settings.graphics.auto', { level: t(`settings.graphics.${level}`) }), 5200),
  });
  quality.noMsaa = params.has('nomsaa');
  const gpu = gpuName(renderer.getContext());
  const coarse = matchMedia('(pointer: coarse)').matches;
  // phones and tablets (touch, docs/PERF-MOBILE-RESEARCH.md §B): Niedrig on phones, Mittel on big tablets
  const guess = coarse && !isSoftwareGpu(gpu) ? mobileLevel(gpu, Math.min(screen.width, screen.height), navigator.hardwareConcurrency ?? 0) : suggestLevel(gpu, coarse, navigator.hardwareConcurrency ?? 0);
  quality.fallback = guess;
  // session tier: ?q=low|med|high, else a software renderer (SwiftShader in the headless e2e run)
  // always starts on Niedrig (cheap materials, no shadows / bloom / AO); picking a level in the
  // settings clears it
  quality.override = parseQualityParam(params.get('q')) ?? (isSoftwareGpu(gpu) ? 'low' : null);
  if (!settings.state.graphics && !navigator.webdriver && !quality.override) {
    // first run: guess a preset from the GPU (Hoch / Mittel / Niedrig); the auto-downgrade corrects it
    settings.update((d) => (d.graphics = guess), 'graphics');
    // phones (touch, short side < 600 px): Energiesparen on from the start (30 fps, heat, battery)
    if (coarse && Math.min(screen.width, screen.height) < 600) settings.update((d) => (d.powerSave = true), 'powerSave');
  }
  quality.listeners.push((p) => {
    world.shadows.configure(p.shadowSize, p.shadowRange, p.shadowTaps);
    world.shadows.every = p.shadowEvery;
  });
  const loadTerrainDetail = () => {
    if (!started || quality.level === 'low') return;
    for (const detail of world.loadTerrainDetail()) {
      void detail.then((loaded) => { if (loaded) loopRef?.requestRender(); });
    }
  };
  // nature track: CC0 ground / bark sets, grass, props and water detail follow the tier
  quality.listeners.push((_p, level) => {
    world.setDetail(level);
    loadTerrainDetail();
  });
  world.attachAssets(assets, renderer);
  const env = new EnvLight(world.sky.mesh);
  const shadowFocus = new Vector3();
  const camFwd = new Vector3();
  // never under WebDriver (e2e screenshots stay comparable) or in deterministic ?manual runs
  quality.autoAllowed = !params.has('manual') && (!navigator.webdriver || params.has('autoq'));
  quality.apply();

  let palaceReady: Promise<void> | undefined;
  const loadPalace = () => palaceReady ??= world.loadPalace().then(() => {
    mark('palace');
    loopRef?.requestRender();
  }).catch((err: unknown) => console.error('[palace] failed to load', err));
  const architecture = new ArchitectureSurfaces(assets, () => loopRef?.requestRender());
  let surfaceReady: Promise<void> | undefined;
  const updateSurfaceQuality = () => {
    surfaceReady = architecture.applyQuality(quality.level, started || skipTitle || world.currentEra !== 'today');
  };
  quality.listeners.push(updateSurfaceQuality);

  // ---- input + player
  const input = new Input(renderer.domElement);
  input.enabled = false;
  const tourCrowd: TourCrowd = {};
  // Reused every fixed step: the player reads x / z straight away.
  const crowdBody = { x: 0, y: 0, z: 0, radius: 0 };
  const crowdAll: CrowdCircle[] = [];
  const crowdWalls = (x: number, z: number, r: number) => world.collider.resolve(x, z, r);
  const player = new Player(
    {
      heightAt: (x, z) => world.heightAt(x, z),
      collide: (x, z, r) => world.collider.resolve(x, z, r),
      separate: (x, z, radius, from) => {
        const body = crowdBody;
        body.x = x;
        body.y = from.y;
        body.z = z;
        body.radius = radius;
        const visitors = tourCrowd.visitors?.();
        const dogs = tourCrowd.dogs?.();
        const all = crowdAll;
        all.length = 0;
        if (visitors) for (const v of visitors) all.push(v);
        if (dogs) for (const d of dogs) all.push(d);
        // collide and slide round people and dogs; walls refuse a slide that squeezes past a person
        if (all.length) slideThroughCrowd(body, all, from, crowdWalls);
        return body;
      },
      bounds: () => world.bounds(),
      surfaceAt: (x, z) => world.surfaceAt(x, z),
      coverAt: (x, z) => world.coverAt(x, z),
      canFly: () => ERA_INFO[world.currentEra].spiritView,
      waterDepth: (x, z) => (world.surfaceOverride?.(x, z) ? -Infinity : world.water.depthInside(x, z)),
      // third-person camera collision: footprints, props, interior walls, walkable spaces (rooms /
      // outdoors), room ceilings, the storey-aware ground; trunks are dithered, not collided
      camera: {
        heightAt: (x, z, y) => world.heightAt(x, z, y),
        blocked: (x, z, r, y) => world.collider.cameraHits(x, z, r, y),
        trunks: (x, z, r, fn) => world.forest.trunksNear(x, z, r, fn),
        ceiling: (x, z, y) => world.ceilingAt?.(x, z, y) ?? null,
        space: (x, z, y) => world.spaceAt?.(x, z, y) ?? -1,
        walkSpace: (x, z, y) => world.cameraSpaceAt?.(x, z, y) ?? world.spaceAt?.(x, z, y) ?? -1,
        doorCeiling: (x, z, y) => world.doorCeilingAt?.(x, z, y) ?? null,
        doorView: (x, z, y, space) => world.doorViewAt?.(x, z, y, space) ?? false,
      },
    },
    input,
    events,
  );
  // touch controls (phones / tablets, "Touch-Steuerung"): stick, drag look, buttons (src/ui/touch.ts)
  const touch = new TouchControls({
    input,
    settings,
    hud: ui.hud,
    events,
    root: ui.root,
    openPause: () => openPauseMenu(),
    openJournal: () => openPausePage(ui.modals, 'quests'),
    onRotate: (on) => setInterruption('portrait', on),
    dismissNoticeAt: (x, y) => {
      const rect = ui.hud.noticeDock.getBoundingClientRect();
      if (x < rect.left || x >= rect.right || y < rect.top || y >= rect.bottom) dismissPlayNotice();
    },
    canFly: () => ERA_INFO[world.currentEra].spiritView,
    flying: () => player.flying,
    measuring: () => state.state.flags['tools.measuring'] === true,
    stance: () => player.stance,
    nuts: () => state.state.systems.progression?.inventory?.['item.kastanie'] ?? 0,
    skillUnlocked: (n) => skillsForLevel(state.state.systems.progression?.level ?? 1).includes(SKILL_IDS[n - 1]!),
    stage: () => {
      const { flags, systems: { story, progression } } = state.state;
      const weapon = progression?.equipped?.weapon;
      return {
        tour: story?.active === true && story.chapter === 'tour',
        combatOff: flags['combat.disabled'] === true,
        armed: !!weapon && (progression?.inventory?.[weapon] ?? 0) > 0,
      };
    },
  });
  const renderNotice = LoaderView.inGame(loader.compass);
  renderNotice.el.classList.add('kq-loader--context');
  document.body.append(renderNotice.el);
  window.addEventListener('keydown', (e) => {
    if (renderLost && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, true);
  window.addEventListener('click', (e) => {
    if (!renderLost) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
  bindRenderContext(renderer.domElement, {
    env, shadows: world.shadows.reuse, reflections: world.water.schedule, nature: world.nature, perf,
    redraw: () => loopRef?.requestRender(),
    setLost: (lost) => {
      renderLost = lost;
      if (loopRef) loopRef.suspended = lost;
      audio.setHidden(lost || document.hidden);
      if (lost) {
        input.releaseLock();
        renderNotice.show(t('loader.contextRecovering'));
      } else {
        renderNotice.hide();
      }
      setInterruption('render-context', lost);
      if (!lost && input.enabled) ui.hud.showClickToPlay(!input.locked);
    },
    restoreFailed: () => renderNotice.fail(t('loader.contextFailed')),
  });
  const syncFlyPrompt = () => {
    const key = actionLabel(input, 'fly') || null;
    const hint = t(input.touchMode ? 'fly.prompt.touch' : 'fly.prompt');
    ui.hud.prompt(player.flying ? key : null, player.flying ? hint : undefined, 'fly');
  };
  touch.onActiveChange = (on) => {
    if (on) input.releaseLock();
    else if (started && modalOpen === 0) ui.hud.showClickToPlay(!input.locked);
    syncFlyPrompt();
  };
  // the player character (third person): rigged CC0 surveyor, staff, belt lantern (src/player/avatar.ts)
  // the authored MPFB player is the default; ?avatar=surveyor wears the CC0 surveyor (fallback)
  const avatarModel = (id: AvatarModelId) => () => assets.model(AVATAR_MODELS[id].asset);
  const avatarFirst = avatarModelParam(params.get('avatar'));
  const avatar = new Avatar(scene, player, avatarModel(avatarFirst), events, AVATAR_MODELS[avatarFirst].height);
  let zoomSaved = 0;
  let capFps = 60;
  const applySettings = () => {
    const s = settings.state;
    player.mouseSensitivity = s.mouseSensitivity;
    player.invertY = s.invertY;
    player.invertX = s.invertX === true;
    player.reducedMotion = s.reducedMotion;
    player.cameraMode = params.get('cam') === 'first' ? 'first' : params.get('cam') === 'third' ? 'third' : s.cameraMode === 'first' ? 'first' : 'third';
    if (Math.abs((s.cameraZoom ?? 3.6) - zoomSaved) > 1e-3) player.rig.zoom = zoomSaved = s.cameraZoom ?? 3.6;
    camera.fov = s.fov;
    camera.updateProjectionMatrix();
    // „Bildrate“ / „Energiesparen“: the render pacing's cap, and the auto-downgrade's slow threshold follows it
    capFps = frameCap(s.fpsCap, s.powerSave);
    quality.capFps = capFps;
    audio.setVolumes(s.volume);
    ui.hud.setSubtitleSize(s.subtitleSize);
    input.setBindings(s.bindings ?? {});
    // accessibility switches as root attributes, so every feature's CSS can follow them
    const root = document.documentElement;
    root.toggleAttribute('data-kq-contrast', s.highContrast === true);
    root.toggleAttribute('data-kq-reduced-motion', s.reducedMotion);
    root.toggleAttribute('data-kq-reduced-flash', s.reducedFlash === true);
    root.toggleAttribute('data-kq-colorblind', s.colorblind === true);
    root.style.setProperty('--sub-bg', String(Math.max(0, Math.min(1, s.subtitleBg ?? 0.62))));
    post.uniforms.uFlashScale!.value = screenFlashScale(s.reducedMotion, s.reducedFlash);
    world.terrain.uniforms.uPalette!.value = s.colorblind ? 1 : 0;
  };
  settings.subscribe((_, key) => {
    applySettings();
    if (key === 'bindings') syncFlyPrompt();
    if (key === 'graphics') quality.override = null;
    if (key === 'graphics' || key === 'resolutionScale' || key === 'powerSave') quality.apply();
    events.emit('settings:change', { key });
    // a held view (pause menu → settings) shows the change at once
    loopRef?.requestRender();
  });
  applySettings();

  save.capturePlayer = (pose) => {
    player.writeState(pose);
    ctxRef?.combatSavePose?.(pose);
  };

  // ---- era controller
  const era = {
    get current() {
      return world.currentEra;
    },
    get info() {
      return ERA_INFO[world.currentEra];
    },
    set(e: Era, restoring = false) {
      const from = world.currentEra;
      world.setEra(e);
      if (player.flying && !ERA_INFO[e].spiritView) player.setFlying(false);
      // re-ground the player (terrain differs between eras) and step out of buildings
      const p = world.collider.resolve(player.position.x, player.position.z, 0.6);
      player.teleport(p.x, p.z);
      state.mutable.era = e;
      ui.hud.setEraLabel(t(ERA_INFO[e].labelKey));
      if (from !== e) {
        if (ERA_INFO[e].palace !== 'hidden') void loadPalace();
        updateSurfaceQuality();
        quality.hold();
        events.emit('era:change', restoring ? { from, to: e, restoring: true } : { from, to: e });
        if (started && !restoring) save.autosave('era', true);
      }
    },
  } satisfies EraController;

  // ---- state: continue a save or start fresh
  const restore = () => {
    const s = state.state;
    era.set(s.era, true);
    player.readState(s.player);
  };
  // Loads from the title or during play put the world where the loaded state is.
  events.on('save:loaded', () => {
    ui.cards.clearToasts();
    ui.actionNotices.clear();
    restore();
  });
  bindShiftNotices(events, ui.cards);
  bindTalentPointNotice(events, ui.cards, state, input);
  const loadedAtBoot = restoreAtBoot(save, params, restore);
  // URL overrides (debug / e2e / sharing a spot)
  function applyStartOverrides(): void {
    const qEra = params.get('era');
    if (isEra(qEra)) era.set(qEra);
    const spawn = spawnFromParams(params);
    if (spawn) player.teleport(spawn.x, spawn.z, spawn.yaw);
  }
  applyStartOverrides();
  ui.hud.setEraLabel(t(ERA_INFO[world.currentEra].labelKey));
  if (skipTitle) void loadPalace();
  updateSurfaceQuality();

  // ---- loop
  let testDrawRequests = 0;
  const loop = new FixedStepLoop({
    update: (dt) => {
      // F5: over the shoulder ↔ first person (settings „Kamera“)
      if (input.wasPressed('cameraMode') && !pause.paused) settings.update((d) => (d.cameraMode = player.cameraMode === 'third' ? 'first' : 'third'), 'cameraMode');
      player.update(dt);
      systems.update(dt, ctx);
      // beside the runner: a disabled fx cannot leave a crossing (and the player) frozen
      freezeGuard?.tick(dt);
      // Card, notice and HUD holds count game time, after the systems published this step's prompts
      // (src/ui/cards.ts): a rendered frame never ages them, so `?manual` steps and slow renderers
      // see the same timing as 60 fps play.
      ui.tickGameTime(dt, pause.paused);
      touch.syncStage();
      player.writeState(state.mutable.player);
      state.mutable.meta.playSeconds += dt;
      if (started) save.retryAutosave();
      input.endStep();
    },
    render: (frameDt, alpha, pass) => {
      if (document.hidden) return;
      // the first frame after a held view (menu, bullet time), or a bullet-time frame long after
      // the last one: the idle gap is no frame time
      const prepare = pass === 'prepare' || (prepareOnly && testDrawRequests === 0);
      if (!prepare) {
        const now = performance.now();
        if (loop.resumed || (loop.manual && holdIdle && now - lastRenderAt > 250)) perf.resetClock();
        lastRenderAt = now;
        perf.begin();
      }
      if (pass !== 'paint') prepareFrame(frameDt, alpha);
      if (prepare) {
        // Keep the transforms that the renderer normally updates for the next interaction.
        scene.updateMatrixWorld();
        camera.updateMatrixWorld();
        return;
      }
      // sun shadows around the player (box pushed ahead along the view) and the era sky IBL
      camera.getWorldDirection(camFwd);
      camFwd.y = 0;
      if (camFwd.lengthSq() > 1e-6) camFwd.normalize();
      shadowFocus.copy(camera.position).addScaledVector(camFwd, quality.preset.shadowRange * 0.35);
      // the map may stand for one more frame while it is exact (render/shadows.ts); never in
      // ?manual / bullet time, whose frames can lie many simulated steps apart, nor in a fight
      // (lunging enemies, dodges: every caster's shadow on time)
      const fresh = loop.manual || cameraHints.fight.length > 0 || cameraHints.boss > 0;
      renderWorldMaps(renderer, scene, camera, world, env, shadowFocus, fresh ? Infinity : frameDt);
      post.render(renderer, scene, camera, loop.time);
      perf.end();
      // (not in bullet time: its frames lie many simulated steps apart and say nothing about speed)
      quality.frame(frameDt * 1000, started && !pause.paused && !document.hidden && !loop.manual);
      frames++;
    },
  });

  function prepareFrame(frameDt: number, alpha: number): void {
    if (!pause.paused) player.look();
    systems.beforeCamera(frameDt, ctx);
    player.applyCamera(camera, alpha, frameDt);
    cameraOverride.fn?.(camera);
    const titleActive = reasons.has('title');
    const titleTime = titleActive ? motionTime(performance.now() / 1000, settings.state.reducedMotion) : 0;
    if (titleActive) {
      // title backdrop: slow drift of the view
      camera.rotation.y += Math.sin(titleTime * 0.07) * 0.08;
      camera.rotation.x = -0.02 + Math.sin(titleTime * 0.05) * 0.02;
    }
    systems.frame(frameDt, ctx);
    if (input.touchMode) fitTouchEyes(ui.root);
    // the character (after the systems: combat's pose of this frame, cut-scene cameras known);
    // a cinematic's takeover keeps it in the picture (showAvatar), the debug camera hides it
    avatar.frame({ dt: pause.paused && !reasons.has('title') ? 0 : frameDt, time: loop.time, camera, hidden: cameraOverride.fn !== null && !takeover.showsAvatar(cameraOverride.fn), reducedMotion: settings.state.reducedMotion, reducedFlash: settings.state.reducedFlash === true });
    // see-through (round 10): trunks, ferns, rocks in front of the character / the target / the
    // speaker, or at the lens, dither away (src/player/seeThrough.ts, SEE_GLSL)
    updateSee();
    // the zoom the player chose stays (saved a moment after the wheel stops)
    if (Math.abs(player.rig.zoom - zoomSaved) > 0.05 && !zoomTimer) zoomTimer = window.setTimeout(() => {
      zoomTimer = 0;
      zoomSaved = player.rig.zoom;
      settings.update((d) => (d.cameraZoom = Math.round(player.rig.zoom * 100) / 100), 'cameraZoom');
    }, 1500);
    // What is visible follows the screen (a toast steps aside for a page and back); no clock moves.
    ui.present(pause.paused);
    // over the shoulder the lens circles the character: the world takes the haze under the trees
    // from where they stand, so a turn on the spot does not change it
    world.frame(camera, frameDt, loop.time + titleTime, player.thirdPerson && cameraOverride.fn === null ? player.renderPos : null);
    audio.updateListener(camera);
    ui.hud.setHeading(((-player.yaw * 180) / Math.PI + 360) % 360);
  }
  loopRef = loop;
  loop.suspended = renderLost;
  // Render pacing (core/loop.ts `renderRate`, docs/ARCHITECTURE.md §3): the player's cap while
  // playing, ≤ 30 fps on the title, menus at 15 fps or holding their last frame, bullet time only
  // on request, nothing in a hidden tab. Under WebDriver bullet time and still menus keep the
  // e2e behaviour (every frame / 15 fps) unless ?idle.
  const holdIdle = !navigator.webdriver || params.has('idle');
  loop.pace = () =>
    renderRate({
      cap: capFps,
      hidden: reasons.has('hidden') || reasons.has('portrait'),
      manual: loop.manual,
      hold: holdIdle,
      title: reasons.has('title'),
      modal: ui.modals.backdrop,
      modalAge: (performance.now() - modalChanged) / 1000,
      paused: pause.paused,
    });
  sync();
  if (params.has('manual')) loop.manual = true;
  loop.holdVisualTime = params.has('holdvisuals');
  let frames = 0;
  let lastRenderAt = 0;
  let zoomTimer = 0;
  // the one camera override slot (debug setCamera, ctx.cinematic.takeCamera); `camera:override
  // { active }` on every change between free and taken (src/systems/cinematic/takeover.ts)
  const cameraOverride = new OverrideSlot(
    (active) => events.emit('camera:override', { active }),
    () => loop.requestRender(),
  );
  const takeover = new CameraTakeover({
    slot: cameraOverride, player, events,
    reducedMotion: () => settings.state.reducedMotion,
    requestRender: () => loop.requestRender(),
    titleActive: () => reasons.has('title'),
    canTakeCamera: (owner) => !systems.get(owner) || systems.isLive(owner),
    hasOtherFreeze: (reason) => (reason === 'disabled' && !!freezeGuard?.shifting) || liveSystemHoldsFreeze(systems),
  });
  const seeChest = { x: 0, y: 0, z: 0 };
  const seeSubject = { x: 0, y: 0, z: 0, w: 0 };
  const see: SeeInput = { on: false, cam: camera.position, chest: seeChest, fight: false, subject: null };
  const updateSee = () => {
    const p = player.renderPos;
    see.lensOnly = player.rig.photoFinder;
    see.on = (player.thirdPerson || see.lensOnly) && cameraOverride.fn === null && !reasons.has('title');
    seeChest.x = p.x;
    seeChest.y = p.y + player.eyeHeight * 0.62;
    seeChest.z = p.z;
    see.fight = cameraHints.fight.length > 0 || cameraHints.boss > 0;
    see.subject = null;
    const f = cameraHints.focus;
    const tg = actionPose.target;
    if (f) {
      seeSubject.x = f.x;
      seeSubject.y = f.y - 0.55;
      seeSubject.z = f.z;
      seeSubject.w = 0.45;
      see.subject = seeSubject;
    } else if (see.fight && tg) {
      seeSubject.x = tg.x;
      seeSubject.y = world.heightAt(tg.x, tg.z, p.y) + 0.9;
      seeSubject.z = tg.z;
      seeSubject.w = 0.8;
      see.subject = seeSubject;
    }
    applySeeThrough(see, atmosphere);
  };

  const ctx: GameContext = {
    renderer,
    scene,
    camera,
    post,
    perf,
    assets,
    quality,
    player,
    input,
    world,
    tourCrowd,
    data,
    state,
    settings,
    save,
    events,
    audio,
    ui,
    era,
    content,
    systems,
    loop,
    pause,
    cinematic: takeover,
    debug,
    params,
    t,
  };
  ctxRef = ctx;

  // ---- HUD wiring for core events
  // objective lines leave out a step the player has already done (a lit lantern, lying down: R13-6)
  setObjectiveStateSource(() => ({ lanternLit: player.stats.lanternLit, stance: player.stance }));
  events.on('player:stance', ({ stance }) => ui.hud.setStance(stance === 'stand' ? '' : t(`stance.${stance}`)));
  events.on('player:fly', ({ flying }) => {
    ui.toast(t(flying ? 'fly.on' : 'fly.off'));
    syncFlyPrompt();
  });
  events.on('player:restored', syncFlyPrompt);
  events.on('ui:toast', ({ text, ms }) => ui.toast(t(text), ms));
  // Pause > Speichern shows its own storage warning (`manualSave`): no second toast after the menu.
  const manualSaveWarning = { on: false };
  events.on('save:unavailable', () => {
    if (!manualSaveWarning.on) ui.toast(t('save.unavailable'), 8000);
  });
  // the character's short reactions (third person)
  events.on('player:damaged', () => avatar.react('hit'));
  events.on('forage:throw', () => avatar.react('throw'));
  for (const ev of ['clue:found', 'item:pickup', 'measure:done', 'quelle:dip'] as const) events.on(ev, () => avatar.react('interact'));
  // the character's costume (the story's court disguise) and lantern tint (src/player/avatar.ts)
  events.on('player:costume', ({ costume }) => avatar.setCostume(costume));
  events.on('player:lantern-tint', ({ hex }) => avatar.setLanternTint(hex));
  // The shift already covers its own wait. Only offer a loader for prefetch that outlasts it.
  blockPromptsDuringScenes(events, ui.hud);
  let shifting = false;
  let eraLoad: { feedback?: LoadingRequest } | undefined;
  const showEraLoad = () => {
    if (eraLoad && !eraLoad.feedback) eraLoad.feedback = ui.loading.begin(t('loader.era'), 1);
  };
  events.on('shift:begin', () => {
    shifting = true;
    ui.loading.setEnabled(false);
    eraLoad?.feedback?.finish();
    if (eraLoad) eraLoad.feedback = undefined;
  });
  const endShift = () => {
    shifting = false;
    showEraLoad();
    ui.loading.setEnabled(started);
  };
  events.on('shift:done', endShift);
  // A slot load during the crossing discards it without 'shift:done'.
  events.on('shift:cancel', endShift);
  events.on('era:change', ({ to }) => {
    eraLoad?.feedback?.finish();
    const load: NonNullable<typeof eraLoad> = {};
    eraLoad = load;
    if (!shifting) showEraLoad();
    void assets.prefetchEra(to).finally(() => {
      load.feedback?.finish();
      if (eraLoad === load) eraLoad = undefined;
    });
  });

  const interrupted = () => renderLost || reasons.has('hidden') || reasons.has('portrait');
  const syncPlayInput = () => {
    const playing = started && modalOpen === 0 && !interrupted();
    renderer.domElement.inert = !playing;
    input.enabled = playing;
    touch.setPlaying(started && modalOpen === 0 && !reasons.has('hidden') && !renderLost);
  };
  onInterruption = () => {
    input.cancelHeldInput();
    touch.releaseAll();
    perf.resetClock();
    quality.hold();
    loop.resetFrameClock();
    syncPlayInput();
  };
  syncPlayInput();

  // ---- modals pause the game and free the mouse
  ui.modals.onChange = (n) => {
    modalOpen = n;
    ui.hud.blockPrompts('modal', n > 0);
    if (!started) title.el.inert = n > 0;
    modalChanged = performance.now();
    loop.requestRender();
    syncPlayInput();
    if (n > 0) {
      pause.push('modal');
      input.releaseLock();
    } else {
      pause.pop('modal');
      if (started) input.requestLock();
      window.setTimeout(() => ui.hud.showClickToPlay(started && !input.locked && modalOpen === 0), 600);
    }
  };

  // ---- pause menu: Escape or losing pointer lock
  const menuDeps = {
    modals: ui.modals,
    settings,
    attribution: () => data.attribution.items,
    save: () => manualSave(() => save.flushAutosave('manual'), save, manualSaveWarning),
    toTitle: () => toTitle(),
  };
  let pauseMenuOpen = false;
  const openPauseMenu = () => {
    if (!started || pauseMenuOpen || modalOpen > 0) return;
    pauseMenuOpen = true;
    openPause(menuDeps, () => (pauseMenuOpen = false));
  };
  const photoOpen = () => document.documentElement.hasAttribute('data-kq-photo');
  const dismissPartyCredits = () => {
    if (state.state.systems.party?.credits !== 'playing') return false;
    events.emit('party:skip', {});
    loop.requestRender();
    return true;
  };
  const dismissPlayNotice = () => {
    if (!started || pause.paused || photoOpen() || !ui.cards.dismissNotice()) return false;
    loop.requestRender();
    return true;
  };
  // pause only when a lock the player HAD is lost: Chromium also sends an unlocked change for a
  // request that never got the lock (two requests in one frame), and the game's own release (a
  // modal opened) is no reason either, even when that modal has closed again by the time the event
  // arrives (several cards closed in one frame) — both opened a stray pause menu that ate the E
  const playDismissal = createPlayDismissal({
    dismissCredits: dismissPartyCredits,
    dismissNotice: dismissPlayNotice,
    openPause: openPauseMenu,
  });
  let allowCreditsLock = true;
  // The credits button and the static list are usable as soon as they appear.
  events.on('credits:start', () => {
    allowCreditsLock = false;
    input.releaseLock();
  });
  document.addEventListener('pointerlockchange', () => {
    const self = input.takeSelfRelease();
    const locked = input.locked;
    playDismissal.pointerLockChanged(locked, self, started && modalOpen === 0, !debug);
    // A lock that lands after the game let go of the mouse goes at once: closing the pause menu or
    // the ending chooser asks for it, and „Zum Titelbild“ or the staged ending follows in the same
    // click. The epilogue may also have requested it just before the credits appeared.
    if (!input.dropUnwantedLock() && locked && !allowCreditsLock && state.state.systems.party?.credits === 'playing') input.releaseLock();
    ui.hud.showClickToPlay(started && !input.locked && modalOpen === 0);
  });
  // Optional dismissal keys must reach gameplay, text entry or the focused control when in use.
  window.addEventListener('keydown', (e) => {
    if (!['Enter', 'NumpadEnter', 'Space', 'KeyE'].includes(e.code) || e.repeat || e.defaultPrevented) return;
    if (!started || pause.paused || photoOpen() || e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const target = e.target instanceof Element ? e.target : document.activeElement;
    if (isTyping(target)) return;
    if (target?.closest('button, a[href], summary, [role="button"], [role="link"]')) return;
    if (Object.values(input.bindings).some((codes) => codes.includes(e.code))) return;
    if (ui.root.querySelector('.kqs-dlg.kqs-show') || !dismissPlayNotice()) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
  // Modal and photo handlers run in capture. An Escape that reaches play advances one layer.
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Escape' || e.repeat || e.defaultPrevented || !started || modalOpen > 0) return;
    if (playDismissal.escape()) {
      e.preventDefault();
      input.releaseLock();
    }
  });
  renderer.domElement.addEventListener('click', () => {
    if (input.enabled) {
      allowCreditsLock = true;
      input.requestLock();
    }
  });
  window.addEventListener('pagehide', (event) => {
    if (!started) return;
    // Keep a cached scene live and leave an interrupted crossing at its preceding checkpoint.
    if (event.persisted || shifting) save.flushAutosave('pagehide');
    else checkpointSession('pagehide');
  });
  // „Energiesparen“: a one-time hint when the game runs on battery (Battery API, Chromium only;
  // never under WebDriver), a while after the start so it does not crowd the opening lines
  events.on('game:start', () => {
    const nav = navigator as Navigator & { getBattery?: () => Promise<{ charging: boolean }> };
    if (navigator.webdriver || typeof nav.getBattery !== 'function') return;
    window.setTimeout(() => {
      if (!started || settings.state.powerSave || settings.state.powerHint) return;
      void nav
        .getBattery!()
        .then((b) => {
          if (b.charging || settings.state.powerSave || settings.state.powerHint) return;
          settings.update((d) => (d.powerHint = true), 'powerHint');
          ui.toast(t('settings.powerSave.hint'), 8000);
        })
        .catch(() => {});
    }, 15_000);
  });
  // bullet time draws on request only: a real mouse look / key / wheel shows at once
  // (pointer events: touch drags and buttons too, src/ui/touch.ts)
  for (const ev of ['mousemove', 'mousedown', 'keydown', 'wheel', 'pointerdown', 'pointermove', 'pointerup'] as const) window.addEventListener(ev, () => loop.manual && loop.requestRender(), { passive: true });
  window.setInterval(() => started && !pause.paused && save.autosave('interval'), 60_000);

  function startGame(mode: 'new' | 'restore' | 'direct'): void {
    audio.unlock();
    if (mode === 'new') {
      // Keep the old bytes until the new game's first atomic write succeeds.
      save.clearPendingAutosaves();
      state.replace(createInitialState(), 'new');
      restore();
      player.teleport(DEFAULT_SPAWN.x, DEFAULT_SPAWN.z, DEFAULT_SPAWN.yaw);
      // „Neues Spiel“ over an old save: every system that rebuilds from the state on a load (walk,
      // animals, npc, quests, court, combat, hunt …) rebuilds from the fresh one now, before
      // game:start starts the story (tour playtest 2026-11-21: the old group and deer stayed)
      events.emit('save:loaded', { slot: 'new' });
    }
    started = true;
    title.hide(settings.state.reducedMotion);
    ui.loading.setEnabled(!shifting);
    ui.hud.show(true);
    loadTerrainDetail();
    void loadPalace();
    updateSurfaceQuality();
    syncPlayInput();
    pause.pop('title');
    const resumed = mode === 'restore' || (mode === 'direct' && loadedAtBoot);
    startPlay(ctx, resumed, kapitel === null ? undefined : () => startAtChapter(hooks, kapitel));
    // the first click into the picture takes the mouse (pointer lock): say so until it has it
    // (playtest 2026-11-19: the view did not turn and nothing said why)
    window.setTimeout(() => ui.hud.showClickToPlay(started && !input.locked && modalOpen === 0), 900);
    if (resumed || kapitel === null) save.autosave('start', true);
  }

  function checkpointSession(reason: 'title' | 'pagehide'): void {
    pause.push('title');
    save.hold('game:title', true);
    try {
      events.emit('game:title', {});
    } finally {
      save.hold('game:title', false);
    }
    save.flushAutosave(reason);
  }

  function toTitle(): void {
    checkpointSession('title');
    started = false;
    ui.loading.setEnabled(false);
    syncPlayInput();
    input.releaseLock();
    ui.cards.clearToasts();
    ui.actionNotices.clear();
    ui.hud.show(false);
    if (!title.el.isConnected) ui.add(title.el);
    title.show();
  }

  events.on('game:request-title', toTitle);

  // ---- feature systems
  // before init: a system that fails to init while it froze the player is caught too
  freezeGuard = new FreezeGuard(ctx, systems);
  for (const load of SYSTEM_LOADERS) {
    try {
      const mod = await load();
      systems.registerSystem(mod.default);
    } catch (err) {
      console.error('[systems] failed to load a system module', err);
    }
  }
  await systems.initAll(ctx);
  mark('systems');

  const hooks = installDebug(ctx, {
    frames: () => frames,
    perf,
    quality,
    setCamera: (fn) => cameraOverride.set(fn),
    ready: () => Promise.all([palaceReady, surfaceReady]),
    requestTestDraw: prepareOnly ? () => {
      testDrawRequests++;
      return () => { testDrawRequests--; };
    } : undefined,
  });

  // Chapter shortcuts use these hooks before the first fixed step or start autosave.
  systems.attachDebug(hooks);
  window.kq!.camera = {
    state: () => ({ ...player.rig.debug, mode: player.cameraMode, third: player.thirdPerson, see: atmosphere.uSeeCam.value.w > 0, seeTarget: atmosphere.uSeeT.value.w > 0, fightHints: cameraHints.fight.length }),
  };
  window.kq!.avatar = {
    state: () => ({ ready: avatar.ready, ...avatar.debug, facing: avatar.facing, mode: player.cameraMode, third: player.thirdPerson, distance: player.rig.distance, zoom: player.rig.zoom, costume: avatar.costume, fadeBounds: { ...avatar.fadeBounds } }),
    setMode: (m) => settings.update((d) => (d.cameraMode = m), 'cameraMode'),
    ready: () => avatar.whenReady(),
    costume: () => avatar.costume,
    setCostume: (c) => events.emit('player:costume', { costume: c }),
    lanternTint: () => avatar.lanternTint,
    useMpfb: (on = true) => {
      const id: AvatarModelId = on ? 'mpfb' : 'surveyor';
      return avatar.useModel(avatarModel(id), AVATAR_MODELS[id].height).finally(() => loop.requestRender(2));
    },
  };
  loop.start();

  if (debug) {
    const r = ctx.content.validate(world.bounds());
    if (!r.ok) console.warn('[content] validation errors', r.errors);
  }
  if (skipTitle) {
    await loadPalace();
    startGame('direct');
    loader.hide();
  } else {
    // The present-day title needs only the opening assets. The palace streams once play starts.
    title.setReady();
  }
  mark('ready');
  // Compile the current scene in parallel (KHR_parallel_shader_compile). The shift's own warmer
  // prepares the deferred palace once it is loaded. Not under WebDriver
  // (SwiftShader compiles serially; e2e timing stays as it was) unless ?warm.
  if (!navigator.webdriver || params.has('warm')) {
    void Promise.resolve(palaceReady).then(() =>
      window.setTimeout(() => {
        // with the post target bound: the scene draws there (linear output), and the program key
        // depends on the target (null would compile sRGB-output variants no frame uses; M-17)
        if (renderLost) return;
        const prev = renderer.getRenderTarget();
        renderer.setRenderTarget(post.target);
        const warm = renderer.compileAsync(scene, camera);
        renderer.setRenderTarget(prev);
        warm.then(
          () => mark('warm'),
          (err: unknown) => console.warn('[boot] shader warm-up failed', err),
        );
      }, 400),
    );
  }
  return ctx;
}

/** A valid legacy save can load without having a savedAt timestamp. */
export function restoreAtBoot(save: Pick<SaveManager, 'load'>, params: URLSearchParams, restore: () => void): boolean {
  const loaded = !params.has('fresh') && save.load();
  if (!loaded) restore();
  return loaded;
}

export function startPlay(
  { events, ui, input, player, save, state }: Pick<GameContext, 'events' | 'ui' | 'input' | 'player' | 'save' | 'state'>,
  resumed: boolean,
  startChapter?: () => void,
): void {
  // A resume handler can restore a modal synchronously while pointer lock is granted asynchronously.
  const jump = resumed ? undefined : startChapter;
  if (jump) save.hold('start-chapter', true);
  try {
    events.emit('game:start', { resumed });
    if (jump) {
      jump();
      player.writeState(state.mutable.player);
      save.autosave('start', true);
    }
  } finally {
    if (jump) save.hold('start-chapter', false);
  }
  if (ui.modals.count === 0) input.requestLock();
}
