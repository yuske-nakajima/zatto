import os from "node:os";
import path from "node:path";
import { writeFileAtomically } from "../shared/atomic-file.js";
import { updateFavorite } from "./favorite-update.js";
import { type EntryAddition, prepareEntryAddition } from "./session-add.js";
import { extractTitle } from "./session-files.js";
import { createImportedEntries } from "./session-import.js";
import {
  canonicalPath,
  linkedWorkspace,
  ROUTING_SUGGESTION_INTERVAL_MS,
  type RoutedAddition,
  type RoutedFile,
  WorkspaceError,
} from "./workspace-state.js";
import { WorkspaceStore } from "./workspace-store.js";

export { extractTitle, fileExists } from "./session-files.js";
/** A registered local file with stable identity and display metadata. */
export interface Entry {
  id: string;
  absPath: string;
  title: string;
  addedAt: number;
  favorite?: boolean;
  /** お気に入りの順。小さいほど前。お気に入りでないエントリは持たない。 */
  favoriteRank?: number;
}
/** Ordered entries belonging to the active workspace. */
export interface Session {
  entries: Entry[];
}
/** Default durable workspace storage location. */
export const DEFAULT_SESSION_FILE = path.join(
  os.homedir(),
  ".config",
  "zatto",
  "session.json",
);

/** Maintains files in named workspaces with serialized, atomic persistence. */
export class SessionStore extends WorkspaceStore {
  constructor(
    sessionFilePath = DEFAULT_SESSION_FILE,
    writeSessionFile = writeFileAtomically,
  ) {
    super(sessionFilePath, writeSessionFile);
  }

