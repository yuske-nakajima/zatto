import { useEffect, useEffectEvent, useState } from "react";
import type { ServerMessage } from "../shared/protocol.js";
import { rpcCall } from "../shared/rpc-client.js";
import { AppViewer } from "./AppViewer.js";
import { CopyFeedbackMessage } from "./CopyFeedbackMessage.js";
import { DialogHost } from "./dialogs.js";
import { ErrorNotice } from "./ErrorNotice.js";
import { FilePanel } from "./FilePanel.js";
import { createFolderSessionRemover } from "./folder-session-removal.js";
import { ResizableLayout } from "./ResizableLayout.js";
import { ReviewStatusBar } from "./ReviewStatusBar.js";
import { RemoteAccessContext } from "./remote-access.js";
import { ReviewFileStatesProvider } from "./review-status-context.js";
import { StatusBarFrame } from "./StatusBarFrame.js";
import type { SearchResultLocator } from "./search-navigation-url.js";
import { subscribeServerMessages } from "./server-messages.js";
import { useAgentContextSync } from "./useAgentContextSync.js";
import { useCopyPath } from "./useCopyPath.js";
import { useDocsNavigation } from "./useDocsNavigation.js";
import { useEntryReordering } from "./useEntryReordering.js";
import { useFilePanelNavigation } from "./useFilePanelNavigation.js";
import { useMarkdownTaskBridge } from "./useMarkdownTaskBridge.js";
import { useNativeEntryPicker } from "./useNativeEntryPicker.js";
import { useReviewThreads } from "./useReviewThreads.js";
import { useSearchNavigation } from "./useSearchNavigation.js";
import { useSessionEntries } from "./useSessionEntries.js";
import { useSessionTransfer } from "./useSessionTransfer.js";
import { WorkspaceControls } from "./WorkspaceControls.js";
import { workspaceEntryActions } from "./workspace-entry-actions.js";

