import { t } from './i18n';
import { BootLoader } from './ui/loader';

const loader = new BootLoader(document.getElementById('boot-loader')!);
// Leave the first-paint loader independent of the game bundle and its style sheet.
import('./boot').then(({ boot }) => boot(document.getElementById('app')!, loader)).catch((err) => {
  loader.fail(t('loader.bootFailed'));
  console.error('[boot] failed', err);
});
