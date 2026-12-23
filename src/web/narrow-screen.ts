/** Width up to which the file panel and the preview are shown one at a time; matches the media queries. */
const NARROW_SCREEN_QUERY = "(max-width: 720px)";

/** Whether the window shows the file panel and the preview one at a time. */
export function isNarrowScreen(): boolean {
  return window.matchMedia?.(NARROW_SCREEN_QUERY).matches ?? false;
}
