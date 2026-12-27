// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Entry } from "../src/server/session.js";
import { App } from "../src/web/App.js";
import { rpcFixture } from "./rpc-client-fixture.js";

const entries: Entry[] = [
  { id: "note", title: "Note", absPath: "/work/note.md", addedAt: 1 },
  { id: "other", title: "Other", absPath: "/work/other.md", addedAt: 2 },
];
const LONG = "<h2>概要</h2><h3>目的</h3><h2>設定</h2>";

class FakeWebSocket extends EventTarget {
  close(): void {}
}

let initialWidth = 1000;
let resize: (width: number) => void;

beforeEach(() => {
  initialWidth = 1000;
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(
    () => initialWidth,
  );
  window.localStorage.clear();
  window.history.replaceState(null, "", "/?entry=note");
  vi.stubGlobal("WebSocket", FakeWebSocket);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        this.callback = callback;
      }
      callback: () => void;
      observe(element: Element): void {
        if (!element.classList.contains("viewer-body")) return;
        resize = (width) => {
          Object.defineProperty(element, "clientWidth", {
            configurable: true,
            value: width,
          });
          act(() => this.callback());
        };
      }
      unobserve(): void {}
      disconnect(): void {}
    },
  );
  vi.stubGlobal(
    "fetch",
    vi.fn(
      rpcFixture(async (method) => {
        if (method === "session.get") return Response.json({ entries });
        return new Response(null, { status: 204 });
      }),
    ),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function load(title: string, body: string): Promise<Document> {
  const frame = await screen.findByTitle<HTMLIFrameElement>(title);
  const document = frame.contentDocument as Document;
  document.write(
    `<article class="markdown-body" data-revision="1">${body}</article>`,
  );
  document.close();
  for (const heading of document.querySelectorAll<HTMLElement>("h1, h2, h3"))
    heading.scrollIntoView = vi.fn();
  fireEvent.load(frame);
  return document;
}

const tocButton = () =>
  screen.queryByRole("button", { name: "Table of contents" });
const toc = () =>
  screen.queryByRole("navigation", { name: "Table of contents" });

test("見出しの一覧を開き、選んだ見出しへ移る。開いた状態は資料をまたいで保つ", async () => {
  render(<App />);
  const document = await load("Note preview", LONG);
  expect(toc()).toBeNull();
  fireEvent.click(tocButton() as HTMLElement);
  const list = toc() as HTMLElement;
  const items = within(list)
    .getAllByRole("listitem")
    .map((item) => within(item).getByRole("button"));
  expect(items.map((item) => item.textContent)).toEqual([
    "概要",
    "目的",
    "設定",
  ]);
  expect(items.map((item) => item.style.paddingLeft)).toEqual([
    "12px",
    "24px",
    "12px",
  ]);

  fireEvent.click(items[2] as HTMLElement);
  expect(
    document.querySelectorAll<HTMLElement>("h2")[1]?.scrollIntoView,
  ).toHaveBeenCalled();
  expect(items[2]?.getAttribute("aria-current")).toBe("location");
  expect(window.localStorage.getItem("zatto.markdownToc")).toBe("open");

  fireEvent.click(screen.getByRole("button", { name: "Open Other" }));
  await load("Other preview", "<h1>一つだけ</h1>");
  expect(tocButton()).toBeNull();
  expect(toc()).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Open Note" }));
  await load("Note preview", LONG);
  expect(toc()).not.toBeNull();
  fireEvent.click(
    screen.getByRole("button", { name: "Close table of contents" }),
  );
  expect(toc()).toBeNull();
  expect(window.localStorage.getItem("zatto.markdownToc")).toBe("closed");
});

test("狭いプレビューでは閉じた状態から始め、見出しを選ぶと閉じる", async () => {
  window.localStorage.setItem("zatto.markdownToc", "open");
  render(<App />);
  await load("Note preview", LONG);
  expect(toc()).not.toBeNull();
  resize(600);
  expect(toc()).toBeNull();
  fireEvent.click(tocButton() as HTMLElement);
  expect(toc()?.contains(document.activeElement)).toBe(true);
  fireEvent.keyDown(document.activeElement as Element, { key: "Escape" });
  expect(toc()).toBeNull();
  expect(document.activeElement).toBe(tocButton());

  fireEvent.click(tocButton() as HTMLElement);
  fireEvent.click(screen.getByRole("button", { name: "目的" }));
  expect(toc()).toBeNull();
  expect(window.localStorage.getItem("zatto.markdownToc")).toBe("open");
});

test("見出しを選ぶと、本文を覆う画像を閉じる", async () => {
  window.localStorage.setItem("zatto.markdownToc", "open");
  render(<App />);
  const document = await load("Note preview", LONG);
  const overlay = document.createElement("div");
  overlay.dataset.zattoOverlay = "";
  const close = document.createElement("button");
  close.addEventListener("click", () => overlay.remove());
  overlay.append(close);
  document.body.append(overlay);
  fireEvent.click(screen.getByRole("button", { name: "設定" }));
  expect(overlay.isConnected).toBe(false);
});

test("狭い画面で読み込んだ直後の操作は、広い画面で開いた状態を変えない", async () => {
  initialWidth = 600;
  window.localStorage.setItem("zatto.markdownToc", "open");
  render(<App />);
  await load("Note preview", LONG);
  expect(toc()).toBeNull();
  fireEvent.click(tocButton() as HTMLElement);
  expect(toc()).not.toBeNull();
  expect(window.localStorage.getItem("zatto.markdownToc")).toBe("open");
});

test("閉じた details の中の見出しは、開いてから移る", async () => {
  window.localStorage.setItem("zatto.markdownToc", "open");
  render(<App />);
  const document = await load(
    "Note preview",
    "<h2>概要</h2><details><summary>詳細</summary><h2>中身</h2></details>",
  );
  fireEvent.click(screen.getByRole("button", { name: "中身" }));
  expect(document.querySelector("details")?.open).toBe(true);
});
