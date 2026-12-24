import { applyCampaignHud } from './helpers/campaign-hud';
import { expectHudLayout } from './helpers/hud-layout';
import { readFileSync } from 'node:fs';
import { type Locator, expect, test } from '@playwright/test';
import { bossOpeningLesson } from '../src/systems/combat/strings';
import { topicLabel } from '../src/systems/npc/roster';
import { layoutIssues, longestShippedHudText } from '../tests/fixtures/phone-layout';
import { stepToCard } from './helpers/cards';
import { ciScale } from './helpers/ci';
import { dismissRadio, drawOnce, logicPage } from './helpers/logic-page';
import { waitForHooks } from './helpers/pause';

test('a four-line caption takes priority over the resting stick hint at 667 × 375', async ({ page }) => {
  // Deliberately isolated stick-hint CSS fixture.
  await page.setViewportSize({ width: 667, height: 375 });
  await page.setContent(`
    <div class="kq-root">
      <div class="kq-touch"><div class="kq-t-stick-ghost" data-testid="touch-stick-ghost"><span>Hier ziehen: gehen</span></div></div>
      <div class="kq-subtitles"></div>
    </div>`);
  await page.addStyleTag({ content: readFileSync(new URL('../src/ui/touch.css', import.meta.url), 'utf8') });
  await page.evaluate(() => document.documentElement.setAttribute('data-kq-touch', ''));
  const hint = page.getByTestId('touch-stick-ghost');
  const subtitle = page.locator('.kq-subtitles');
  await expect(hint).toBeVisible();
  await subtitle.evaluate((el) => { el.innerHTML = '<div>Rauch steigt auf.<br>Such frische Luft.<br>Geh in die Hocke.<br>Bleib in Bewegung.</div>'; });
  await expect(subtitle).toBeVisible();
  await expect(hint).toBeHidden();
  await subtitle.evaluate((el) => el.replaceChildren());
  await expect(hint).toBeVisible();
});

test('HUD stays in the safe area with the full touch arc and a viewfinder result', async ({ page }) => {
  // Deliberately fixed geometry to exercise asymmetric safe area CSS.
  await page.setContent(`
    <div class="kq-root">
      <div class="kq-hud">
        <div class="kq-compass"><div class="kq-compass-clip"><div class="kq-compass-strip">W</div></div></div>
        <div class="kq-bullet-time">Bullet-Time</div>
        <div class="kq-dock kq-dock-vitals"><div style="height:228px">Lebenskraft</div></div>
        <div class="kq-oil kq-hidden"></div>
        <div class="kq-dock kq-dock-boss">
          <div class="kq-court-meter"><span class="kq-court-eye"><svg></svg></span>
            <span class="kq-court-bar"></span><span>Aufmerksamkeit</span>
          </div>
        </div>
        <div class="kq-caption-stack">
          <div class="kqq-layer"></div>
          <div class="kq-subtitles">
            <div><span class="line">Vögel zwitschern.</span></div>
            <div class="kq-finder-caption"><span class="line">[Die Rehe springen ab]</span></div>
          </div>
        </div>
      </div>
      <div class="kqs-dlg kqs-dlg-raised kqs-show">
        <div class="kqs-portrait"></div>
        <div class="kqs-dlg-body"><div class="kqs-dlg-head"><span class="kqs-who">Quirin Laub</span><span class="kqs-tag">Fiktion</span></div><div class="kqs-dlg-text">
          Die Bleiche. Die Wäscherin schaut zum Weg. Hinter der zweiten Leine sieht sie Sie nicht.
          Der Herzog lässt keine Fremden auf den Berg. Wir brauchen zwei Dinge.
        </div><div class="kqs-dlg-foot">
          <span class="kqs-dlg-goal">◆ Liese hat dich gesehen. Verlass die Bleiche.</span>
          <span class="kqs-src"></span>
          <button class="kqs-skip">Tippen: weiter</button>
        </div></div>
      </div>
      <div class="kqs-card kqs-show" hidden>
        <div class="kqs-card-sub">Kapitel 2 · Sommer 1789</div>
        <div class="kqs-card-title">Der Hof</div>
        <div class="kqs-card-rule"></div>
      </div>
      <div class="kq-touch kq-hidden">
        <div class="kq-t-top"><button class="kq-t-btn photo"></button><button class="kq-t-btn pause"></button></div>
        <div class="kq-t-survey"><button class="kq-t-btn survey"></button></div>
        <div class="kq-t-skills"><button class="kq-t-btn"></button><button class="kq-t-btn"></button><button class="kq-t-btn"></button></div>
        <div class="kq-t-arc">
          ${['attack', 'dodge', 'bannlicht', 'lock', 'balm', 'shift', 'crouch', 'prone', 'lantern', 'throw']
            .map((action) => `<button class="kq-t-btn ${action}"></button>`).join('')}
          <button class="kq-t-btn interact lit"><svg></svg><span class="kq-t-label">Hinter der zweiten Wäscheleine nachsehen</span></button>
        </div>
      </div>
      <div class="kq-photo"><div class="kq-photo-body"><div class="kq-photo-status"><span>14:32</span><span class="kq-photo-batt"></span></div></div></div>
      <div class="kq-photo-zoom"><button>1×</button><button>2×</button><button>Galerie</button></div>
      <div class="kq-photo-card"><img alt=""><span class="kq-photo-stars">★☆☆</span>
        <div>Verdeckt</div><div class="kq-photo-tip">Etwas steht davor. Such dir eine freie Sicht.</div>
      </div>
    </div>`);
  for (const file of [
    new URL('../src/ui/styles.css', import.meta.url),
    new URL('../src/ui/hud-restyle.css', import.meta.url),
    new URL('../src/ui/touch.css', import.meta.url),
    new URL('../src/systems/story/story.css', import.meta.url),
    new URL('../src/systems/court/court.css', import.meta.url),
    new URL('../src/systems/quests/quests.css', import.meta.url),
    new URL('../src/systems/photo/photo.css', import.meta.url),
  ]) {
    await page.addStyleTag({ content: readFileSync(file, 'utf8') });
  }
  const box = async (s: string) => (await page.locator(s).first().boundingBox())!;
  await page.setViewportSize({ width: 1280, height: 720 });
  expect((await box('.kqs-dlg')).y).toBeGreaterThan((await box('.kq-court-meter')).y + (await box('.kq-court-meter')).height);

  await page.evaluate(() => {
    const root = document.documentElement;
    root.setAttribute('data-kq-touch', '');
    root.setAttribute('data-kq-reduced-motion', '');
    document.querySelector('.kq-touch')!.classList.remove('kq-hidden');
  });
  for (const [width, height] of [[932, 430], [844, 390], [667, 375], [640, 360]] as const) {
    await page.setViewportSize({ width, height });
    for (const side of ['none', 'left', 'right'] as const) {
      const inset = { left: side === 'left' ? 47 : 0, right: side === 'right' ? 47 : 0, top: side === 'none' ? 0 : 10, bottom: side === 'none' ? 0 : 21 };
      await page.evaluate((safe) => {
        const root = document.documentElement;
        root.style.setProperty('--kq-safe-l', `${safe.left}px`);
        root.style.setProperty('--kq-safe-r', `${safe.right}px`);
        root.style.setProperty('--kq-safe-t', `${safe.top}px`);
        root.style.setProperty('--kq-safe-b', `${safe.bottom}px`);
        root.style.setProperty('--kq-minimap-slot', '1');
      }, inset);
      for (const photo of [false, true]) {
        await page.evaluate((up) => {
          document.documentElement.toggleAttribute('data-kq-photo', up);
          for (const el of document.querySelectorAll('.kq-photo, .kq-photo-zoom, .kq-photo-card')) {
            el.classList.toggle('kq-hidden', !up);
          }
          if (!up) {
            const vitals = document.querySelector('.kq-dock-vitals')!;
            document.documentElement.style.setProperty('--kq-bl-top', `${Math.round(vitals.getBoundingClientRect().top)}px`);
          }
        }, photo);
        const buttons = await page.locator('button:visible').evaluateAll((elements) =>
          elements.map((el) => el.getBoundingClientRect().toJSON() as DOMRect),
        );
        expect(buttons).toHaveLength(photo ? 6 : 18);
        for (const [i, b] of buttons.entries()) {
          expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44);
          expect(b.left).toBeGreaterThanOrEqual(inset.left);
          expect(b.right).toBeLessThanOrEqual(width - inset.right);
          expect(b.top).toBeGreaterThanOrEqual(inset.top);
          expect(b.bottom).toBeLessThanOrEqual(height - inset.bottom);
          expect(buttons.slice(i + 1).every((c) =>
            b.right <= c.left || b.left >= c.right || b.bottom <= c.top || b.top >= c.bottom,
          )).toBe(true);
        }
        if (photo) {
          const card = await box('.kq-photo-card');
          const battery = await box('.kq-photo-batt');
          expect(battery.x + battery.width).toBeLessThan((await box('.kq-t-top .photo')).x);
          const shutter = await box('.attack');
          const zoom = await box('.kq-photo-zoom');
          expect(card.x + card.width).toBeLessThan(shutter.x);
          expect(card.y + card.height).toBeLessThan(zoom.y);
          await expect(page.locator('.kq-finder-caption')).toBeVisible();
          await expect(page.locator('.kq-photo-card')).toHaveCSS('animation-name', 'none');
        } else {
          const label = page.locator('.kq-t-label');
          expect(await label.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);
          await expect(page.locator('.kq-court-meter')).toHaveCSS('animation-name', 'none');
          await expect(page.locator('.kq-court-meter')).toHaveCSS('transition-duration', '0s');
          const dialogue = await box('.kqs-dlg-body');
          expect(dialogue.y + dialogue.height).toBeLessThan((await box('.kq-dock-vitals')).y);
          expect(dialogue.x + dialogue.width).toBeLessThan((await box('.kq-compass')).x);
          const goal = page.getByText('◆ Liese hat dich gesehen. Verlass die Bleiche.', { exact: true });
          expect(await goal.evaluate((el) => {
            const range = document.createRange();
            range.selectNodeContents(el);
            const text = range.getBoundingClientRect();
            const paper = el.closest('.kqs-dlg-body')!.getBoundingClientRect();
            const next = el.parentElement!.querySelector('.kqs-skip')!.getBoundingClientRect();
            return {
              goalInside: text.top >= paper.top - 1 && text.bottom <= paper.bottom + 1 && text.left >= paper.left - 1,
              goalClearsButton: text.right <= next.left + 1,
              buttonInside: next.top >= paper.top - 1 && next.bottom <= paper.bottom + 1,
            };
          })).toEqual({ goalInside: true, goalClearsButton: true, buttonInside: true });
          expect((await box('.kqs-dlg-text')).height).toBeGreaterThan(0);
          await page.locator('.kqq-layer').evaluate((el) => {
            el.innerHTML = '<div class="kqq-banner"><div class="kqq-b-kick">Neue Aufgabe</div><div class="kqq-b-title">Kleider machen Leute</div><div class="kqq-b-rule"></div><div class="kqq-b-sub">Ein Rock, der nicht leuchtet: Kaspars Rock hinter der zweiten Leine · +60 EP</div></div>';
          });
          const banner = await box('.kqq-banner');
          expect(banner.y + banner.height).toBeLessThan((await box('.kq-subtitles .line')).y);
          await page.locator('.kqq-banner').evaluate((el: HTMLElement) => { el.hidden = true; });
          await expect(page.locator('.kqq-banner')).toBeHidden();
          await expect(page.locator('.kq-subtitles')).toHaveCSS('position', 'absolute');
          await page.locator('.kqq-layer').evaluate((el) => el.replaceChildren());
        }
      }
    }
  }

  // The compact radio can share the screen with a full vitals dock and two ambient captions.
  for (const [width, height] of [[844, 390], [640, 360]] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => {
      const root = document.documentElement;
      root.removeAttribute('data-kq-photo');
      for (const edge of ['l', 'r', 't', 'b']) root.style.setProperty(`--kq-safe-${edge}`, '0px');
      const vitals = document.querySelector<HTMLElement>('.kq-dock-vitals > div')!;
      vitals.style.height = '300px';
      const top = vitals.parentElement!.getBoundingClientRect().top;
      root.style.setProperty('--kq-bl-top', `${Math.round(top)}px`);
      document.querySelector<HTMLElement>('.kqs-card')!.hidden = false;
      const captions = document.querySelector('.kq-subtitles')!;
      captions.innerHTML = '<div><span class="line">[Wind rauscht.]</span></div><div><span class="line">[Ein Bach plätschert.]</span></div>';
      document.querySelector('.kqs-dlg-text')!.textContent = 'Sommer 1789. ' + 'Kies unter den Schuhen. '.repeat(15);
    });
    await page.locator('.kqs-dlg-text').evaluate((el, text) => { el.textContent = text; }, longestShippedHudText().radio);
    for (const raised of [false, true]) {
      await page.locator('.kqs-dlg').evaluate((el, on) => el.classList.toggle('kqs-dlg-raised', on), raised);
      const radio = await box('.kqs-dlg-body');
      const vitals = await box('.kq-dock-vitals');
      const compass = await box('.kq-compass-clip');
      const bulletTime = await box('.kq-bullet-time');
      const chapter = await box('.kqs-card');
      const caption = await box('.kq-subtitles .line');
      const layout = `${width}×${height}, raised=${raised}`;
      expect(compass.x - radio.x - radio.width, `radio and compass at ${layout}`).toBeGreaterThanOrEqual(7);
      expect(bulletTime.x - radio.x - radio.width, `radio and Bullet-Time at ${layout}`).toBeGreaterThanOrEqual(7);
      expect(vitals.y - radio.y - radio.height, `radio and vitals at ${layout}`).toBeGreaterThanOrEqual(7);
      expect(caption.y - chapter.y - chapter.height, `chapter and caption at ${layout}`).toBeGreaterThanOrEqual(8);
    }
  }

  // The live minimap selector must reserve a band for the debug chip, with or without radio.
  await page.addStyleTag({ content: readFileSync(new URL('../src/systems/minimap/minimap.css', import.meta.url), 'utf8') });
  await page.evaluate(() => {
    const root = document.querySelector('.kq-root')!;
    root.insertAdjacentHTML('beforeend', '<canvas class="kq-minimap"></canvas>');
    document.documentElement.style.removeProperty('--kq-minimap-slot');
    document.querySelector<HTMLElement>('.kqs-card')!.hidden = true;
    document.querySelector('.kq-t-btn.interact')!.classList.remove('lit');
  });
  for (const [width, height] of [[844, 390], [640, 360]] as const) {
    await page.setViewportSize({ width, height });
    for (const radio of [false, true]) {
      await page.locator('.kqs-dlg').evaluate((el, show) => el.classList.toggle('kqs-show', show), radio);
      const protectedAreas = ['.kq-bullet-time', '.kq-compass-clip', '.kq-dock-vitals'];
      const otherAreas = ['.kq-minimap', '.kq-court-meter', '.kq-subtitles .line', ...(radio ? ['.kqs-dlg-body'] : [])];
      for (const [i, selector] of protectedAreas.entries()) {
        const a = await box(selector);
        for (const other of [...protectedAreas.slice(i + 1), ...otherAreas]) {
          const b = await box(other);
          expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y,
            `${selector} and ${other} at ${width}×${height} (radio=${radio})`).toBe(true);
        }
      }
    }
  }

  // On the narrowest layout, hiding the minimap returns its full slot to the dialogue.
  await page.setViewportSize({ width: 568, height: 320 });
  await page.evaluate(() => {
    const root = document.documentElement;
    root.removeAttribute('data-kq-photo');
    for (const edge of ['l', 'r', 't', 'b']) root.style.setProperty(`--kq-safe-${edge}`, '0px');
  });
  const withMap = await box('.kqs-dlg');
  await page.locator('.kq-minimap').evaluate((canvas: HTMLCanvasElement) => { canvas.hidden = true; });
  expect((await box('.kqs-dlg')).width - withMap.width).toBe(84);
});

