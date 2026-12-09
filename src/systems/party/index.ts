/**
 * Feature "party" (docs/design/tour/systems.md §6, bible 06-enden §8 "Das Fest", storyboard
 * #25–#28): after every ending the credits play over a party on today's palace plateau (TF-01).
 *
 * Story → party:  'party:set' {variant: museum|burn|keep, at?}, 'party:credits' {lines?},
 *                 'party:clear' {}; also 'story:cue' {id: 'party:set'|'party:credits'|'party:clear', data}.
 * party → world:  'party:ready' {variant}, 'party:spotlight' {who, i} (the story plays the double's
 *                 line on a match), 'credits:start' {seconds}, 'credits:done' {skipped} (exactly once).
 * Uses:           ctx.people (16 people, speakers bound so they stay talkable), 'animal:request'
 *                 (Diane and Bijou: spawn / lie / shine), 'cinematic:play' (the camera way round the
 *                 party: it takes the game as every cinematic does, `lockInput`, not skippable by
 *                 any key) and 'cinematic:stop', the set (fest.ts: table, cake, gas stove with
 *                 mulled wine, fire bowl, fairy lights, lanterns; 5 draw calls on Mittel / Hoch,
 *                 3 on Niedrig).
 * Input:          the camera way holds while it plays (the player stands; a key held from the walk
 *                 in does not cancel it); holding Enter, Escape or „Überspringen" ends the credits
 *                 (skipped: true). Reduced motion shows a static list and leaves the player free.
 * The end:        after the credits of a finished story the closing card opens over the last
 *                 picture: the group in two rows before the lights, facing the camera, the player
 *                 in the middle (placements.ts `groupPicture`). „Frei erkunden" gives the camera
 *                 back and sends everybody to their places.
 * Persistent:     slice `party` {variant, credits} only: no bodies (the story re-issues party:set on
 *                 resume); only credits playing in the loaded slot → credits:done {skipped: true}.
 * Dev:            `?party=museum|burn|keep` boots into the party at dusk and rolls the credits.
 * Debug/test API: window.kq.party (PartyHooks).
 */
import { type Mesh, type Object3D, Vector3 } from 'three';
import type { GameContext } from '../../core/context';
import { creditsReducedMotion } from '../../core/motion';
import { defineSystem } from '../../core/systems';
import { addStrings } from '../../i18n';
import { creditLines, creditSections } from './creditContent';
import creditsFile from '../../../content/party/credits.json';
import { h } from '../../ui/dom';
import { type GroupPicture, PARTY_ARRIVAL } from './placements';
import { PartyRuntime, type PartyBus, CREDITS_CINEMATIC } from './runtime';
import { FestPartySet } from './fest';
import type { PartySet } from './set';
import { CreditsStrip } from './strip';
import { isOneOf } from '../../core/saved';
import { partyDevVariant } from '../story/devstart';
import { PARTY_CREDITS, PARTY_VARIANTS, type PartySlice, type PartyVariant } from './types';
import './types';

export type { PartyCreditsRequest, PartySetRequest, PartySlice, PartyVariant } from './types';

declare module '../../core/state' {
  interface SystemStates {
    party: PartySlice;
  }
}

/** The camera owner of the last picture (ctx.cinematic). */
export const PICTURE_OWNER = 'party-picture';

/** Draw calls of the visible meshes under a root (stand-ins: one per skinned part). */
function meshCalls(root: Object3D | undefined): number {
  if (!root || !root.visible) return 0;
  let n = 0;
  root.traverseVisible((o) => {
    const m = o as Mesh;
    if (m.isMesh) n += Array.isArray(m.material) ? m.material.length : 1;
  });
  return n;
}

addStrings('de', {
  'party.credits': 'Abspann',
  'party.hint': 'Enter halten: Überspringen',
  'party.end': 'Ende',
  'party.skip': 'Überspringen',
  'party.explore': 'Frei erkunden',
  'party.title': 'Zum Titel',
});

class PartySystem {
  readonly rt: PartyRuntime;
  private hooks = false;
  /** The set builder (fest.ts; set.ts keeps the primitive placeholder behind the same interface). */
  setBuilder: PartySet;