export { buildDirectoryTree } from "./directory-tree-model.js";
export { moveEntry, selectAvailableEntry } from "./file-panel-model.js";
export function App() {
  const { copyFeedback, copyPath, resetCopyFeedback } = useCopyPath();
  const {
    isRemote,
    viewWorkspace,
    workspaceState,
    isCurrentWorkspace,
    entries,
    setEntries,
    selectedId,
    selectEntry: selectSessionEntry,
    reloadVersion,
    recordPreviewLoad,
    searchVersion,
    connectionVersion,
    connection,
    errorMessage,
    setErrorMessage,
    filePicker,
    directoryPicker,
    serverInstanceId,
    isLoaded: isSessionLoaded,
    applyImportedEntries,
  } = useSessionEntries((workspaceChanged) => {
    if (workspaceChanged) {
      search.reset();
      docs.hide();
      entryReordering.resetDragState();
    }
    resetCopyFeedback();
  });
  const workspaceId = workspaceState?.activeWorkspaceId ?? null;
  const workspaceName =
    workspaceState?.workspaces.find(({ id }) => id === workspaceId)?.name ?? "";
  const pickerControl = useNativeEntryPicker({
    workspaceId,
    isCurrentWorkspace,
    fileCapability: filePicker,
    directoryCapability: directoryPicker,
    selectEntry,
    setErrorMessage,
  });
  // 外の端末には LLM との通信を出さないため、レビューの取得もしない
  const review = useReviewThreads(
    isRemote ? null : workspaceId,
    selectedId,
    setErrorMessage,
    connectionVersion,
  );
  const [requestedThreadId, setRequestedThreadId] = useState<string | null>(
    null,
  );
  const [panelRequest, setPanelRequest] = useState(0);
  useMarkdownTaskBridge({
    workspaceId: isRemote ? null : workspaceId,
    selectedEntryId: selectedId,
    setErrorMessage,
  });
  const search = useSearchNavigation(
    searchVersion,
    isRemote ? (workspaceId ?? undefined) : undefined,
  );
  const docs = useDocsNavigation();
  const filePanel = useFilePanelNavigation(search.flushHistory);
  const isPreviewCovered = filePanel.isNarrow && filePanel.isVisible;
  const entryReordering = useEntryReordering({
    workspaceId,
    isCurrentWorkspace,
    entries,
    setEntries,
    setErrorMessage,
  });
  const sessionTransfer = useSessionTransfer({
    workspaceId,
    workspaceName,
    isCurrentWorkspace,
    instanceId: serverInstanceId,
    applyImportedEntries,
    resetSearch: search.reset,
    setErrorMessage,
  });
  const selectedEntry = entries.find(({ id }) => id === selectedId) ?? null;
  const mainView = docs.isVisible
    ? "docs"
    : search.isVisible
      ? "search"
      : "preview";
  useAgentContextSync({
    workspaceId,
    activeEntryId: selectedEntry?.id ?? null,
    view: mainView,
    enabled: isSessionLoaded && !isRemote,
    connectionVersion,
  });
  function selectEntry(id: string): void {
    resetCopyFeedback();
    search.flushHistory();
    docs.hide();
    const previousUrl = window.location.href;
    selectSessionEntry(id);
    search.showPreview();
    filePanel.showPreviewAfterSelection(
      window.location.href === previousUrl ? "push" : "replace",
    );
  }
  const showRequestedEntry = useEffectEvent((message: ServerMessage) => {
    if (message.type === "viewer:show" && message.workspaceId === workspaceId)
      selectEntry(message.entryId);
  });
  useEffect(
    () => subscribeServerMessages((message) => showRequestedEntry(message)),
    [],
  );
  async function registerLinkedFile(absPath: string): Promise<string | null> {
    if (!workspaceId) return null;
    try {
      const result = await rpcCall("session.add", {
        workspaceId,
        paths: [absPath],
      });
      setErrorMessage(null);
      return result.resolved[0]?.id ?? null;
    } catch {
      setErrorMessage("Could not register the page.");
      return null;
    }
  }
  function selectSearchResult(
    id: string,
    locator: SearchResultLocator | null,
  ): void {
    if (!entries.some((entry) => entry.id === id)) return;
    if (!locator) {
      selectEntry(id);
      return;
    }
    resetCopyFeedback();
    selectSessionEntry(id, "none");
    search.openResult(id, locator);
    filePanel.showPreviewAfterSelection("replace");
  }
  const { removeEntry, clearEntries, setFavorite } = workspaceEntryActions({
    workspaceId,
    workspaceName,
    entries,
    reportError: setErrorMessage,
  });
  function openSearch(): void {
    docs.hide();
    search.open();
  }
  function toggleDocs(): void {
    if (docs.isVisible) {
      docs.close();
      return;
    }
    search.flushHistory();
    search.showPreview();
    docs.open();
  }
  return (
    <RemoteAccessContext.Provider value={isRemote}>
      <ReviewFileStatesProvider value={review.fileStates}>
        <StatusBarFrame
          isDocsVisible={docs.isVisible}
          docsButtonRef={docs.triggerRef}
          onToggleDocs={toggleDocs}
          connection={connection}
          activity={
            isRemote ? null : (
              <ReviewStatusBar
                review={review}
                entries={entries}
                onOpen={(entryId, threadId) => {
                  selectEntry(entryId);
                  setRequestedThreadId(threadId);
                }}
                onOpenComments={(entryId) => {
                  selectEntry(entryId);
                  setPanelRequest((count) => count + 1);
                }}
              />
            )
          }
        >
          <ResizableLayout
            isFilePanelVisible={filePanel.isVisible}
            isMainViewRequested={search.isVisible || docs.isVisible}
            notice={
              <>
                <ErrorNotice
                  message={errorMessage}
                  onDismiss={() => setErrorMessage(null)}
                />
                {isPreviewCovered && (
                  <CopyFeedbackMessage feedback={copyFeedback} />
                )}
              </>
            }
            filePanel={
              // 狭い画面では、一覧に戻ったときにスクロール位置が残るよう、隠している間も描画する
              filePanel.isVisible || filePanel.isNarrow ? (
                <FilePanel
                  workspaceControls={
                    <WorkspaceControls
                      state={workspaceState}
                      isEmpty={entries.length === 0}
                      reportError={setErrorMessage}
                      onView={isRemote ? viewWorkspace : undefined}
                      transfer={{
                        pending: sessionTransfer.pending,
                        onImport: sessionTransfer.importFile,
                        onExport: sessionTransfer.exportFile,
                      }}
                      add={{
                        canPickFiles: filePicker.available,
                        canPickDirectory: directoryPicker.available,
                        pending: pickerControl.pending,
                        onPickFiles: pickerControl.openFiles,
                        onPickDirectory: pickerControl.openDirectory,
                      }}
                      isFavoritesView={filePanel.view === "favorites"}
                      onClear={clearEntries}
                    />
                  }
                  entries={entries}
                  selectedId={selectedId}
                  view={filePanel.view}
                  draggedId={entryReordering.draggedId}
                  dropTargetId={entryReordering.dropTargetId}
                  isSearchVisible={search.isVisible}
                  hasSearchState={search.hasState}
                  searchButtonRef={search.triggerRef}
                  onViewChange={filePanel.setView}
                  onSelect={selectEntry}
                  onCopyPath={copyPath}
                  onFavorite={setFavorite}
                  onRemove={removeEntry}
                  onRemoveEntries={createFolderSessionRemover({
                    reportError: setErrorMessage,
                    workspaceId,
                    workspaceName,
                  })}
                  onDragStart={entryReordering.handleDragStart}
                  onDragEnter={entryReordering.setDropTargetId}
                  onDragEnd={entryReordering.resetDragState}
                  onDrop={entryReordering.dropEntry}
                  onDropFavorite={entryReordering.dropFavorite}
                  onMove={entryReordering.moveBy}
                  onOpenSearch={openSearch}
                />
              ) : null
            }
            viewer={
              <AppViewer
                search={search}
                docs={docs}
                selectedEntry={selectedEntry}
                reloadVersion={reloadVersion}
                onPreviewLoad={recordPreviewLoad}
                isFilePanelVisible={filePanel.isVisible}
                isCovered={isPreviewCovered}
                copyFeedback={isPreviewCovered ? null : copyFeedback}
                canPickFiles={filePicker.available}
                isFilePickerOpen={pickerControl.isOpen}
                onSelect={selectSearchResult}
                onToggleFilePanel={filePanel.toggleVisibility}
                onCopyPath={copyPath}
                onRemove={removeEntry}
                onPickFiles={pickerControl.openFiles}
                review={isRemote ? undefined : review}
                requestedThreadId={requestedThreadId}
                onRequestedThreadOpened={() => setRequestedThreadId(null)}
                panelRequest={panelRequest}
                linkedPages={{
                  entries,
                  open: selectEntry,
                  register: registerLinkedFile,
                }}
              />
            }
          />
        </StatusBarFrame>
        <DialogHost />
      </ReviewFileStatesProvider>
    </RemoteAccessContext.Provider>
  );
}