test('compact HUD and paper pages fit campaign text and asymmetric safe areas', async ({ page }) => {
  // Deliberately fixed HUD and paper fixtures for the complete notch/viewport matrix.
  test.setTimeout(ciScale(90_000));
  const shipped = longestShippedHudText();
  const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const topicButtons = shipped.topics.map((id) => `<button class="kqn-topic">${escape(topicLabel(id))}</button>`).join('');
  const button = (text: string) => `<button class="kq-btn">${text}</button>`;
  const modal = (name: string, body: string, className = '') =>
    `<div class="kq-modal-layer"><section class="kq-modal kq-paper wide ${className}"><h2>${name}</h2><button class="close">×</button><div class="kq-modal-body">${body}</div></section></div>`;
  const root = (content: string) => `<div class="kq-root">${content}</div>`;
  const pages = {
    clue: modal('Eine Seite aus dem Schuldbuch', `<p>${escape(shipped.objective)}</p><div class="actions">${button('Schließen')}</div>`, 'ck-clue-modal'),
    dialogue: modal('Peter', `<div class="kqn-talk"><div class="kqn-who">Peter</div><div class="kqn-text">Was willst du wissen?</div><div class="kqn-topics">${topicButtons}</div></div>`, 'kqn-modal'),
    journal: modal('Aufgabenbuch', `<div class="kqq-tq-title">Entkomm dem Feuer</div><p>${escape(shipped.objective)}</p>${button('Verfolgen')}`, 'kq-pause-page'),
    map: modal('Karte', `<div class="kqt-map kqt-map-wrap"><div class="kqt-map-pane"><canvas class="kqt-map-canvas" width="280" height="120"></canvas><div class="kqt-map-zoom">${button('+')}${button('−')}</div></div><div class="kqt-map-side">${button('Taleingang')}</div></div>`, 'kq-pause-page kqt-map-modal'),
    inventory: modal('Ausrüstung', `<section class="kqp-g-sec"><h3>Vorräte</h3><p>Kräuterbalsam</p>${button('Benutzen')}</section>`, 'kq-pause-page'),
    talents: modal('Talente', `<section class="kqp-g-sec"><h3>Laterne</h3><p>Eine Ladung Bannlicht mehr</p>${button('Lernen')}</section>`, 'kq-pause-page'),
    pause: modal('Pause', `<div class="kq-menu">${button('Weiterspielen')}<div class="kq-pause-destinations">${['Aufgabenbuch', 'Karte', 'Ausrüstung und Talente', 'Album'].map(button).join('')}</div>${button('Einstellungen')}</div>`, 'kq-pause'),
    settings: modal('Einstellungen', `<div class="kq-settings"><nav class="kq-set-nav"><button class="kq-chip">Steuerung</button><button class="kq-chip">Grafik</button></nav><div class="kq-form"><label for="quality">Grafikqualität</label><select id="quality"><option>Niedrig</option></select></div></div>`),
    ending: modal('Was bleibt?', `<div class="kqs-end-choices">${['Ins Museum geben', 'Verbrennen', 'Behalten'].map((text) => `<button class="kqs-end-choice">${text}</button>`).join('')}</div>`, 'kqs-ending'),
    title: `<div class="kq-title"><div class="kq-title-page"><div class="kq-rose"></div><h1>Karlsberg <span>Quest</span></h1><p class="note">Mit Kopfhörern spielen</p><div class="actions">${button('Weiterspielen')}${button('Neues Spiel')}${button('Einstellungen')}</div><div class="kq-title-links"><button class="kq-link">Neuigkeiten</button></div></div></div>`,
    credits: `<div class="kq-party-strip"><ul class="kq-party-track"><li>Karlsberg Quest</li></ul></div><div class="kq-party-bar"><button class="kq-party-skip">Überspringen</button></div>`,
  };
  const vitals = '<div class="kq-dock kq-dock-vitals"><div class="kqc-vitals"><div class="kqc-row"><span class="lbl">Lebenskraft</span><span class="num">100 / 100</span></div><div class="kqc-track"></div></div></div>';
  const hud = (extra: string) => root(`
    <div class="kq-hud">
      <div class="kq-tl"><div class="kq-era-label">1793 · Karlsberg</div><div class="kqq-tracker"><div class="kqq-tq kqq-main">
        <div class="kqq-tq-title"><span class="kqq-tq-name">Entkomm dem Feuer</span></div>
        <div class="kqq-to kqq-lead"><span class="kqq-box"></span><span>${escape(shipped.objective)}</span></div>
      </div></div></div>
      <div class="kq-compass"><div class="kq-compass-clip"><div class="kq-compass-strip"><span style="left:76px">N</span></div></div></div>
      ${vitals}
      <div class="kq-caption-stack"><div class="kq-subtitles"><div><span class="line">[Wind rauscht.]</span></div><div><span class="line">[Vögel zwitschern.]</span></div></div></div>
      ${extra}
    </div>
    <canvas class="kq-minimap"></canvas>
  `);
  const css = [
    'ui/title.css', 'ui/styles.css', 'ui/hud-restyle.css', 'ui/touch.css',
    'systems/quests/quests.css', 'systems/story/story.css', 'systems/npc/npc.css',
    'systems/minimap/minimap.css', 'systems/party/party.css', 'systems/progression/progression.css',
  ].map((path) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8')).join('\n');
  const systemStyles = ['combat/hud.ts', 'travel/map.ts'].map((file) =>
    readFileSync(new URL(`../src/systems/${file}`, import.meta.url), 'utf8').split('const CSS = `')[1]!.split('`;')[0]).join('\n');
  await page.setContent(`<style>${css}\n${systemStyles}</style><div id="fixture"></div>`);
  await page.evaluate(() => {
    document.documentElement.setAttribute('data-kq-touch', '');
    document.documentElement.setAttribute('data-kq-reduced-motion', '');
  });

  const hudStates = {
    exploring: hud(''),
    boss: hud('<div class="kq-dock kq-dock-boss"><div class="kqc-boss"><div class="name">Der Pikeur</div><div class="kqc-track"></div><div class="sub">Zweite Phase · Warte auf seine Öffnung</div></div></div>'),
    notice: hud('<div class="kq-toasts"><div class="kq-notice">Die Meute sieht dich. Such Deckung und versuch es erneut.</div></div>'),
    hold: hud('<div class="kq-prompt show"><span class="kq-touch-key">◈</span><span class="kq-prompt-copy"><strong class="kq-touch-name">Epoche · </strong>zur Quelle im Heute zurückkehren</span></div>'),
    level: root('<div class="kqp-cards"><div class="kqp-card kqp-in kqp-reduced"><div class="kqp-card-medal"></div><div class="kqp-card-body"><div class="kqp-card-kicker">Stufe VIII</div><div class="kqp-card-title">Du wirst stärker</div><div class="kqp-card-points">Ein Talentpunkt frei</div></div></div></div>'),
  };
  for (const [width, height] of [[640, 360], [667, 375], [844, 390], [932, 430], [390, 844]]) {
    await page.setViewportSize({ width, height });
    for (const side of ['none', 'left', 'right']) {
      const inset = { left: side === 'left' ? 47 : 0, top: side === 'none' ? 0 : 10, right: side === 'right' ? 47 : 0, bottom: side === 'none' ? 0 : 21 };
      const states = width < height ? { title: pages.title, settings: pages.settings } : { ...hudStates, ...pages };
      for (const [state, html] of Object.entries(states)) {
        await page.evaluate(({ inset, state, html }) => {
          const root = document.documentElement;
          for (const [edge, amount] of Object.entries(inset)) root.style.setProperty(`--kq-safe-${edge[0]}`, `${amount}px`);
          if (state === 'credits') root.setAttribute('data-kq-credits', 'static');
          else root.removeAttribute('data-kq-credits');
          document.getElementById('fixture')!.innerHTML = html.includes('kq-root') ? html : `<div class="kq-root">${html}</div>`;
        }, { inset, state, html });
        const isHud = Object.hasOwn(hudStates, state);
        const selectors = isHud
          ? '.kq-tl, .kq-compass, .kq-minimap, .kq-dock-vitals, .kqc-boss, .kq-subtitles .line, .kq-notice, .kq-prompt.show, .kqp-card'
          : '.kq-modal, .kq-title-page, .kq-party-strip, button:not(:disabled), select';
        expect.soft(await page.evaluate(layoutIssues, { selectors, inset, hitTargets: !isHud }), `${state} ${width}×${height}, notch ${side}`).toEqual([]);
      }
    }
  }
});

test('smoke gauge and its warning stay clear of the thumb arc on phones', async ({ page }) => {
  // Round-17 review: with touch, „Rauch: Raus an die Luft!“ and the smoke tube sat between the
  // arc's buttons. (The first-smoke hint is a caption line there: tests/fx-fire.test.ts.)
  await page.setContent(`
    <div class="kq-root">
      <div class="kq-touch">
        <div class="kq-t-top"><button class="kq-t-btn photo"></button><button class="kq-t-btn pause"></button></div>
        <div class="kq-t-survey"><button class="kq-t-btn survey"></button></div>
        <div class="kq-t-skills"><button class="kq-t-btn"></button><button class="kq-t-btn"></button><button class="kq-t-btn"></button></div>
        <div class="kq-t-arc">
          ${['attack', 'dodge', 'bannlicht', 'lock', 'balm', 'shift', 'crouch', 'prone', 'lantern', 'throw', 'interact']
            .map((action) => `<button class="kq-t-btn ${action}"></button>`).join('')}
        </div>
      </div>
      <div class="kq-minimap"></div>
      <div class="kq-fx-layer" style="position:absolute;inset:0;pointer-events:none">
        <div class="kq-fx-gauges">
          <div class="kq-fx-smoke-hint" role="status" hidden></div>
          <div class="kq-fx-gauge oblivion off"><div class="kq-fx-gauge-tube"><div class="kq-fx-gauge-fill"></div></div><div class="kq-fx-gauge-label">Vergessen</div></div>
          <div class="kq-fx-gauge smoke warn"><div class="kq-fx-gauge-tube"><div class="kq-fx-gauge-fill" style="height:80%"></div></div><div class="kq-fx-gauge-label">Rauch: Raus an die Luft!</div></div>
        </div>
      </div>
    </div>`);
  for (const file of ['../src/ui/styles.css', '../src/ui/hud-restyle.css', '../src/ui/touch.css', '../src/systems/minimap/minimap.css', '../src/systems/fx/fx.css']) {
    await page.addStyleTag({ content: readFileSync(new URL(file, import.meta.url), 'utf8') });
  }
  await page.evaluate(() => document.documentElement.setAttribute('data-kq-touch', ''));
  const rect = (selector: string) => page.locator(selector).first().evaluate((el) => el.getBoundingClientRect().toJSON() as DOMRect);
  const apart = (a: DOMRect, b: DOMRect) => a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom;
  for (const [width, height] of [[932, 430], [844, 390], [667, 375], [640, 360]] as const) {
    await page.setViewportSize({ width, height });
    const buttons = await page.locator('.kq-touch button:visible').evaluateAll((elements) =>
      elements.map((el) => el.getBoundingClientRect().toJSON() as DOMRect));
    expect(buttons.length).toBeGreaterThan(10);
    const minimap = await rect('.kq-minimap');
    for (const [name, selector] of [['warning', '.kq-fx-gauge.smoke .kq-fx-gauge-label'], ['tube', '.kq-fx-gauge.smoke .kq-fx-gauge-tube']] as const) {
      const box = await rect(selector);
      expect(buttons.every((b) => apart(box, b)), `${name} clear of the touch buttons at ${width}×${height}`).toBe(true);
      expect(apart(box, minimap), `${name} clear of the minimap at ${width}×${height}`).toBe(true);
      expect(box.left, `${name} on screen at ${width}×${height}`).toBeGreaterThanOrEqual(180);
    }
  }
});

test('first paint explains loading even when the entry script stalls', async ({ page }) => {
  let unblock!: () => void;
  const pending = new Promise<void>((resolve) => { unblock = resolve; });
  await page.route('**/app/*.js', async (route) => {
    await pending;
    await route.abort();
  });
  try {
    await page.goto('./', { waitUntil: 'commit' });
    await expect(page.getByRole('progressbar', { name: 'Lädt …' })).toBeVisible();
  } finally {
    unblock();
  }
  await expect(page.getByRole('alert')).toContainText('lade die Seite neu');
});

test('keyboard HUD clears the vitals and the bottom edge at 640×360', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 360 });
  await logicPage(page);
  await page.goto('./?notitle&nosave&fresh&manual&holdvisuals&q=low&placeholder');
  await waitForHooks(page, ['combat', 'story', 'quests']);
  await drawOnce(page);
  await page.evaluate((radio) => {
    const game = window.kq!;
    game.ctx.settings.update((settings) => { settings.reducedMotion = true; }, 'reducedMotion');
    game.ctx.settings.update((settings) => { settings.touchControls = 'off'; }, 'touchControls');
    game.ctx.ui.modals.closeAll();
    game.ctx.ui.hud.show(true);
    const vitals = document.querySelector<HTMLElement>('.kq-dock-vitals')!;
    vitals.style.minHeight = '250px';
    const tracker = document.createElement('div');
    tracker.className = 'kqq-tracker';
    tracker.innerHTML = '<div class="kqq-tq"><strong>Der Steinbruch</strong><div class="kqq-to">Am Nordende der Orangerie nach Westen den Hang hinab</div></div>';
    game.ctx.ui.hud.stack(tracker, 50);
    game.ctx.events.emit('dialogue:say', { speaker: 'laub', text: radio });
    game.step(2);
    game.ctx.ui.hud.subtitle(null, '[Ein Bach plätschert.]', 120_000);
  }, longestShippedHudText().radio);
  await drawOnce(page);
  await page.evaluate(() => new Promise<void>((ready) => requestAnimationFrame(() => requestAnimationFrame(() => ready()))));
  await expect(page.locator('.kq-subtitles .line', { hasText: 'Ein Bach plätschert' })).toBeVisible();
  await expect(page.locator('.kqs-dlg-body')).toBeVisible();
  const bounds = await page.evaluate(() => {
    const rect = (selector: string) => {
      const el = document.querySelector(selector);
      if (!el) throw new Error(`Missing layout element: ${selector}`);
      return el.getBoundingClientRect();
    };
    return { topColumn: rect('.kq-tl').bottom, vitals: rect('.kq-dock-vitals').top, radio: rect('.kqs-dlg-body').bottom, caption: rect('.kq-subtitles .line').bottom };
  });
  expect.soft(bounds.topColumn, 'tracker stays above the vitals').toBeLessThan(bounds.vitals);
  expect.soft(bounds.radio, 'dialogue fits inside the view').toBeLessThanOrEqual(360);
  expect.soft(bounds.caption, 'ambient caption fits inside the view').toBeLessThanOrEqual(360);
  // Train 30: a tall payout under the map reached the Bussole in the bottom-right corner.
  await page.evaluate(() => {
    const game = window.kq!;
    game.ctx.settings.update((settings) => { settings.minimap = true; }, 'minimap');
    document.querySelector('.kqs-bussole')!.classList.add('kqs-show');
  });
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    const notice = document.createElement('div');
    notice.className = 'kq-notice kqq-reward';
    notice.innerHTML = '<strong>Aufgabe erfüllt</strong><div>Der Steinplatz</div><div>+450 EP</div><div>Messstab mit Laubs Lot</div><div>Neu im Codex (2)</div><div>Mehr dazu unter Pause → Aufgaben</div>';
    document.querySelector('.kq-toasts')!.append(notice);
  });
  await page.waitForTimeout(400);
  const payout = await page.evaluate(() => {
    const notice = document.querySelector('.kq-toasts .kqq-reward')!;
    const a = notice.getBoundingClientRect();
    const bussole = document.querySelector<HTMLElement>('.kqs-bussole')!;
    const b = bussole.getBoundingClientRect();
    const overlap = Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
    return { overlap, bussoleShown: Number(getComputedStyle(bussole).opacity) > 0.05 };
  });
  expect.soft(payout.overlap && payout.bussoleShown, `payout clear of the Bussole ${JSON.stringify(payout)}`).toBe(false);
});

