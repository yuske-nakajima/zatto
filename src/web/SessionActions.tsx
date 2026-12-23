import { type ChangeEvent, type ReactNode, useRef, useState } from "react";
import { ChoiceDialog } from "./ChoiceDialog.js";
import type { MenuItem } from "./Menu.js";
import type {
  SessionExportOrder,
  SessionImportMode,
  SessionTransferPending,
} from "./useSessionTransfer.js";

export interface SessionActionsOptions {
  pending: SessionTransferPending;
  onImport: (file: File, mode: SessionImportMode) => Promise<void>;
  onExport: (order: SessionExportOrder) => void;
}

/**
 * Builds the menu items for importing and exporting a workspace, with the dialogs they open.
 *
 * @param options - Transfer state and workspace file callbacks
 * @returns Menu items, and the dialogs and file input to render next to the menu
 */
export function useSessionActions({
  pending,
  onImport,
  onExport,
}: SessionActionsOptions): { items: MenuItem[]; dialogs: ReactNode } {
  const [dialog, setDialog] = useState<
    { kind: "import"; file: File } | { kind: "export" } | null
  >(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const isPending = pending !== null;
  const closeDialog = () => setDialog(null);

  function importSelectedFile(event: ChangeEvent<HTMLInputElement>): void {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (file && !dialog && !isPending) setDialog({ kind: "import", file });
    input.value = "";
  }

  return {
    items: [
      {
        label: "Import…",
        description:
          "Add or replace the files of this workspace from a JSON file.",
        disabled: isPending,
        onSelect: () => inputRef.current?.click(),
      },
      {
        label: "Export…",
        description: "Download the file list of this workspace as a JSON file.",
        disabled: isPending,
        onSelect: () => setDialog({ kind: "export" }),
      },
    ],
    dialogs: (
      <>
        <input
          ref={inputRef}
          className="visually-hidden"
          type="file"
          accept=".json,application/json"
          aria-label="Import workspace file"
          tabIndex={-1}
          disabled={isPending}
          onChange={importSelectedFile}
        />
        {dialog?.kind === "import" && (
          <ChoiceDialog
            title="Import workspace"
            description="Choose how to add the files listed in the selected JSON file."
            options={IMPORT_OPTIONS}
            confirmLabel="Import"
            onConfirm={(mode) => {
              closeDialog();
              void onImport(dialog.file, mode);
            }}
            onCancel={closeDialog}
          />
        )}
        {dialog?.kind === "export" && (
          <ChoiceDialog
            title="Export workspace"
            description="The exported file contains absolute paths and local information. Do not share it. Choose the file order."
            options={EXPORT_OPTIONS}
            confirmLabel="Export"
            onConfirm={(order) => {
              closeDialog();
              onExport(order);
            }}
            onCancel={closeDialog}
          />
        )}
      </>
    ),
  };
}

const IMPORT_OPTIONS = [
  { value: "replace", label: "Replace current list" },
  { value: "merge", label: "Merge with current list" },
] as const;

const EXPORT_OPTIONS = [
  { value: "keep", label: "Keep current order" },
  { value: "sort", label: "Sort by path" },
] as const;
