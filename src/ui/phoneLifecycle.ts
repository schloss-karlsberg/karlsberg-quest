/** Read the initial visibility and keep the game's hidden-tab pause in sync. */
export function bindPhoneVisibility(
  page: Pick<Document, 'hidden' | 'addEventListener'>,
  onVisibility: (hidden: boolean) => void,
): void {
  const visibility = () => onVisibility(page.hidden);
  page.addEventListener('visibilitychange', visibility);
  visibility();
}
