/**
 * The field map (M, or Pause → Karte): the 1836–41 survey sheet as the paper, the
 * palace footprints inked over it, Laub's survey points (brass tripods; the found ones can be
 * travelled to), the Fundstücke and caches seen so far, the goal (diamond) and you (red arrow).
 * Wheel zooms, dragging pans, a click on a point selects it, Enter / the button travels.
 */
import type { GameContext } from '../../core/context';
import { motionTime } from '../../core/motion';
import { drawMapFootprints, drawMapGoal, drawMapPaper, drawMapPlayer, mapImage, type MapView } from './map-art';
import type { Poi } from './pois';
import type { SurveyPoint } from './points';
import { TRAVEL_DE } from './strings';

export interface MapModel {
  known: SurveyPoint[];
  /** Points not found yet (drawn as a faint cross only when `hintUnknown`). */
  unknown: SurveyPoint[];
  pois: (Poi & { state: 'seen' | 'done' })[];
  player: { x: number; z: number; yaw: number };
  goal: { x: number; z: number; text?: string } | null;
  sideGoals?: readonly { x: number; z: number; text: string }[];
  /** Why travel is not possible now (null: it is). */
  block: string | null;
  /** Map overlays the player may lay on the terrain (Kartograf). */
  layers: { id: 0 | 1840 | 1935; label: string; on: boolean }[];
}

export interface MapActions {
  travel(id: string): void;
  layer(id: 0 | 1840 | 1935): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** Fit a view (centre, metres per css pixel) round the points of interest. */
function fitView(m: MapModel, W: number, H: number): MapView {
  const xs = [m.player.x, ...m.known.map((p) => p.x)];
  const zs = [m.player.z, ...m.known.map((p) => p.z)];
  if (m.goal) {
    xs.push(m.goal.x);
    zs.push(m.goal.z);
  }
  for (const goal of m.sideGoals ?? []) {
    xs.push(goal.x);
    zs.push(goal.z);
  }
  const x0 = Math.min(...xs) - 120;
  const x1 = Math.max(...xs) + 120;
  const z0 = Math.min(...zs) - 120;
  const z1 = Math.max(...zs) + 120;
  const mpp = Math.max((x1 - x0) / W, (z1 - z0) / H, 1.2);
  return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, mpp, width: W, height: H };
}

