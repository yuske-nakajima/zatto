import { rpcCall } from "../shared/rpc-client.js";
import type { DialogTone } from "./DialogFrame.js";
import { confirmDialog } from "./dialogs.js";

/** Outcome of asking before files leave a workspace; `failed` means the comment counts could not be read. */
export type RemovalDecision = "confirmed" | "cancelled" | "failed";

interface RemovalRequest {
  /** Files to remove, or the workspace to empty; its files are read from the server. */
  target: { ids: readonly string[] } | { workspaceId: string | null };
  title: string;
  /** Question shown first, naming the files and the workspace. */
  question: (count: number) => string;
  confirmLabel: string;
  tone?: DialogTone;
  /** Asks even when no comments would be lost. */
  alwaysAsk: boolean;
}

/**
 * Asks before files leave a workspace, because their comment threads are deleted with them.
 * The files and counts are read from the server on every call: the pushed ones are out of date while disconnected.
 * @param request - Files to remove and dialog text
 * @returns Whether the removal may proceed
 * @throws Never
 */
export async function confirmRemoval({
  target,
  title,
  question,
  confirmLabel,
  tone = "danger",
  alwaysAsk,
}: RemovalRequest): Promise<RemovalDecision> {
  let threads = 0;
  let reviewing = 0;
  let ids: readonly string[];
  try {
    const [states, removed] = await Promise.all([
      rpcCall("review.states", {}),
      "ids" in target ? target.ids : readEntryIds(target.workspaceId),
    ]);
    ids = removed;
    const reviewed = new Set(states.reviews.map(({ entryId }) => entryId));
    for (const id of ids) {
      threads +=
        (states.openThreadCounts[id] ?? 0) +
        (states.resolvedThreadCounts[id] ?? 0);
      if (reviewed.has(id)) reviewing += 1;
    }
  } catch {
    return "failed";
  }
  if (!alwaysAsk && threads === 0 && reviewing === 0) return "confirmed";
  const message = [
    question(ids.length),
    threads > 0 &&
      `This also deletes ${threads} comment ${threads === 1 ? "thread" : "threads"}, which cannot be restored.`,
    reviewing > 0 &&
      (ids.length === 1
        ? "The file is under review."
        : `${reviewing} of the files ${reviewing === 1 ? "is" : "are"} under review.`),
    "Files on disk are kept.",
  ]
    .filter(Boolean)
    .join(" ");
  return (await confirmDialog({ title, message, confirmLabel, tone }))
    ? "confirmed"
    : "cancelled";
}

async function readEntryIds(workspaceId: string | null): Promise<string[]> {
  const { entries } = await rpcCall("workspaces.get", {
    id: workspaceId ?? "",
  });
  return entries.map(({ id }) => id);
}

/** Formats a file count for dialog text. */
export function fileCount(count: number): string {
  return `${count} ${count === 1 ? "file" : "files"}`;
}