for (const { width, height, touch } of [
  { width: 640, height: 360, touch: false },
  { width: 667, height: 375, touch: true },
  { width: 842, height: 596, touch: true },
  { width: 1280, height: 720, touch: false },
]) {
  test(`Active tracker rows fit beside the HUD at ${width}×${height}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await logicPage(page);
    await page.goto('./?notitle&nosave&fresh&manual&holdvisuals&q=low&placeholder');
    await waitForHooks(page, ['quests', 'combat']);
    await page.evaluate((touch) => {
      const k = window.kq!;
      k.ctx.settings.update((s) => { s.touchControls = touch ? 'on' : 'off'; }, 'touchControls');
      k.ctx.settings.update((s) => { s.reducedMotion = true; }, 'reducedMotion');
      k.ctx.settings.update((s) => { s.minimap = true; }, 'minimap');
      k.setEra('1789');
      k.ctx.ui.hud.show(true);
      k.ctx.ui.modals.closeAll();
    }, touch);
    await applyCampaignHud(page, 'k1/k1_2');
    let previous: string | undefined;
    for (const goal of [
      { quest: 'q.k1.kleider', objective: 'rock', before: [], name: 'Rock', x: 760, z: -915, bann: false },
      { quest: 'q.k1.karlslust', objective: 'lichter', before: ['terrasse', 'rund', 'baeren'], name: 'Irrlichter bannen', x: 1795, z: 248, bann: true },
      { quest: 'q.k1.lohn', objective: 'buch', before: ['soll', 'zeichen'], name: 'Schuldbuch bezwingen', x: 1240, z: -1254, bann: true },
    ]) {
      await page.evaluate(({ goal, previous }) => {
        const k = window.kq!;
        if (previous) k.quests!.reset(previous);
        k.teleport(goal.x, goal.z);
        k.quests!.accept(goal.quest);
        for (const objective of goal.before) k.quests!.progress(goal.quest, objective);
        k.ctx.ui.hud.prompt('E', 'Untersuchen', 'chronik');
        k.step(10);
      }, { goal, previous });
      previous = goal.quest;
      await drawOnce(page);
      await expectHudLayout(page, `tracker at ${goal.quest} ${width}×${height}`);
      const row = page.locator(`[data-quest="${goal.quest}"] [data-obj="${goal.objective}"]`);
      await expect(row).toBeVisible();
      await expect(row).toContainText(goal.name);
      if (goal.objective === 'buch' && width <= 700) {
        const rule = row.locator('.kqq-bann-compact');
        await expect(rule).toBeVisible();
        await expect(rule).toHaveText('Bannlicht · nach Hieb');
      } else if (goal.bann) {
        await expect(row).toContainText(touch ? 'Bannlicht antippen' : 'Bannlicht (G)');
      }
      const geometry = await row.evaluate((el) => {
        const text = el.querySelector<HTMLElement>('.kqq-tt')!;
        const r = el.getBoundingClientRect();
        const column = el.closest('.kq-tl')!.getBoundingClientRect();
        const blockers = [...document.querySelectorAll('.kq-minimap, .kq-dock-vitals, .kq-prompt.show, .kq-compass, .kq-hunt-meter, .kq-toasts')];
        return {
          width: r.width,
          onScreen: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
          atMostTwo: text.offsetHeight <= Math.ceil(2 * Number.parseFloat(getComputedStyle(text).lineHeight)),
          whole: text.scrollWidth <= text.clientWidth + 1 && r.bottom <= column.bottom + 1,
          bounds: [r.top, r.bottom, column.bottom, document.querySelector('.kq-dock-vitals')?.getBoundingClientRect().top],
          overlaps: blockers.filter((other) => {
            const b = other.getBoundingClientRect();
            return other.checkVisibility() &&
              Math.min(r.right, b.right) - Math.max(r.left, b.left) > 1 &&
              Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 1;
          }).map((other) => other.className),
        };
      });
      expect.soft(geometry.width, goal.quest).toBeGreaterThanOrEqual(160);
      expect.soft(geometry, `${goal.quest} ${JSON.stringify(geometry.bounds)}`).toMatchObject({
        onScreen: true, ...(goal.bann && width <= 700 ? { atMostTwo: true } : {}), whole: true, overlaps: [],
      });
      if (goal.objective === 'buch' && (width === 640 || width === 842)) {
        // Earlier Karlslust ticks may still be attached when the compact dock folds them away.
        // The two newest ticks are from the Schuldbuch, and must both fit.
        const feed = page.locator('[data-testid="quest-feed"] .kqq-fi-done:nth-last-child(-n+2)');
        expect(await feed.count()).toBeGreaterThanOrEqual(2);
        const ticks = await feed.evaluateAll((rows, touchMode) => {
          const prompt = document.querySelector(touchMode ? '.kq-t-btn.interact.lit' : '.kq-prompt.show');
          const pill = prompt?.getBoundingClientRect();
          const map = document.querySelector('.kq-minimap');
          const blockers = [pill, map?.checkVisibility() ? map.getBoundingClientRect() : undefined];
          return { prompt: !!pill && pill.width > 0 && pill.height > 0, rows: rows.map((row) => {
            const r = row.getBoundingClientRect();
            const overlap = blockers.some((b) => b && r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top);
            return { text: row.textContent, fits: r.width > 0 && r.left >= 0 && r.top >= 0 &&
              r.right <= innerWidth && r.bottom <= innerHeight && !overlap };
          }) };
        }, touch);
        expect(ticks.prompt).toBe(true);
        expect(ticks.rows.filter((tick) => !tick.fits)).toEqual([]);
      }
      await info.attach(`tracker-${goal.objective}-${width}x${height}`, { body: await page.screenshot(), contentType: 'image/png' });
    }
  });
}

// The lead can sit in a later quest (a ready quest whose giver is in another era, the main offer
// row above it). A column too tall for its zone folds the other quests, never the lead row.
for (const { width, height, touch } of [
  { width: 640, height: 360, touch: false },
  { width: 667, height: 375, touch: true },
  { width: 844, height: 390, touch: true },
  { width: 800, height: 450, touch: false },
]) {
  test(`lead row in a later quest stays readable at ${width}×${height}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await logicPage(page);
    await page.goto('./?notitle&nosave&fresh&manual&holdvisuals&q=low&placeholder');
    await waitForHooks(page, ['quests', 'combat']);
    await page.evaluate((touch) => {
      const k = window.kq!;
      k.ctx.settings.update((s) => { s.touchControls = touch ? 'on' : 'off'; }, 'touchControls');
      k.ctx.settings.update((s) => { s.reducedMotion = true; }, 'reducedMotion');
      k.ctx.settings.update((s) => { s.minimap = true; }, 'minimap');
      k.setEra('1789');
      k.ctx.ui.hud.show(true);
      k.ctx.ui.modals.closeAll();
      k.teleport(760, -915);
      for (const id of ['q.k1.kleider', 'q.k1.karlslust', 'q.k1.lohn']) k.quests!.accept(id);
      k.step(10);
    }, touch);
    await drawOnce(page);
    await applyCampaignHud(page, 'k1/k1_2');
    await drawOnce(page);
    // Frames on request: nothing re-renders the tracker after this, so the moved quest stays last.
    const lead = await page.evaluate(() => {
      const row = document.querySelector<HTMLElement>('.kqq-tracker .kqq-to.kqq-lead');
      const quest = row?.closest<HTMLElement>('.kqq-tq');
      if (!row || !quest) return null;
      quest.parentElement!.append(quest);
      return { quest: quest.dataset.quest!, count: quest.parentElement!.children.length };
    });
    await expectHudLayout(page, `lead in a later quest at ${width}×${height}`);
    expect(lead, 'a lead row exists').not.toBeNull();
    expect(lead!.count, 'three quests in the tracker').toBe(3);
    await page.evaluate(() => new Promise<void>((ready) => requestAnimationFrame(() => requestAnimationFrame(() => ready()))));
    await drawOnce(page);
    const row = page.locator('.kqq-tracker .kqq-to.kqq-lead');
    await expect(row).toBeVisible();
    const geometry = await row.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const column = el.closest('.kq-tl')!.getBoundingClientRect();
      const vitals = document.querySelector('.kq-dock-vitals')?.getBoundingClientRect();
      return {
        width: Math.round(r.width),
        height: Math.round(r.height),
        inColumn: r.top >= column.top - 1 && r.bottom <= column.bottom + 1,
        // the clip mask fades the last 34 px of a column that still overflows
        unmasked: !el.closest('.kq-tl')!.classList.contains('kq-tl-clipped') || r.bottom <= column.bottom - 34,
        aboveVitals: !vitals || r.bottom <= vitals.top,
      };
    });
    await info.attach(`tracker-later-lead-${width}x${height}`, { body: await page.screenshot(), contentType: 'image/png' });
    expect.soft(geometry.width, lead!.quest).toBeGreaterThanOrEqual(160);
    expect.soft(geometry.height, lead!.quest).toBeGreaterThan(10);
    expect.soft(geometry, lead!.quest).toMatchObject({ inColumn: true, unmasked: true, aboveVitals: true });

    if (!touch && width <= 700) {
      // Indoors the room name joins the column (Baumeister): it must not push the lead row out.
      await page.evaluate(() => {
        const tag = document.querySelector<HTMLElement>('.kq-tl > .kqt-room')!;
        tag.textContent = 'Salon / Festsaal · Beletage (Paradeappartement)';
        tag.classList.add('kqt-show');
        window.dispatchEvent(new Event('resize'));
      });
      await page.evaluate(() => new Promise<void>((ready) => requestAnimationFrame(() => requestAnimationFrame(() => ready()))));
      await drawOnce(page);
      const indoors = await row.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const column = el.closest('.kq-tl')!;
        const box = column.getBoundingClientRect();
        const vitals = document.querySelector('.kq-dock-vitals')?.getBoundingClientRect();
        return {
          inColumn: r.top >= box.top - 1 && r.bottom <= box.bottom + 1,
          unmasked: !column.classList.contains('kq-tl-clipped') || r.bottom <= box.bottom - 34,
          aboveVitals: !vitals || r.bottom <= vitals.top,
        };
      });
      await info.attach(`tracker-later-lead-indoors-${width}x${height}`, { body: await page.screenshot(), contentType: 'image/png' });
      expect.soft(indoors, `${lead!.quest} with a room name`).toMatchObject({ inColumn: true, unmasked: true, aboveVitals: true });
      await page.evaluate(() => document.querySelector('.kq-tl > .kqt-room')!.classList.remove('kqt-show'));
    }

    // In a fight the zone rules keep the first quest's next goal: the tracker never goes empty.
    await page.evaluate(() => { document.querySelector<HTMLElement>('.kq-hud')!.dataset.kqMode = 'combat'; });
    await page.evaluate(() => new Promise<void>((ready) => requestAnimationFrame(() => requestAnimationFrame(() => ready()))));
    await drawOnce(page);
    const fightRows = await page.locator('.kqq-tracker .kqq-to').evaluateAll((rows) =>
      rows.filter((el) => el.checkVisibility() && el.getBoundingClientRect().height > 10).map((el) => el.textContent));
    await info.attach(`tracker-later-lead-fight-${width}x${height}`, { body: await page.screenshot(), contentType: 'image/png' });
    expect.soft(fightRows, 'a goal row in a fight').not.toEqual([]);
  });
}

