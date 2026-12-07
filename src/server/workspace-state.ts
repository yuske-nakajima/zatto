import { realpath } from "node:fs/promises";
import path from "node:path";
import type { Entry } from "./session.js";

/** Identifies a named collection of files. */
export interface WorkspaceSummary {
  id: string;
  name: string;
}
/** Workspace selection and names shared by connected clients. */
export interface WorkspaceState {
  activeWorkspaceId: string;
  workspaces: WorkspaceSummary[];
}
/** Persisted workspace with its ordered file entries. */
export interface Workspace extends WorkspaceSummary {
  entries: Entry[];
  /** 何を置くワークスペースかの説明。振り分けを判断する LLM が読む。 */
  description?: string;
  /** 紐づけたディレクトリーの絶対パス。配下のファイルは指定なしの登録でこのワークスペースへ入る。 */
  directories?: string[];
}
/** ワークスペースをまたぐ振り分けの設定。 */
export interface RoutingSettings {
  /** 振り分けの方針。MCP の接続時に LLM へ渡す。 */
  guide?: string;
  /** 紐づけの提案を最後に返した時刻（ミリ秒）。提案の間隔を空けるために使う。 */
  suggestedAt?: number;
}
/** Versioned durable workspace document. */
export interface WorkspaceDocument {
  version: 2;
  activeWorkspaceId: string;
  workspaces: Workspace[];
  routing?: RoutingSettings;
}
/** 振り分けの文字数と紐づけの上限。 */
export const ROUTING_LIMITS = {
  guideLength: 2000,
  descriptionLength: 1000,
  directoriesPerWorkspace: 50,
  directoryLength: 1000,
} as const;
/** A rejected workspace operation that callers can report as a conflict. */
export class WorkspaceError extends Error {}

/**
 * Validates and trims a user-facing workspace name.
 * @param value - Requested name
 * @returns A nonempty name with at most 100 characters
 * @throws WorkspaceError for invalid names
 */
export function workspaceName(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > 100) {
    throw new WorkspaceError("Workspace name must contain 1–100 characters.");
  }
  return value.trim();
}

/**
 * Reads a workspace document or migrates the single-session representation.
 * @param value - Parsed JSON
 * @returns Validated workspace document
 * @throws WorkspaceError if the stored structure is invalid
 */
export function parseWorkspaceDocument(value: unknown): WorkspaceDocument {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new WorkspaceError("Invalid workspace document.");
  const candidate = value as Partial<WorkspaceDocument> & { entries?: unknown };
  const workspaces =
    candidate.version === undefined
      ? [{ id: "default", name: "Default", entries: candidate.entries ?? [] }]
      : candidate.workspaces;
  const activeWorkspaceId =
    candidate.version === undefined ? "default" : candidate.activeWorkspaceId;
  if (
    (candidate.version !== undefined && candidate.version !== 2) ||
    (candidate.version === undefined &&
      (candidate.workspaces !== undefined ||
        candidate.activeWorkspaceId !== undefined)) ||
    !Array.isArray(workspaces) ||
    !workspaces.length
  ) {
    throw new WorkspaceError("Invalid workspace document.");
  }
  const ids = new Set<string>();
  for (const workspace of workspaces) {
    if (
      !workspace ||
      typeof workspace.id !== "string" ||
      !workspace.id ||
      ids.has(workspace.id)
    )
      throw new WorkspaceError("Invalid workspace identifier.");
    ids.add(workspace.id);
    workspaceName(workspace.name);
    const { description, directories } = workspace as Partial<Workspace>;
    if (
      (description !== undefined && typeof description !== "string") ||
      (directories !== undefined &&
        (!Array.isArray(directories) ||
          directories.some(
            (directory: unknown) =>
              typeof directory !== "string" || !path.isAbsolute(directory),
          )))
    )
      throw new WorkspaceError("Invalid workspace routing.");
    if (
      !Array.isArray(workspace.entries) ||
      workspace.entries.some(
        (entry: Entry) =>
          !entry ||
          typeof entry.id !== "string" ||
          !entry.id ||
          typeof entry.absPath !== "string" ||
          !entry.absPath ||
          typeof entry.title !== "string" ||
          typeof entry.addedAt !== "number" ||
          !Number.isFinite(entry.addedAt) ||
          (entry.favorite !== undefined &&
            typeof entry.favorite !== "boolean") ||
          (entry.favoriteRank !== undefined &&
            (typeof entry.favoriteRank !== "number" ||
              !Number.isFinite(entry.favoriteRank))),
      )
    )
      throw new WorkspaceError("Invalid workspace entries.");
    const entryIds = workspace.entries.map((entry: Entry) => entry.id);
    const entryPaths = workspace.entries.map((entry: Entry) => entry.absPath);
    if (
      new Set(entryIds).size !== entryIds.length ||
      new Set(entryPaths).size !== entryPaths.length
    )
      throw new WorkspaceError("Duplicate workspace entries.");
  }
  if (typeof activeWorkspaceId !== "string" || !ids.has(activeWorkspaceId))
    throw new WorkspaceError("Invalid active workspace.");
  const routing = candidate.routing;
  if (
    routing !== undefined &&
    (!routing ||
      typeof routing !== "object" ||
      Array.isArray(routing) ||
      (routing.guide !== undefined && typeof routing.guide !== "string") ||
      (routing.suggestedAt !== undefined &&
        (typeof routing.suggestedAt !== "number" ||
          !Number.isFinite(routing.suggestedAt))))
  )
    throw new WorkspaceError("Invalid routing settings.");
  return {
    version: 2,
    activeWorkspaceId,
    workspaces: workspaces as Workspace[],
    ...(routing ? { routing } : {}),
  };
}