/** Builds the map page into `root` (the modal body); returns a cleanup. */
export function renderMap(ctx: GameContext, root: HTMLElement, model: () => MapModel, act: MapActions): () => void {
  root.classList.add('kqt-map');
  const wrap = el('div', 'kqt-map-wrap');
  const canvas = el('canvas', 'kqt-map-canvas');
  canvas.dataset.testid = 'travel-map-canvas';
  canvas.setAttribute('aria-label', TRAVEL_DE.mapAria);
  canvas.tabIndex = 0;
  const side = el('div', 'kqt-map-side');
  const mapPane = el('div', 'kqt-map-pane');
  const controls = el('div', 'kqt-map-zoom');
  const addZoomButton = (direction: 'in' | 'out', factor: number, symbol: string, label: string) => {
    const button = el('button', 'kq-btn', symbol);
    button.type = 'button';
    button.dataset.testid = `travel-map-zoom-${direction}`;
    button.setAttribute('aria-label', label);
    button.addEventListener('click', () => zoomAt(factor, W / 2, H / 2));
    controls.append(button);
  };
  addZoomButton('in', 1 / 1.25, '+', 'Karte vergrößern');
  addZoomButton('out', 1.25, '−', 'Karte verkleinern');
  mapPane.append(canvas, controls);
  wrap.append(mapPane, side);
  root.append(wrap);
  const W = 640;
  const H = 520;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  canvas.style.width = `${W}px`;
  canvas.style.aspectRatio = `${W} / ${H}`;
  const g = canvas.getContext('2d');
  let m = model();
  let view = fitView(m, W, H);
  let selected: string | null = null;
  let raf = 0;
  let alive = true;

  const toPx = (x: number, z: number): [number, number] => [(x - view.cx) / view.mpp + W / 2, (z - view.cz) / view.mpp + H / 2];
  const toWorld = (px: number, py: number): [number, number] => [(px - W / 2) * view.mpp + view.cx, (py - H / 2) * view.mpp + view.cz];

  function draw(frameTime: number): void {
    if (!g || !alive) return;
    const time = motionTime(frameTime, ctx.settings.state.reducedMotion);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawMapPaper(g, mapImage(ctx.data), view);
    // vignette
    const vg = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.72);
    vg.addColorStop(0, 'rgba(60, 40, 20, 0)');
    vg.addColorStop(1, 'rgba(60, 40, 20, 0.35)');
    g.fillStyle = vg;
    g.fillRect(0, 0, W, H);
    drawMapFootprints(g, ctx.data.footprints.buildings, view);
    // POIs seen
    for (const p of m.pois) {
      const [px, py] = toPx(p.x, p.z);
      if (px < -10 || py < -10 || px > W + 10 || py > H + 10) continue;
      g.save();
      g.translate(px, py);
      g.globalAlpha = p.state === 'done' ? 0.45 : 0.95;
      if (p.kind === 'shrine') {
        g.fillStyle = '#2f6f9a';
        g.beginPath();
        g.moveTo(0, -6);
        g.lineTo(5, 4);
        g.lineTo(-5, 4);
        g.closePath();
        g.fill();
      } else if (p.kind === 'cache') {
        g.fillStyle = p.state === 'done' ? '#6b5a44' : '#b58b3d';
        g.fillRect(-5, -3, 10, 7);
        g.strokeStyle = '#2a2118';
        g.strokeRect(-5, -3, 10, 7);
      } else {
        g.strokeStyle = '#2a2118';
        g.fillStyle = '#f3ead6';
        g.fillRect(-4, -3, 8, 6);
        g.strokeRect(-4, -3, 8, 6);
      }
      g.restore();
    }
    for (const goal of m.sideGoals ?? []) {
      const [x, y] = toPx(goal.x, goal.z);
      const px = Math.max(8, Math.min(W - 8, x));
      const py = Math.max(8, Math.min(H - 8, y));
      drawMapGoal(g, px, py, 5);
      g.fillStyle = '#2a2118';
      g.font = '600 13px "IM Fell English", Georgia, serif';
      g.textAlign = px > W / 2 ? 'right' : 'left';
      g.textBaseline = 'middle';
      g.fillText(goal.text, px + (px > W / 2 ? -10 : 10), py);
      g.textAlign = 'left';
    }
    // the goal
    if (m.goal) {
      const [px, py] = toPx(m.goal.x, m.goal.z);
      const size = 7 + Math.sin(time / 300) * 1.5;
      drawMapGoal(g, Math.max(8, Math.min(W - 8, px)), Math.max(8, Math.min(H - 8, py)), size);
    }
    // unknown points: a faint survey cross
    g.strokeStyle = 'rgba(42, 33, 24, 0.35)';
    g.lineWidth = 1;
    for (const p of m.unknown) {
      const [px, py] = toPx(p.x, p.z);
      g.beginPath();
      g.moveTo(px - 4, py);
      g.lineTo(px + 4, py);
      g.moveTo(px, py - 4);
      g.lineTo(px, py + 4);
      g.stroke();
    }
    // the known survey points
    g.font = '600 13px "IM Fell English", Georgia, serif';
    g.textBaseline = 'middle';
    for (const p of m.known) {
      const [px, py] = toPx(p.x, p.z);
      const sel = p.id === selected;
      g.save();
      g.translate(px, py);
      if (sel) {
        g.strokeStyle = 'rgba(140, 47, 31, 0.9)';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(0, 0, 13 + Math.sin(time / 200) * 1.5, 0, Math.PI * 2);
        g.stroke();
      }
      g.fillStyle = '#b58b3d';
      g.strokeStyle = '#2a2118';
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(0, 0, 7, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      // tripod
      g.beginPath();
      g.moveTo(0, -4);
      g.lineTo(-3.5, 4);
      g.moveTo(0, -4);
      g.lineTo(3.5, 4);
      g.moveTo(0, -4);
      g.lineTo(0, 4);
      g.stroke();
      const label = p.name;
      const tw = g.measureText(label).width;
      g.fillStyle = 'rgba(243, 234, 214, 0.86)';
      g.fillRect(10, -9, tw + 8, 18);
      g.fillStyle = '#2a2118';
      g.fillText(label, 14, 0);
      g.restore();
    }
    // you
    const [ppx, ppy] = toPx(m.player.x, m.player.z);
    drawMapPlayer(g, Math.max(8, Math.min(W - 8, ppx)), Math.max(8, Math.min(H - 8, ppy)), m.player.yaw);
    // a scale bar
    const bar = niceBar(view.mpp * 120);
    const bw = bar / view.mpp;
    g.fillStyle = 'rgba(243, 234, 214, 0.85)';
    g.fillRect(10, H - 30, bw + 60, 22);
    g.fillStyle = '#2a2118';
    g.fillRect(16, H - 18, bw, 3);
    g.font = '12px Georgia, serif';
    g.fillText(`${bar} m`, 22 + bw, H - 17);
    g.font = 'italic 12px Georgia, serif';
    g.fillText('N ↑', W - 34, 16);
  }

  // ≤ 30 redraws per second: the pulsing marks and panning need no more (120 Hz screens)
  let drawnAt = -1e9;
  function frame(t: number): void {
    if (t - drawnAt >= 1000 / 30 - 4) {
      drawnAt = t;
      draw(t);
    }
    raf = requestAnimationFrame(frame);
  }

  function focusDestination(): void {
    (side.querySelector<HTMLButtonElement>('li.sel .kqt-map-go:not(:disabled)') ?? canvas).focus();
  }

  const distanceTo = (point: SurveyPoint) => Math.hypot(point.x - m.player.x, point.z - m.player.z);
  const canTravel = (point: SurveyPoint) => !m.block && distanceTo(point) >= 25;

  function renderSide(): void {
    side.textContent = '';
    side.append(el('p', 'kqt-map-hint', TRAVEL_DE.mapHint));
    if (m.block) {
      const b = el('p', 'kqt-map-block', m.block);
      b.dataset.testid = 'travel-block';
      side.append(b);
    }
    const list = el('ol', 'kqt-map-list');
    const byDist = [...m.known].sort((a, b) => distanceTo(a) - distanceTo(b));
    byDist.forEach((p, i) => {
      const li = el('li', p.id === selected ? 'sel' : undefined);
      const d = distanceTo(p);
      const head = el('button', 'kqt-map-pick');
      head.type = 'button';
      head.append(el('b', undefined, `${i < 9 ? `${i + 1} · ` : ''}${p.name}`), el('span', undefined, d < 25 ? TRAVEL_DE.here : TRAVEL_DE.walk(d)));
      head.onclick = () => {
        selected = p.id;
        view = { ...view, cx: p.x, cz: p.z };
        renderSide();
        focusDestination();
      };
      li.append(head, el('small', undefined, p.note));
      const go = el('button', 'kq-btn kqt-map-go', TRAVEL_DE.go);
      go.type = 'button';
      go.dataset.testid = `travel-go-${p.id}`;
      go.disabled = !canTravel(p);
      go.onclick = () => act.travel(p.id);
      li.append(go);
      list.append(li);
    });
    side.append(list);
    if (m.unknown.length) side.append(el('p', 'kqt-map-more', TRAVEL_DE.unknown(m.unknown.length)));
    if (m.layers.length > 1) {
      const row = el('div', 'kqt-map-layers');
      row.append(el('span', undefined, TRAVEL_DE.layers));
      for (const l of m.layers) {
        const b = el('button', `kq-btn kqt-layer${l.on ? ' on' : ''}`, l.label);
        b.type = 'button';
        b.dataset.testid = `travel-layer-${l.id}`;
        b.onclick = () => {
          act.layer(l.id);
          m = model();
          renderSide();
          side.querySelector<HTMLButtonElement>(`[data-testid="travel-layer-${l.id}"]`)?.focus();
        };
        row.append(b);
      }
      side.append(row);
    }
  }

  function zoomAt(factor: number, px: number, py: number): void {
    const [wx, wz] = toWorld(px, py);
    const mpp = Math.max(0.6, Math.min(5, view.mpp * factor));
    view = { ...view, mpp, cx: wx - (px - W / 2) * mpp, cz: wz - (py - H / 2) * mpp };
  }

  // One map contact owns a pan or selection. Other fingers can use the surrounding controls.
  let drag: { id: number; x: number; y: number; cx: number; cz: number; moved: boolean } | null = null;
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const py = ((e.clientY - r.top) / r.height) * H;
    zoomAt(e.deltaY > 0 ? 1.18 : 1 / 1.18, px, py);
  });
  canvas.addEventListener('pointerdown', (e) => {
    if (drag) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, cx: view.cx, cz: view.cz, moved: false };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (drag?.id !== e.pointerId) return;
    const r = canvas.getBoundingClientRect();
    const dx = ((e.clientX - drag.x) / r.width) * W;
    const dy = ((e.clientY - drag.y) / r.height) * H;
    if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
    view = { ...view, cx: drag.cx - dx * view.mpp, cz: drag.cz - dy * view.mpp };
  });
  canvas.addEventListener('pointerup', (e) => {
    const d = drag;
    if (d?.id !== e.pointerId) return;
    drag = null;
    if (d.moved) return;
    const r = canvas.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const py = ((e.clientY - r.top) / r.height) * H;
    let best: string | null = null;
    let bd = 16;
    for (const p of m.known) {
      const [qx, qy] = toPx(p.x, p.z);
      const dd = Math.hypot(qx - px, qy - py);
      if (dd < bd) {
        bd = dd;
        best = p.id;
      }
    }
    if (best) {
      selected = best;
      renderSide();
    }
  });
  for (const event of ['pointercancel', 'lostpointercapture'] as const) {
    canvas.addEventListener(event, (e) => {
      if (drag?.id === e.pointerId) drag = null;
    });
  }
  const onKey = (e: KeyboardEvent): void => {
    if (!root.isConnected) return;
    const n = Number(e.key);
    const byDist = [...m.known].sort((a, b) => distanceTo(a) - distanceTo(b));
    if (n >= 1 && n <= 9 && byDist[n - 1]) {
      e.preventDefault();
      e.stopPropagation();
      selected = byDist[n - 1]!.id;
      renderSide();
      focusDestination();
    } else if (e.key === 'Enter' && e.target === canvas && selected && m.known.some(point => point.id === selected && canTravel(point))) {
      e.preventDefault();
      e.stopPropagation();
      act.travel(selected);
    } else if (e.key === '+' || e.key === '-') {
      zoomAt(e.key === '+' ? 1 / 1.25 : 1.25, W / 2, H / 2);
    }
  };
  const modal = root.closest<HTMLElement>('.kq-modal');
  modal?.addEventListener('keydown', onKey);
  renderSide();
  raf = requestAnimationFrame(frame);
  return () => {
    alive = false;
    cancelAnimationFrame(raf);
    modal?.removeEventListener('keydown', onKey);
  };
}

