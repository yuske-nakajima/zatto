import { useState } from "react";
import { ChoiceDialog } from "./ChoiceDialog.js";
import { PlusGlyph } from "./glyphs.js";
import { Menu } from "./Menu.js";
import type {
  DirectoryPickerMode,
  NativePickerPending,
} from "./useNativeEntryPicker.js";

export interface AddEntryControlsProps {
  canPickFiles: boolean;
  canPickDirectory: boolean;
  pending: NativePickerPending;
  onPickFiles: () => void;
  onPickDirectory: (mode: DirectoryPickerMode) => void;
}

/**
 * Renders the menu for adding HTML and Markdown files and folders.
 *
 * @param props - Picker availability, pending state, and picker callbacks
 * @returns The menu and the folder scope dialog, or nothing where no picker can open
 */
export function AddEntryControls({
  canPickFiles,
  canPickDirectory,
  pending,
  onPickFiles,
  onPickDirectory,
}: AddEntryControlsProps) {
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const isPending = pending !== null;
  if (!canPickFiles && !canPickDirectory) return null;

  return (
    <>
      <Menu
        label="Add files"
        description="Add HTML or Markdown files to this workspace."
        glyph={<PlusGlyph />}
        busyLabel={isPending ? "Opening…" : null}
        items={[
          {
            label: "Add files…",
            description: "Add HTML or Markdown files to this workspace.",
            disabled: isPending || !canPickFiles,
            onSelect: onPickFiles,
          },
          {
            label: "Add folder…",
            description:
              "Add the HTML or Markdown files of a folder to this workspace.",
            disabled: isPending || !canPickDirectory,
            onSelect: () => setIsDialogOpen(true),
          },
        ]}
      />
      {isDialogOpen && (
        <ChoiceDialog
          title="Add HTML or Markdown files from a folder"
          description="Choose how deeply zatto should look inside the selected folder."
          options={DIRECTORY_SCOPE_OPTIONS}
          confirmLabel="Choose folder"
          onConfirm={(mode) => {
            setIsDialogOpen(false);
            if (!isPending) onPickDirectory(mode);
          }}
          onCancel={() => setIsDialogOpen(false)}
        />
      )}
    </>
  );
}

const DIRECTORY_SCOPE_OPTIONS = [
  {
    value: "direct",
    label: "Direct children",
    description:
      "Add HTML and Markdown files directly inside the selected folder.",
  },
  {
    value: "recursive",
    label: "Entire folder tree",
    description:
      "Add HTML and Markdown files in the selected folder and its subfolders.",
  },
] as const;
