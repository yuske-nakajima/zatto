const OVERLAY = ":scope > [data-zatto-overlay]";

/** Whether an image or diagram of the previewed Markdown is opened over its text. */
export function hasPageOverlay(document: Document | null | undefined): boolean {
  return !!document?.body?.querySelector(OVERLAY);
}

/**
 * Closes the image or diagram opened over the text of the previewed Markdown.
 * @returns Whether one was open
 */
export function closePageOverlay(frame: HTMLIFrameElement | null): boolean {
  try {
    const overlay = frame?.contentDocument?.body?.querySelector(OVERLAY);
    if (!overlay) return false;
    // 開いた側の状態も戻すため、要素を消さずにページの閉じるボタンを押す
    overlay.querySelector("button")?.click();
    return true;
  } catch {
    // 別のオリジンのページは読めない
    return false;
  }
}