  constructor(private readonly ctx: GameContext, defaultLines: readonly string[]) {
    this.setBuilder = new FestPartySet(
      (x, z) => ctx.world.heightAt(x, z),
      () => ctx.quality.level,
      () => ctx.settings.state.reducedMotion,
    );
    const strip = new CreditsStrip({
      label: ctx.t('party.credits'),
      hint: ctx.t('party.hint'),
      button: ctx.t('party.skip'),
    }, () => {
      this.rt.skip();
      ctx.loop.requestRender();
    });
    this.rt = new PartyRuntime({
      bus: ctx.events as unknown as PartyBus,
      people: () => ctx.people,
      buildSet: (layout, variant) => this.setBuilder.build(ctx.scene, layout, variant),
      world: {
        heightAt: (x, z) => ctx.world.heightAt(x, z),
        player: () => ({ x: ctx.player.position.x, z: ctx.player.position.z, yaw: ctx.player.yaw, pitch: ctx.player.pitch }),
        era: () => ctx.era.current,
      },
      slice: () => this.slice,
      titleActive: () => ctx.pause.reasons.has('title'),
      defaultLines,
      reduced: () => creditsReducedMotion(ctx.settings.state.reducedMotion),
      strip,
      cinematic: {
        available: () => !!ctx.systems.get('cinematic') && !ctx.systems.stats().find((s) => s.id === 'cinematic')?.failed,
      },
      lastPicture: {
        placePlayer: (x, z, yaw) => {
          const pl = ctx.player;
          const was = { x: pl.position.x, z: pl.position.z, yaw: pl.yaw };
          pl.teleport(x, z, yaw);
          pl.pitch = 0;
          return was;
        },
        takeCamera: (shot) => this.takePicture(shot),
        releaseCamera: () => ctx.cinematic.releaseCamera(PICTURE_OWNER),
      },
    });
    ctx.events.on('credits:exit', () => {
      const story = ctx.state.state.systems.story;
      if (story?.chapter !== 'enden' || !story.finished) return;
      ctx.events.emit('world:quiet', { on: true, reason: 'credits-exit' });
      // the last picture: the group stands for it, the card opens below their faces
      const pictured = this.rt.lastPicture(true);
      document.documentElement.setAttribute('data-kq-party-end', pictured ? 'picture' : 'card');
      const end = creditsFile.end;
      const menu = ctx.ui.modals.open({
        className: `kq-party-exit${pictured ? ' kq-party-pictured' : ''}`,
        closable: false,
        // the group goes on standing there (15 fps behind the card); without it the frame holds
        backdrop: pictured ? 'live' : 'still',
        body: [
          h('div.kq-party-end', { 'data-testid': 'party-end' }, [
            h('div.kq-party-end-kicker', ctx.t('party.end')),
            h('h2.kq-party-end-title', creditsFile.title),
            h('p.kq-party-end-years', end.years),
            ...end.lines.map((line) => h('p.kq-party-end-line', line)),
          ]),
        ],
        onClose: () => {
          document.documentElement.removeAttribute('data-kq-party-end');
          this.rt.lastPicture(false);
          ctx.events.emit('world:quiet', { on: false, reason: 'credits-exit' });
          ctx.loop.requestRender();
        },
        actions: [
          { label: ctx.t('party.explore'), primary: true },
          { label: ctx.t('party.title'), onClick: () => { menu.close(); ctx.events.emit('game:request-title', {}); } },
        ],
      });
    });
    ctx.events.on('game:pause', ({ paused }) => { if (paused) this.releaseSkip(); });
    window.addEventListener('keydown', this.onSkipKey, true);
    window.addEventListener('keyup', this.releaseOnKey, true);
    window.addEventListener('blur', this.releaseSkip);
    this.devEntry();
  }

