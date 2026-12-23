import type { DragEvent, ReactNode, RefObject } from "react";
import type { Entry } from "../server/session.js";
import { orderedFavorites } from "../shared/favorites.js";
import { DirectoryTree } from "./DirectoryTree.js";
import { EntryRow } from "./EntryRow.js";
import { FilePanelHeader } from "./FilePanelHeader.js";
import { FilePanelViews } from "./FilePanelViews.js";
import type { FilePanelView } from "./file-panel-model.js";
import { useRemoteAccess } from "./remote-access.js";
import { entryRowKey, useRowNavigation } from "./useRowNavigation.js";

interface FilePanelProps {
  workspaceControls?: ReactNode;
  entries: Entry[];
  selectedId: string | null;
  view: FilePanelView;
  draggedId: string | null;
  dropTargetId: string | null;
  isSearchVisible: boolean;
  hasSearchState: boolean;
  searchButtonRef: RefObject<HTMLButtonElement | null>;
  onViewChange: (view: FilePanelView) => void;
  onSelect: (id: string) => void;
  onCopyPath: (path: string) => void;
  onRemove: (id: string) => void;
  onFavorite?: (id: string, favorite: boolean) => Promise<void>;
  onRemoveEntries: (ids: string[]) => void;
  onDragStart: (event: DragEvent<HTMLButtonElement>, id: string) => void;
  onDragEnter: (id: string) => void;
  onDragEnd: () => void;
  onDrop: (id: string) => void;
  /** Favorites で落としたときに、お気に入りの順を並べ替える。 */
  onDropFavorite: (id: string) => void;
  /** 表示中の順で、ファイルを 1 つ上 (-1) か下 (1) へ動かす。 */
  onMove: (id: string, offset: -1 | 1, view: "list" | "favorites") => void;
  onOpenSearch: () => void;
}

export function FilePanel({
  workspaceControls,
  entries,
  selectedId,
  view: requestedView,
  draggedId,
  dropTargetId,
  isSearchVisible,
  hasSearchState,
  searchButtonRef,
  onViewChange,
  onSelect,
  onCopyPath,
  onRemove,
  onFavorite,
  onRemoveEntries,
  onDragStart,
  onDragEnter,
  onDragEnd,
  onDrop,
  onDropFavorite,
  onMove,
  onOpenSearch,
}: FilePanelProps) {
  const isRemote = useRemoteAccess();
  // 外の端末ではフォルダの構造を見せないため、Folders を List として表示する
  const view =
    isRemote && requestedView === "directories" ? "list" : requestedView;
  // Favorites は List とは別の順で並べ替える
  const canReorder = (view === "list" || view === "favorites") && !isRemote;
  const visibleEntries =
    view === "favorites" ? orderedFavorites(entries) : entries;
  const rowNavigation = useRowNavigation(
    visibleEntries.map(({ id }) => entryRowKey(id)),
    selectedId,
  );
  const handleDrop = view === "favorites" ? onDropFavorite : onDrop;
  return (
    <aside className="sidebar">
      <FilePanelHeader fileCount={entries.length} />
      {workspaceControls}
      <FilePanelViews
        view={view}
        onViewChange={onViewChange}
        isSearchVisible={isSearchVisible}
        hasSearchState={hasSearchState}
        searchButtonRef={searchButtonRef}
        onOpenSearch={onOpenSearch}
      />
      <div className="sidebar-scroll-region">
        {view !== "directories" ? (
          <ol
            className="entry-list"
            aria-label={view === "favorites" ? "Favorite files" : "Files"}
            {...rowNavigation.listProps}
          >
            {visibleEntries.map((entry, index) => (
              <EntryRow
                entry={entry}
                isSelected={entry.id === selectedId}
                isTabStop={rowNavigation.tabStopKey === entryRowKey(entry.id)}
                isDragging={canReorder && entry.id === draggedId}
                isDropTarget={canReorder && entry.id === dropTargetId}
                key={entry.id}
                onSelect={onSelect}
                onCopyPath={onCopyPath}
                onRemove={onRemove}
                onFavorite={onFavorite}
                move={
                  canReorder
                    ? {
                        canMoveUp: index > 0,
                        canMoveDown: index < visibleEntries.length - 1,
                        onMove: (offset) => onMove(entry.id, offset, view),
                      }
                    : undefined
                }
                onDragStart={canReorder ? onDragStart : undefined}
                onDragEnter={canReorder ? onDragEnter : undefined}
                onDragEnd={onDragEnd}
                onDrop={canReorder ? handleDrop : undefined}
              />
            ))}
          </ol>
        ) : (
          <DirectoryTree
            entries={entries}
            selectedId={selectedId}
            onSelect={onSelect}
            onCopyPath={onCopyPath}
            onRemove={onRemove}
            onFavorite={onFavorite}
            onRemoveEntries={onRemoveEntries}
          />
        )}
        {view === "favorites" && visibleEntries.length === 0 && (
          <div className="empty-list">
            <p>No favorites in this workspace.</p>
            <p>Star files in List or Folders to find them here.</p>
          </div>
        )}
        {view !== "favorites" && entries.length === 0 && (
          <div className="empty-list">
            {isRemote ? (
              <p>No files in this workspace.</p>
            ) : (
              <>
                <p>Add HTML or Markdown files from the CLI</p>
                <code>zatto page.html</code>
              </>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
