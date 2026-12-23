import { confirmRemoval, fileCount } from "./review-loss.js";
import { requestSessionChange } from "./session-change.js";
import { workspaceParams } from "./workspace-request.js";

interface FolderRemovalOptions {
  /** Shows a failure, or clears the previous one with null after a success. */
  reportError: (message: string | null) => void;
  workspaceId?: string | null;
  workspaceName: string;
}

/**
 * Creates an action that confirms and removes folder entries from the displayed workspace.
 *
 * @param options - Displayed workspace and the error reporter
 * @returns An action accepting entry IDs collected from a directory subtree
 */
export function createFolderSessionRemover({
  reportError,
  workspaceId,
  workspaceName,
}: FolderRemovalOptions): (ids: string[]) => Promise<void> {
  return async (ids) => {
    if (ids.length === 0) return;
    const decision = await confirmRemoval({
      target: { ids },
      title: "Remove files",
      question: (count) =>
        `Remove ${fileCount(count)} from workspace “${workspaceName}”?`,
      confirmLabel: "Remove",
      alwaysAsk: true,
    });
    if (decision === "cancelled") return;
    const removed =
      decision === "confirmed" &&
      (await requestSessionChange("session.removeMany", {
        ids,
        ...workspaceParams(workspaceId),
      }));
    reportError(removed ? null : "Could not remove the files.");
  };
}
