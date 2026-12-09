/** The quest log, Codex and collections renderers. */
import type { GameContext } from '../../core/context';
import type { Clue, Confidence, Fact } from '../../content/types';
import { t } from '../../i18n';
import { actionLabel, objectiveInputText } from '../../ui/actionLabel';
import { h } from '../../ui/dom';
import { preserveFocus } from '../../ui/focus';
import { pageSections } from '../../ui/pause-pages';
import type { ItemDef, QuestDef, QuestProgress } from '../../rpg/types';
import { ENEMIES } from '../../rpg/enemies';
import { COLLECTIONS } from '../../rpg/items';
import type { Era } from '../../core/era';
import { journalRunning, need, spokenLines } from './logic';
import { echoLinesOf, echoTranscript, type TranscriptLine } from '../chronik/logic';

export interface PageData {
  ctx: GameContext;
  quests(): (QuestDef & { chapter: string })[];
  progress(id: string): QuestProgress | undefined;
  count(id: string, obj: string): number;
  objectiveVisible(q: QuestDef, obj: string): boolean;
  tracked(): string[];
  track(id: string, on: boolean): void;
  item(id: string): ItemDef | undefined;
  /** Items declared by quest files (collection members). */
  questItems(): ItemDef[];
  owned(id: string): number;
  unseen(): string[];
  seen(id: string): void;
  bestiary(): Record<string, number>;
  speaker(id: string): string;
  giverPlace?(q: QuestDef): string | null;
  /** The story's own objective line (the main step between two main quests), if any. */
  storyStep?(): string | null;
}

const ERA_LABEL: Record<string, string> = { today: 'Gegenwart', '1789': '1789', '1793-02': 'Februar 1793', '1793-07': 'Juli 1793', '1796': '1796' };
export const eraLabel = (e: Era | string | undefined) => (e ? ERA_LABEL[e] ?? e : '');

/** FAKT / STRITTIG / LEGENDE / FIKTION from a fact's tags (`label:X`), fiction → FIKTION. */
export function factLabel(f: Fact): 'FAKT' | 'STRITTIG' | 'LEGENDE' | 'FIKTION' {
  if (f.fiction) return 'FIKTION';
  const tag = (f.tags ?? []).find((x) => x.startsWith('label:'))?.slice(6).toUpperCase();
  if (tag === 'STRITTIG' || tag === 'LEGENDE' || tag === 'FIKTION' || tag === 'FAKT') return tag;
  return f.contested_de ? 'STRITTIG' : 'FAKT';
}

export const isReliefPattern = (f: Fact) => (f.tags ?? []).some((x) => /relief/i.test(x)) || /(^|\.)rm\.\d+/.test(f.id);

const clean = (s: string) => s.replace(/^PLATZHALTER(?: \([^)]*\))?\.?\s*/, '');

function conf(c: Confidence): HTMLElement {
  return h('span.kqq-conf', { dataset: { c }, title: t(`journal.codex.${c}`), 'aria-label': `${c}: ${t(`journal.codex.${c}`)}` }, c);
}

function label(l: string): HTMLElement {
  return h('span.kqq-lab', { dataset: { l } }, t(`journal.codex.label.${l}`));
}

// ---------------------------------------------------------------------------------------------
// 10 Aufgaben

let selQuest: string | null = null;