test.describe('production phone layout', () => {
  test.use({ hasTouch: true, isMobile: true, reducedMotion: 'reduce', viewport: { width: 844, height: 390 } });

  test('campaign overlays and controls fit the real game at compact sizes', async ({ page }, info) => {
    test.setTimeout(ciScale(300_000));
    // Frames on request: the case measures DOM boxes and hit targets. Every checked view still
    // draws one real frame at every size (`drawOnce` in fits() and apart()), so a draw error at a
    // view or after a resize fails the case.
    await logicPage(page);
    await page.goto('./?notitle&nosave&fresh&manual&holdvisuals&q=low&placeholder');
    await waitForHooks(page, ['combat', 'cinematic', 'story', 'chronik', 'photo', 'progression', 'travel', 'quests', 'party', 'fx']);
    await page.evaluate(() => {
      const k = window.kq!;
      k.ctx.settings.update((s) => { s.reducedMotion = true; }, 'reducedMotion');
      k.ctx.settings.update((s) => { s.touchControls = 'on'; }, 'touchControls');
      k.ctx.ui.modals.closeAll();
      k.ctx.ui.cards.clearToasts();
    });
    await applyCampaignHud(page, 'k3/k3_4');
    const safe = { left: 47, top: 10, right: 0, bottom: 21 };
    await page.evaluate((inset) => {
      for (const [edge, value] of Object.entries(inset)) {
        document.documentElement.style.setProperty(`--kq-safe-${edge[0]}`, `${value}px`);
      }
    }, safe);
    const sizes = [[640, 360], [667, 375], [844, 390], [932, 430]] as const;
    const fits = async (state: string, elements: Locator[], buttons: Locator[] = [], separated = false, atSize?: (width: number, height: number) => Promise<void>) => {
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        await page.evaluate(() => new Promise<void>((ready) => requestAnimationFrame(() => requestAnimationFrame(() => ready()))));
        await drawOnce(page);
        await expectHudLayout(page, `${state} at ${width}×${height}`);
        if (['smoke gauge and full caption', 'level card', 'boss, Laub lesson and refusal',
          'boss, radio, two-line telegraph, notice and dialogue caption'].includes(state)) {
          await info.attach(`${state} ${width}x${height}`, { body: await page.screenshot(), contentType: 'image/png' });
        }
        const measured = await Promise.all([...elements, ...buttons].map(async (element) => {
          // One browser read per element keeps geometry and hit testing on the same frame.
          const { box, isVisible, hit } = await element.evaluate((el) => {
            const r = el.getBoundingClientRect();
            const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
            return { box: { x: r.x, y: r.y, width: r.width, height: r.height },
              isVisible: el.checkVisibility() && r.width > 0 && r.height > 0, hit: el.contains(top) };
          });
          expect.soft(isVisible, `${state}: ${element}`).toBe(true);
          expect.soft(box.x, state).toBeGreaterThanOrEqual(safe.left - 1);
          expect.soft(box.y, state).toBeGreaterThanOrEqual(safe.top - 1);
          expect.soft(box.x + box.width, state).toBeLessThanOrEqual(width - safe.right + 1);
          expect.soft(box.y + box.height, state).toBeLessThanOrEqual(height - safe.bottom + 1);
          if (buttons.includes(element)) {
            expect.soft(Math.min(box.width, box.height), state).toBeGreaterThanOrEqual(44);
            expect.soft(hit, state).toBe(true);
          }
          return { ...box, element };
        }));
        if (separated) {
          for (const [i, a] of measured.entries()) for (const b of measured.slice(i + 1)) {
            expect.soft(
              Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) <= 1 ||
              Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) <= 1,
              `${state} at ${width}×${height}: ${a.element} and ${b.element} ${JSON.stringify([a, b].map(({ x, y, width: w, height: h }) => [x, y, w, h].map(Math.round)))}`,
            ).toBe(true);
          }
        }
        await atSize?.(width, height);
      }
    };
    const id = (name: string) => page.getByTestId(name);
    const compass = page.locator('.kq-compass');
    const modal = () => page.getByRole('dialog').last();
    const close = () => page.evaluate(() => window.kq!.ctx.ui.modals.closeAll());
    const finishDialogue = () => page.evaluate(() => {
      const k = window.kq!;
      const advance = document.querySelector<HTMLButtonElement>('.kqs-skip')!;
      for (let line = 0; line < 20 && k.story!.state().dialogue; line++) {
        k.story!.finishTyping();
        advance.click();
      }
      k.step(1);
    });
    await finishDialogue();

    await page.evaluate(({ radio, objective }) => {
      const k = window.kq!;
      k.ctx.events.emit('objective:set', { text: objective });
      k.ctx.events.emit('dialogue:say', { speaker: 'laub', text: radio, priority: 'now', ms: 30000 });
      k.story!.finishTyping();
      k.step(2);
    }, longestShippedHudText());
    await fits('radio and compass', [id('dialogue').locator('.kqs-dlg-body'), compass], [], true);
    await id('dialogue').locator('.kqs-skip').tap();
    await finishDialogue();
    // Round thirteen (R13-4): before the first touch the stick's place is shown, clear of the arc.
    // The test steps the caption clock to a quiet HUD rather than waiting at a frozen view.
    await page.evaluate(() => {
      const k = window.kq!;
      k.teleport(1452, -640);
      k.ctx.settings.update((s) => { s.subtitles = false; }, 'subtitles');
      for (let i = 0; i < 10 && k.ctx.ui.hud.subtitleLines; i++) k.step(60);
      k.ctx.settings.update((s) => { s.subtitles = true; }, 'subtitles');
    });
    await fits('stick hint', [id('touch-stick-ghost')], [id('touch-attack'), id('touch-dodge'), id('touch-interact')], true);

    expect(await page.evaluate(() => {
      const k = window.kq!;
      k.setEra('1789');
      return k.quests!.accept('q.k1.lohn');
    })).toBe(true);
    await page.evaluate(() => {
      const k = window.kq!;
      k.ctx.ui.hud.prompt('Q', 'Gedrückt halten: zur Quelle im Heute', 'shift-anchor');
    });
    await fits('hold prompt and tracker', [page.locator('.kq-prompt'), id('quest-tracker')], [], true);
    await page.evaluate(() => window.kq!.ctx.ui.hud.prompt(null, undefined, 'shift-anchor'));
    const subtitles = page.locator('.kq-subtitles .line');

    // Smoke in the Festsaal follows the approach. Let the unrelated Kapitel 2 quest
    // acceptance, used to stage the preceding tracker view, finish first.
    await stepToCard(page, '.kqq-banner:not([hidden])', 'absent');
    await finishDialogue();
    const clearSmoke = await page.evaluateHandle(() => {
      const gauge = document.querySelector('.kq-fx-gauge.smoke')!;
      gauge.classList.remove('off');
      const hud = window.kq!.ctx.ui.hud;
      hud.prompt('Ducken', 'Ducken', 'smoke-crouch', { low: true });
      const caption = hud.subtitle(null, 'Rauch steigt auf. Geh an die frische Luft und geh in die Hocke, um im Rauch länger durchzuhalten.', 600_000);
      return () => { gauge.classList.add('off'); caption(); hud.prompt(null, undefined, 'smoke-crouch'); };
    });
    await fits('smoke gauge and full caption', [
      page.locator('.kq-fx-gauge.smoke .kq-fx-gauge-tube'),
      page.locator('.kq-fx-gauge.smoke .kq-fx-gauge-label'),
      subtitles.filter({ hasText: 'Rauch steigt auf' }),
    ], [], true);
    await expect(id('touch-crouch')).toHaveClass(/cue/);
    await expect(id('touch-crouch')).toHaveCSS('animation-name', 'none');
    await clearSmoke.evaluate((clear) => clear());
    await clearSmoke.dispose();

    expect(await page.evaluate(() => {
      const k = window.kq!;
      const started = k.cinematic!.play({ id: 'phone-layout-shot', keys: [{ t: 0 }, { t: 4 }] });
      k.step(40);
      return started;
    })).toBe(true);
    await fits('locked cinematic', [], [id('touch-pause'), id('cinematic-touch-skip')], true);
    await id('touch-pause').tap();
    await expect(id('resume')).toBeVisible();
    await id('resume').tap();
    await id('cinematic-touch-skip').tap();
    expect(await page.evaluate(() => window.kq!.cinematic!.playing())).toBeNull();

    await page.evaluate(() => {
      const k = window.kq!;
      k.setEra('today');
      k.teleport(1150, -1129, 100, -20);
      k.step(20);
    });
    await expect.poll(() => page.evaluate(() => window.kq!.chronik!.target())).toBe('ct.clue.lageplan');
    await expect(id('touch-interact')).toHaveAccessibleName(/Untersuchen/i);
    await id('touch-interact').tap();
    await page.evaluate(() => window.kq!.step(12));
    await expect(id('chronik-card')).toBeVisible();
    await expect(page.locator('.kq-prompt.show')).toBeHidden();
    await fits('clue card', [modal()]);
    await close();

    await id('touch-survey').tap();
    await expect(id('touch-map')).toBeVisible();
    await drawOnce(page);
    await expectHudLayout(page, 'survey with map button');
    await id('touch-journal').tap();
    await expect(id('page-quests')).toBeVisible();
    await fits('journal', [modal()]);
    await close();

    await id('touch-pause').tap();
    await fits('pause', [modal()], [id('resume'), id('pause-karte'), id('pause-quests')]);
    await id('pause-karte').tap();
    const map = id('travel-map-canvas');
    await expect(map).toBeVisible();
    await fits('map and zoom', [map], [id('travel-map-zoom-in'), id('travel-map-zoom-out')], true);
    await close();
    await finishDialogue();

    expect(await page.evaluate(() => window.kq!.photo!.open())).toBe(true);
    await fits('phone', [page.locator('.kq-photo-batt')], [id('touch-pause'), id('touch-photo'), id('touch-attack'), id('photo-zoom-1')], true);
    await page.evaluate(() => window.kq!.photo!.close());

    await page.evaluate(() => {
      const k = window.kq!;
      // A quiet July leg after the Festsaal, with the level-nine loadout for that visit.
      const { events, ui } = k.ctx;
      events.emit('quest:command', { op: 'reset', id: 'q.k1.lohn' });
      k.setEra('1793-07');
      k.teleport(1452, -640);

      // Finish the resting-stick hint with the same gesture a player uses.
      const surface = document.querySelector<HTMLElement>('.kq-touch')!;
      for (const [type, x] of [['pointerdown', 130], ['pointermove', 163], ['pointerup', 163]] as const) {
        surface.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', pointerId: 7, clientX: x, clientY: 235, bubbles: true }));
      }
      k.step(2);
      ui.cards.clearToasts();
      k.progression!.level(k.progression!.state().level + 1);
    });
    await stepToCard(page, '.kqp-card.kqp-in:not(.kqp-held, .kqp-out)', 'present');
    const levelCard = id('level-card');
    const unlock = levelCard.getByTestId('level-card-skill');
    await expect(unlock).toHaveCount(1);
    await expect(unlock).toContainText('Wirbel');
    await fits('level card', [levelCard, unlock], [id('touch-throw')]);
    await expect(levelCard).toContainText('1 Talentpunkt');
    await stepToCard(page, '.kqp-card:not(.kqp-out)', 'absent');
    const talentChip = id('hud-talent-chip');
    await page.setViewportSize({ width: 640, height: 360 });
    await drawOnce(page);
    await info.attach('round25-talents-phone', { body: await page.screenshot(), contentType: 'image/png' });
    await expect(talentChip).toBeVisible({ timeout: ciScale(2_000) });
    await expect(talentChip).toHaveAccessibleName(/Talentpunkte/);
    const talentBox = (await talentChip.boundingBox())!;
    expect(Math.min(talentBox.width, talentBox.height)).toBeGreaterThanOrEqual(44);
    await expectHudLayout(page, 'talent shortcut beside the XP bar');
    await talentChip.tap({ timeout: ciScale(5_000) });
    await expect(page.getByRole('heading', { name: 'Talente', exact: true })).toBeFocused();
    await close();
    await page.evaluate(() => window.kq!.ctx.ui.hud.prompt('Aktion', 'Untersuchen', 'round25-review', { objective: true }));
    await drawOnce(page);
    await expect(talentChip).toBeHidden();
    await expectHudLayout(page, 'objective prompt with unspent talent points');
    const checkTalentRadio = async (width: number, height: number, reminder: boolean) => {
      await page.setViewportSize({ width, height });
      await page.evaluate((reminder) => {
        const k = window.kq!;
        if (reminder) for (let i = 0; i < 31; i++) k.step(60, { draw: false });
        k.ctx.ui.hud.prompt(null, undefined, 'round25-review');
        const line = k.ctx.content.dialogue.get('laub.k3.jaguar')!;
        k.ctx.events.emit('dialogue:say', { speaker: line.speaker, text: line.text_de, ms: 10_000, keep: true, repeatable: true });
        k.step(24, { draw: false });
      }, reminder);
      await drawOnce(page);
      await info.attach(`talents-and-radio-${width}x${height}`, { body: await page.screenshot(), contentType: 'image/png' });
      const radio = page.locator('.kqs-dlg.kqs-show .kqs-dlg-body');
      await expect(radio).toBeVisible();
      await expect(talentChip).toBeVisible();
      if (reminder) await expect(talentChip).toHaveAttribute('data-reminder', '');
      const [a, b] = await Promise.all([talentChip.boundingBox(), radio.boundingBox()]);
      expect(a && b && (a.x + a.width <= b.x || b.x + b.width <= a.x ||
        a.y + a.height <= b.y || b.y + b.height <= a.y), 'talent shortcut clears the radio card').toBe(true);
      await finishDialogue();
    };
    await checkTalentRadio(667, 375, false);
    await page.evaluate(() => window.kq!.ctx.ui.hud.prompt('Aktion', 'Untersuchen', 'round25-review', { objective: true }));
    await checkTalentRadio(568, 320, true);
    await page.setViewportSize({ width: 640, height: 360 });


    await page.evaluate(() => {
      const k = window.kq!;
      const { hud } = k.ctx.ui;
      // Keep the captions present for the layout sweep and cancel them before the next view.
      const drops = [hud.subtitle(null, '[Wind rauscht.]', 600_000), hud.subtitle(null, '[Vögel zwitschern.]', 600_000)];
      Object.assign(window, { kqLayoutCaptions: () => drops.forEach((drop) => drop()) });
      k.step(1, { draw: false });
    });
    await fits('two subtitle lines', [subtitles.filter({ hasText: 'Wind rauscht' }), subtitles.filter({ hasText: 'Vögel zwitschern' })], [], true);
    await finishDialogue();
    // The Rund receipt shows during an ordinary fight (TASK-240). On these short layouts it waits in
    // the notice dock while the subtitles fill its band, then shows clear of every touch button
    // (skill row, thumb arc with crouch, prone and the Aktion pill, top row), the minimap, the
    // vitals, the tracker and the stick's left 42 %.
    await page.evaluate(() => {
      const k = window.kq!;
      const { events } = k.ctx;
      k.setEra('1789');
      // The receipt follows the count, so the count spot's own „Untersuchen“ is spent.
      k.ctx.state.mutable.inventory.clues.push('clue.k1.amphitheater');
      events.emit('quest:command', { op: 'start', id: 'q.k1.karlslust' });
      for (const objective of ['terrasse', 'rund']) {
        events.emit('quest:command', { op: 'progress', id: 'q.k1.karlslust', objective, n: 1 });
      }
      // On the west bank at the count marker, looking west along the dry approach: a spawn in front
      // of an east-facing visitor landed among the Rund's houses and the moat, and no fight began.
      k.teleport(1900, 87, 90);
      k.combat!.god(true);
      k.combat!.spawn('streuner', { x: 1891, z: 87, group: 'layout-rund' });
      k.combat!.freeze(true);
      k.step(30);
      k.ctx.ui.toast('Gezählt: 19 Häuschen im Rund', 600_000, undefined, 'receipt');
      k.step(1, { draw: true });
    });
    expect(await page.evaluate(() => window.kq!.combat!.state().inCombat), 'the receipt is checked inside a fight').toBe(true);
    const receipt = page.locator('.kq-hud .kq-toasts .kq-notice', { hasText: 'Gezählt: 19 Häuschen im Rund' });
    await expect(receipt, 'the receipt waits while subtitles fill the band').toHaveCount(0);
    await page.evaluate(() => {
      (window as unknown as { kqLayoutCaptions: () => void }).kqLayoutCaptions();
      window.kq!.step(180, { draw: true });
    });
    await fits('Rund receipt in a fight', [receipt], [], true, async (width, height) => {
      const crossed = await page.evaluate(() => {
        const a = document.querySelector('.kq-hud .kq-toasts .kq-notice')!.getBoundingClientRect();
        const others = [...document.querySelectorAll('.kq-t-btn, .kq-minimap, .kq-dock-vitals > *, [data-testid="combat-vitals"], [data-testid="quest-tracker"], .kq-compass, .kq-subtitles .line')].filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' && !(el as HTMLElement).hidden;
        });
        return {
          left: a.left,
          count: others.length,
          hits: others.filter((el) => {
            const r = el.getBoundingClientRect();
            return Math.min(a.right, r.right) - Math.max(a.left, r.left) > 1 && Math.min(a.bottom, r.bottom) - Math.max(a.top, r.top) > 1;
          }).map((el) => {
            // name, text and both boxes, so a red run says what lies where
            const r = el.getBoundingClientRect();
            const box = (b: DOMRect) => `[${[b.left, b.top, b.right, b.bottom].map((v) => v.toFixed(1)).join(',')}]`;
            return `${el.getAttribute('data-testid') ?? el.className} “${(el.textContent ?? '').trim().slice(0, 40)}” ${box(r)} vs receipt ${box(a)}`;
          }),
        };
      });
      expect.soft(crossed.count, `HUD measured at ${width}×${height}`).toBeGreaterThan(3);
      expect.soft(crossed.hits, `receipt clear of the HUD at ${width}×${height}`).toEqual([]);
      expect.soft(crossed.left, `receipt right of the stick at ${width}×${height}`).toBeGreaterThanOrEqual(width * 0.42);
    });
    await page.evaluate(() => {
      const k = window.kq!;
      k.ctx.ui.cards.clearToasts();
      k.combat!.kill('layout-rund');
      k.combat!.freeze(false);
      k.combat!.god(false);
      k.step(30);
    });

    await page.evaluate(() => {
      const k = window.kq!;
      k.setEra('1793-02');
      k.ctx.events.emit('quest:command', { op: 'reset', id: 'q.k1.karlslust' });
      // An active main quest gives the radio card its goal line, as in play (the July leg reset it).
      k.quests!.accept('q.k1.lohn');
      k.teleport(1452, -640, 330, -7);
      k.combat!.god(true);
      k.combat!.spawn('pikeur', { boss: true, dist: 13, group: 'layout-boss' });
      k.combat!.freeze(true);
      k.step(30);
      const boss = k.combat!.sim()!.live().find((enemy) => enemy.group === 'layout-boss')!;
      boss.exposed = 6;
      k.step(1, { draw: true });
      k.ctx.ui.hud.prompt('E', 'Zum Lesen des Schreibens die Aktion gedrückt halten', 'layout-action', { objective: true });
      k.ctx.ui.hud.promptProgress('layout-action', 0.6);
      k.ctx.ui.feedback(k.ctx.t('ui.hud.return_blocked'), 600_000);
    });
    const boss = id('combat-boss');
    const notice = page.locator('.kq-action-notice');
    const prompt = page.locator('.kq-hud .kq-prompt.show');
    const combatControls = [id('touch-dodge'), id('touch-attack')];
    await expect(boss).toContainText('◆ Deckung offen');
    await expect(id('touch-interact')).toHaveClass(/kq-t-long/);
    await expect(id('touch-interact')).toHaveCSS('--kq-action-progress', '60%');
    await fits('boss, long action and refusal',
      [boss, compass, id('combat-vitals'), id('quest-tracker'), notice, prompt], combatControls, true);
    // Round-eleven retest F-Z1 (844×390 and 667×375, Steinbrecher): the supply notice lay over the
    // boss telegraph caption and the action button. An award waits while a caption is up, then
    // keeps clear of the boss bar, the vitals and the fight buttons. The short pill's place beside
    // the band is checked below (round twelve).
    const supply = await page.evaluate(() => {
      const k = window.kq!;
      const { ui } = k.ctx;
      ui.actionNotices.clear();
      const tell = document.querySelector('.kqc-tell')!;
      const caption = document.createElement('span');
      caption.textContent = 'Der Steinbrecher hebt einen Quader – Wurf!';
      caption.className = 'boss';
      tell.append(caption);
      ui.actionAward(k.ctx.t('combat.bossSupply', { count: 4 }), 600_000);
      k.step(1, { draw: true });
      const waited = document.querySelector<HTMLElement>('.kq-action-notice')!.hidden;
      caption.remove();
      return waited;
    });
    expect(supply, 'the award waits while the telegraph caption is up').toBe(true);
    // The boss title (game time) and its opening caption (wall time) may still be up: the award
    // waits for both, then shows.
    await expect.poll(() => page.evaluate(() => {
      window.kq!.step(30);
      return !document.querySelector<HTMLElement>('.kq-action-notice')!.hidden ||
        [...document.querySelectorAll('.kqc-tell > span:not(.gone), .kqc-title, .kqs-card')].map((el) => `${el.className}: ${el.textContent}`);
    }), { timeout: ciScale(30_000) }).toBe(true);
    await expect(notice).toContainText('Wegvorrat');
    await fits('boss, long action and supply notice', [boss, compass, id('combat-vitals'), notice, prompt], combatControls, true);
    // Round-twelve retest (boss band): one centred column, the boss bar on top and one slot under it
    // that the telegraph caption owns while it is up and the notice uses after it; the Aktion pill
    // („Halten – Lauschen“) sits outside the band, low beside the thumb arc. Below 700 px width the
    // map steps back while the bar is up. Caption and notice share the slot, so each is measured
    // with the bar and the pill on its own.
    const minimap = page.locator('.kq-minimap');
    const pill = id('touch-interact');
    const telegraph = page.locator('.kqc-tell > span.layout-telegraph');
    await page.evaluate(() => {
      const k = window.kq!;
      const { ui } = k.ctx;
      ui.actionNotices.clear();
      ui.hud.prompt(null, undefined, 'layout-action');
      ui.hud.prompt('E', 'halten – Lauschen', 'layout-listen', { objective: true });
      const caption = document.createElement('span');
      caption.textContent = 'Der Pikeur reißt das Pferd herum – Anritt!';
      caption.className = 'boss layout-telegraph';
      document.querySelector('.kqc-tell')!.append(caption);
      k.step(1, { draw: true });
    });
    await expect(pill).toHaveText('Halten – Lauschen');
    const band = async (width: number, height: number) => {
      const [bar, slot, action] = await Promise.all([boss.boundingBox(), (await telegraph.isVisible() ? telegraph : notice).boundingBox(), pill.boundingBox()]);
      expect.soft(slot!.y, `slot under the bar at ${width}×${height}`).toBeGreaterThanOrEqual(bar!.y + bar!.height + 4);
      expect.soft(action!.y, `pill below the band at ${width}×${height}`).toBeGreaterThanOrEqual(slot!.y + slot!.height + 4);
      if (width < 700) await expect(minimap, `map steps back beside the boss bar at ${width}×${height}`).toBeHidden();
      // the pill keeps clear of every other touch button (arc, skill row, top row), the vitals and
      // the stick's left 42 % of the screen
      const crossed = await page.evaluate(() => {
        const pillEl = document.querySelector('[data-testid="touch-interact"]')!;
        const a = pillEl.getBoundingClientRect();
        const others = [...document.querySelectorAll('.kq-t-btn, [data-testid="combat-vitals"]')].filter((el) => {
          if (el === pillEl) return false;
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
        });
        return {
          left: a.left,
          count: others.length,
          hits: others.filter((el) => {
            const r = el.getBoundingClientRect();
            return Math.min(a.right, r.right) - Math.max(a.left, r.left) > 1 && Math.min(a.bottom, r.bottom) - Math.max(a.top, r.top) > 1;
          }).map((el) => el.getAttribute('data-testid') ?? el.className),
        };
      });
      expect.soft(crossed.count, `buttons measured at ${width}×${height}`).toBeGreaterThanOrEqual(4);
      expect.soft(crossed.hits, `pill clear of the other controls at ${width}×${height}`).toEqual([]);
      expect.soft(crossed.left, `pill clear of the stick at ${width}×${height}`).toBeGreaterThanOrEqual(width * 0.42);
    };
    await fits('boss band: bar, telegraph caption and Aktion pill', [boss, telegraph, pill], combatControls, true, band);
    // Round thirteen (R13-2): an ambient caption sat under the pill and over the band at 640×360.
    // With the bar up it takes the bottom edge, clear of the pill, the band and the Kastanie button.
    await page.evaluate(() => {
      const { hud } = window.kq!.ctx.ui;
      const drop = hud.subtitle(null, '[Hitze. Das Feuer brüllt ganz nah]', 600_000);
      Object.assign(window, { kqBandCaption: drop });
      window.kq!.ctx.events.emit('forage:nuts', { count: 3 });
      window.kq!.step(1, { draw: true });
    });
    const ambient = page.locator('.kq-subtitles .line').filter({ hasText: 'Hitze' });
    await fits('boss band: ambient caption at the bottom edge', [boss, telegraph, pill, ambient], [...combatControls, id('touch-throw'), id('touch-balm')], true);
    await page.evaluate(() => (window as unknown as { kqBandCaption: () => void }).kqBandCaption());
    await page.evaluate(() => {
      const k = window.kq!;
      document.querySelector('.kqc-tell > span.layout-telegraph')?.remove();
      k.ctx.ui.feedback(k.ctx.t('ui.hud.return_blocked'), 600_000);
      k.step(1, { draw: true });
    });
    await expect(notice).toBeVisible();
    await fits('boss band: bar, notice and Aktion pill', [boss, notice, pill], combatControls, true, band);
    // Round thirteen: what the band holds can be taller than its one slot. A refusal already up when
    // a telegraph caption comes stays whole and moves under the caption; a pinned lesson of three or
    // more lines runs past the pill's top. Wherever the column reaches the pill, the pill steps back
    // (hidden, not tappable) for those few seconds; it never lies under text.
    const pinned = page.locator('.kqc-tell > span.layout-pinned');
    const stacked = (parts: Locator[]) => async (width: number, height: number) => {
      const boxes = await Promise.all(parts.map((part) => part.boundingBox()));
      const bar = (await boss.boundingBox())!;
      for (const [i, b] of boxes.entries()) {
        expect.soft(b!.y, `band part ${i} under the bar at ${width}×${height}`).toBeGreaterThanOrEqual(bar.y + bar.height + 4);
        expect.soft(b!.y + b!.height, `band part ${i} on screen at ${width}×${height}`).toBeLessThanOrEqual(height - safe.bottom);
      }
      for (const [i, b] of boxes.slice(1).entries()) {
        expect.soft(b!.y, `band part ${i + 1} under part ${i} at ${width}×${height}`).toBeGreaterThanOrEqual(boxes[i]!.y + boxes[i]!.height + 2);
      }
      if (await pill.isVisible()) {
        const action = (await pill.boundingBox())!;
        const lowest = Math.max(...boxes.map((b) => b!.y + b!.height));
        expect.soft(action.y, `pill below the band at ${width}×${height}`).toBeGreaterThanOrEqual(lowest + 4);
      }
    };
    await page.evaluate(() => {
      const k = window.kq!;
      const caption = document.createElement('span');
      caption.textContent = 'Der Pikeur reißt das Pferd herum – Anritt!';
      caption.className = 'boss layout-telegraph';
      document.querySelector('.kqc-tell')!.append(caption);
      k.step(1, { draw: true });
    });
    await expect(notice).toBeVisible();
    await expect(telegraph).toBeVisible();
    await fits('boss band: refusal stays whole under a later caption', [boss, telegraph, notice], combatControls, true, stacked([telegraph, notice]));
    expect(await page.evaluate(() => {
      const k = window.kq!;
      document.querySelector('.kqc-tell > span.layout-telegraph')?.remove();
      k.ctx.ui.actionNotices.clear();
      const lesson = document.createElement('span');
      lesson.textContent = k.ctx.t('combat.reform.first.nebelling');
      lesson.className = 'info pin layout-pinned';
      document.querySelector('.kqc-tell')!.append(lesson);
      k.step(1, { draw: true });
      return lesson.textContent.length;
    })).toBeGreaterThan(100);
    await fits('boss band: pinned lesson of several lines', [boss, pinned], combatControls, true, stacked([pinned]));
    await page.setViewportSize({ width: 640, height: 360 });
    await drawOnce(page);
    await expect(pill, 'the pill steps back for a long lesson at 640×360').toBeHidden();
    await page.evaluate(() => {
      document.querySelector('.kqc-tell > span.layout-pinned')?.remove();
      window.kq!.step(1, { draw: true });
    });
    await drawOnce(page);
    await expect(pill, 'the pill comes back when the lesson goes').toBeVisible();
    await page.evaluate(() => window.kq!.ctx.ui.hud.prompt(null, undefined, 'layout-listen'));
    await page.evaluate(() => {
      const { ui } = window.kq!.ctx;
      ui.actionNotices.clear();
      ui.hud.prompt('E', 'Zum Lesen des Schreibens die Aktion gedrückt halten', 'layout-action', { objective: true });
      ui.hud.promptProgress('layout-action', 0.6);
      ui.feedback(window.kq!.ctx.t('ui.hud.return_blocked'), 600_000);
      window.kq!.step(1, { draw: true });
    });
    // Round ten (844×390, Steinbrecher): the boss bar touched the minimap. The map is not in the
    // list above because the shortest layout hides it beside a long action; wherever it shows, the
    // bar keeps clear of it. The „Bullet-Time“ chip is a ?manual debug badge players never see.
    const apart = async (state: string, a: Locator, b: Locator, gap: number) => {
      let measured = 0;
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        await page.evaluate(() => new Promise<void>((ready) => requestAnimationFrame(() => requestAnimationFrame(() => ready()))));
        await drawOnce(page);
        if (!(await b.isVisible())) continue;
        const [ba, bb] = [await a.boundingBox(), await b.boundingBox()];
        if (!ba || !bb) throw new Error(`Missing ${state} box`);
        const dx = Math.max(bb.x - (ba.x + ba.width), ba.x - (bb.x + bb.width));
        const dy = Math.max(bb.y - (ba.y + ba.height), ba.y - (bb.y + bb.height));
        expect.soft(Math.max(dx, dy), `${state} at ${width}×${height}`).toBeGreaterThanOrEqual(gap);
        measured++;
      }
      expect(measured, `${state}: measured at some size`).toBeGreaterThan(0);
    };
    await page.evaluate(() => {
      const { ui } = window.kq!.ctx;
      ui.hud.prompt(null, undefined, 'layout-action');
      window.kq!.step(1, { draw: true });
    });
    // Why this state never measured the map before round ten: the frozen boss keeps its reveal
    // („staged“ HUD, no map), and the skipped cinematic hands the camera back over 0.4 s of wall
    // time in drawn frames. In play the fight follows the reveal with the map on screen.
    await page.setViewportSize({ width: 844, height: 390 });
    await expect.poll(() => page.evaluate(() => {
      window.kq!.ctx.ui.hud.busy('reveal', false, 0);
      window.kq!.step(1, { draw: true });
      return !document.querySelector<HTMLCanvasElement>('.kq-minimap')!.hidden;
    }), { intervals: [250] }).toBe(true);
    await apart('boss bar and minimap', boss, minimap, 6);
    await page.evaluate(() => {
      const k = window.kq!;
      k.ctx.ui.hud.prompt('E', 'Zum Lesen des Schreibens die Aktion gedrückt halten', 'layout-action', { objective: true });
      k.ctx.ui.hud.promptProgress('layout-action', 0.6);
      k.step(1, { draw: true });
    });

    await dismissRadio(page);
    await page.evaluate((text) => {
      const k = window.kq!;
      k.ctx.events.emit('dialogue:say', { speaker: 'laub', text, priority: 'now', ms: 600_000 });
      k.story!.finishTyping();
      k.step(1, { draw: true });
    }, bossOpeningLesson('pikeur', false));
    await drawOnce(page);
    const lesson = id('dialogue').locator('.kqs-dlg-body');
    await expect(lesson).toContainText('Raute');
    // The card lies over the tracker, which steps back: the goal must ride along in the card's
    // footer in a fight too (round ten: Laub's radio covered the objective at 844×390). Checked in
    // the same pass over the sizes (each resize costs a software-rendered frame on CI).
    // Round thirteen: at 640×360 the refusal under Laub's radio lay over the Epoche button.
    await fits('boss, Laub lesson and refusal', [boss, compass, id('combat-vitals'), notice, lesson, prompt], [...combatControls, id('touch-shift')], true, async (width, height) => {
      const goal = id('dialogue-goal');
      await expect(goal).not.toBeEmpty();
      if (await id('dialogue').evaluate((el) => el.classList.contains('kqs-two-rows'))) {
        // At this width both caption rows own the card. The overlap check still checks their glyphs.
        await expect(goal).toBeHidden();
      } else {
        await expect(goal, `goal in the fight's radio at ${width}×${height}`).toBeVisible();
      }
    });
    // Round thirteen (R13-3): with the radio up at 640×360 the telegraph caption covered the bar's
    // „Phase 1 von 3“ line. It sits under the bar and the card, clear of the Epoche button.
    await page.evaluate(() => {
      const { ui } = window.kq!.ctx;
      ui.actionNotices.clear();
      ui.hud.prompt(null, undefined, 'layout-action');
      const caption = document.createElement('span');
      caption.textContent = 'Der Pikeur reißt das Pferd herum – Anritt!';
      caption.className = 'boss layout-telegraph';
      document.querySelector('.kqc-tell')!.append(caption);
      window.kq!.step(1, { draw: true });
    });
    await fits('boss, Laub lesson and telegraph', [boss, lesson, telegraph], [...combatControls, id('touch-shift')], true);
    const clearCrowdedBand = await page.evaluateHandle(() => {
      const { ui } = window.kq!.ctx;
      const tell = document.querySelector('.kqc-tell > .layout-telegraph')!;
      tell.remove();
      ui.feedback('Heimkehr ist hier gerade nicht möglich.', 600_000);
      tell.replaceChildren('Der Pikeur wendet!', document.createElement('br'), 'Seitlich ausweichen!');
      document.querySelector('.kqc-tell')!.append(tell);
      return ui.hud.subtitle('Laub', 'Der Anritt beginnt. Weicht seitlich aus und haltet Abstand!', 600_000);
    });
    await fits('boss, radio, two-line telegraph, notice and dialogue caption',
      [boss, lesson, telegraph, notice, page.locator('.kq-subtitles > div:not(.kq-sub-sound) .line').last()],
      [...combatControls, id('touch-shift')], true);
    await clearCrowdedBand.evaluate((clear) => clear());
    await clearCrowdedBand.dispose();
    await page.evaluate(() => {
      const { ui } = window.kq!.ctx;
      document.querySelector('.kqc-tell > span.layout-telegraph')?.remove();
      ui.hud.prompt(null, undefined, 'layout-action');
      ui.actionNotices.clear();
    });
    await finishDialogue();

    await page.evaluate(() => {
      const k = window.kq!;
      k.combat!.kill();
      k.story!.caught('combat');
    });
    await fits('caught footer', [page.locator('.kqs-curtain-text'), page.locator('.kqs-curtain-sub')], [], true);
    const clearShiftCaption = await page.evaluateHandle(() => {
      const k = window.kq!;
      k.step(210);
      const { events, t, ui: { hud } } = k.ctx;
      const text = t('fx.cap.shift');
      const subtitle = hud.subtitle;
      let clear: (() => void) | undefined;
      // Extend the shift's own caption as it is queued, before wall time can expire it.
      hud.subtitle = (...args) => {
        if (args[1] !== text) return subtitle.apply(hud, args);
        args[2] = 600_000;
        clear = subtitle.apply(hud, args);
        return clear;
      };
      try {
        events.emit('shift:request', { to: '1789' });
      } finally {
        hud.subtitle = subtitle;
      }
      if (!clear) throw new Error('The era shift did not issue its caption.');
      return clear;
    });
    expect(await page.evaluate(() => window.kq!.fx!.state().shift)).toMatchObject({ active: true, to: '1789' });
    await expect(page.locator('.kq-prompt.show')).toBeHidden();
    const shiftCaption = subtitles.filter({ hasText: 'Ein hoher, reiner Ton aus der Bussole' });
    await fits('era-shift caption', [shiftCaption]);
    await clearShiftCaption.evaluate((clear) => clear());
    await clearShiftCaption.dispose();
    await page.evaluate(() => window.kq!.step(100));

    // Round-thirteen sweep: at 640×360 the ending choice scrolled Laub's line and the cards' feet
    // out of view. The whole choice fits on a landscape phone.
    await page.evaluate(() => {
      window.kq!.story!.ending();
      window.kq!.step(2);
    });
    const endChoices = page.locator('.kqs-end-choice');
    await expect(endChoices).toHaveCount(3);
    await fits('ending choice', [page.locator('.kqs-end-laub'), page.locator('.kq-modal.kqs-ending .kqs-fic-note')], [endChoices.nth(0), endChoices.nth(1), endChoices.nth(2)]);
    await close();

    await page.evaluate(() => {
      const k = window.kq!;
      k.ctx.events.emit('party:credits', {});
      k.step(190);
    });
    await fits('credits', [id('party-credits')], [id('party-credits-skip')]);

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(id('rotate')).toBeVisible();
    const rotateCard = page.locator('.kq-rotate-card');
    await expect(rotateCard).toBeInViewport({ ratio: 1 });
  });
  const shortCases = [
    { name: 'tour banner', chapter: 'tour', beat: 't1', loadout: 'tour/t1', era: 'today' },
    { name: 'patrol growl', chapter: 'k3', beat: 'k3_7', loadout: 'k3/k3_7', era: '1793-07' },
    { name: 'Pikeur payout and return', chapter: 'k2', beat: 'k2_11', loadout: 'k2/k2_11', era: '1793-02' },
  ] as const;
  for (const scene of shortCases) test(`shortest phone: ${scene.name}`, async ({ page }, info) => {
    test.setTimeout(ciScale(150_000));
    await logicPage(page);
    await page.goto('./?notitle&nosave&fresh&manual&holdvisuals&q=low&placeholder');
    await waitForHooks(page, ['combat', 'story', 'progression', 'lantern', 'quests', 'hunt']);
    await page.evaluate(({ chapter, beat, era }) => {
      const k = window.kq!;
      k.ctx.settings.update((s) => { s.touchControls = 'on'; }, 'touchControls');
      k.ctx.settings.update((s) => { s.reducedMotion = true; }, 'reducedMotion');
      k.ctx.ui.modals.closeAll();
      if (chapter === 'tour') k.story!.start('Alex');
      else k.story!.goto(chapter, beat);
      k.setEra(era);
      if (chapter === 'k3') k.teleport(1285, -1470);
      if (chapter === 'k2') {
        k.teleport(819, -875);
        k.ctx.state.mutable.inventory.clues.push('clue.k2.landremont', 'clue.k2.laterne');
        k.combat!.god(true);
        k.quests!.progress('q.k2.parforce', 'kalk', 1);
      }
      k.step(60 * 6);
      k.ctx.ui.cards.clearToasts();
    }, scene);
    await applyCampaignHud(page, scene.loadout);

    const view = async (label: string, width: number, height: number) => {
      await drawOnce(page);
      await info.attach(`${label}-${width}x${height}`, { body: await page.screenshot(), contentType: 'image/png' });
      await expectHudLayout(page, `${label} at ${width}×${height}`);
    };
    const size = async (width: number, height: number) => {
      await page.setViewportSize({ width, height });
      await page.evaluate((inset) => {
        for (const [edge, value] of Object.entries(inset)) {
          document.documentElement.style.setProperty(`--kq-safe-${edge}`, `${value}px`);
        }
      }, width === 667 ? { l: 47, t: 10, r: 0, b: 21 } : { l: 0, t: 0, r: 0, b: 0 });
    };
    const sizes = [[568, 320], [667, 375]] as const;

    if (scene.chapter === 'tour') {
      // The tour has a story lead with no QuestBook banner. Stage the shared banner with
      // the tour's actual title and directions while keeping the tour's loadout and scene.
      await page.evaluate(() => {
        const { hud } = window.kq!.ctx.ui;
        const banner = document.createElement('div');
        banner.className = 'kqq-banner';
        banner.innerHTML = '<div class="kqq-b-kicker">Hauptaufgabe</div><div class="kqq-b-title">Die Führung</div>';
        hud.questBannerDock.append(banner);
        hud.questBannerVisible(true);
      });
      for (const [width, height] of sizes) {
        await size(width, height);
        await view('tour-banner', width, height);
        await expect(page.locator('.kqq-banner')).toBeVisible();
      }
    } else if (scene.chapter === 'k3') {
      await page.evaluate(() => {
        const k = window.kq!;
        k.lantern!.toggle(false);
        const patrol = k.hunt!.sim()!;
        patrol.setState('searching', true);
        patrol.setState('calm', true);
        patrol.setState('suspicious');
        k.step(2);
      });
      for (const [width, height] of sizes) {
        await size(width, height);
        await view('patrol-growl', width, height);
        await expect(page.getByTestId('hunt-meter')).toContainText(/Knurren.*3/);
        await expect(page.getByTestId('touch-throw')).toBeVisible();
        const lane = await page.locator('.kq-subtitles').boundingBox();
        expect.soft(lane?.width, 'caption lane').toBeGreaterThanOrEqual(220);
        const dialogue = page.getByTestId('dialogue');
        const goal = page.getByTestId('dialogue-goal');
        if (await dialogue.evaluate((el) => !el.classList.contains('kqs-two-rows'))) {
          await expect(goal).toContainText('Streuner');
          const [footer, radio] = await Promise.all([goal.boundingBox(), page.locator('.kqs-dlg-body').boundingBox()]);
          expect.soft(footer!.y + footer!.height, 'current goal fits inside the radio card').toBeLessThanOrEqual(radio!.y + radio!.height + 1);
        }
      }
      await page.evaluate(() => {
        const k = window.kq!;
        k.hunt!.stop();
        k.teleport(1270, -1307);
        k.ctx.settings.update((s) => { s.subtitles = false; }, 'subtitles');
        k.ctx.ui.cards.clearToasts();
        k.ctx.ui.toast('Codex: Die Geschichte der Karlsbergquelle', 600_000, undefined, 'receipt');
      });
      await stepToCard(page, '.kq-toast:not([hidden])', 'present');
      for (const [width, height] of sizes) {
        await size(width, height);
        await view('codex-notice', width, height);
        const notice = page.locator('.kq-notice', { hasText: 'Die Geschichte der Karlsbergquelle' });
        await expect(notice).toBeVisible();
        expect.soft((await notice.boundingBox())?.width, 'Codex notice width').toBeGreaterThanOrEqual(160);
      }
      for (const [width, height] of sizes) {
        await size(width, height);
        await page.evaluate(() => {
          const k = window.kq!;
          k.ctx.ui.cards.clearToasts();
          k.story!.goto('k3', 'k3_7');
          k.setEra('1793-07');
          k.step(60 * 6);
          const line = k.ctx.content.dialogue.get('laub.k3.jaguar')!;
          k.ctx.events.emit('dialogue:say', { id: line.id, speaker: line.speaker, text: line.text_de, interrupt: true, repeatable: true });
          k.step(2);
        });
        await view('long-radio-page', width, height);
        if (width === 568) {
          await expect(page.locator('.kq-compass')).toBeHidden();
          const distance = page.getByTestId('waymark').locator('.kq-wm-dist');
          await expect(distance).toHaveText(/\d+ m/);
          await expect(distance).toBeHidden();
        }
        const box = page.locator('.kqs-dlg-text');
        const first = await box.locator('.kqs-typed').textContent();
        expect(first).toContain('Augen. Gelb');
        const visible = await box.evaluate((el) => {
          const bounds = el.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(el.querySelector('.kqs-typed')!);
          const rows = [...range.getClientRects()];
          return { count: rows.length, fits: rows.every((rect) => rect.bottom <= bounds.bottom + 0.5) };
        });
        expect(visible).toEqual({ count: 2, fits: true });
        await page.evaluate((previous) => {
          const k = window.kq!;
          for (let i = 0; i < 10 && document.querySelector('.kqs-typed')?.textContent === previous; i++) k.step(60);
        }, first);
        await view('long-radio-next-page', width, height);
        expect(await box.locator('.kqs-typed').textContent()).not.toBe(first);
      }
    } else {
      await page.evaluate(() => {
        const k = window.kq!;
        k.combat!.freeze(true);
        k.step(240);
        // The separate boss-supply award owns its slot before the staged quest receipt.
        k.ctx.ui.actionNotices.clear();
        k.ctx.ui.hud.showToast('✓ Kalkbrennen am Karlsberg · +80 EP', 'receipt');
      });
      for (const [width, height] of sizes) {
        await size(width, height);
        await view('boss-and-payout', width, height);
        await expect(page.getByTestId('combat-boss')).toBeVisible();
        await expect(page.locator('.kqc-title.show')).toHaveCount(0);
        await expect(page.locator('.kq-notice', { hasText: '+80 EP' })).toBeVisible();
      }
      const departure = page.locator('.kqc-tell > .departure:not(.gone)');
      const deadline = page.locator('.kq-prompt.show[data-owner="return-deadline"]');
      await size(568, 320);
      await page.evaluate(() => {
        const k = window.kq!;
        k.ctx.ui.hud.closeToast();
        k.combat!.freeze(false);
        k.combat!.kill('k2.pikeur');
        k.step(210);
      });
      expect(await page.evaluate(() => window.kq!.quests!.state().quests['q.k2.parforce']?.counts.pikeur)).toBe(1);
      await expect(departure).toBeVisible();
      await expect(deadline).toBeHidden();
      await view('pikeur-departs', 568, 320);
      await expect(departure.locator('bdi')).toHaveText('„verloren“');
      await expect(departure).toHaveCount(0, { timeout: ciScale(10_000) });
      await page.evaluate(() => window.kq!.step(180));
      for (const [width, height] of sizes) {
        await size(width, height);
        await view('chapter-return', width, height);
        await expect(deadline).toContainText(/\d offene Aufgaben verfallen/);
        await expect(deadline).toHaveCSS('opacity', '1');
        const lines = await deadline.locator('.kq-prompt-copy').evaluate((copy) => {
          const range = document.createRange();
          range.selectNodeContents(copy);
          return new Set([...range.getClientRects()].map((rect) => rect.top)).size;
        });
        expect.soft(lines, 'return prompt lines').toBeLessThanOrEqual(4);
      }
    }
  });

});

