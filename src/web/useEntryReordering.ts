import { type DragEvent, useState } from "react";
import type { Entry } from "../server/session.js";
import { orderedFavorites } from "../shared/favorites.js";
import { prepareEntryDrag } from "./entry-drag.js";
import { moveEntry } from "./file-panel-model.js";
import { requestSessionChange } from "./session-change.js";
import { workspaceParams } from "./workspace-request.js";

interface EntryReorderingOptions {
  workspaceId?: string | null;
  isCurrentWorkspace?: (id: string | null) => boolean;
  entries: Entry[];
  setEntries: React.Dispatch<React.SetStateAction<Entry[]>>;
  setErrorMessage: React.Dispatch<React.SetStateAction<string | null>>;
}

/**
 * Manages entry drag state and persists reordered session entries.
 *
 * @param options - Session entries and state update functions
 * @returns Drag state and event handlers for the file panel
 */
export function useEntryReordering({
  workspaceId,
  isCurrentWorkspace,
  entries,
  setEntries,
  setErrorMessage,
}: EntryReorderingOptions) {
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);

  function handleDragStart(
    event: DragEvent<HTMLButtonElement>,
    id: string,
  ): void {
    prepareEntryDrag(event, id);
    setDraggedId(id);
  }

  function resetDragState(): void {
    setDraggedId(null);
    setDropTargetId(null);
  }

  async function reorderEntries(
    sourceId: string,
    targetId: string,
  ): Promise<void> {
    const previousEntries = entries;
    const reorderedEntries = moveEntry(entries, sourceId, targetId);
    setEntries(reorderedEntries);
    const reordered = await requestSessionChange("session.reorder", {
      ids: reorderedEntries.map((entry) => entry.id),
      ...workspaceParams(workspaceId),
    });
    if (
      !reordered &&
      (!isCurrentWorkspace || isCurrentWorkspace(workspaceId ?? null))
    ) {
      setEntries((current) =>
        current === reorderedEntries ? previousEntries : current,
      );
      setErrorMessage("Could not reorder the files.");
    } else if (reordered) setErrorMessage(null);
  }

  /** お気に入りだけを並べ替える。List の順は変えない。 */
  async function reorderFavorites(
    sourceId: string,
    targetId: string,
  ): Promise<void> {
    const previousEntries = entries;
    const order = moveEntry(orderedFavorites(entries), sourceId, targetId).map(
      (entry) => entry.id,
    );
    const rank = new Map(order.map((id, index) => [id, index]));
    const reorderedEntries = entries.map((entry) =>
      entry.favorite ? { ...entry, favoriteRank: rank.get(entry.id) } : entry,
    );
    setEntries(reorderedEntries);
    const reordered = await requestSessionChange("session.reorderFavorites", {
      ids: order,
      ...workspaceParams(workspaceId),
    });
    if (
      !reordered &&
      (!isCurrentWorkspace || isCurrentWorkspace(workspaceId ?? null))
    ) {
      setEntries((current) =>
        current === reorderedEntries ? previousEntries : current,
      );
      setErrorMessage("Could not reorder the favorites.");
    } else if (reordered) setErrorMessage(null);
  }

  /** ドラッグ中のファイルを、落とした行の位置へ動かす。 */
  function dropOn(
    targetId: string,
    reorder: (sourceId: string, targetId: string) => Promise<void>,
  ): void {
    resetDragState();
    if (draggedId && draggedId !== targetId) void reorder(draggedId, targetId);
  }

  /** 表示中の順で、ファイルを隣の行と入れ替える。 */
  function moveBy(
    id: string,
    offset: -1 | 1,
    view: "list" | "favorites",
  ): void {
    const order = view === "favorites" ? orderedFavorites(entries) : entries;
    const index = order.findIndex((entry) => entry.id === id);
    const target = index < 0 ? undefined : order[index + offset];
    if (!target) return;
    void (view === "favorites" ? reorderFavorites : reorderEntries)(
      id,
      target.id,
    );
  }

  return {
    draggedId,
    dropTargetId,
    handleDragStart,
    setDropTargetId,
    resetDragState,
    dropEntry: (targetId: string) => dropOn(targetId, reorderEntries),
    dropFavorite: (targetId: string) => dropOn(targetId, reorderFavorites),
    moveBy,
  };
}
