// @vitest-environment jsdom

import { act, cleanup, render, screen } from "@testing-library/react";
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
  close(): void {
    this.dispatchEvent(new Event("close"));
  }
}

const alpha: Entry = {
  id: "a",
  title: "Alpha",
  absPath: "/work/a.md",
  addedAt: 1,
};
const bravo: Entry = { ...alpha, id: "b", title: "Bravo" };
const charlie: Entry = { ...alpha, id: "c", title: "Charlie" };

let entries: Entry[];
let methods: string[];
/** "ok" 以外では、session.get が失敗する。 */
let sessionStatus: "ok" | 500 | 401;
let isRemote: boolean;

beforeEach(() => {
  vi.useFakeTimers();
  sockets.length = 0;
  methods = [];
  entries = [alpha, bravo];
  sessionStatus = "ok";
  isRemote = false;
  window.history.replaceState(null, "", "/?entry=b");
  window.localStorage.clear();
  vi.stubGlobal("WebSocket", FakeWebSocket);
  vi.stubGlobal(
    "fetch",
    vi.fn(
      rpcFixture(async (method) => {
        methods.push(String(method));
        if (method !== "session.get")
          return new Response(null, { status: 204 });
        return sessionStatus === "ok"
          ? Response.json({ entries, ...(isRemote && { access: "remote" }) })
          : new Response(null, { status: sessionStatus });
      }),
    ),
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const advance = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
const emit = (type: "open" | "close") =>
  act(async () => {
    sockets.at(-1)?.dispatchEvent(new Event(type));
    await vi.advanceTimersByTimeAsync(0);
  });

test("切断を表示し、つながったら一覧を取り直して開いているプレビューを保つ", async () => {
  render(<App />);
  await advance(0);
  await emit("open");
  const frame = screen.getByTitle("Bravo preview");
  expect(methods.filter((method) => method === "session.get")).toHaveLength(1);

  await emit("close");
  expect(screen.getByText("Disconnected. Reconnecting…")).toBeTruthy();
  entries = [alpha, bravo, charlie];
  methods.length = 0;
  await advance(1000);
  expect(sockets).toHaveLength(2);
  await emit("open");

  expect(screen.queryByText("Disconnected. Reconnecting…")).toBeNull();
  expect(screen.getByRole("button", { name: "Open Charlie" })).toBeTruthy();
  expect(screen.getByTitle("Bravo preview")).toBe(frame);
  // 再起動したサーバーは、開いているファイルを覚えていない
  expect(methods).toContain("agentContext.set");
});

test("つながらない間は間隔を倍に延ばし、30 秒で頭打ちにする", async () => {
  render(<App />);
  await advance(0);
  for (const delay of [1000, 2000, 4000, 8000, 16_000, 30_000, 30_000]) {
    const count = sockets.length;
    await emit("close");
    await advance(delay - 1);
    expect(sockets).toHaveLength(count);
    await advance(1);
    expect(sockets).toHaveLength(count + 1);
  }
});

test("タブが前面に戻ったら待たずにつなぎ直す", async () => {
  render(<App />);
  await advance(0);
  await emit("close");
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
  expect(sockets).toHaveLength(2);
  await advance(60_000);
  expect(sockets).toHaveLength(2);
});

test("開いていたファイルがなくなっていたら先頭を開く", async () => {
  render(<App />);
  await advance(0);
  await emit("close");
  entries = [alpha];
  await advance(1000);
  await emit("open");
  expect(screen.getByTitle("Alpha preview")).toBeTruthy();
});

test("画面を閉じたあとはつなぎ直さない", async () => {
  const { unmount } = render(<App />);
  await advance(0);
  unmount();
  await advance(60_000);
  expect(sockets).toHaveLength(1);
});

test("最初の読み込みに失敗しても、つながったら URL で指定したファイルを開く", async () => {
  sessionStatus = 500;
  render(<App />);
  await advance(0);
  await emit("close");
  sessionStatus = "ok";
  await advance(1000);
  await emit("open");
  expect(screen.getByTitle("Bravo preview")).toBeTruthy();
  expect(window.location.search).toBe("?entry=b");
});

test("つながっても取り直しに失敗したら、成功するまで切断として扱う", async () => {
  render(<App />);
  await advance(0);
  await emit("close");
  entries = [alpha, bravo, charlie];
  sessionStatus = 500;
  await advance(1000);
  await emit("open");
  expect(screen.getByText("Disconnected. Reconnecting…")).toBeTruthy();

  sessionStatus = "ok";
  await advance(2000);
  expect(sockets).toHaveLength(3);
  await emit("open");
  expect(screen.queryByText("Disconnected. Reconnecting…")).toBeNull();
  expect(screen.getByRole("button", { name: "Open Charlie" })).toBeTruthy();
});

test("別のタブを最後に見ていたら、つなぎ直しても開いているファイルを送らない", async () => {
  render(<App />);
  await advance(0);
  await emit("open");
  window.localStorage.setItem("zatto:last-focused-tab", "another-tab");
  await emit("close");
  methods.length = 0;
  await advance(1000);
  await emit("open");
  expect(methods).toContain("session.get");
  expect(methods).not.toContain("agentContext.set");

  await act(async () => {
    window.dispatchEvent(new Event("focus"));
  });
  expect(methods).toContain("agentContext.set");
});

test("外の端末のリンクが切れたら、再試行をやめて開き直しを案内する", async () => {
  isRemote = true;
  render(<App />);
  await advance(0);
  await emit("open");
  sessionStatus = 401;
  await emit("close");
  await advance(1000);
  await emit("close");
  expect(
    screen.getByText("Link expired. Open the new link shown by zatto."),
  ).toBeTruthy();
  const count = sockets.length;
  await advance(120_000);
  expect(sockets).toHaveLength(count);

  sessionStatus = "ok";
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await emit("open");
  expect(screen.queryByText(/Link expired/)).toBeNull();
});

test("切断中に開いたプレビューは、つながったら読み直す", async () => {
  render(<App />);
  await advance(0);
  await emit("open");
  await emit("close");
  await act(async () => {
    screen.getByRole("button", { name: "Open Alpha" }).click();
  });
  const failed = screen.getByTitle("Alpha preview");
  await advance(1000);
  await emit("open");
  const reloaded = screen.getByTitle("Alpha preview");
  expect(reloaded).not.toBe(failed);

  await emit("close");
  await advance(1000);
  await emit("open");
  expect(screen.getByTitle("Alpha preview")).toBe(reloaded);
});
