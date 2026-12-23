const LAST_FOCUSED_TAB_KEY = "zatto:last-focused-tab";
const tabId = Math.random().toString(36).slice(2);

/** Records this tab as the one the user looked at last. */
export function claimLastFocusedTab(): void {
  try {
    window.localStorage.setItem(LAST_FOCUSED_TAB_KEY, tabId);
  } catch {
    // 保存できない環境では、どのタブも最後に見たタブとして扱う
  }
}

/** Forgets this tab when it closes, so that the remaining tabs are not kept waiting for it. */
export function releaseLastFocusedTab(): void {
  try {
    if (window.localStorage.getItem(LAST_FOCUSED_TAB_KEY) === tabId)
      window.localStorage.removeItem(LAST_FOCUSED_TAB_KEY);
  } catch {
    // 保存できない環境では記録がない
  }
}

/** Whether no other open tab was focused after this one. */
export function isLastFocusedTab(): boolean {
  try {
    const last = window.localStorage.getItem(LAST_FOCUSED_TAB_KEY);
    return last === null || last === tabId;
  } catch {
    return true;
  }
}