  /**
   * Adds accessible paths to the workspace selected when the operation begins.
   * @param inputPaths - Absolute file paths
   * @param workspaceId - Target workspace ID
   * @returns Added entries
   * @throws When reading or persistence fails, or the workspace was deleted
   */
  async addEntries(
    inputPaths: string[],
    workspaceId = this.activeId(),
  ): Promise<Entry[]> {
    return (await this.addEntriesWithResults(inputPaths, workspaceId)).added;
  }
  /**
   * Resolves requested paths in the same serialized operation that adds them.
   * @param inputPaths - Absolute file paths in requested order
   * @param workspaceId - Target workspace identity
   * @returns Added and existing entries with the target workspace ID
   * @throws When reading or persistence fails, or the workspace was deleted
   */
  async addEntriesWithResults(
    inputPaths: string[],
    workspaceId = this.activeId(),
  ): Promise<EntryAddition> {
    return this.updateEntries(workspaceId, (entries) =>
      prepareEntryAddition(entries, inputPaths, workspaceId),
    );
  }
  /**
   * パスごとに紐づけたディレクトリーから登録先を決め、まとめて 1 回で保存する。
   * パスにも作業ディレクトリーにも紐づけがなければ、選択中のワークスペースへ入れる。
   * @param inputPaths - 絶対パス
   * @param workingDirectory - 依頼元の作業ディレクトリー。パスに紐づけがないときに使う
   * @param now - 提案の間隔を判定する時刻
   * @returns パスごとの登録先と根拠、紐づけの提案
   * @throws ファイルの読取りか保存に失敗したとき
   */
  async addRoutedEntries(
    inputPaths: string[],
    workingDirectory: string | undefined,
    now = Date.now(),
  ): Promise<RoutedAddition> {
    // 非同期処理の間に選択が変わっても、依頼を受けた時点で選択中のワークスペースへ入れる
    const selected = this.activeId();
    const requested = [...new Set(inputPaths)];
    // 紐づけは実体のパスで保存しているため、照合も実体のパスで行う。登録するパスは指定のまま残す
    const canonical = new Map(
      await Promise.all(
        requested.map(
          async (absPath) => [absPath, await canonicalPath(absPath)] as const,
        ),
      ),
    );
    const canonicalWorkingDirectory =
      workingDirectory === undefined
        ? undefined
        : await canonicalPath(workingDirectory);
    return this.updateDocument(async (document) => {
      const fromWorkingDirectory =
        canonicalWorkingDirectory === undefined
          ? undefined
          : linkedWorkspace(document.workspaces, canonicalWorkingDirectory);
      const routes = requested.map((absPath) => {
        const linked = linkedWorkspace(
          document.workspaces,
          canonical.get(absPath) ?? absPath,
        );
        if (linked)
          return { path: absPath, workspaceId: linked, reason: "directory" };
        if (fromWorkingDirectory)
          return {
            path: absPath,
            workspaceId: fromWorkingDirectory,
            reason: "workingDirectory",
          };
        return {
          path: absPath,
          workspaceId: selected,
          reason: "selected",
        };
      }) satisfies Omit<RoutedFile, "status" | "alsoIn">[];
      // 選択中だったワークスペースが消えていても、紐づけで決まるパスは登録する
      if (
        routes.some((route) => route.reason === "selected") &&
        !document.workspaces.some(({ id }) => id === selected)
      )
        throw new WorkspaceError("Workspace no longer exists.");
      const resolved = new Map<string, Entry>();
      const added = new Set<string>();
      let changed = false;
      for (const workspace of document.workspaces) {
        const paths = routes
          .filter((route) => route.workspaceId === workspace.id)
          .map((route) => route.path);
        if (!paths.length) continue;
        const { entries, result } = await prepareEntryAddition(
          workspace.entries,
          paths,
          workspace.id,
        );
        for (const entry of result.resolved) resolved.set(entry.absPath, entry);
        for (const entry of result.added) added.add(entry.id);
        if (entries) {
          workspace.entries = entries;
          changed = true;
        }
      }
      const files = routes.map((route): RoutedFile => {
        const alsoIn = document.workspaces
          .filter(
            ({ id, entries }) =>
              id !== route.workspaceId &&
              entries.some((entry) => entry.absPath === route.path),
          )
          .map(({ id }) => id);
        const entry = resolved.get(route.path);
        if (!entry) return { ...route, status: "missing", alsoIn };
        return {
          ...route,
          status: added.has(entry.id) ? "added" : "existing",
          entry,
          alsoIn,
        };
      });
      const unlinked = [
        ...new Set(
          files
            .filter(
              (file) => file.reason === "selected" && file.status !== "missing",
            )
            .map((file) => workingDirectory ?? path.dirname(file.path)),
        ),
      ];
      // 期限の過ぎた記録は提案の判定に使わないため、保存のたびに除く
      const recent = Object.fromEntries(
        Object.entries(document.routing?.suggested ?? {}).filter(
          ([, at]) => at <= now && now - at < ROUTING_SUGGESTION_INTERVAL_MS,
        ),
      );
      const due = unlinked.filter((directory) => !(directory in recent));
      const previous = document.routing?.suggested ?? {};
      const suggested = {
        ...recent,
        ...Object.fromEntries(due.map((directory) => [directory, now])),
      };
      if (
        Object.keys(previous).length !== Object.keys(suggested).length ||
        due.length
      ) {
        const { suggested: _previous, ...rest } = document.routing ?? {};
        const routing = Object.keys(suggested).length
          ? { ...rest, suggested }
          : rest;
        document.routing = Object.keys(routing).length ? routing : undefined;
        changed = true;
      }
      const involved = new Set([
        ...files.map((file) => file.workspaceId),
        ...files.flatMap((file) => file.alsoIn),
      ]);
      return {
        document: changed ? document : undefined,
        result: {
          activeWorkspaceId: document.activeWorkspaceId,
          guide: document.routing?.guide ?? null,
          workspaces: document.workspaces
            .filter(({ id }) => involved.has(id))
            .map(({ id, name }) => ({ id, name })),
          files,
          suggestion: due.length ? { directories: due } : null,
        },
      };
    });
  }
  /**
   * Replaces a workspace with validated imported files.
   * @param inputPaths - Ordered absolute HTML paths
   * @param workspaceId - Target workspace ID
   * @returns Replaced collection
   * @throws When validation or persistence fails
   */
  async replaceEntries(
    inputPaths: string[],
    workspaceId = this.activeId(),
  ): Promise<Session> {
    return this.updateEntries(workspaceId, async () => {
      const entries = await createImportedEntries(inputPaths, extractTitle);
      return { entries, result: { entries: structuredClone(entries) } };
    });
  }
  /**
   * Adds validated unregistered paths while preserving existing order.
   * @param inputPaths - Absolute HTML paths in import order
   * @param workspaceId - Target workspace ID
   * @returns Complete merged collection
   * @throws When validation or persistence fails
   */
  async mergeEntries(
    inputPaths: string[],
    workspaceId = this.activeId(),
  ): Promise<Session> {
    return this.updateEntries(workspaceId, async (entries) => {
      const imported = await createImportedEntries(inputPaths, extractTitle);
      const known = new Set(
        entries.map((entry) => path.resolve(entry.absPath)),
      );
      const added = imported.filter((entry) => !known.has(entry.absPath));
      const merged = [...entries, ...added];
      return {
        entries: added.length ? merged : undefined,
        result: { entries: structuredClone(merged) },
      };
    });
  }
  /**
   * Removes an entry from its workspace without deleting its file.
   * @param id - Entry ID
   * @param workspaceId - Target workspace ID
   * @returns Whether the entry existed
   * @throws When persistence fails
   */
  async removeEntry(
    id: string,
    workspaceId = this.activeId(),
  ): Promise<boolean> {
    return this.removeEntries([id], workspaceId);
  }
  /**
   * Removes a complete set of known entries in one durable update.
   * @param ids - Unique, nonempty entry IDs
   * @param workspaceId - Target workspace ID
   * @returns Whether every ID was valid and removed
   * @throws When persistence fails
   */
  async removeEntries(
    ids: string[],
    workspaceId = this.activeId(),
  ): Promise<boolean> {
    return this.updateEntries(workspaceId, (entries) => {
      const known = new Set(entries.map((entry) => entry.id));
      if (
        !ids.length ||
        new Set(ids).size !== ids.length ||
        ids.some((id) => !known.has(id))
      )
        return { result: false };
      const removed = new Set(ids);
      return {
        entries: entries.filter((entry) => !removed.has(entry.id)),
        result: true,
      };
    });
  }
  /**
   * Persists the exact List order of a workspace.
   * @param ids - All entry IDs in desired order
   * @param workspaceId - Target workspace ID
   * @returns Whether IDs form a complete permutation
   * @throws When persistence fails
   */
  async reorderEntries(
    ids: string[],
    workspaceId = this.activeId(),
  ): Promise<boolean> {
    return this.updateEntries(workspaceId, (entries) => {
      const byId = new Map(entries.map((entry) => [entry.id, entry]));
      if (
        ids.length !== entries.length ||
        new Set(ids).size !== ids.length ||
        ids.some((id) => !byId.has(id))
      )
        return { result: false };
      return { entries: ids.map((id) => byId.get(id) as Entry), result: true };
    });
  }
  /**
   * お気に入りだけを並べ替える。List の順は変えない。
   * @param ids - お気に入りの ID。現在のお気に入りを重複なくすべて含む
   * @param workspaceId - 対象のワークスペース
   * @returns ID の集合がお気に入りと一致して保存したか
   * @throws When persistence fails or the workspace no longer exists
   */
  async reorderFavorites(
    ids: string[],
    workspaceId = this.activeId(),
  ): Promise<boolean> {
    return this.updateEntries(workspaceId, (entries) => {
      const favorites = new Set(
        entries.filter((entry) => entry.favorite).map((entry) => entry.id),
      );
      if (
        ids.length !== favorites.size ||
        new Set(ids).size !== ids.length ||
        ids.some((id) => !favorites.has(id))
      )
        return { result: false };
      const rank = new Map(ids.map((id, index) => [id, index]));
      return {
        entries: entries.map((entry) =>
          entry.favorite
            ? { ...entry, favoriteRank: rank.get(entry.id) }
            : entry,
        ),
        result: true,
      };
    });
  }
  /**
   * Sets a workspace entry's favorite state without reordering files.
   * @param id - Entry ID
   * @param favorite - Desired state
   * @param workspaceId - Target workspace
   * @returns Whether the entry was missing, unchanged, or updated
   * @throws When persistence fails or the workspace no longer exists
   */
  async setFavorite(
    id: string,
    favorite: boolean,
    workspaceId = this.activeId(),
  ) {
    return this.updateEntries(workspaceId, (entries) =>
      updateFavorite(entries, id, favorite),
    );
  }
  /**
   * Clears the target workspace without deleting files.
   * @param workspaceId - Target workspace ID
   * @returns Nothing
   * @throws When persistence fails
   */
  async clear(workspaceId = this.activeId()): Promise<void> {
    return this.updateEntries(workspaceId, (entries) => ({
      entries: entries.length ? [] : undefined,
      result: undefined,
    }));
  }
}
