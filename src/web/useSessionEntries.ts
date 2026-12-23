import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { Entry } from "../server/session.js";
import type { WorkspaceState } from "../server/workspace-state.js";
import { RpcHttpError, rpcCall } from "../shared/rpc-client.js";
import {
  type NativePickerCapabilities,
  readNativePickerCapabilities,
} from "./native-picker-capability.js";
import {
  readRemoteWorkspaceId,
  writeRemoteWorkspaceId,
} from "./remote-access.js";
import {
  pushSelectedEntryIdInUrl,
  readSelectedEntryIdFromUrl,
} from "./selected-entry-url.js";
import { publishServerMessage } from "./server-messages.js";
import {
  parseServerMessage,
  resolveSelectedEntryIdAndUpdateUrl,
} from "./session-message.js";
import type { SessionImportMode } from "./useSessionTransfer.js";
import { useViewerSocket } from "./useViewerSocket.js";

const LOAD_FAILURE_MESSAGE = "Could not load the session.";
const WORKSPACE_LOAD_FAILURE_MESSAGE = "Could not load the workspace.";

export function useSessionEntries(
  onSessionUpdate: (workspaceChanged?: boolean) => void,
) {
  const [workspaceState, setWorkspaceState] = useState<WorkspaceState | null>(
    null,
  );
  const workspaceIdRef = useRef<string | null>(null);
  // 外の端末の画面は、サーバーの選択に追従せず、見ているワークスペースを自分で持つ
  const [isRemote, setIsRemote] = useState(false);
  const remoteRef = useRef(false);
  const viewedWorkspaceIdRef = useRef<string | null>(null);
  const socketUpdateRef = useRef(0);
  const sessionRevision = socketUpdateRef.current;
  const workspaceGenerationRef = useRef(0);
  const workspaceGeneration = workspaceGenerationRef.current;
  const applyWorkspace = useEffectEvent(
    (state: Partial<WorkspaceState>): boolean => {
      if (!state.activeWorkspaceId || !state.workspaces) return false;
      const viewed = viewedWorkspaceIdRef.current;
      const shownId =
        remoteRef.current &&
        viewed !== null &&
        state.workspaces.some(({ id }) => id === viewed)
          ? viewed
          : state.activeWorkspaceId;
      if (remoteRef.current) viewedWorkspaceIdRef.current = shownId;
      const changed =
        workspaceIdRef.current !== null && workspaceIdRef.current !== shownId;
      if (changed) workspaceGenerationRef.current += 1;
      workspaceIdRef.current = shownId;
      setWorkspaceState({
        activeWorkspaceId: shownId,
        workspaces: state.workspaces,
      });
      return changed;
    },
  );
  const [entries, setEntries] = useState<Entry[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reloadVersion, setReloadVersion] = useState(0);
  const [searchVersion, setSearchVersion] = useState(0);
  // つなぎ直すたびに増える。サーバーのメモリーにしかない状態を取り直す合図に使う
  const [connectionVersion, setConnectionVersion] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pickerCapabilities, setPickerCapabilities] =
    useState<NativePickerCapabilities>({
      files: { available: false, instanceId: null },
      directory: { available: false, instanceId: null },
    });
  const [serverInstanceId, setServerInstanceId] = useState<string | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);

  function selectEntry(
    id: string,
    historyMode: "push" | "none" = "push",
  ): void {
    setSelectedId(id);
    if (historyMode === "push") {
      pushSelectedEntryIdInUrl(id);
    }
  }

  useEffect(() => {
    let active = true;
    const updateVersion = socketUpdateRef.current;
    rpcCall("session.get", {})
      .then(async (session) => {
        if (session.access === "remote") {
          remoteRef.current = true;
          viewedWorkspaceIdRef.current = readRemoteWorkspaceId();
          setIsRemote(true);
        }
        if (active) {
          if (updateVersion === socketUpdateRef.current) {
            applyWorkspace(session);
            const shownId = workspaceIdRef.current;
            const shownEntries =
              shownId && shownId !== session.activeWorkspaceId
                ? (await rpcCall("workspaces.get", { id: shownId })).entries
                : session.entries;
            if (!active) return;
            setEntries(shownEntries);
            setSelectedId(
              resolveSelectedEntryIdAndUpdateUrl(
                readSelectedEntryIdFromUrl(),
                shownEntries,
              ),
            );
          }
          setPickerCapabilities(readNativePickerCapabilities(session));
          setServerInstanceId(session.serverIdentity?.instanceId ?? null);
          setIsLoaded(true);
        }
      })
      .catch(() => {
        if (active) {
          setErrorMessage(LOAD_FAILURE_MESSAGE);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const restoreSelectedEntryFromUrl = useEffectEvent(() => {
    setSelectedId(
      resolveSelectedEntryIdAndUpdateUrl(readSelectedEntryIdFromUrl(), entries),
    );
  });

  useEffect(() => {
    window.addEventListener("popstate", restoreSelectedEntryFromUrl);
    return () =>
      window.removeEventListener("popstate", restoreSelectedEntryFromUrl);
  }, []);

  function applyImportedEntries(
    importedEntries: Entry[],
    mode: SessionImportMode,
  ): void {
    if (socketUpdateRef.current !== sessionRevision) return;
    onSessionUpdate();
    setEntries(importedEntries);
    setSearchVersion((current) => current + 1);
    if (
      mode === "merge" &&
      selectedId !== null &&
      importedEntries.some(({ id }) => id === selectedId)
    ) {
      return;
    }
    setSelectedId(resolveSelectedEntryIdAndUpdateUrl(null, importedEntries));
  }

  /** Resolves to false when the workspace being viewed could not be loaded. */
  const applySession = useEffectEvent(
    (
      session: { entries: Entry[] } & Partial<WorkspaceState>,
    ): Promise<boolean> => {
      socketUpdateRef.current += 1;
      const workspaceChanged = applyWorkspace(session);
      onSessionUpdate(workspaceChanged);
      setSearchVersion((current) => current + 1);
      // 最初の読み込みが済むまでは、開くファイルの指定が URL にしかない
      const currentId = isLoaded ? selectedId : readSelectedEntryIdFromUrl();
      const requestedId = workspaceChanged ? null : currentId;
      const shownId = workspaceIdRef.current;
      if (
        remoteRef.current &&
        shownId &&
        session.activeWorkspaceId !== undefined &&
        shownId !== session.activeWorkspaceId
      ) {
        // 通知は選択中のワークスペースの中身なので、見ているワークスペースは取り直す
        return showWorkspaceEntries(shownId, requestedId);
      }
      setEntries(session.entries);
      setSelectedId(
        resolveSelectedEntryIdAndUpdateUrl(requestedId, session.entries),
      );
      return Promise.resolve(true);
    },
  );

  const applyingRef = useRef<Promise<boolean>>(Promise.resolve(true));

  function handleSocketMessage(event: MessageEvent): void {
    const message = parseServerMessage(event.data);
    if (!message) {
      return;
    }
    publishServerMessage(message);
    if (message.type === "session:update") {
      applyingRef.current = applySession(message);
      return;
    }
    if (message.type === "file:changed") {
      setSearchVersion((current) => current + 1);
      if (message.id === selectedId) {
        setReloadVersion((current) => current + 1);
      }
    }
  }

  async function showWorkspaceEntries(
    id: string,
    requestedId: string | null,
  ): Promise<boolean> {
    try {
      const workspace = await rpcCall("workspaces.get", { id });
      if (workspaceIdRef.current !== id) return true;
      setEntries(workspace.entries);
      setSelectedId(
        resolveSelectedEntryIdAndUpdateUrl(requestedId, workspace.entries),
      );
      setErrorMessage((current) =>
        current === WORKSPACE_LOAD_FAILURE_MESSAGE ? null : current,
      );
      return true;
    } catch {
      setErrorMessage(WORKSPACE_LOAD_FAILURE_MESSAGE);
      return false;
    }
  }

  /** 外の端末の画面で、サーバーの選択を変えずに見るワークスペースを切り替える。 */
  function viewWorkspace(id: string): void {
    if (!remoteRef.current || workspaceIdRef.current === id) return;
    viewedWorkspaceIdRef.current = id;
    writeRemoteWorkspaceId(id);
    workspaceGenerationRef.current += 1;
    workspaceIdRef.current = id;
    setWorkspaceState((current) =>
      current ? { ...current, activeWorkspaceId: id } : current,
    );
    onSessionUpdate(true);
    setSearchVersion((current) => current + 1);
    void showWorkspaceEntries(id, null);
  }

  /** Reloads what was missed while disconnected, keeping the open file when it is still registered. */
  async function reloadAfterReconnect(): Promise<void> {
    const updateVersion = socketUpdateRef.current;
    const session = await rpcCall("session.get", {});
    if (session.access === "remote" && !remoteRef.current) {
      remoteRef.current = true;
      viewedWorkspaceIdRef.current = readRemoteWorkspaceId();
      setIsRemote(true);
    }
    setPickerCapabilities(readNativePickerCapabilities(session));
    setServerInstanceId(session.serverIdentity?.instanceId ?? null);
    // 待つ間に届いた通知のほうが新しい
    if (updateVersion === socketUpdateRef.current)
      applyingRef.current = applySession(session);
    let applying: Promise<boolean>;
    let isApplied: boolean;
    do {
      applying = applyingRef.current;
      isApplied = await applying;
    } while (applying !== applyingRef.current);
    if (!isApplied) throw new Error("The viewed workspace is out of date");
    setIsLoaded(true);
    setConnectionVersion((current) => current + 1);
    setErrorMessage((current) =>
      current === LOAD_FAILURE_MESSAGE ? null : current,
    );
  }

  /** 外の端末のトークンは、サーバーを起動するたびに替わる。 */
  async function isAccessExpired(): Promise<boolean> {
    if (!remoteRef.current) return false;
    try {
      await rpcCall("session.get", {});
      return false;
    } catch (error) {
      return error instanceof RpcHttpError && error.status === 401;
    }
  }

  const connection = useViewerSocket({
    onMessage: handleSocketMessage,
    onReconnect: reloadAfterReconnect,
    isAccessExpired,
  });

  // WebSocket が切れていてもファイルは読めることがあるため、読めなかったプレビューだけを読み直す
  const isPreviewFailedRef = useRef(false);
  function recordPreviewLoad(isLoaded: boolean): void {
    isPreviewFailedRef.current = !isLoaded;
  }
  useEffect(() => {
    if (connection !== "connected" || !isPreviewFailedRef.current) return;
    isPreviewFailedRef.current = false;
    setReloadVersion((current) => current + 1);
  }, [connection]);

  return {
    isRemote,
    viewWorkspace,
    workspaceState,
    isCurrentWorkspace: (id: string | null) =>
      workspaceIdRef.current === id &&
      workspaceGenerationRef.current === workspaceGeneration,
    entries,
    setEntries,
    selectedId,
    selectEntry,
    reloadVersion,
    recordPreviewLoad,
    searchVersion,
    connectionVersion,
    connection,
    errorMessage,
    setErrorMessage,
    filePicker: pickerCapabilities.files,
    directoryPicker: pickerCapabilities.directory,
    serverInstanceId,
    isLoaded,
    applyImportedEntries,
  };
}
