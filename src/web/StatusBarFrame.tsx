import {
  type FocusEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
  useState,
} from "react";
import type { ConnectionState } from "./useViewerSocket.js";

interface StatusBarFrameProps {
  children: ReactNode;
  isDocsVisible: boolean;
  docsButtonRef: RefObject<HTMLButtonElement | null>;
  onToggleDocs: () => void;
  /** Shown next to the Docs button, such as what reviewing LLMs are doing. */
  activity?: ReactNode;
  /** State of the server connection; anything but "connected" replaces the activity. */
  connection?: ConnectionState;
}

const DEFAULT_DESCRIPTION = "";

/**
 * 操作要素の文脈説明とアプリケーション本体を上下に配置する。
 *
 * @param props - ステータスバーの対象にするアプリケーション本体
 * @returns 文脈説明を追跡するアプリケーションフレーム
 */
export function StatusBarFrame({
  children,
  isDocsVisible,
  docsButtonRef,
  onToggleDocs,
  activity,
  connection = "connected",
}: StatusBarFrameProps) {
  const [description, setDescription] = useState(DEFAULT_DESCRIPTION);
  const docsDescription = isDocsVisible
    ? "Close the built-in documentation."
    : "Open the built-in documentation.";

  function handlePointerOver(event: PointerEvent<HTMLElement>): void {
    setDescription(readDescription(event.target));
  }

  function handlePointerOut(event: PointerEvent<HTMLElement>): void {
    setDescription(readDescription(event.relatedTarget));
  }

  function handleFocus(event: FocusEvent<HTMLElement>): void {
    setDescription(readDescription(event.target));
  }

  function handleBlur(event: FocusEvent<HTMLElement>): void {
    setDescription(readDescription(event.relatedTarget));
  }

  return (
    <main
      className="app-frame"
      onBlur={handleBlur}
      onFocus={handleFocus}
      onPointerOut={handlePointerOut}
      onPointerOver={handlePointerOver}
    >
      {children}
      <section className="status-bar" aria-label="Status bar">
        <div className="status-bar-left">
          <button
            ref={docsButtonRef}
            type="button"
            className="status-docs-button"
            aria-pressed={isDocsVisible}
            data-status-description={docsDescription}
            onClick={onToggleDocs}
          >
            <span className="status-docs-glyph" aria-hidden="true">
              ?
            </span>
            <span className="status-docs-label">Docs</span>
          </button>
          {connection !== "connected" ? (
            <span className="status-connection" role="status">
              {connection === "expired"
                ? "Link expired. Open the new link shown by zatto."
                : "Disconnected. Reconnecting…"}
            </span>
          ) : (
            activity
          )}
        </div>
        <span className="status-bar-description">
          <span key={description}>{description}</span>
        </span>
      </section>
    </main>
  );
}

function readDescription(target: EventTarget | null): string {
  if (!(target instanceof Element)) return DEFAULT_DESCRIPTION;
  return (
    target.closest<HTMLElement>("[data-status-description]")?.dataset
      .statusDescription ?? DEFAULT_DESCRIPTION
  );
}
