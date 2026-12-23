import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  createZattoMcpServer,
  readGuide,
  type ZattoConnection,
} from "../src/mcp/server.js";
import { AgentContextStore } from "../src/server/agent-context.js";
import { createCommands } from "../src/server/commands/index.js";
import { RealtimeHub } from "../src/server/realtime.js";
import { SessionStore } from "../src/server/session.js";
import {
  parseWorkspaceDocument,
  ROUTING_SUGGESTION_INTERVAL_MS,
} from "../src/server/workspace-state.js";
import { writeFileAtomically } from "../src/shared/atomic-file.js";
import { RpcClientError } from "../src/shared/rpc-client.js";
import type { RpcMethod } from "../src/shared/rpc-contract.js";
import { isRpcResult } from "../src/shared/rpc-result.js";

const BASE_URL = "http://127.0.0.1:6399/";
const closeCallbacks: Array<() => Promise<void>> = [];
let dir: string;

beforeEach(async () => {
  // 紐づけは実体のパスで保存するため、一時ディレクトリーも実体のパスで扱う
  dir = await realpath(await mkdtemp(path.join(os.tmpdir(), "zatto-routing-")));
});
afterEach(async () => {
  await Promise.all(closeCallbacks.splice(0).map((close) => close()));
  await rm(dir, { force: true, recursive: true });
});

async function files() {
  const research = path.join(dir, "research");
  const deep = path.join(research, "deep");
  const loose = path.join(dir, "loose");
  for (const directory of [deep, loose])
    await mkdir(directory, { recursive: true });
  const result = {
    research,
    deep,
    loose,
    a: path.join(research, "a.html"),
    b: path.join(deep, "b.html"),
    c: path.join(loose, "c.html"),
  };
  for (const file of [result.a, result.b, result.c])
    await writeFile(file, `<title>${path.basename(file)}</title>`);
  return result;
}

describe("振り分けの保存", () => {
  test("説明と紐づけを保存し、読み直しても残る。同じディレクトリーはほかから外す", async () => {
    const store = new SessionStore(path.join(dir, "session.json"));
    await store.load();
    const research = await store.createWorkspace("Research");

    await store.setWorkspaceRouting("default", {
      directories: [path.join(dir, "shared"), path.join(dir, "keep")],
    });
    await store.setWorkspaceRouting(research.id, {
      description: "  調査の資料  ",
      directories: [`${path.join(dir, "shared")}/`, path.join(dir, "shared")],
    });

    const reloaded = new SessionStore(path.join(dir, "session.json"));
    await reloaded.load();
    expect(reloaded.getRouting()).toEqual({
      guide: null,
      workspaces: [
        {
          id: "default",
          name: "Default",
          description: null,
          directories: [path.join(dir, "keep")],
        },
        {
          id: research.id,
          name: "Research",
          description: "調査の資料",
          directories: [path.join(dir, "shared")],
        },
      ],
    });

    await reloaded.setWorkspaceRouting(research.id, {
      description: null,
      directories: [],
    });
    const saved = JSON.parse(
      await readFile(path.join(dir, "workspaces.json"), "utf8"),
    );
    expect(saved.workspaces[1]).not.toHaveProperty("description");
    expect(saved.workspaces[1]).not.toHaveProperty("directories");
  });

  test("相対パス・存在しないワークスペース・長すぎる方針は保存しない", async () => {
    const store = new SessionStore(path.join(dir, "session.json"));
    await store.load();

    await expect(
      store.setWorkspaceRouting("default", { directories: ["relative"] }),
    ).rejects.toThrow("absolute");
    await expect(
      store.setWorkspaceRouting("missing", { description: "x" }),
    ).rejects.toThrow("no longer exists");
    await expect(store.setRoutingGuide("x".repeat(2001))).rejects.toThrow();
    expect(store.getRouting().workspaces[0]).toMatchObject({
      description: null,
      directories: [],
    });
  });

  test("方針を保存し、null で消す", async () => {
    const store = new SessionStore(path.join(dir, "session.json"));
    await store.load();

    await store.setRoutingGuide("  リポジトリごとに分ける ");
    expect(store.getRouting().guide).toBe("リポジトリごとに分ける");
    await store.setRoutingGuide(null);
    expect(store.getRouting().guide).toBeNull();
    const saved = JSON.parse(
      await readFile(path.join(dir, "workspaces.json"), "utf8"),
    );
    expect(saved).not.toHaveProperty("routing");
  });

  test("振り分けを持たない保存形式を読み、形の合わない振り分けの値は取り除く", () => {
    const base = {
      version: 2,
      activeWorkspaceId: "default",
      workspaces: [{ id: "default", name: "Default", entries: [] }],
    };
    expect(parseWorkspaceDocument(base)).toEqual(base);
    expect(
      parseWorkspaceDocument({
        ...base,
        workspaces: [
          {
            ...base.workspaces[0],
            description: 1,
            directories: ["relative", "/kept"],
          },
        ],
        routing: { guide: 1, suggested: { "/a": 1, "/b": "x" } },
      }),
    ).toEqual({
      ...base,
      workspaces: [{ ...base.workspaces[0], directories: ["/kept"] }],
      routing: { suggested: { "/a": 1 } },
    });
    expect(
      parseWorkspaceDocument({
        ...base,
        workspaces: [{ ...base.workspaces[0], directories: "~/notes" }],
        routing: null,
      }),
    ).toEqual(base);
  });
});

