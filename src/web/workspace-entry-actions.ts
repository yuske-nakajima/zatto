import type { Entry } from "../server/session.js";
import { confirmRemoval, fileCount } from "./review-loss.js";
import { requestSessionChange } from "./session-change.js";
import { workspaceParams } from "./workspace-request.js";

interface WorkspaceEntryActionOptions {
  /** Workspace shown in the browser. */
  workspaceId: string | null;
  workspaceName: string;
  entries: readonly Entry[];
  /** Shows a failure, or clears the previous one with null after a success. */
  reportError: (message: string | null) => void;
}

/**
 * Binds entry changes to the workspace currently displayed.
 * @param options - Displayed workspace, its entries, and the error reporter
 * @returns Removal actions that ask before comments are lost, and the favorite toggle
 * @throws Never; request failures are reported to the user
 */
export function workspaceEntryActions({
  workspaceId,
  workspaceName,
  entries,
  reportError,
}: WorkspaceEntryActionOptions) {
  const params = workspaceParams(workspaceId);

  async function removeEntry(id: string): Promise<void> {
    const title = entries.find((entry) => entry.id === id)?.title ?? "the file";
    const decision = await confirmRemoval({
      ids: [id],
      title: "Remove file",
      question: `Remove “${title}” from workspace “${workspaceName}”?`,
      confirmLabel: "Remove",
      alwaysAsk: false,
    });
    if (decision === "cancelled") return;
    const removed =
      decision === "confirmed" &&
      (await requestSessionChange("session.remove", { ...params, id }));
    reportError(removed ? null : "Could not remove the file.");
  }

  async function clearEntries(): Promise<void> {
    if (entries.length === 0) return;
    const decision = await confirmRemoval({
      ids: entries.map(({ id }) => id),
      title: "Remove all files",
      question: `Remove all ${fileCount(entries.length)} from workspace “${workspaceName}”?`,
      confirmLabel: "Remove all",
      alwaysAsk: true,
    });
    if (decision === "cancelled") return;
    const cleared =
      decision === "confirmed" &&
      (await requestSessionChange("session.clear", params));
    reportError(cleared ? null : "Could not remove all files.");
  }

  async function setFavorite(id: string, favorite: boolean): Promise<void> {
    const updated = await requestSessionChange("session.setFavorite", {
      ...params,
      id,
      favorite,
    });
    reportError(updated ? null : "Could not update the favorite.");
  }

  return { removeEntry, clearEntries, setFavorite };
}