function niceBar(m: number): number {
  for (const s of [25, 50, 100, 200, 250, 500, 1000]) if (s >= m * 0.6) return s;
  return 1000;
}

const CSS = `
.kq-modal.kqt-map-modal { width: min(1080px, 97vw); padding: 22px 26px 18px 58px; }
.kq-modal.kqt-map-modal h2 { font-size: 30px; margin-bottom: 8px; }
.kqt-map-pane { display: contents; }
.kqt-map-zoom { display: none; }
.kqt-map-wrap { display: flex; gap: 18px; align-items: flex-start; }
.kqt-map-canvas { flex: 0 1 auto; min-width: 0; max-width: min(640px, 62vw); height: auto; border: 1.5px solid var(--ink); box-shadow: 0 2px 10px rgba(0,0,0,0.25); cursor: grab; touch-action: none; background: #e8dcc0; }
.kqt-map-side { flex: 1 1 220px; min-width: 200px; max-height: 520px; overflow: auto; font-size: 15px; }
.kqt-map-hint { font-style: italic; color: var(--ink-soft); margin: 0 0 8px; font-size: 14px; line-height: 1.35; }
.kqt-map-block { margin: 0 0 10px; padding: 6px 10px; border-left: 3px solid var(--accent); background: rgba(140,47,31,0.08); font-size: 15px; }
.kqt-map-list { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 6px; }
.kqt-map-list li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 8px; align-items: center; padding: 6px 8px; border: 1px solid var(--ink-faint); border-radius: 3px; background: rgba(243,234,214,0.5); }
.kqt-map-list li.sel { border-color: var(--accent); background: rgba(181,139,61,0.18); }
.kqt-map-list small { grid-column: 1 / 2; color: var(--ink-soft); font-size: 13px; line-height: 1.25; }
.kqt-map-pick { grid-column: 1 / 2; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 8px; overflow-wrap: anywhere; border: none; background: none; padding: 0; font: inherit; color: var(--ink); cursor: pointer; text-align: left; }
.kqt-map-pick span { color: var(--ink-soft); font-size: 13px; white-space: nowrap; }
.kqt-map-go { grid-column: 2 / 3; grid-row: 1 / 3; padding: 4px 10px; font-size: 14px; }
.kqt-map-go:disabled { opacity: 0.4; cursor: default; }
.kqt-map-more { font-size: 13px; color: var(--ink-soft); font-style: italic; }
.kqt-map-layers { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 10px; font-size: 14px; }
.kqt-layer.on { background: var(--ink); color: var(--paper); }
@media (max-width: 760px) { .kqt-map-wrap { flex-direction: column; } .kqt-map-canvas { max-width: 100%; } }
@media (orientation: landscape) and (max-width: 950px) and (max-height: 500px) {
  html:not([data-kq-touch]) .kq-modal.kqt-map-modal { padding: 14px 22px; }
  html:not([data-kq-touch]) .kqt-map-wrap { flex-direction: row; gap: 12px; }
  html:not([data-kq-touch]) .kqt-map-canvas { max-width: calc((88dvh - 82px) * 640 / 520); }
  html:not([data-kq-touch]) .kqt-map-side { min-width: 0; max-height: calc(88dvh - 82px); }
}
html[data-kq-contrast] .kqt-map-list li { background: #f3ead6; border-color: #000; }
html[data-kq-contrast] .kqt-map-block { background: #fff; color: #000; }
.kqt-travel-curtain { position: fixed; inset: 0; z-index: 40; pointer-events: none; opacity: 0; transition: opacity 0.42s ease; display: flex; align-items: center; justify-content: center; flex-direction: column; gap: 14px;
  background: radial-gradient(ellipse at center, rgba(70, 56, 38, 0.88) 0%, rgba(14, 10, 6, 0.97) 70%); color: #efe2c4; font-family: var(--sc, Georgia), serif; }
.kqt-travel-curtain.on { opacity: 1; }
.kqt-travel-curtain .kqt-cross { width: 140px; height: 140px; border: 1.5px solid rgba(239,226,196,0.55); border-radius: 50%; position: relative; animation: kqt-spin 1.4s linear infinite; }
.kqt-travel-curtain .kqt-cross::before, .kqt-travel-curtain .kqt-cross::after { content: ''; position: absolute; background: rgba(239,226,196,0.7); }
.kqt-travel-curtain .kqt-cross::before { left: 50%; top: -12px; bottom: -12px; width: 1px; }
.kqt-travel-curtain .kqt-cross::after { top: 50%; left: -12px; right: -12px; height: 1px; }
.kqt-travel-curtain .kqt-to { font-size: 28px; letter-spacing: 0.04em; }
.kqt-travel-curtain .kqt-sub { font-family: var(--serif, Georgia); font-style: italic; font-size: 16px; opacity: 0.8; }
html[data-kq-reduced-motion] .kqt-travel-curtain .kqt-cross { animation: none; }
html[data-kq-reduced-motion] .kqt-travel-curtain { transition-duration: 0.2s; }
@keyframes kqt-spin { to { transform: rotate(360deg); } }
.kqt-card { position: fixed; left: 50%; top: max(150px, 22vh); transform: translateX(-50%); z-index: 22; width: min(460px, 88vw); padding: 16px 22px 14px; pointer-events: auto;
  background: #efe4c9; color: #2a2118; border: 1px solid #b9a57c; box-shadow: 0 6px 24px rgba(0,0,0,0.35); font-family: var(--serif, Georgia), serif; animation: kq-in 0.25s ease-out; }
html[data-kq-reduced-motion] .kqt-card { animation: none; }
.kqt-card-dismiss { position: absolute; inset: 0; border: 0; background: transparent; cursor: pointer; }
.kqt-card-dismiss:focus-visible { outline: 2px solid var(--accent); outline-offset: -3px; }
.kqt-card.kqt-aside { display: none; }
.kqt-card.kqt-banner { top: 64px; width: min(420px, 70vw); padding: 10px 18px; text-align: center; background: rgba(239, 228, 201, 0.94); }
.kqt-card.kqt-banner h3 { font-size: 19px; }
.kqt-card.kqt-banner p { font-size: 14px; font-style: italic; }
.kqt-card h3 { margin: 0 0 2px; font-family: var(--sc, Georgia), serif; font-weight: 400; font-size: 22px; }
.kqt-card .kqt-from { font-style: italic; font-size: 13px; color: #5a4a37; margin: 0 0 8px; }
.kqt-card p { margin: 0; font-size: 16px; line-height: 1.45; }
.kqt-card .kqt-tag { display: inline-block; margin-top: 10px; font-size: 12px; padding: 1px 6px; border: 1px solid #8c2f1f; color: #8c2f1f; border-radius: 2px; }
.kqt-card .kqt-close { float: right; font-size: 12px; color: #5a4a37; }
.kqt-fund-list { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 10px; }
.kqt-fund-list li { padding: 8px 10px; border-left: 3px solid var(--brass); background: rgba(243,234,214,0.5); }
.kqt-fund-list b { font-family: var(--sc, Georgia), serif; font-weight: 400; font-size: 18px; }
.kqt-fund-list i { display: block; font-size: 13px; color: var(--ink-soft); }
`;

let styled = false;
export function injectTravelCss(): void {
  if (styled || typeof document === 'undefined') return;
  styled = true;
  const s = document.createElement('style');
  s.dataset.kq = 'travel';
  s.textContent = CSS;
  document.head.append(s);
}