export function renderQuests(el: HTMLElement, d: PageData): void {
  const shift = actionLabel(d.ctx.input, 'shift', 0, 'KeyQ');
  const all = d.quests();
  const st = (q: QuestDef) => d.progress(q.id)?.state ?? 'hidden';
  // running quests and the main quest on offer (F-41), main first
  const active = journalRunning(all, (id) => d.progress(id));
  // no main quest in the list: the story's own line is the main step (F-30: „nothing under Hauptaufgabe“)
  const storyStep = d.storyStep?.();
  const step = storyStep && !active.some((q) => q.kind === 'main') ? objectiveInputText(storyStep, shift, d.ctx.input) : null;
  const offers = all.filter((q) => q.kind === 'side' && st(q) === 'offered');
  const done = all.filter((q) => st(q) === 'done' || st(q) === 'failed').sort((a, b) => (d.progress(b.id)?.t ?? 0) - (d.progress(a.id)?.t ?? 0));
  if (!selQuest || ![...active, ...offers, ...done].some((q) => q.id === selQuest)) selQuest = active[0]?.id ?? offers[0]?.id ?? done[0]?.id ?? null;
  const unseen = new Set(d.unseen());
  if (selQuest && unseen.delete(`q:${selQuest}`)) d.seen(`q:${selQuest}`);
  const rerender = () => preserveFocus(el, () => renderQuests(el, d));

  const row = (q: QuestDef) => {
    const s = st(q);
    const mark = s === 'ready' ? '?' : s === 'offered' ? '!' : s === 'done' ? '✓' : s === 'failed' ? '×' : q.kind === 'main' ? '◆' : '◇';
    const who = s === 'offered' && q.kind === 'side'
      ? [('npc' in q.giver ? d.speaker(q.giver.npc) : d.speaker(q.giver.voice)), d.giverPlace?.(q) ?? eraLabel(q.era)].filter(Boolean).join(' · ')
      : '';
    return h(
      `button.kqj-qrow${q.id === selQuest ? '.kqj-on' : ''}${s === 'done' ? '.kqj-qdone' : ''}`,
      {
        type: 'button',
        dataset: { quest: q.id, testid: `journal-quest-${q.id}` },
        'aria-pressed': String(q.id === selQuest),
        onclick: () => {
          selQuest = q.id;
          rerender();
        },
      },
      [h(`span.kqj-qm.kqj-qm-${s}`, { 'aria-hidden': 'true' }, mark), h('span.kqj-qt', who ? `${q.title_de} · ${who}` : q.title_de), unseen.has(`q:${q.id}`) ? h('span.kqj-fresh', t('journal.codex.fresh')) : null],
    );
  };

  const list = h('div.kqj-qlist', [
    h('h4', t('journal.quests.active')),
    step ? h('p.kqj-mainstep', { dataset: { testid: 'journal-mainstep' } }, [h('span.kqj-qm.kqj-qm-active', { 'aria-hidden': 'true' }, '◆'), h('span.kqj-qt', `${t('journal.quests.mainstep')}: ${step}`)]) : null,
    active.length ? h('div.kqj-qgroup', active.map(row)) : step ? null : h('p.kqj-empty', t('journal.quests.none')),
    offers.length ? h('h4', t('journal.quests.offers')) : null,
    offers.length ? h('div.kqj-qgroup', offers.map(row)) : null,
    done.length ? h('h4', t('journal.quests.done')) : null,
    done.length ? h('div.kqj-qgroup', done.map(row)) : null,
  ]);

  const q = all.find((x) => x.id === selQuest);
  let detail: HTMLElement;
  if (!q) detail = h('div.kqj-qdetail.kqj-empty', t('journal.quests.pick'));
  else {
    const s = st(q);
    const p = d.progress(q.id);
    const giver = 'npc' in q.giver ? d.speaker(q.giver.npc) : d.speaker(q.giver.voice);
    const ti = q.turnin ?? 'giver';
    const turnin = ti === 'auto' ? null : ti === 'giver' ? giver : 'npc' in ti ? d.speaker(ti.npc) : d.speaker(ti.voice);
    const tracked = d.tracked().includes(q.id);
    const objs = q.objectives.filter((o) => !o.hidden || d.objectiveVisible(q, o.id) || s === 'done');
    const items = (q.rewards?.items ?? []).map((i) => `${(i.count ?? 1) > 1 ? `${i.count}× ` : ''}${d.item(i.item)?.name_de ?? t('common.unknownItem')}`);
    // the told history in the variant that was spoken (lines with `when`, e.g. the Festsaal's choice)
    const facts = s === 'done' ? spokenLines(q.history, d.ctx.state.state.flags) : [];
    detail = h('div.kqj-qdetail', { dataset: { testid: 'journal-quest-detail', quest: q.id } }, [
      h('div.kqj-kick', [q.kind === 'main' ? t('journal.quests.main') : t('journal.quests.side'), q.era ? ` · ${eraLabel(q.era)}` : '']),
      h('h3', q.title_de),
      h('div.kqj-who', [t('journal.quests.giver', { name: giver }), turnin && turnin !== giver ? ` · ${t('journal.quests.turnin', { name: turnin })}` : '']),
      h('p.kqj-summary', q.summary_de),
      s === 'offered' ? h('p.kqj-offered', { dataset: { testid: 'journal-offered' } }, t('journal.quests.offered', { name: giver })) : null,
      s === 'failed' ? h('p.kqj-missed', { dataset: { testid: 'journal-missed' } }, t(p?.reason === 'chapter' ? 'journal.quests.missedChapter' : 'journal.quests.missedStory')) : null,
      h(
        'ul.kqj-objs',
        objs.map((o) => {
          const n = d.count(q.id, o.id);
          const target = need(o);
          const ok = n >= target || (s === 'done' && !o.optional);
          return h(`li${ok ? '.kqj-ok' : ''}${o.optional ? '.kqj-opt' : ''}`, [
            h('span.kqq-box', { 'aria-hidden': 'true' }, ok ? '✓' : ''),
            objectiveInputText(o.text_de, shift, d.ctx.input),
            target > 1 ? h('span.kqj-n', ` ${Math.min(n, target)}/${target}`) : null,
            o.optional ? h('span.kqj-tag', o.bonus_xp ? `${t('quest.bonus')} +${o.bonus_xp} EP` : t('quest.optional')) : null,
          ]);
        }),
      ),
      q.rewards && (q.rewards.xp || items.length)
        ? h('div.kqj-rew', [h('span.kqj-lbl', t('journal.quests.rewards')), q.rewards.xp ? h('span.kqj-xp', `${q.rewards.xp} EP`) : null, ...items.map((i) => h('span.kqj-it', i))])
        : null,
      facts.length
        ? h('section.kqj-hist', { dataset: { testid: 'journal-history' } }, [
            h('h4', t('journal.quests.history')),
            ...facts.map((l) =>
              h('blockquote', [h('p', l.text), h('footer', [d.speaker(l.speaker), l.sources?.[0] ? ` · ${l.sources[0].label}` : ''])]),
            ),
          ])
        : null,
      (s === 'active' || s === 'ready') && q.kind === 'main'
        ? h('p.kqj-track.kqj-on', { dataset: { testid: 'journal-track' } }, t('journal.quests.trackedMain'))
        : s === 'active' || s === 'ready'
        ? h(
            `button.kq-btn.kqj-track${tracked ? '.kqj-on' : ''}`,
            { type: 'button', 'aria-pressed': String(tracked), dataset: { testid: 'journal-track' }, onclick: () => (d.track(q.id, !tracked), rerender()) },
            tracked ? t('journal.quests.tracked') : t('journal.quests.track'),
          )
        : null,
    ]);
  }
  el.replaceChildren(h('div.kqj-quests', [list, detail]));
}

