import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";
import type { MarkdownToc } from "./useMarkdownToc.js";
import "./table-of-contents.css";

/** Lists the headings of the previewed Markdown beside the text, or over it in a narrow preview. */
export function TableOfContents({
  toc,
  toggleRef,
}: {
  toc: MarkdownToc;
  /** Button that opens the list; receives the focus when a focused list closes. */
  toggleRef: RefObject<HTMLButtonElement | null>;
}) {
  const navRef = useRef<HTMLElement>(null);
  const currentRef = useRef<HTMLButtonElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: 本文に重ねて開いたときに 1 度だけフォーカスを移す
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (toc.isCompact)
      (
        currentRef.current ?? nav?.querySelector<HTMLElement>(".toc-item")
      )?.focus();
    return () => {
      if (nav?.contains(document.activeElement)) toggleRef.current?.focus();
    };
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: 読んでいる見出しが変わるたびに、一覧の見える位置へ出す
  useEffect(() => {
    currentRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [toc.currentIndex]);

  return (
    <nav
      ref={navRef}
      className={`toc${toc.isCompact ? " toc--compact" : ""}`}
      aria-label="Table of contents"
      onKeyDown={(event) => {
        if (!toc.isCompact || event.key !== "Escape") return;
        event.preventDefault();
        toc.close();
      }}
    >
      <header>
        <strong>Contents</strong>
        <button
          type="button"
          className="toc-close"
          aria-label="Close table of contents"
          title="Close table of contents"
          data-status-description="Hide the table of contents."
          onClick={toc.close}
        >
          ×
        </button>
      </header>
      <ol>
        {toc.headings.map((heading, index) => {
          const isCurrent = index === toc.currentIndex;
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: 同じ文の見出しがあり、一覧は読み込みごとに作り直す
            <li key={index}>
              <button
                ref={isCurrent ? currentRef : undefined}
                type="button"
                className="toc-item"
                style={{ paddingLeft: 12 + heading.depth * 12 }}
                aria-current={isCurrent ? "location" : undefined}
                title={heading.text}
                data-status-description="Scroll the preview to this heading."
                onClick={() => toc.select(index)}
              >
                {heading.text}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
