// @vitest-environment jsdom

import { act, cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Entry } from "../src/server/session.js";
import { App } from "../src/web/App.js";
import { rpcFixture } from "./rpc-client-fixture.js";

const sockets: FakeWebSocket[] = [];
class FakeWebSocket extends EventTarget {
  constructor() {
    super();
    sockets.push(this);
  }
  close(): void {}
}

const entries: Entry[] = [
  { id: "a", title: "Alpha", absPath: "/work/a.md", addedAt: 1 },
  { id: "b", title: "Bravo", absPath: "/work/b.md", addedAt: 2 },
];

beforeEach(() => {
  sockets.length = 0;
  window.localStorage.clear();
  window.history.replaceState(null, "", "/");
  vi.stubGlobal("WebSocket", FakeWebSocket);
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(max-width: 720px)",
  }));
  vi.stubGlobal(
    "fetch",
    vi.fn(
      rpcFixture(async (method) =>
        method === "session.get"
          ? Response.json({ entries })
          : new Response(null, { status: 204 }),
      ),
    ),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const list = () => screen.queryByRole("complementary");

test("ファイルの指定がなければ一覧から始め、選ぶとプレビューへ移って Back で戻る", async () => {
  const user = userEvent.setup();
  render(<App />);
  await screen.findByRole("button", { name: "Open Bravo" });
  expect(list()).toBeTruthy();
  expect(window.location.search).toContain("panel=open");

  const before = window.history.length;
  const listUrl = window.location.href;
  await user.click(screen.getByRole("button", { name: "Open Bravo" }));
  expect(list()).toBeNull();
  expect(screen.getByTitle("Bravo preview")).toBeTruthy();
  expect(window.history.length).toBe(before + 1);

  act(() => {
    window.history.replaceState(null, "", listUrl);
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  expect(list()).toBeTruthy();
});

test("選択中のファイルを選び直してもプレビューへ移る", async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(await screen.findByRole("button", { name: "Open Alpha" }));
  expect(list()).toBeNull();
  await user.click(screen.getByRole("button", { name: "Show file panel" }));
  expect(list()).toBeTruthy();
});

test("ファイルの指定があればプレビューから始める", async () => {
  window.history.replaceState(null, "", "/?entry=b");
  render(<App />);
  await screen.findByTitle("Bravo preview");
  expect(list()).toBeNull();
});

test("表示を頼まれたファイルのプレビューへ移る", async () => {
  render(<App />);
  await screen.findByRole("button", { name: "Open Bravo" });
  act(() => {
    sockets[0]?.dispatchEvent(
      new MessageEvent("message", {
        data: JSON.stringify({
          type: "viewer:show",
          workspaceId: "default",
          entryId: "b",
        }),
      }),
    );
  });
  expect(await screen.findByTitle("Bravo preview")).toBeTruthy();
  expect(list()).toBeNull();
});

test("検索を閉じると、開く前の一覧に戻る", async () => {
  const user = userEvent.setup();
  const { container } = render(<App />);
  await user.click(await screen.findByRole("button", { name: "Search" }));
  const shell = container.querySelector(".app-shell");
  expect(shell?.classList.contains("app-shell--main-view")).toBe(true);
  await user.click(screen.getByRole("button", { name: "Close search" }));
  expect(shell?.classList.contains("app-shell--main-view")).toBe(false);
  expect(list()).toBeTruthy();
});