// ---------------------------------------------------------------------------------------------
// 20 Codex

let codexFilter: 'all' | 'new' | 'relief' | 'notes' = 'all';
let codexSel: string | null = null;
let noteSel: string | null = null;

/** One entry of the Chronik list: a thing found, read or heard, with what there is to read of it. */
export interface ChronikNote {
  clue: Clue;
  /** An echo's transcript (the same lines its subtitles showed); empty for everything else. */
  transcript: TranscriptLine[];
}

/** What the player has noted so far, newest first (the order of `inventory.clues`, reversed). */
export function chronikNotes(d: Pick<PageData, 'ctx' | 'speaker'>): ChronikNote[] {
  const { content, state } = d.ctx;
  const out: ChronikNote[] = [];
  for (const id of state.state.inventory.clues) {
    const clue = content.clues.get(id);
    if (!clue) continue;
    const transcript = clue.kind === 'echo' ? echoTranscript(echoLinesOf(content.dialogue.values(), id), (speaker) => d.speaker(speaker)) : [];
    out.unshift({ clue, transcript });
  }
  return out;
}

/** The next time the Codex opens it shows the Chronik list with this note selected (a find was just noted). */
export function focusNote(id: string): void {
  codexFilter = 'notes';
  noteSel = id;
}

/** „Codex öffnen“ on a field-book page leads to the fact cards it just added, not to the Chronik list. */
export function focusFacts(): void {
  if (codexFilter === 'notes') codexFilter = 'all';
}