  private readonly onSkipKey = (event: KeyboardEvent): void => {
    if (!/^(Enter|NumpadEnter)$/.test(event.code)) return;
    if (event.repeat && document.activeElement?.closest('.kq-party-exit')) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if (!this.rt.credits || this.ctx.pause.paused) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat) this.rt.setSkipHeld(true);
  };

  private readonly releaseOnKey = (event: KeyboardEvent): void => {
    if (/^(Enter|NumpadEnter)$/.test(event.code)) this.releaseSkip();
  };

  private readonly releaseSkip = (): void => {
    this.rt.setSkipHeld(false);
  };

  get slice(): PartySlice {
    const s = this.ctx.state.slice('party', () => ({ variant: null, credits: 'none' }));
    if (!isOneOf(PARTY_CREDITS, s.credits)) s.credits = 'none';
    if (!PARTY_VARIANTS.includes(s.variant as PartyVariant)) s.variant = null;
    return s;
  }

  /**
   * The last picture's camera: held on the group while the closing card is open (the cinematic
   * takeover: the player stands, the character is drawn). False when the camera is not free.
   */
  private takePicture(shot: GroupPicture['camera']): boolean {
    const ctx = this.ctx;
    const ground = (x: number, z: number) => ctx.world.heightAt(x, z);
    const eye = new Vector3(shot.eye.x, ground(shot.eye.x, shot.eye.z) + shot.eye.y, shot.eye.z);
    const look = new Vector3(shot.look.x, ground(shot.look.x, shot.look.z) + shot.look.y, shot.look.z);
    const took = ctx.cinematic.takeCamera(PICTURE_OWNER, (cam) => {
      cam.position.copy(eye);
      cam.lookAt(look);
      if (Math.abs(cam.fov - shot.fov) > 1e-4) {
        cam.fov = shot.fov;
        cam.updateProjectionMatrix();
      }
    }, {
      showAvatar: true,
      freeze: true,
      // an era change, a load or death took the camera: the guests go back as well
      onRelease: (reason) => {
        if (reason !== 'release') this.rt.lastPicture(false);
      },
    });
    if (took) ctx.loop.requestRender(3);
    return took;
  }

  /** `?party=museum|burn|keep`: era today at the party's arrival point, facing the host, dusk, set, credits. */
  private devEntry(): void {
    const raw = this.ctx.params.get('party');
    if (!raw) return;
    const v = partyDevVariant(this.ctx.params);
    if (!v) {
      console.warn(`[party] ?party=${raw}: use museum, burn or keep`);
      return;
    }
    const off = this.ctx.events.on('game:start', () => {
      off();
      // after the story's own game:start handler (it starts the prologue on a new game)
      setTimeout(() => {
        const ctx = this.ctx;
        if (ctx.era.current !== 'today') ctx.era.set('today');
        const p = PARTY_ARRIVAL[v];
        ctx.player.teleport(p.x, p.z, (-p.yaw * Math.PI) / 180);
        window.kq?.story?.look('dusk');
        ctx.events.emit('party:set', { variant: v });
        ctx.events.emit('party:credits', {});
      }, 0);
    });
  }

  update(dt: number): void {
    if (!this.hooks && window.kq) this.installHooks();
    this.rt.update(dt);
  }

  frame(dt: number): void {
    if (!this.hooks && window.kq) this.installHooks();
    this.rt.frame(dt);
  }

  private installHooks(): void {
    const kq = window.kq;
    if (!kq) return;
    this.hooks = true;
    const rt = this.rt;
    kq.party = {
      set: (variant, at) => rt.set({ variant, at }),
      credits: (lines) => rt.startCredits(lines ? { lines } : {}),
      skip: () => rt.skip(),
      clear: () => rt.clear(),
      state: () => {
        const p = rt.party;
        const c = rt.credits;
        return {
          variant: p?.variant ?? null,
          at: p ? { ...p.layout.centre } : null,
          credits: this.slice.credits,
          t: c?.t ?? 0,
          seconds: c?.plan.seconds ?? 0,
          spotlights: [...rt.spotlights],
          people: (p?.members ?? []).map((m) => ({
            who: m.pl.who,
            spec: m.spec,
            speaker: m.pl.speaker ?? null,
            x: m.person?.root.position.x ?? m.pl.x,
            z: m.person?.root.position.z ?? m.pl.z,
            activity: m.pl.activity,
          })),
          dogs: [...(p?.dogs ?? [])],
        };
      },
      stats: () => {
        const p = rt.party;
        const people = this.ctx.people;
        const roots = (p?.members ?? []).map((m) => (m.person && people?.get(m.person.id)?.root) || undefined);
        const fauna = this.ctx.fauna;
        let dogCalls = 0;
        for (const id of p?.dogs ?? []) {
          const a = fauna?.list().find((b) => b.specId === `dog.${id}`);
          dogCalls += meshCalls(a?.root);
        }
        return {
          bodies: roots.filter(Boolean).length,
          dogs: p?.dogs.length ?? 0,
          setDrawCalls: p?.set?.drawCalls() ?? 0,
          bodyDrawCalls: roots.reduce((n, r) => n + meshCalls(r), 0),
          dogDrawCalls: dogCalls,
        };
      },
    };
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onSkipKey, true);
    window.removeEventListener('keyup', this.releaseOnKey, true);
    window.removeEventListener('blur', this.releaseSkip);
    this.rt.dispose();
  }
}

let sys: PartySystem | null = null;

export { CREDITS_CINEMATIC };

export default defineSystem({
  id: 'party',
  after: ['people', 'animals', 'npc', 'cinematic'],
  async init(ctx) {
    sys = new PartySystem(ctx, creditLines(creditSections(await ctx.assets.licences())));
  },
  update(dt) {
    sys?.update(dt);
  },
  frame(dt) {
    sys?.frame(dt);
  },
  dispose() {
    sys?.dispose();
    sys = null;
  },
});