describe("登録先の振り分け", () => {
  test("最も深い紐づけ、作業ディレクトリー、選択中の順で決め、1 回で保存する", async () => {
    const paths = await files();
    const write = vi.fn(writeFileAtomically);
    const store = new SessionStore(path.join(dir, "session.json"), write);
    await store.load();
    const research = await store.createWorkspace("Research");
    const deep = await store.createWorkspace("Deep");
    await store.setWorkspaceRouting(research.id, {
      directories: [paths.research],
    });
    await store.setWorkspaceRouting(deep.id, { directories: [paths.deep] });
    write.mockClear();

    const result = await store.addRoutedEntries(
      [paths.a, paths.b, paths.c, paths.a],
      undefined,
    );

    expect(
      result.files.map(({ path, workspaceId, reason, status }) => ({
        path,
        workspaceId,
        reason,
        status,
      })),
    ).toEqual([
      {
        path: paths.a,
        workspaceId: research.id,
        reason: "directory",
        status: "added",
      },
      {
        path: paths.b,
        workspaceId: deep.id,
        reason: "directory",
        status: "added",
      },
      {
        path: paths.c,
        workspaceId: "default",
        reason: "selected",
        status: "added",
      },
    ]);
    expect(result.suggestion).toEqual({ directories: [paths.loose] });
    expect(write).toHaveBeenCalledOnce();
    expect(store.getWorkspaceState().activeWorkspaceId).toBe("default");

    const fromWorkingDirectory = await store.addRoutedEntries(
      [paths.c],
      path.join(paths.research, "sub"),
    );
    expect(fromWorkingDirectory.files[0]).toMatchObject({
      workspaceId: research.id,
      reason: "workingDirectory",
      status: "added",
    });
    expect(fromWorkingDirectory.suggestion).toBeNull();
  });

  test("提案は間隔を空けて返し、紐づけ済みのパスでは返さない", async () => {
    const paths = await files();
    const store = new SessionStore(path.join(dir, "session.json"));
    await store.load();
    const start = 1_000_000;

    const first = await store.addRoutedEntries([paths.c], undefined, start);
    const soon = await store.addRoutedEntries([paths.a], undefined, start + 1);
    const again = await store.addRoutedEntries([paths.c], undefined, start + 2);
    const later = await store.addRoutedEntries(
      [paths.b],
      paths.loose,
      start + ROUTING_SUGGESTION_INTERVAL_MS,
    );

    expect(first.suggestion).toEqual({ directories: [paths.loose] });
    // 提案の間隔はディレクトリーごとに数えるため、別のディレクトリーはすぐ提案する
    expect(soon.suggestion).toEqual({ directories: [paths.research] });
    expect(again.suggestion).toBeNull();
    expect(later.suggestion).toEqual({ directories: [paths.loose] });

    await store.setWorkspaceRouting("default", { directories: [dir] });
    const linked = await store.addRoutedEntries(
      [paths.c],
      undefined,
      start + 3 * ROUTING_SUGGESTION_INTERVAL_MS,
    );
    expect(linked.suggestion).toBeNull();
    expect(linked.files[0].reason).toBe("directory");
  });

  test("シンボリックリンク経由のパスと紐づけも実体で照合する", async () => {
    const paths = await files();
    const link = path.join(dir, "link");
    await symlink(paths.research, link);
    const store = new SessionStore(path.join(dir, "session.json"));
    await store.load();
    const research = await store.createWorkspace("Research");
    await store.setWorkspaceRouting(research.id, { directories: [link] });

    expect(store.getRouting().workspaces[1].directories).toEqual([
      paths.research,
    ]);
    const viaLink = path.join(link, "a.html");
    const result = await store.addRoutedEntries([viaLink], undefined);
    expect(result.files[0]).toMatchObject({
      path: viaLink,
      workspaceId: research.id,
      reason: "directory",
      status: "added",
    });
    expect(store.getWorkspace(research.id).entries[0].absPath).toBe(viaLink);
  });

  test("同時に追加・解除しても互いの紐づけを消さず、既存の重複は上限に数えない", async () => {
    const store = new SessionStore(path.join(dir, "session.json"));
    await store.load();
    const many = Array.from({ length: 50 }, (_, index) =>
      path.join(dir, `d${index}`),
    );

    await Promise.all([
      store.setWorkspaceRouting("default", { addDirectories: [many[0]] }),
      store.setWorkspaceRouting("default", { addDirectories: [many[1]] }),
    ]);
    // 2 つの更新は保存の順が決まらないため、集合で比べる
    expect([...store.getRouting().workspaces[0].directories].sort()).toEqual(
      [many[0], many[1]].sort(),
    );

    await store.setWorkspaceRouting("default", { directories: many });
    await store.setWorkspaceRouting("default", { addDirectories: [many[0]] });
    await expect(
      store.setWorkspaceRouting("default", {
        addDirectories: [path.join(dir, "extra")],
      }),
    ).rejects.toThrow("at most 50");
    await store.setWorkspaceRouting("default", {
      removeDirectories: [many[49]],
      addDirectories: [path.join(dir, "extra")],
    });
    expect(store.getRouting().workspaces[0].directories).toHaveLength(50);
  });

  test("紐づけた後にリンクになったディレクトリーも、指定のままの値で外せる", async () => {
    const real = path.join(dir, "real");
    const later = path.join(dir, "later");
    await mkdir(real);
    const store = new SessionStore(path.join(dir, "session.json"));
    await store.load();
    await store.setWorkspaceRouting("default", { directories: [later] });
    await symlink(real, later);

    await store.setWorkspaceRouting("default", { removeDirectories: [later] });

    expect(store.getRouting().workspaces[0].directories).toEqual([]);
  });

  test("実体のパスが長すぎる紐づけは保存しない", async () => {
    // OS のパス長の上限より短い実体へリンクを張り、まだない末尾を足して実体側だけを 1000 文字より長くする
    let target = dir;
    while (target.length < 850) target = path.join(target, "x".repeat(150));
    await mkdir(target, { recursive: true });
    const link = path.join(dir, "l");
    await symlink(target, link);
    const requested = path.join(link, "y".repeat(200));
    const store = new SessionStore(path.join(dir, "session.json"));
    await store.load();

    expect(requested.length).toBeLessThan(1000);
    await expect(
      store.setWorkspaceRouting("default", { directories: [requested] }),
    ).rejects.toThrow("at most 1000 characters");
  });

  test("依頼を受けた時点で選択中のワークスペースへ入れる", async () => {
    const paths = await files();
    const store = new SessionStore(path.join(dir, "session.json"));
    await store.load();
    const other = await store.createWorkspace("Other");

    const pending = store.addRoutedEntries([paths.c], undefined);
    await store.switchWorkspace(other.id);
    const result = await pending;

    expect(result.files[0]).toMatchObject({
      workspaceId: "default",
      reason: "selected",
    });
    expect(result.workspaces).toEqual([{ id: "default", name: "Default" }]);
    expect(store.getWorkspace("default").entries).toHaveLength(1);
  });

  test("ほかのワークスペースにある同じファイルを alsoIn で示す", async () => {
    const paths = await files();
    const store = new SessionStore(path.join(dir, "session.json"));
    await store.load();
    await store.addEntries([paths.a], "default");
    const research = await store.createWorkspace("Research");
    await store.setWorkspaceRouting(research.id, {
      directories: [paths.research],
    });

    const result = await store.addRoutedEntries([paths.a], undefined);

    expect(result.files[0]).toMatchObject({
      workspaceId: research.id,
      status: "added",
      alsoIn: ["default"],
    });
    expect(result.workspaces).toEqual([
      { id: "default", name: "Default" },
      { id: research.id, name: "Research" },
    ]);
  });

  test("選択中だったワークスペースが消えても、紐づけで決まるパスは登録する", async () => {
    const paths = await files();
    const store = new SessionStore(path.join(dir, "session.json"));
    await store.load();
    const research = await store.createWorkspace("Research");
    const temporary = await store.createWorkspace("Temporary");
    await store.setWorkspaceRouting(research.id, {
      directories: [paths.research],
    });
    await store.switchWorkspace(temporary.id);

    const linked = store.addRoutedEntries([paths.a], undefined);
    const unlinked = store.addRoutedEntries([paths.c], undefined);
    // 削除を待つ間に拒否されるため、結果の受け取りを先に付ける
    await Promise.all([
      store.deleteWorkspace(temporary.id),
      expect(linked).resolves.toMatchObject({
        files: [{ workspaceId: research.id, status: "added" }],
      }),
      expect(unlinked).rejects.toThrow("no longer exists"),
    ]);
  });

  test("ファイルがないパスは登録せず、提案にも含めない", async () => {
    const store = new SessionStore(path.join(dir, "session.json"));
    await store.load();
    const missing = path.join(dir, "missing.html");

    const result = await store.addRoutedEntries([missing], undefined);

    expect(result.files).toEqual([
      {
        path: missing,
        workspaceId: "default",
        reason: "selected",
        status: "missing",
        alsoIn: [],
      },
    ]);
    expect(result.suggestion).toBeNull();
    expect(store.getSession().entries).toEqual([]);
  });
});

