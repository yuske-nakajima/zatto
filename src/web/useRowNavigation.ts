import {
  type FocusEvent,
  type KeyboardEvent,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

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

function rowButtons(list: HTMLElement | null): HTMLElement[] {
  return [
    ...(list?.querySelectorAll<HTMLElement>(`[${ROW_KEY_ATTRIBUTE}]`) ?? []),
  ];
}

interface FocusedRow {
  key: string;
  isInside: boolean;
  /** Entry shown when focus left the list. */
  selectedId: string | null;
}

/**
 * Makes a list a single Tab stop whose rows are reached with the arrow keys.
 * Moving focus does not open a file. The Tab stop is the row focused last, then the selected one, then the first.
 * When the focused row is removed, focus moves to the row that takes its place; when it is rebuilt, focus returns to it.
 * @param rowKeys - Keys of the rendered rows in display order
 * @param selectedId - Entry shown in the preview
 * @returns Key of the row that Tab reaches, and props for the list element
 */
export function useRowNavigation(
  rowKeys: readonly string[],
  selectedId: string | null,
) {
  const listRef = useRef<HTMLElement | null>(null);
  const attachList = useCallback((element: HTMLElement | null) => {
    listRef.current = element;
  }, []);
  const [focused, setFocused] = useState<FocusedRow | null>(null);
  // 一覧から離れている間に別のファイルが開かれたら、フォーカスの跡より選択を優先する
  if (focused && !focused.isInside && focused.selectedId !== selectedId)
    setFocused(null);

  const previousKeysRef = useRef(rowKeys);
  useLayoutEffect(() => {
    const previousKeys = previousKeysRef.current;
    previousKeysRef.current = rowKeys;
    // 行が DOM から消えるときは blur が届かないため、isInside のまま残る
    if (!focused?.isInside) return;
    if (document.activeElement && document.activeElement !== document.body)
      return;
    // Folders では共通の親フォルダーが変わると、残っている行の要素も作り直される
    const index = Math.max(0, previousKeys.indexOf(focused.key));
    const nextKey = rowKeys.includes(focused.key)
      ? focused.key
      : rowKeys[Math.min(index, rowKeys.length - 1)];
    rowButtons(listRef.current)
      .find((button) => button.getAttribute(ROW_KEY_ATTRIBUTE) === nextKey)
      ?.focus();
  });

  const selectedKey = selectedId === null ? null : entryRowKey(selectedId);
  const tabStopKey =
    [focused?.key, selectedKey].find((key) => key && rowKeys.includes(key)) ??
    rowKeys[0] ??
    null;

  function handleFocus(event: FocusEvent<HTMLElement>): void {
    const key = event.target
      .closest("[data-row]")
      ?.querySelector(`[${ROW_KEY_ATTRIBUTE}]`)
      ?.getAttribute(ROW_KEY_ATTRIBUTE);
    if (key) setFocused({ key, isInside: true, selectedId });
  }

  function handleBlur(event: FocusEvent<HTMLElement>): void {
    if (event.currentTarget.contains(event.relatedTarget)) return;
    setFocused((current) =>
      current ? { ...current, isInside: false, selectedId } : null,
    );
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
      const rows = rowButtons(event.currentTarget);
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
    listProps: {
      ref: attachList,
      onFocus: handleFocus,
      onBlur: handleBlur,
      onKeyDown: handleKeyDown,
    },
  };
}