function noteDetail(n: ChronikNote, d: PageData, rerender: () => void): HTMLElement {
  const { clue, transcript } = n;
  // The Codex opens on the note just filed; a fact card the same find unlocked must not hide
  // behind the „Alle“ filter, so the note names it and leads to it.
  const have = new Set(d.ctx.state.state.codex.facts);
  const unseen = new Set(d.unseen());
  const facts = (clue.reveals?.facts ?? []).flatMap((id) => {
    const f = have.has(id) ? d.ctx.content.facts.get(id) : undefined;
    return f ? [f] : [];
  });
  const unlocked = facts.length
    ? [h('h4', t('journal.codex.notes.facts')), h('div.kqj-cgrid', facts.map((f) => h(`button.kqj-card${unseen.has(f.id) ? '.kqj-new' : ''}`, {
        type: 'button',
        dataset: { fact: f.id, testid: `codex-note-fact-${f.id}` },
        onclick: () => {
          codexFilter = 'all';
          codexSel = f.id;
          d.seen(f.id);
          rerender();
        },
      }, [
        h('span.kqj-ct', f.title_de),
        unseen.has(f.id) ? h('span.kqj-fresh', t('journal.codex.fresh')) : null,
      ])))]
    : [];
  const text = transcript.length
    ? [h('h4', t('journal.codex.notes.transcript')), h('ul.kqj-transcript', transcript.map((l) => {
        if (l.speaker === null) return h('li.kqj-stage', l.text);
        const source = l.citation ? h('a', { href: l.citation.source.url, target: '_blank', rel: 'noopener' }, l.citation.short) : null;
        return h('li', [h('b', `${l.speaker}: `), l.text, source ? ' ' : null, source]);
      }))]
    : [];
  const about = (clue.text_de ?? '').split(/\n\n+/).filter((para) => para.trim()).map((para) => h('p', para));
  return h('article.kqj-cdetail', { dataset: { testid: 'codex-note', clue: clue.id } }, [
    h('div.kqj-ctop', [h('span.kqj-cw', t(`journal.codex.notes.kind.${clue.kind}`)), clue.fiction ? label('FIKTION') : null]),
    h('h3', clue.title_de),
    ...about,
    ...unlocked,
    ...text,
  ]);
}

function renderNotes(d: PageData, rerender: () => void): [HTMLElement, HTMLElement] {
  const notes = chronikNotes(d);
  if (!notes.some((n) => n.clue.id === noteSel)) noteSel = notes[0]?.clue.id ?? null;
  const grid = h('div.kqj-cgrid', { dataset: { testid: 'codex-notes' } });
  for (const { clue } of notes) {
    grid.append(h(`button.kqj-card${noteSel === clue.id ? '.kqj-on' : ''}`, {
      type: 'button',
      dataset: { clue: clue.id, testid: `codex-note-${clue.id}` },
      'aria-pressed': String(noteSel === clue.id),
      onclick: () => {
        noteSel = clue.id;
        rerender();
      },
    }, [
      h('span.kqj-ctop', [h('span.kqj-cw', t(`journal.codex.notes.kind.${clue.kind}`)), clue.fiction ? label('FIKTION') : null]),
      h('span.kqj-ct', clue.title_de),
      h('span.kqj-cx', clue.text_de ?? ''),
    ]));
  }
  const sel = notes.find((n) => n.clue.id === noteSel);
  return [grid, sel ? noteDetail(sel, d, rerender) : h('article.kqj-cdetail.kqj-empty', t('journal.codex.notes.empty'))];
}

