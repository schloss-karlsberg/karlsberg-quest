/**
 * Frames on request (TASK-094): an e2e case that asserts only game state or DOM can ask the game to
 * prepare every frame but paint only when the test asks (`kq.screenshotReady`, `kq.step(n, { draw:
 * true })`). Playwright sets the window flag in an init script before navigation
 * (`e2e/helpers/logic-page.ts`). It is honoured only under WebDriver, and only as the boolean
 * `true`: no URL parameter, storage entry or save can turn it on, so players always paint.
 */
export const TEST_PREPARE_ONLY_FLAG = '__kqTestPrepareOnly';

export function testPrepareOnly(nav: { webdriver?: boolean }, win: object): boolean {
  return nav.webdriver === true && (win as Record<string, unknown>)[TEST_PREPARE_ONLY_FLAG] === true;
}
