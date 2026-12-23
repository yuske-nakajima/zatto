// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Entry } from "../src/server/session.js";
import type { ReviewStates } from "../src/shared/review.js";
import { App } from "../src/web/App.js";
import { chooseMenuItem } from "./menu-fixture.js";
import { rpcFixture, rpcMethod } from "./rpc-client-fixture.js";

class FakeWebSocket extends EventTarget {
  close(): void {}
}

const entries: Entry[] = [
  { id: "a", title: "Alpha", absPath: "/work/a.md", addedAt: 1 },
  { id: "b", title: "Bravo", absPath: "/work/b.md", addedAt: 2 },
];
const noReviews: ReviewStates = {
  reviews: [],
  openThreadCounts: {},
  resolvedThreadCounts: {},
  deliveries: {},
  latestReplies: {},
};

let states: ReviewStates;
let statesFail: boolean;
/** サーバーにあるファイル。画面の一覧より新しいことがある。 */
let serverEntries: Entry[];
let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;

beforeEach(() => {
  states = noReviews;
  statesFail = false;
  serverEntries = entries;
  window.history.replaceState(null, "", "/");
  window.localStorage.clear();
  vi.stubGlobal("WebSocket", FakeWebSocket);
  fetchMock = vi.fn<typeof fetch>(
    rpcFixture(
      async (method) => {
        if (method === "session.get") return Response.json({ entries });
        if (method === "workspaces.get")
          return Response.json({
            id: "default",
            name: "Default",
            entries: serverEntries,
          });
        if (method === "review.list") return Response.json({ threads: [] });
        if (method === "review.request") return Response.json({ text: "" });
        if (method === "review.states")
          return statesFail
            ? new Response(null, { status: 500 })
            : Response.json(states);
        if (method === "session.import") return Response.json({ entries: [] });
        return new Response(null, { status: 204 });
      },
      { handleReview: true },
    ),
  );
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function sent(method: string): number {
  return fetchMock.mock.calls.filter(([, init]) => rpcMethod(init) === method)
    .length;
}

async function open() {
  const user = userEvent.setup();
  render(<App />);
  await screen.findByTitle("Alpha preview");
  return user;
}

describe("コメントが消える操作の確認", () => {
  test("コメントのないファイルは確認せずに外す", async () => {
    const user = await open();
    await chooseMenuItem(user, "Actions for Alpha", "Remove from workspace");
    await waitFor(() => expect(sent("session.remove")).toBe(1));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("解決済みを含むスレッドの数を示し、キャンセルすると外さない", async () => {
    states = {
      ...noReviews,
      openThreadCounts: { a: 1 },
      resolvedThreadCounts: { a: 2, b: 5 },
    };
    const user = await open();
    await chooseMenuItem(user, "Actions for Alpha", "Remove from workspace");
    const dialog = await screen.findByRole("dialog", { name: "Remove file" });
    expect(dialog.textContent).toContain(
      "Remove “Alpha” from workspace “Default”? This also deletes 3 comment threads, which cannot be restored. Files on disk are kept.",
    );
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(sent("session.remove")).toBe(0);

    await chooseMenuItem(user, "Actions for Alpha", "Remove from workspace");
    await user.click(await screen.findByRole("button", { name: "Remove" }));
    await waitFor(() => expect(sent("session.remove")).toBe(1));
  });

  test("コメントがなくてもレビュー中のファイルは確認する", async () => {
    states = {
      ...noReviews,
      reviews: [
        {
          id: "r",
          entryId: "a",
          workspaceId: "default",
          session: "s",
          createdAt: 1,
        },
      ],
    };
    const user = await open();
    await chooseMenuItem(user, "Actions for Alpha", "Remove from workspace");
    expect(
      (await screen.findByRole("dialog", { name: "Remove file" })).textContent,
    ).toContain("The file is under review.");
  });

  test("コメントの数を取れないときは外さずにエラーを出し、次の成功で消す", async () => {
    const user = await open();
    statesFail = true;
    await chooseMenuItem(user, "Actions for Alpha", "Remove from workspace");
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Could not remove the file.",
    );
    expect(sent("session.remove")).toBe(0);

    await user.click(screen.getByRole("button", { name: "Favorite Bravo" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  test("置き換えの取り込みで消えるスレッドの数を示す", async () => {
    states = { ...noReviews, openThreadCounts: { a: 1, b: 1 } };
    const user = await open();
    const exchange = JSON.stringify({
      format: "zatto-session",
      version: 1,
      entries: [{ path: "/z.html" }],
    });
    const file = new File([exchange], "workspace.json", {
      type: "application/json",
    });
    Object.defineProperty(file, "text", { value: async () => exchange });
    await user.upload(screen.getByLabelText("Import workspace file"), file);
    await user.click(screen.getByRole("button", { name: "Import" }));
    const dialog = await screen.findByRole("dialog", { name: "Replace files" });
    expect(dialog.textContent).toContain(
      "Replace 2 files in workspace “Default”? This also deletes 2 comment threads",
    );
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(sent("session.import")).toBe(0);
  });

  test("画面の一覧にまだないファイルのコメントも数える", async () => {
    const user = await open();
    serverEntries = [...entries, { ...entries[0], id: "new", title: "New" }];
    states = { ...noReviews, openThreadCounts: { new: 1 } };
    await chooseMenuItem(user, "Workspace actions", "Remove all files…");
    expect(
      (await screen.findByRole("dialog", { name: "Remove all files" }))
        .textContent,
    ).toContain(
      "Remove all 3 files from workspace “Default”? This also deletes 1 comment thread",
    );
  });

  test("エラーは閉じるボタンで消せる", async () => {
    const user = await open();
    statesFail = true;
    await chooseMenuItem(user, "Actions for Alpha", "Remove from workspace");
    await screen.findByRole("alert");
    await user.click(screen.getByRole("button", { name: "Dismiss error" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
