/** Width up to which the file panel and the preview are shown one at a time; matches the media queries. */
const NARROW_SCREEN_QUERY = "(max-width: 720px)";

/** Whether the window shows the file panel and the preview one at a time. */
export function isNarrowScreen(): boolean {
  return window.matchMedia?.(NARROW_SCREEN_QUERY).matches ?? false;
}

/**
 * Calls back whenever the window crosses the narrow-screen width.
 * @param onChange - Called without the new state; read it with isNarrowScreen
 * @returns Function that stops the subscription
 */
export function subscribeNarrowScreen(onChange: () => void): () => void {
  const query = window.matchMedia?.(NARROW_SCREEN_QUERY);
  query?.addEventListener("change", onChange);
  return () => query?.removeEventListener("change", onChange);
}