/**
 * シンボリックリンクを解いた絶対パスを返す。紐づけと照合の両方に使い、リンク経由のパスでも一致させる。
 * 存在しない末尾は、存在する最も深い祖先を解いたうえで付け直す。
 * @param target - 絶対パス
 * @returns 実体の絶対パス
 */
export async function canonicalPath(target: string): Promise<string> {
  const resolved = path.resolve(target);
  try {
    return await realpath(resolved);
  } catch {
    const parent = path.dirname(resolved);
    if (parent === resolved) return resolved;
    return path.join(await canonicalPath(parent), path.basename(resolved));
  }
}

/**
 * 紐づけるディレクトリーを実体の絶対パスに正規化し、重複を除く。
 * @param values - 指定されたディレクトリー
 * @returns 正規化したディレクトリー
 * @throws WorkspaceError 相対パス、または正規化した後に長すぎるパス
 */
export async function routingDirectories(values: string[]): Promise<string[]> {
  if (values.some((value) => !path.isAbsolute(value)))
    throw new WorkspaceError("Directories must be absolute paths.");
  const directories = [
    ...new Set(await Promise.all(values.map(canonicalPath))),
  ];
  if (
    directories.some(
      (directory) => directory.length > ROUTING_LIMITS.directoryLength,
    )
  )
    throw new WorkspaceError(
      `Directories must contain at most ${ROUTING_LIMITS.directoryLength} characters.`,
    );
  return directories;
}

/** 振り分け先を決めた根拠。 */
export type RouteReason = "directory" | "workingDirectory" | "selected";
/** 紐づけの提案を返す最短の間隔。 */
export const ROUTING_SUGGESTION_INTERVAL_MS = 24 * 60 * 60 * 1000;
/** ワークスペースごとの振り分けの設定。 */
export interface WorkspaceRouting extends WorkspaceSummary {
  description: string | null;
  directories: string[];
}
/** 振り分けの方針と、全ワークスペースの設定。 */
export interface RoutingState {
  guide: string | null;
  workspaces: WorkspaceRouting[];
}
/** 振り分けて登録した 1 パスの結果。 */
export interface RoutedFile {
  path: string;
  workspaceId: string;
  reason: RouteReason;
  status: "added" | "existing" | "missing";
  entry?: Entry;
}
/** 振り分けた登録の結果。 */
export interface RoutedAddition {
  activeWorkspaceId: string;
  /** 振り分けの方針。接続時に読めなかった LLM にも届ける。 */
  guide: string | null;
  /** files に現れる登録先のワークスペース。 */
  workspaces: WorkspaceSummary[];
  files: RoutedFile[];
  /** どこにも紐づいていないディレクトリー。提案の間隔が空いたときだけ返す。 */
  suggestion: { directories: string[] } | null;
}

/**
 * パスを、紐づけたディレクトリーのうち最も深いものを持つワークスペースへ対応させる。
 * @param workspaces - 表示順のワークスペース
 * @param target - 絶対パス
 * @returns 対応するワークスペースの ID。どれにも当たらなければ undefined
 */
export function linkedWorkspace(
  workspaces: Workspace[],
  target: string,
): string | undefined {
  let best: { id: string; depth: number } | undefined;
  for (const workspace of workspaces) {
    for (const directory of workspace.directories ?? []) {
      const relative = path.relative(directory, target);
      if (
        relative === ".." ||
        relative.startsWith(`..${path.sep}`) ||
        path.isAbsolute(relative)
      )
        continue;
      const depth = directory.length;
      // 同じ深さなら表示順で先のワークスペースを優先する
      if (!best || depth > best.depth) best = { id: workspace.id, depth };
    }
  }
  return best?.id;
}
