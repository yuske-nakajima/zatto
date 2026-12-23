import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import "./menu.css";

/** Distance kept between the menu and the window edges. */
const WINDOW_MARGIN = 8;

export interface MenuItem {
  label: string;
  description: string;
  disabled?: boolean;
  onSelect: () => void;
}

interface MenuProps {
  /** False inside a list whose rows are reached with the arrow keys, except for the current row. */
  isTabStop?: boolean;
  /** Accessible name of the button, also shown on hover. */
  label: string;
  description: string;
  glyph: ReactNode;
  items: readonly MenuItem[];
  className?: string;
  /** Announces work started from this menu while it runs. */
  busyLabel?: string | null;
}

/**
 * Renders a button that opens a list of actions, operable with the arrow keys, Enter, and Escape.
 * @param props - Button text and the actions in display order
 * @returns The button and, while open, its menu
 */
export function Menu({
  isTabStop = true,
  label,
  description,
  glyph,
  items,
  className = "",
  busyLabel = null,
}: MenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const menuId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const menu = menuRef.current;
    const trigger = triggerRef.current;
    if (!isOpen || !menu || !trigger) return;
    // 一覧のスクロール領域で切れないよう、画面を基準に置く
    const anchor = trigger.getBoundingClientRect();
    const { width, height } = menu.getBoundingClientRect();
    const below = anchor.bottom + 4;
    const lowest = window.innerHeight - height - WINDOW_MARGIN;
    const top = below <= lowest ? below : anchor.top - height - 4;
    menu.style.left = `${Math.max(WINDOW_MARGIN, Math.min(anchor.left, window.innerWidth - width - WINDOW_MARGIN))}px`;
    // ボタンが一覧のスクロールで画面の外にあっても、メニューは画面の中に出す
    menu.style.top = `${Math.max(WINDOW_MARGIN, Math.min(top, lowest))}px`;
    (enabledItems(menu)[0] ?? menu).focus({ preventScroll: true });
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const close = () => setIsOpen(false);
    const closeOutside = (event: Event) => {
      const target = event.target;
      if (
        target instanceof Node &&
        (menuRef.current?.contains(target) ||
          triggerRef.current?.contains(target))
      )
        return;
      close();
    };
    document.addEventListener("pointerdown", closeOutside);
    window.addEventListener("scroll", closeOutside, true);
    window.addEventListener("resize", close);
    // プレビューの iframe を押したときは pointerdown が届かず、blur だけが起きる
    window.addEventListener("blur", close);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      window.removeEventListener("scroll", closeOutside, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("blur", close);
    };
  }, [isOpen]);

  function closeToTrigger(): void {
    setIsOpen(false);
    triggerRef.current?.focus({ preventScroll: true });
  }

  function select(item: MenuItem): void {
    closeToTrigger();
    item.onSelect();
    // 行を並べ替えると、DOM の移動でボタンのフォーカスが外れる
    setTimeout(() => {
      if (document.activeElement === document.body)
        triggerRef.current?.focus({ preventScroll: true });
      if (document.activeElement === triggerRef.current)
        triggerRef.current?.scrollIntoView?.({ block: "nearest" });
    });
  }

  function handleMenuKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.key === "Tab") {
      closeToTrigger();
      return;
    }
    // ボタンを開いた Enter を押し続けても、先頭の項目を実行しない
    if (event.key === "Enter" && event.repeat) {
      event.preventDefault();
      return;
    }
    // Command+O など、画面全体のキー操作はそのまま通す
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    // 検索などの Escape や、一覧の矢印キーには渡さない
    event.stopPropagation();
    if (event.key === "Escape") {
      event.preventDefault();
      closeToTrigger();
      return;
    }
    const targets = enabledItems(event.currentTarget);
    const last = targets.length - 1;
    const current = targets.indexOf(document.activeElement as HTMLElement);
    const next = {
      ArrowDown: current >= last ? 0 : current + 1,
      ArrowUp: current <= 0 ? last : current - 1,
      Home: 0,
      End: last,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    targets[next]?.focus();
  }

  return (
    <span className={`menu ${className}`.trim()}>
      <button
        ref={triggerRef}
        type="button"
        className="icon-button menu-trigger"
        tabIndex={isTabStop ? 0 : -1}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={isOpen ? menuId : undefined}
        data-status-description={description}
        onClick={() => setIsOpen((open) => !open)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && event.repeat) event.preventDefault();
          if (event.key !== "ArrowDown" || isOpen) return;
          event.preventDefault();
          event.stopPropagation();
          setIsOpen(true);
        }}
      >
        {busyLabel ? (
          <span className="session-action-spinner" aria-hidden="true" />
        ) : (
          glyph
        )}
      </button>
      {busyLabel && (
        <span className="visually-hidden" role="status">
          {busyLabel}
        </span>
      )}
      {isOpen && (
        <div
          ref={menuRef}
          id={menuId}
          className="menu-list"
          role="menu"
          aria-label={label}
          tabIndex={-1}
          onKeyDown={handleMenuKeyDown}
        >
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              tabIndex={-1}
              disabled={item.disabled}
              data-status-description={item.description}
              onClick={() => select(item)}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </span>
  );
}

function enabledItems(menu: HTMLElement): HTMLElement[] {
  return [
    ...menu.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)'),
  ];
}
