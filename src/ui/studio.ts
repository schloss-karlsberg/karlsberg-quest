import { t } from '../i18n';
import { h, svg } from './dom';

// Original cut-paper rooster in the colours of the Henhouse Games avatar.
const rooster = `<svg viewBox="0 0 200 200" aria-hidden="true">
  <g fill="none" stroke="#efbc72">
    <circle cx="100" cy="104" r="82" opacity=".5"/>
    <circle cx="100" cy="104" r="76" stroke-dasharray="1 5.63" stroke-width="4"/>
    <path d="M2 104h28m140 0h28M100 178v19"/>
  </g>
  <g stroke="#111817" stroke-width="4" stroke-linejoin="round">
    <path fill="#d94a39" d="M68 69Q46 48 59 34l15 12Q65 18 79 11l15 27Q94 11 109 4l5 31Q127 11 138 19l-8 26q14-12 21-7-2 23-26 33Z"/>
    <path fill="#fff1d2" d="M35 145C62 121 44 58 92 50q29-5 41 29l-14 17q-9 22 8 55l-16-9 2 24-19-14-6 21-15-23-18 10 5-23Z"/>
    <path fill="#d94a39" d="M114 87q36 39 12 48-15 5-16-16-16 13-21-5-3-14 25-27Z"/>
    <path fill="#ffb75b" d="M124 74q26 3 35 25-17-8-32 3l-17-9Z"/>
    <path fill="#111817" d="M78 93q9-36 48-22l-16 24q-26-8-32 15Z"/>
    <circle cx="101" cy="80" r="12" fill="#ffbd6d"/>
    <circle cx="102" cy="79" r="4"/>
  </g>
  <circle cx="105" cy="76" r="2" fill="white"/>
  <path fill="#111817" d="M65 131l9-21 1 32-6-14zm15-7 11 28-10-10zm19 4 9 18-10-7zm24-39 24 2-17 3Z"/>
</svg>`;

/** The loader stays live above the credit. Only the menu behind it is inert. */
export function showStudio(host: HTMLElement, menu: HTMLElement, onFinish: () => void): void {
  const credit = h('button.kq-studio', { 'data-testid': 'studio-intro' }, [
    h('span.kq-studio-mark', [svg(rooster), h('strong', 'Henhouse Games'), h('span', t('title.presents'))]),
    h('span.kq-studio-skip', t('title.skip')),
  ]);
  menu.inert = true;
  host.append(credit);
  credit.focus({ preventScroll: true });

  function finish() {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    credit.remove();
    menu.inert = false;
    onFinish();
  }
  // Loading can block the main thread right after this: count from the first painted frame.
  // The first timer ends the intro anyway if no frame arrives (hidden tab).
  let timer = setTimeout(finish, 3000);
  let frame = requestAnimationFrame(() => {
    // keep the inner id: a skip between the two frames has to cancel it
    frame = requestAnimationFrame(() => {
      clearTimeout(timer);
      credit.classList.add('painted');
      timer = setTimeout(finish, 1250);
    });
  });
  credit.onclick = finish;
  credit.onkeydown = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      finish();
    }
  };
}