describe("振り分けの操作", () => {
  test("不正な入力は検証エラー、外の端末には紐づけを返さない", async () => {
    const { commands } = await fixture();

    await expect(
      commands.execute(
        "routing.setWorkspace",
        { workspaceId: "default", directories: ["relative"] },
        [],
      ),
    ).rejects.toMatchObject({ code: -32602 });
    await expect(
      commands.execute("routing.setWorkspace", { workspaceId: "default" }, []),
    ).rejects.toMatchObject({ code: -32602 });
    await expect(
      commands.execute(
        "routing.setWorkspace",
        { workspaceId: "missing", description: "x" },
        [],
      ),
    ).rejects.toMatchObject({ code: 1002 });

    await commands.execute(
      "routing.setWorkspace",
      { workspaceId: "default", directories: [dir], description: "メモ" },
      [],
    );
    const remote = await commands.execute(
      "workspaces.get",
      { id: "default" },
      [],
      "remote",
    );
    expect(remote).not.toHaveProperty("directories");
    expect(remote).toMatchObject({ description: "メモ" });
    await expect(
      commands.execute("routing.get", {}, [], "remote"),
    ).rejects.toMatchObject({ code: 1008 });
  });
});

describe("振り分けの MCP ツール", () => {
  test("紐づけたワークスペースへ登録し、根拠と選択の扱いを返す", async () => {
    const paths = await files();
    const { connection, store, broadcast } = await fixture();
    const research = await store.createWorkspace("Research");
    const { client } = await connect(connection);

    await expect(
      toolResult(client, "update_workspace", {
        workspaceId: research.id,
        description: "調査",
        addDirectories: [paths.research, paths.loose],
      }),
    ).resolves.toEqual({
      workspace: {
        id: research.id,
        name: "Research",
        description: "調査",
        directories: [paths.research, paths.loose],
      },
    });
    await toolResult(client, "update_workspace", {
      workspaceId: research.id,
      removeDirectories: [paths.loose],
    });
    expect(broadcast).toHaveBeenCalledTimes(2);
    broadcast.mockClear();

    const result = (await toolResult(client, "add_files", {
      paths: [paths.a, paths.c],
      workingDirectory: paths.research,
    })) as { files: Array<{ id: string }> };

    const researchSummary = {
      id: research.id,
      name: "Research",
      active: false,
    };
    expect(result).toEqual({
      files: [
        {
          path: paths.a,
          status: "added",
          id: result.files[0].id,
          title: "a.html",
          workspace: researchSummary,
          reason: "directory",
          url: null,
        },
        {
          path: paths.c,
          status: "added",
          id: result.files[1].id,
          title: "c.html",
          workspace: researchSummary,
          reason: "workingDirectory",
          url: null,
        },
      ],
      workspace: researchSummary,
      guide: null,
      notice:
        'The workspace "Research" is not selected in the viewer. Ask the user to select it before opening these files.',
    });
    expect(store.getWorkspace(research.id).entries).toHaveLength(2);
    expect(store.getSession().entries).toEqual([]);
    expect(broadcast).toHaveBeenCalledOnce();

    const explicit = (await toolResult(client, "add_files", {
      paths: [paths.b],
      workspaceId: "default",
    })) as Record<string, unknown>;
    const selected = { id: "default", name: "Default", active: true };
    expect(explicit).toMatchObject({
      workspace: selected,
      files: [{ path: paths.b, workspace: selected, reason: "explicit" }],
    });
    expect(store.getSession().entries).toHaveLength(1);
  });

  test("登録先が分かれたら workspace を先頭に置かず、ファイルのないワークスペースは通知しない", async () => {
    const paths = await files();
    const { connection, store } = await fixture();
    const research = await store.createWorkspace("Research");
    await store.setWorkspaceRouting(research.id, {
      directories: [paths.research],
    });
    const { client } = await connect(connection);

    const result = (await toolResult(client, "add_files", {
      paths: [path.join(paths.research, "gone.html"), paths.c],
    })) as Record<string, unknown>;

    expect(result).not.toHaveProperty("workspace");
    expect(result).not.toHaveProperty("notice");
    expect(result.files).toMatchObject([
      { status: "missing", reason: "directory" },
      { status: "added", reason: "selected" },
    ]);
  });

  test("方針を保存し、接続時の説明に加える", async () => {
    const { connection } = await fixture();
    const { client } = await connect(connection);

    await expect(
      toolResult(client, "set_routing_guide", { guide: "資料はリポジトリ別" }),
    ).resolves.toEqual({ guide: "資料はリポジトリ別" });
    await expect(toolResult(client, "list_workspaces")).resolves.toMatchObject({
      guide: "資料はリポジトリ別",
    });

    const guide = await readGuide(connection);
    const { client: next } = await connect(connection, guide);
    await expect(
      readGuide(() => new Promise<ZattoConnection>(() => {}), 10),
    ).resolves.toBeNull();
    expect(next.getInstructions()).toContain('"資料はリポジトリ別"');
    expect(next.getInstructions()).toContain(
      "Do not ask the user which workspace",
    );
  });

  test("振り分けを持たない版のサーバーでは選択中へ登録し、方針なしで接続する", async () => {
    const paths = await files();
    const { connection, store } = await fixture();
    const legacy: () => Promise<ZattoConnection> = async () => {
      const current = await connection();
      return {
        ...current,
        call: (method, params) => {
          if (method.startsWith("routing."))
            return Promise.reject(
              new RpcClientError({ code: -32601, message: "Method not found" }),
            );
          return current.call(method, params);
        },
      };
    };
    const { client } = await connect(legacy);

    const result = (await toolResult(client, "add_files", {
      paths: [paths.c],
    })) as Record<string, unknown>;

    expect(result).toMatchObject({
      workspace: { id: "default", name: "Default", active: true },
      files: [{ path: paths.c, status: "added" }],
    });
    expect(store.getSession().entries).toHaveLength(1);
    await expect(readGuide(legacy)).resolves.toBeNull();
    await expect(toolResult(client, "list_workspaces")).resolves.toEqual({
      activeWorkspaceId: "default",
      workspaces: [{ id: "default", name: "Default", active: true }],
    });
  });
});