export function renderCodex(el: HTMLElement, d: PageData): void {
  const facts = [...d.ctx.content.facts.values()];
  const have = new Set(d.ctx.state.state.codex.facts);
  const unseen = new Set(d.unseen());
  const cards = facts.filter((f) => !isReliefPattern(f));
  const relief = facts.filter(isReliefPattern);
  const pool = codexFilter === 'relief' ? relief : codexFilter === 'new' ? facts.filter((f) => unseen.has(f.id) && have.has(f.id)) : cards;
  const sorted = [...pool.filter((f) => have.has(f.id)), ...(codexFilter === 'new' ? [] : pool.filter((f) => !have.has(f.id)))];
  const rerender = () => preserveFocus(el, () => renderCodex(el, d));
  const nNew = facts.filter((f) => unseen.has(f.id) && have.has(f.id)).length;
  const filt = (id: typeof codexFilter, text: string) =>
    h('button.kq-btn.kqj-filter', { type: 'button', 'aria-pressed': String(codexFilter === id), dataset: { testid: `codex-filter-${id}` }, onclick: () => {
      if (id !== codexFilter) {
        const next = id === 'relief' ? relief : id === 'new' ? facts.filter((f) => unseen.has(f.id)) : cards;
        if (!next.some((f) => f.id === codexSel)) codexSel = null;
        codexFilter = id;
      }
      rerender();
    } }, text);
  const count = (l: Fact[]) => t('journal.codex.count', { n: l.filter((f) => have.has(f.id)).length, total: l.length });
  const nNotes = d.ctx.state.state.inventory.clues.filter((id) => d.ctx.content.clues.has(id)).length;

  const side = h('aside.kqj-cside', [
    h('div.kqj-filters', [
      filt('all', `${t('journal.codex.all')} · ${count(cards)}`), filt('new', `${t('journal.codex.new')} · ${nNew}`),
      filt('relief', `${t('journal.codex.relief')} · ${count(relief)}`), filt('notes', `${t('journal.codex.notes')} · ${nNotes}`),
    ]),
    // one scale shown (how true is it?); the source confidence D / I / N / U explains itself on
    // hover over each card's badge (playtest round 3: two legends read like an exam key)
    h('h4', t('journal.codex.legend')),
    h('dl.kqj-legend', { dataset: { testid: 'codex-legend' } }, [
      ...(['FAKT', 'STRITTIG', 'LEGENDE', 'FIKTION'] as const).flatMap((l) => [h('dt', label(l)), h('dd', t(`journal.codex.labeltext.${l}`))]),
    ]),
    h('p.kqj-legend-hint', t('journal.codex.confHint')),
  ]);

  if (codexFilter === 'notes') {
    const [list, note] = renderNotes(d, rerender);
    el.replaceChildren(h('div.kqj-codex', [side, h('div.kqj-cmain', [list]), note]));
    return;
  }

  const grid = h('div.kqj-cgrid', { dataset: { testid: 'codex-grid' } });
  for (const f of sorted) {
    if (!have.has(f.id)) {
      grid.append(h('div.kqj-card.kqj-locked', { dataset: { fact: f.id }, 'aria-label': t('journal.codex.locked') }, [h('span.kqj-qmk', '?'), h('span.kqj-ct', t('journal.codex.locked'))]));
      continue;
    }
    grid.append(
      h(
        `button.kqj-card${unseen.has(f.id) ? '.kqj-new' : ''}${codexSel === f.id ? '.kqj-on' : ''}`,
        {
          type: 'button',
          dataset: { fact: f.id, testid: `codex-card-${f.id}` },
          'aria-pressed': String(codexSel === f.id),
          onclick: () => {
            codexSel = f.id;
            d.seen(f.id);
            rerender();
          },
        },
        [
          h('span.kqj-ctop', [conf(f.confidence), label(factLabel(f))]),
          h('span.kqj-ct', f.title_de),
          h('span.kqj-cx', clean(f.text_de)),
          unseen.has(f.id) ? h('span.kqj-fresh', t('journal.codex.fresh')) : null,
        ],
      ),
    );
  }

  const f = codexSel ? d.ctx.content.facts.get(codexSel) : undefined;
  const detail =
    f && have.has(f.id)
      ? h('article.kqj-cdetail', { dataset: { testid: 'codex-detail', fact: f.id } }, [
          h('div.kqj-ctop', [conf(f.confidence), h('span.kqj-cw', t(`journal.codex.${f.confidence}`)), label(factLabel(f))]),
          h('h3', f.title_de),
          h('p', clean(f.text_de)),
          f.contested_de ? h('p.kqj-contested', [h('b', `${t('journal.codex.contested')}: `), f.contested_de]) : null,
          f.sources.length
            ? h('div.kqj-sources', [
                h('h4', t('journal.codex.sources')),
                h('ul', f.sources.map((s) => h('li', [/^https?:/.test(s.url) ? h('a', { href: s.url, target: '_blank', rel: 'noopener' }, s.label ?? s.url) : s.label ?? s.url, s.note ? h('span.kqj-note', ` – ${s.note}`) : null]))),
              ])
            : null,
        ])
      : h('article.kqj-cdetail.kqj-empty', t('journal.codex.pick'));

  el.replaceChildren(h('div.kqj-codex', [side, h('div.kqj-cmain', [grid]), detail]));
}

