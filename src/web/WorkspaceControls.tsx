import { useState } from "react";
import type { WorkspaceState } from "../server/workspace-state.js";
import { rpcCall } from "../shared/rpc-client.js";
import {
  AddEntryControls,
  type AddEntryControlsProps,
} from "./AddEntryControls.js";
import { promptDialog } from "./dialogs.js";
import { MoreGlyph } from "./glyphs.js";
import { Menu } from "./Menu.js";
import { confirmRemoval } from "./review-loss.js";
import {
  type SessionActionsOptions,
  useSessionActions,
} from "./SessionActions.js";
import "./workspace.css";

interface WorkspaceControlsProps {
  state: WorkspaceState | null;
  /** 外すファイルがなければ true。 */
  isEmpty: boolean;
  reportError: (message: string | null) => void;
  /** 指定すると、サーバーの選択を変えずにこの画面だけで切り替え、ワークスペースの管理を隠す。 */
  onView?: (id: string) => void;
  transfer: SessionActionsOptions;
  add: AddEntryControlsProps;
  /** Favorites では、見えていないファイルまで外れるため押せなくする。 */
  isFavoritesView?: boolean;
  onClear: () => void;
}

/**
 * Displays workspace selection and named collection management.
 * @param props - Shared workspace state and error reporter
 * @returns Accessible workspace controls
 * @throws Never; request failures are reported in the viewer
 */
export function WorkspaceControls({
  state,
  isEmpty,
  reportError,
  onView,
  transfer,
  add,
  isFavoritesView = false,
  onClear,
}: WorkspaceControlsProps) {
  const [pending, setPending] = useState(false);
  const sessionActions = useSessionActions(transfer);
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
      target: { workspaceId: activeWorkspaceId },
      title: "Delete workspace",
      question: () => `Delete workspace “${current?.name}”?`,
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
      <label className="visually-hidden" htmlFor="workspace-select">
        Workspace
      </label>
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
        <>
          <Menu
            label="Workspace actions"
            description="Manage, import, or export this workspace."
            glyph={<MoreGlyph />}
            busyLabel={transfer.pending && TRANSFER_LABELS[transfer.pending]}
            items={[
              {
                label: "New workspace…",
                description: "Create and select an empty named workspace.",
                disabled: pending,
                onSelect: () => void nameWorkspace(true),
              },
              {
                label: "Rename…",
                description: "Rename the selected workspace.",
                disabled: pending,
                onSelect: () => void nameWorkspace(false),
              },
              ...sessionActions.items,
              {
                label: "Remove all files…",
                description: isFavoritesView
                  ? "Switch to List or Folders to remove all files."
                  : "Remove all files from this workspace; keep them on disk.",
                disabled: isEmpty || isFavoritesView,
                onSelect: onClear,
              },
              {
                label: "Delete workspace…",
                description:
                  "Delete this workspace after confirmation; keep its files on disk.",
                disabled: pending || state.workspaces.length < 2,
                onSelect: () => void removeWorkspace(),
              },
            ]}
          />
          <AddEntryControls {...add} />
          {sessionActions.dialogs}
        </>
      )}
    </section>
  );
}

const TRANSFER_LABELS = { import: "Importing…", export: "Exporting…" } as const;
