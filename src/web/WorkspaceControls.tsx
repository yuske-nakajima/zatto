import { useState } from "react";
import type { Entry } from "../server/session.js";
import type { WorkspaceState } from "../server/workspace-state.js";
import { rpcCall } from "../shared/rpc-client.js";
import { promptDialog } from "./dialogs.js";
import { confirmRemoval } from "./review-loss.js";
import "./workspace.css";

interface WorkspaceControlsProps {
  state: WorkspaceState | null;
  /** 表示中のワークスペースのファイル。削除で消えるコメントを数える。 */
  entries: readonly Entry[];
  reportError: (message: string | null) => void;
  /** 指定すると、サーバーの選択を変えずにこの画面だけで切り替え、ワークスペースの管理を隠す。 */
  onView?: (id: string) => void;
}

/**
 * Displays workspace selection and named collection management.
 * @param props - Shared workspace state and error reporter
 * @returns Accessible workspace controls
 * @throws Never; request failures are reported in the viewer
 */
export function WorkspaceControls({
  state,
  entries,
  reportError,
  onView,
}: WorkspaceControlsProps) {
  const [pending, setPending] = useState(false);
  if (!state) return null;
  const activeWorkspaceId = state.activeWorkspaceId;
  const current = state.workspaces.find(
    ({ id }) => id === state.activeWorkspaceId,
  );
  async function change(
    action: "create" | "rename" | "activate" | "delete",
    id: string,
    name = "",
  ): Promise<void> {
    setPending(true);
    reportError(null);
    try {
      if (action === "create") {
        const created = await rpcCall("workspaces.create", { name });
        await rpcCall("workspaces.activate", { id: created.id });
      } else if (action === "rename")
        await rpcCall("workspaces.rename", { id, name });
      else if (action === "activate")
        await rpcCall("workspaces.activate", { id });
      else await rpcCall("workspaces.delete", { id });
    } catch {
      reportError("Could not update the workspace.");
    } finally {
      setPending(false);
    }
  }
  async function nameWorkspace(create: boolean): Promise<void> {
    const name = await promptDialog(
      create
        ? {
            title: "New workspace",
            message: "Create and select an empty named workspace.",
            label: "Workspace name",
            confirmLabel: "Create",
            maxLength: 100,
          }
        : {
            title: "Rename workspace",
            message: `Rename “${current?.name}”.`,
            label: "Workspace name",
            confirmLabel: "Rename",
            defaultValue: current?.name,
            maxLength: 100,
          },
    );
    if (name === null) return;
    if (!name.trim() || name.trim().length > 100) {
      reportError("Workspace name must contain 1–100 characters.");
      return;
    }
    void change(create ? "create" : "rename", activeWorkspaceId, name.trim());
  }

  async function removeWorkspace(): Promise<void> {
    const decision = await confirmRemoval({
      ids: entries.map(({ id }) => id),
      title: "Delete workspace",
      question: `Delete workspace “${current?.name}”?`,
      confirmLabel: "Delete",
      alwaysAsk: true,
    });
    if (decision === "cancelled") return;
    if (decision === "failed") {
      reportError("Could not update the workspace.");
      return;
    }
    void change("delete", activeWorkspaceId);
  }

  return (
    <section className="workspace-controls" aria-label="Workspace controls">
      <label htmlFor="workspace-select">Workspace</label>
      <select
        data-status-description={
          onView
            ? "Show another workspace on this device without changing the shared selection."
            : "Switch the shared workspace and restore its files and List order."
        }
        id="workspace-select"
        value={state.activeWorkspaceId}
        disabled={pending}
        onChange={(event) =>
          onView
            ? onView(event.target.value)
            : void change("activate", event.target.value)
        }
      >
        {state.workspaces.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
      {!onView && (
        <div className="workspace-actions">
          <button
            type="button"
            disabled={pending}
            data-status-description="Create and select an empty named workspace."
            onClick={() => void nameWorkspace(true)}
          >
            New workspace
          </button>
          <button
            type="button"
            disabled={pending}
            data-status-description="Rename the selected workspace."
            onClick={() => void nameWorkspace(false)}
          >
            Rename
          </button>
          <button
            type="button"
            disabled={pending || state.workspaces.length < 2}
            data-status-description="Delete this workspace after confirmation; keep its files on disk."
            onClick={() => void removeWorkspace()}
          >
            Delete
          </button>
        </div>
      )}
    </section>
  );
}