// Round twenty-one (R21-7): at 842 × 596 the dialogue card after a shot covered the photo result
// card for about two seconds; with touch controls the thumb arc (Aktion, crouch, sprint, lantern)
// covered it, and the touch dialogue card sat mid-screen on the avatar. The result card now leaves
// its CSS place when something covers it (src/systems/photo/cardPlace.ts) and the touch dialogue
// card docks in the top band up to 820 px tall. Checked in the real game, keyboard and touch,
// together with the 667 × 375 touch layout.
test('photo result card and dialogue card keep clear of each other and the controls at 842×596 and 667×375', async ({ page }, info) => {
  test.setTimeout(ciScale(120_000));
  await page.setViewportSize({ width: 842, height: 596 });
  await logicPage(page);
  await page.goto('./?notitle&nosave&fresh&manual&holdvisuals&q=low&placeholder');
  await waitForHooks(page, ['story', 'photo']);
  await page.evaluate(() => {
    const k = window.kq!;
    k.ctx.settings.update((s) => (s.reducedMotion = true), 'reducedMotion');
    k.ctx.ui.modals.closeAll();
    k.ctx.ui.cards.clearToasts();
  });
  await applyCampaignHud(page, 'tour/t10');
  const cases = [
    { width: 842, height: 596, touch: false },
    { width: 842, height: 596, touch: true },
    { width: 667, height: 375, touch: true },
  ] as const;
  for (const { width, height, touch } of cases) {
    const state = `${width}×${height} ${touch ? 'touch' : 'keyboard'}`;
    await page.setViewportSize({ width, height });
    await page.evaluate((on) => {
      const k = window.kq!;
      k.ctx.settings.update((s) => (s.touchControls = on ? 'on' : 'off'), 'touchControls');
      k.ctx.events.emit('dialogue:say', { speaker: 'imhoff', text: 'Schön geworden. Danke!', priority: 'now', ms: 600_000 });
      k.story!.finishTyping();
      // the result card as a shot leaves it (photo/index.ts showCard + cardTip): picture, stars, verdict, tip
      const card = document.querySelector<HTMLElement>('[data-testid="photo-card"]')!;
      card.innerHTML = '<img alt="" style="background:#fff"><span class="kq-photo-stars" data-stars="2">★★☆</span>'
        + '<div class="kq-photo-verdict">Gutes Foto</div><div class="kq-photo-label">Die Gruppe am Wanderparkplatz</div>'
        + '<div class="kq-photo-tip">Für drei Sterne: von vorn, mit der ganzen Gruppe im Bild.</div>';
      card.classList.remove('kq-hidden');
    }, touch);
    // the photo system checks the card's place ten times a second of game time, between frames
    for (let i = 0; i < 6; i++) {
      await page.evaluate(() => new Promise<void>((ready) => {
        window.kq!.step(0.15, { draw: false });
        requestAnimationFrame(() => ready());
      }));
    }
    await drawOnce(page);
    await expect(page.locator(touch ? 'html[data-kq-touch]' : 'html:not([data-kq-touch])'), state).toHaveCount(1);
    if (width === 667) {
      await info.attach('photo-result-caption-667x375', { body: await page.screenshot(), contentType: 'image/png' });
    }
    await expectHudLayout(page, state);
    const boxes = await page.evaluate(() => {
      const shown = (el: Element) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.05;
      };
      const box = (el: Element) => {
        const { left, top, right, bottom } = el.getBoundingClientRect();
        return { name: el.getAttribute('data-testid') || el.className.toString().slice(0, 40), left, top, right, bottom };
      };
      const card = document.querySelector('[data-testid="photo-card"]')!;
      const dialogue = document.querySelector('.kqs-dlg.kqs-show')!;
      const others = [...document.querySelectorAll('.kq-touch:not(.kq-hidden) :is(.kq-t-btn, .kq-t-stick, .kq-t-stick-ghost), .kq-minimap, .kq-dock-vitals')]
        .filter(shown).map(box);
      return { card: box(card), dialogue: box(dialogue), dialogueBody: box(dialogue.querySelector('.kqs-dlg-body') ?? dialogue), others };
    });
    const overlap = (a: { left: number; top: number; right: number; bottom: number }, b: typeof a) =>
      a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
    const detail = JSON.stringify(boxes);
    expect.soft(overlap(boxes.card, boxes.dialogueBody), `${state}: result card under the dialogue card ${detail}`).toBe(false);
    for (const other of boxes.others) {
      expect.soft(overlap(boxes.card, other), `${state}: result card under ${other.name} ${detail}`).toBe(false);
    }
    expect.soft(boxes.card.left, `${state}: card on screen`).toBeGreaterThanOrEqual(0);
    expect.soft(boxes.card.top, `${state}: card on screen`).toBeGreaterThanOrEqual(0);
    expect.soft(boxes.card.right, `${state}: card on screen`).toBeLessThanOrEqual(width);
    expect.soft(boxes.card.bottom, `${state}: card on screen`).toBeLessThanOrEqual(height);
    if (touch) {
      // the dialogue card stays in the top band, off the avatar in the middle of the screen
      expect.soft(boxes.dialogueBody.bottom, `${state}: touch dialogue card in the top band ${detail}`).toBeLessThanOrEqual(height * 0.45);
      for (const other of boxes.others) {
        expect.soft(overlap(boxes.dialogueBody, other), `${state}: dialogue card under ${other.name} ${detail}`).toBe(false);
      }
    }
    await page.evaluate(() => {
      const k = window.kq!;
      k.story!.finishTyping();
      document.querySelector<HTMLButtonElement>('.kqs-skip')?.click();
      document.querySelector('[data-testid="photo-card"]')!.classList.add('kq-hidden');
      k.step(0.1, { draw: false });
    });
  }
});