async function fixture() {
  const store = new SessionStore(path.join(dir, "session.json"));
  await store.load();
  const hub = new RealtimeHub();
  const broadcast = vi.spyOn(hub, "broadcast");
  const commands = createCommands({
    sessionStore: store,
    agentContextStore: new AgentContextStore(),
    realtimeHub: hub,
    serverIdentity: { instanceId: "server", protocolVersion: 3 },
    logError: vi.fn(),
  });
  const connection: () => Promise<ZattoConnection> = async () => ({
    baseUrl: BASE_URL,
    async call(method, params) {
      try {
        const value = await commands.execute(
          method,
          { ...params, instanceId: "server" },
          [],
        );
        if (!isRpcResult(method as RpcMethod, value))
          throw new Error("Invalid result");
        return value;
      } catch (error) {
        if (error instanceof Error && "toJSON" in error)
          throw new RpcClientError(
            (error as unknown as { toJSON(): never }).toJSON(),
          );
        throw error;
      }
    },
  });
  return { store, broadcast, connection, commands };
}

async function connect(
  connection: () => Promise<ZattoConnection>,
  guide?: string | null,
) {
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  const server = createZattoMcpServer(connection, guide);
  const client = new Client({ name: "zatto-test", version: "1.0.0" });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  closeCallbacks.push(async () => {
    await client.close();
    await server.close();
  });
  return { client };
}

async function toolResult(
  client: Client,
  name: string,
  args: Record<string, unknown> = {},
): Promise<unknown> {
  const result = await client.callTool({ name, arguments: args });
  expect(result.isError, JSON.stringify(result.content)).toBeFalsy();
  return result.structuredContent;
}
