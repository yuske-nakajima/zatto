// @vitest-environment jsdom

import { act, cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Entry } from "../src/server/session.js";
import { App } from "../src/web/App.js";
import { rpcFixture } from "./rpc-client-fixture.js";

let socket: FakeWebSocket;
class FakeWebSocket extends EventTarget {
  constructor() {
    super();
    socket = this;
  }
  close(): void {}
}

const entries: Entry[] = [
  { id: "a", title: "Alpha", absPath: "/work/plans/a.md", addedAt: 1 },
  { id: "b", title: "Bravo", absPath: "/work/plans/b.md", addedAt: 2 },
  { id: "c", title: "Charlie", absPath: "/work/notes/c.md", addedAt: 3 },
];

beforeEach(() => {
  window.history.replaceState(null, "", "/");
  window.localStorage.clear();
  vi.stubGlobal("WebSocket", FakeWebSocket);
  vi.stubGlobal(
    "fetch",
    vi.fn(rpcFixture(async () => Response.json({ entries }))),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const receive = (message: object) =>
  act(async () => {
    socket.dispatchEvent(
      new MessageEvent("message", { data: JSON.stringify(message) }),
    );
  });
const focused = () => document.activeElement?.getAttribute("aria-label");
const tabStops = () =>
  [
    ...document.querySelectorAll<HTMLElement>(
      ".sidebar-scroll-region button:not([tabindex='-1'])",
    ),
  ].map((button) => button.getAttribute("aria-label"));

test("矢印はフォーカスだけを動かして端で止まり、Enter で開く", async () => {
  const user = userEvent.setup();
  render(<App />);
  (await screen.findByRole("button", { name: "Open Alpha" })).focus();
  await user.keyboard("{ArrowUp}");
  expect(focused()).toBe("Open Alpha");
  await user.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}");
  expect(focused()).toBe("Open Charlie");
  expect(screen.getByTitle("Alpha preview")).toBeTruthy();
  await user.keyboard("{Enter}");
  expect(screen.getByTitle("Charlie preview")).toBeTruthy();
});

test("Tab は一覧で 1 回止まり、次の Tab でその行の操作に入る", async () => {
  const user = userEvent.setup();
  render(<App />);
  (await screen.findByRole("button", { name: "Open Alpha" })).focus();
  await user.keyboard("{ArrowDown}");
  expect(tabStops()).toEqual([
    "Open Bravo",
    "Favorite Bravo",
    "Actions for Bravo",
  ]);
  await user.tab();
  expect(focused()).toBe("Favorite Bravo");
  await user.tab();
  expect(focused()).toBe("Actions for Bravo");
  await user.tab();
  expect(focused()).toBe("Resize file panel");
  await user.tab();
  expect(document.activeElement?.closest(".viewer")).toBeTruthy();
  await user.tab({ shift: true });
  await user.tab({ shift: true });
  await user.tab({ shift: true });
  await user.tab({ shift: true });
  expect(focused()).toBe("Open Bravo");
});

test("Folders では矢印でフォルダーも通り、→ で開き ← で閉じる", async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(await screen.findByRole("button", { name: "Folders" }));
  expect(tabStops()[0]).toBe("Open Alpha");
  screen.getByRole("button", { name: "Open Alpha" }).focus();
  await user.keyboard("{ArrowUp}");
  expect(focused()).toBe("Collapse directory /work/plans");
  await user.keyboard("{ArrowRight}");
  expect(screen.getByRole("button", { name: "Open Alpha" })).toBeTruthy();
  await user.keyboard("{ArrowLeft}");
  expect(focused()).toBe("Expand directory /work/plans");
  expect(screen.queryByRole("button", { name: "Open Alpha" })).toBeNull();
  expect(tabStops()).toEqual([
    "Expand directory /work/plans",
    "Actions for folder /work/plans",
  ]);
  await user.keyboard("{ArrowDown}");
  expect(focused()).toBe("Collapse directory /work/notes");
  await user.keyboard("{ArrowUp}{ArrowRight}{ArrowDown}");
  expect(focused()).toBe("Open Alpha");
});

test("一覧にいる間に別のファイルが開かれても、いる行の操作へ Tab で移れる", async () => {
  const user = userEvent.setup();
  render(<App />);
  (await screen.findByRole("button", { name: "Open Alpha" })).focus();
  await user.keyboard("{ArrowDown}");
  await receive({
    type: "viewer:show",
    workspaceId: "default",
    entryId: "c",
  });
  expect(screen.getByTitle("Charlie preview")).toBeTruthy();
  await user.tab();
  expect(focused()).toBe("Favorite Bravo");
});

test("一覧の外にいる間に別のファイルが開かれたら、その行から始める", async () => {
  const user = userEvent.setup();
  render(<App />);
  (await screen.findByRole("button", { name: "Open Alpha" })).focus();
  await user.keyboard("{ArrowDown}");
  screen.getByRole("button", { name: "List" }).focus();
  await receive({
    type: "viewer:show",
    workspaceId: "default",
    entryId: "c",
  });
  expect(tabStops()[0]).toBe("Open Charlie");
  await receive({
    type: "viewer:show",
    workspaceId: "default",
    entryId: "a",
  });
  expect(tabStops()[0]).toBe("Open Alpha");
});

test("フォーカスのある行が外れたら、入れ替わりに来た行へ移る", async () => {
  const user = userEvent.setup();
  render(<App />);
  (await screen.findByRole("button", { name: "Open Alpha" })).focus();
  await user.keyboard("{ArrowDown}");
  await receive({ type: "session:update", entries: [entries[0], entries[2]] });
  expect(focused()).toBe("Open Charlie");
  await receive({ type: "session:update", entries: [entries[0]] });
  expect(focused()).toBe("Open Alpha");

  screen.getByRole("button", { name: "List" }).focus();
  await receive({ type: "session:update", entries: [entries[1]] });
  expect(focused()).not.toBe("Open Bravo");
});

test("Folders の木が作り直されても、いた行にフォーカスを戻す", async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(await screen.findByRole("button", { name: "Folders" }));
  await receive({ type: "session:update", entries: entries.slice(0, 2) });
  const before = screen.getByRole("button", { name: "Open Bravo" });
  before.focus();
  await receive({ type: "session:update", entries });
  const after = screen.getByRole("button", { name: "Open Bravo" });
  expect(after).not.toBe(before);
  expect(document.activeElement).toBe(after);
  await user.keyboard("{ArrowUp}");
  expect(focused()).toBe("Open Alpha");
});
