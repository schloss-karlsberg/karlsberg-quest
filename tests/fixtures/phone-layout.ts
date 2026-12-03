import { readFileSync, readdirSync } from 'node:fs';

function shipped(directory: string): Record<string, unknown>[] {
  const folder = new URL(`../../content/${directory}/`, import.meta.url);
  const result: Record<string, unknown>[] = [];
  function visit(value: unknown): void {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) {
      value.forEach(visit);
    } else {
      const record = value as Record<string, unknown>;
      result.push(record);
      Object.values(record).forEach(visit);
    }
  }
  for (const name of readdirSync(folder).filter((file) => file.endsWith('.json') && !file.startsWith('99'))) {
    visit(JSON.parse(readFileSync(new URL(name, folder), 'utf8')));
  }
  return result;
}

export function longestShippedHudText() {
  const story = shipped('story');
  const quests = shipped('quests');
  const packs = shipped('packs');
  const longest = (values: unknown[]) => values
    .filter((text): text is string => typeof text === 'string')
    .sort((a, b) => b.length - a.length)[0]!;
  const topics = new Map<string, Set<string>>();
  for (const { trigger } of packs) {
    if (!trigger || typeof trigger !== 'object') continue;
    const { event, npc, chapter, topic } = trigger as Record<string, unknown>;
    if (event !== 'npc:talk' || typeof topic !== 'string' || topic === 'greet' || topic === 'bye') continue;
    const key = `${String(npc)}.${String(chapter)}`;
    const list = topics.get(key) ?? new Set<string>();
    list.add(topic);
    topics.set(key, list);
  }
  return {
    objective: longest([
      ...story.filter((line) => line.do === 'objective').map((line) => line.text),
      ...quests.flatMap((quest) => Array.isArray(quest.objectives) ? quest.objectives.map((objective) => objective.text_de) : []),
    ]),
    radio: longest([
      ...story.filter((line) => line.do === 'say').map((line) => line.text),
      ...packs.filter((line) => line.trigger && 'speaker' in line).map((line) => line.text_de),
    ]),
    topics: [...[...topics.values()].sort((a, b) => b.size - a.size)[0]!],
  };
}

// Serialized into the browser by Playwright. Rectangles are physical CSS pixels, including zoom.
export function layoutIssues({ selectors, inset, hitTargets = false, geometryOnly = false }: {
  selectors: string;
  inset: { left: number; top: number; right: number; bottom: number };
  hitTargets?: boolean;
  geometryOnly?: boolean;
}): string[] {
  const issues: string[] = [];
  const visible = (el: Element) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const elements = [...document.querySelectorAll<HTMLElement>(selectors)].filter(visible);
  const area = { left: inset.left, top: inset.top, right: innerWidth - inset.right, bottom: innerHeight - inset.bottom };
  const within = (bounds: DOMRect, safe: Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>) =>
    bounds.left >= safe.left - 1 && bounds.right <= safe.right + 1 && bounds.top >= safe.top - 1 && bounds.bottom <= safe.bottom + 1;
  const name = (el: HTMLElement) => el.dataset.testid ?? (el.className || el.tagName);
  for (const [i, el] of elements.entries()) {
    const r = el.getBoundingClientRect();
    const label = name(el);
    if (!within(r, area)) issues.push(`${label} outside safe area`);
    if (hitTargets && el.matches('button, select, summary, a[href]')) {
      if (r.width < 44 || r.height < 44) issues.push(`${label} has a ${r.width}×${r.height} target`);
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      if (!el.contains(hit)) issues.push(`${label} covered by ${(hit as HTMLElement | null)?.className}`);
    }
    for (const other of elements.slice(i + 1)) {
      if (el.contains(other) || other.contains(el)) continue;
      const b = other.getBoundingClientRect();
      if (Math.min(r.right, b.right) - Math.max(r.left, b.left) > 1 &&
          Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 1) {
        issues.push(`${label} overlaps ${name(other)}`);
      }
    }
    if (geometryOnly) continue;
    if (el.scrollWidth - el.clientWidth > 1) issues.push(`${label} overflows horizontally`);
    const text = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    while (text.nextNode()) {
      const node = text.currentNode;
      const parent = node.parentElement!;
      if (!node.textContent?.trim() || !visible(parent)) continue;
      let zoom = 1;
      for (let p: HTMLElement | null = parent; p; p = p.parentElement) zoom *= parseFloat(getComputedStyle(p).zoom) || 1;
      const font = parseFloat(getComputedStyle(parent).fontSize) * zoom;
      if (font < 11) issues.push(`${label} text at ${font.toFixed(1)}px: ${node.textContent.trim().slice(0, 60)}`);
      range.selectNodeContents(node);
      for (const bounds of range.getClientRects()) {
        if (bounds.width === 0) continue;
        // Compass tick labels scroll behind the strip's mask. Modal and radio content can scroll.
        if (!parent.closest('.kq-compass-clip') && (bounds.left < r.left - 2 || bounds.right > r.right + 2)) {
          issues.push(`${label} text overruns its box: ${node.textContent.trim().slice(0, 60)}`);
        }
      }
    }
  }
  return [...new Set(issues)];
}
