import {
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { closePageOverlay } from "./page-overlay.js";

const STORAGE_KEY = "zatto.markdownToc";
/** サーバーが変換した Markdown のページにだけある要素。登録した HTML のページは対象にしない */
const HEADINGS =
  "article.markdown-body[data-revision] :is(h1, h2, h3, h4, h5, h6)";
/** 本文の右に並べると本文が読めない細さになるプレビューの幅（px） */
const COMPACT_WIDTH = 720;
/** 見出しがこの高さ（px）まで上がったら、その節を読んでいるとみなす */
const READING_LINE = 80;

/** A heading of the previewed Markdown; depth starts at 0 for the document's highest level. */
export interface TocHeading {
  element: HTMLElement;
  text: string;
  depth: number;
}

export interface MarkdownToc {
  headings: TocHeading[];
  /** Whether the document has enough headings to offer a table of contents. */
  isAvailable: boolean;
  isOpen: boolean;
  /** Whether the list covers the text because the preview is too narrow to place it beside. */
  isCompact: boolean;
  /** Index of the heading being read, or -1 above the first heading. */
  currentIndex: number;
  toggle: () => void;
  close: () => void;
  /** Closes the list only while it covers the text. */
  closeCompact: () => void;
  select: (index: number) => void;
  /** Reads the headings of the page the preview has loaded. */
  handleFrameLoad: () => void;
}

/**
 * Keeps the table of contents of the previewed Markdown.
 * The open state is shared by all files and saved in the browser, except while the list covers the text.
 * @param iframeRef - Preview frame
 * @param bodyRef - Element whose width decides whether the list fits beside the text
 * @param selectedEntryId - Selected file; a change to no file clears the headings
 * @returns Headings, open state, and actions
 */
export function useMarkdownToc(
  iframeRef: RefObject<HTMLIFrameElement | null>,
  bodyRef: RefObject<HTMLElement | null>,
  selectedEntryId: string | undefined,
): MarkdownToc {
  const [headings, setHeadings] = useState<TocHeading[]>([]);
  const [currentIndex, setCurrentIndex] = useState(-1);
  const [isPinned, setIsPinned] = useState(readIsOpen);
  const [isCompact, setIsCompact] = useState(false);
  const [isCompactOpen, setIsCompactOpen] = useState(false);
  const pickedRef = useRef<{ index: number; scrollY: number } | null>(null);

  useEffect(() => {
    if (!selectedEntryId) setHeadings([]);
    setIsCompactOpen(false);
  }, [selectedEntryId]);

  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (!body || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const next = body.clientWidth < COMPACT_WIDTH;
      setIsCompact(next);
      if (!next) setIsCompactOpen(false);
    };
    // ResizeObserver の最初の通知は描画のあとに届き、それまでの操作が広い画面の設定を変えてしまう
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(body);
    return () => observer.disconnect();
  }, [bodyRef]);

  useEffect(() => {
    const view = headings[0]?.element.ownerDocument.defaultView;
    pickedRef.current = null;
    if (!view) {
      setCurrentIndex(-1);
      return;
    }
    const update = () => {
      // 末尾に近い見出しは上まで動かせないため、選んだ位置にいるあいだは選んだ見出しを指す
      const picked = pickedRef.current;
      if (picked && Math.abs(picked.scrollY - view.scrollY) < 1) {
        setCurrentIndex(picked.index);
        return;
      }
      pickedRef.current = null;
      const root = view.document.documentElement;
      const end = root.scrollHeight - view.innerHeight;
      // 末尾まで来ると、残りの見出しは上まで上がらない
      const line =
        end > 0 && view.scrollY >= end - 1 ? view.innerHeight : READING_LINE;
      let reading = -1;
      for (const [index, { element }] of headings.entries()) {
        // 閉じた details の中の見出しは、位置を持たない
        if (element.getClientRects().length === 0) continue;
        if (element.getBoundingClientRect().top > line) break;
        reading = index;
      }
      setCurrentIndex(reading);
    };
    update();
    view.addEventListener("scroll", update, { passive: true });
    view.addEventListener("resize", update);
    return () => {
      view.removeEventListener("scroll", update);
      view.removeEventListener("resize", update);
    };
  }, [headings]);

  const isAvailable = headings.length > 1;
  const isOpen = isAvailable && (isCompact ? isCompactOpen : isPinned);

  function setIsOpen(next: boolean): void {
    if (isCompact) {
      setIsCompactOpen(next);
      return;
    }
    setIsPinned(next);
    writeIsOpen(next);
  }

  function select(index: number): void {
    const element = headings[index]?.element;
    const view = element?.ownerDocument.defaultView;
    if (!element || !view) return;
    closePageOverlay(iframeRef.current);
    // 閉じた details の中の見出しは、開かないと移れない
    for (
      let details = element.closest("details");
      details;
      details = details.parentElement?.closest("details") ?? null
    )
      details.open = true;
    element.scrollIntoView({ block: "start" });
    pickedRef.current = { index, scrollY: view.scrollY };
    setCurrentIndex(index);
    if (isCompact) setIsCompactOpen(false);
  }

  return {
    headings,
    isAvailable,
    isOpen,
    isCompact,
    currentIndex,
    toggle: () => setIsOpen(!isOpen),
    close: () => setIsOpen(false),
    closeCompact: () => setIsCompactOpen(false),
    select,
    handleFrameLoad: () => setHeadings(readHeadings(iframeRef.current)),
  };
}

function readHeadings(frame: HTMLIFrameElement | null): TocHeading[] {
  try {
    const elements = [
      ...(frame?.contentDocument?.querySelectorAll<HTMLElement>(HEADINGS) ??
        []),
    ].filter((element) => element.textContent?.trim());
    const levels = elements.map((element) => Number(element.tagName.slice(1)));
    const top = Math.min(...levels);
    return elements.map((element, index) => ({
      element,
      text: element.textContent?.trim() ?? "",
      depth: (levels[index] ?? top) - top,
    }));
  } catch {
    // 別のオリジンのページは読めない
    return [];
  }
}

function readIsOpen(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "open";
  } catch {
    return false;
  }
}

function writeIsOpen(isOpen: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, isOpen ? "open" : "closed");
  } catch {
    // 保存できない環境では、このページを開いている間だけ保つ
  }
}