// ---------------------------------------------------------------------------------------------
// 30 Sammlungen (+ bestiary)

export function renderSets(el: HTMLElement, d: PageData): void {
  const members = new Map<string, ItemDef[]>();
  for (const it of d.questItems()) if (it.set) (members.get(it.set) ?? members.set(it.set, []).get(it.set)!).push(it);
  const sets = COLLECTIONS.map((c) => {
    const ids = [...c.items, ...(members.get(c.id) ?? []).map((i) => i.id).filter((id) => !c.items.includes(id))];
    const list = ids.map((id) => d.item(id)).filter((x): x is ItemDef => !!x);
    const have = list.filter((i) => d.owned(i.id) > 0).length;
    return h(`section.kqj-set${list.length && have === list.length ? '.kqj-complete' : ''}`, { dataset: { set: c.id, testid: `set-${c.id}` } }, [
      h('header', [h('h4', c.name_de), h('span.kqj-n', list.length ? `${have}/${list.length}` : '–'), c.reward?.xp ? h('span.kqj-tag', t('journal.sets.reward', { n: c.reward.xp })) : null]),
      list.length
        ? h(
            'ul.kqj-members',
            list.map((i) =>
              d.owned(i.id) > 0
                ? h('li.kqj-have', { title: i.text_de }, [h('span.kqq-box', '✓'), h('b', i.name_de), h('span.kqj-itxt', i.text_de)])
                : h('li.kqj-miss', [h('span.kqq-box', ''), t('journal.sets.unknown')]),
            ),
          )
        : h('p.kqj-empty', t('journal.sets.none')),
    ]);
  });
  const seen = d.bestiary();
  const beasts = ENEMIES.map((e) => {
    const n = seen[e.id] ?? 0;
    return n > 0
      ? h('li.kqj-beast', { dataset: { enemy: e.id } }, [h('b', e.name_de), h('span.kqj-n', t('journal.bestiary.undone', { n })), h('p', e.note_de), h('span.kqj-eras', t('journal.bestiary.eras', { eras: e.eras.map(eraLabel).join(', ') }))])
      : h('li.kqj-beast.kqj-miss', { dataset: { enemy: e.id } }, [h('b', '???'), h('span.kqj-n', t('journal.bestiary.unknown'))]);
  });
  el.replaceChildren(
    h('div.kqj-sets', [
      h('div.kqj-setcol', [...sets, ...pageSections('sets')]),
      h('section.kqj-bestiary', { dataset: { testid: 'bestiary' } }, [h('h4', t('journal.bestiary')), h('p.kqj-note', t('journal.bestiary.note')), h('ul', beasts)]),
    ]),
  );
}
