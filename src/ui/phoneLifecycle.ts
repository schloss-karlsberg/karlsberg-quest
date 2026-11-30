export interface PhoneLifecycle {
  visibility(hidden: boolean): void;
  contextLost(lost: boolean): void;
}

/** The visibility and graphics events are independent. Restoring one leaves the other in force. */
export function bindPhoneLifecycle(
  page: Pick<Document, 'hidden' | 'addEventListener'>,
  canvas: EventTarget,
  lifecycle: PhoneLifecycle,
): void {
  const visibility = () => lifecycle.visibility(page.hidden);
  page.addEventListener('visibilitychange', visibility);
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault(); // Request automatic restoration.
    lifecycle.contextLost(true);
  });
  canvas.addEventListener('webglcontextrestored', () => lifecycle.contextLost(false));
  visibility();
}
