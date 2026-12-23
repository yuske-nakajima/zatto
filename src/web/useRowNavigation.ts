import { type FocusEvent, type KeyboardEvent, useState } from "react";

/** Marks the button that opens a file or a folder, holding the key of its row. */
const ROW_KEY_ATTRIBUTE = "data-row-key";

/** Props for a button that arrow keys move between. */
export function rowButtonProps(rowKey: string, isTabStop: boolean) {
  return { [ROW_KEY_ATTRIBUTE]: rowKey, tabIndex: isTabStop ? 0 : -1 };
}

export function entryRowKey(id: string): string {
  return `entry:${id}`;
}

export function directoryRowKey(directory: string): string {
  return `directory:${directory}`;
}

/**
 * Makes a list a single Tab stop whose rows are reached with the arrow keys.
 * Moving focus does not open a file. The Tab stop is the row focused last, then the selected one, then the first.
 * @param rowKeys - Keys of the rendered rows in display order
 * @param selectedId - Entry shown in the preview
 * @returns Key of the row that Tab reaches, and handlers for the list element
 */
export function useRowNavigation(
  rowKeys: readonly string[],
  selectedId: string | null,
) {
  const [focused, setFocused] = useState<{
    key: string;
    selectedId: string | null;
  } | null>(null);
  const selectedKey = selectedId === null ? null : entryRowKey(selectedId);
  const tabStopKey =
    [
      // 別のファイルが開かれたら、フォーカスの跡より選択を優先する
      focused?.selectedId === selectedId ? focused.key : null,
      selectedKey,
    ].find((key) => key !== null && rowKeys.includes(key)) ??
    rowKeys[0] ??
    null;

  function handleFocus(event: FocusEvent<HTMLElement>): void {
    const key = event.target
      .closest("[data-row]")
      ?.querySelector(`[${ROW_KEY_ATTRIBUTE}]`)
      ?.getAttribute(ROW_KEY_ATTRIBUTE);
    if (key) setFocused({ key, selectedId });
  }

  function handleKeyDown(event: KeyboardEvent<HTMLElement>): void {
    const target = event.target;
    if (
      !(target instanceof HTMLElement) ||
      !target.hasAttribute(ROW_KEY_ATTRIBUTE) ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.shiftKey
    )
      return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const rows = [
        ...event.currentTarget.querySelectorAll<HTMLElement>(
          `[${ROW_KEY_ATTRIBUTE}]`,
        ),
      ];
      rows[
        rows.indexOf(target) + (event.key === "ArrowDown" ? 1 : -1)
      ]?.focus();
      return;
    }
    const isExpanded = target.getAttribute("aria-expanded");
    if (
      (event.key === "ArrowRight" && isExpanded === "false") ||
      (event.key === "ArrowLeft" && isExpanded === "true")
    ) {
      event.preventDefault();
      target.click();
    }
  }

  return {
    tabStopKey,
    listProps: { onFocus: handleFocus, onKeyDown: handleKeyDown },
  };
}
