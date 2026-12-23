import { useEffect, useState } from "react";
import type { Entry } from "../server/session.js";
import {
  buildDirectoryTree,
  collectDirectoryEntryIds,
  type DirectoryTreeNode,
  directoryContainsEntry,
} from "./directory-tree-model.js";
import {
  readCollapsedDirectoryPaths,
  storeCollapsedDirectoryPaths,
} from "./directory-tree-preferences.js";
import { EntryRow } from "./EntryRow.js";
import { MoreGlyph } from "./glyphs.js";
import { Icon } from "./icons.js";
import { Menu } from "./Menu.js";
import {
  directoryRowKey,
  entryRowKey,
  rowButtonProps,
  useRowNavigation,
} from "./useRowNavigation.js";

interface DirectoryTreeProps {
  entries: Entry[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onCopyPath: (path: string) => void;
  onRemove: (id: string) => void;
  onFavorite?: (id: string, favorite: boolean) => Promise<void>;
  onRemoveEntries: (ids: string[]) => void;
}

type DirectoryBranchProps = Omit<DirectoryTreeProps, "entries"> & {
  node: DirectoryTreeNode;
  collapsedDirectories: Set<string>;
  tabStopKey: string | null;
  isRoot?: boolean;
  onToggle: (directory: string) => void;
};

export function DirectoryTree({
  entries,
  selectedId,
  onSelect,
  onCopyPath,
  onRemove,
  onFavorite,
  onRemoveEntries,
}: DirectoryTreeProps) {
  const [collapsedDirectories, setCollapsedDirectories] = useState<Set<string>>(
    readCollapsedDirectoryPaths,
  );
  useEffect(
    () => storeCollapsedDirectoryPaths(collapsedDirectories),
    [collapsedDirectories],
  );

  function toggleDirectory(directory: string): void {
    setCollapsedDirectories((current) => {
      const next = new Set(current);
      if (next.has(directory)) {
        next.delete(directory);
      } else {
        next.add(directory);
      }
      return next;
    });
  }

  const tree = buildDirectoryTree(entries);
  const { tabStopKey, listProps } = useRowNavigation(
    tree.flatMap((node) => visibleRowKeys(node, collapsedDirectories)),
    selectedId,
  );

  return (
    <nav className="entry-list" aria-label="Files by folder">
      <ul className="directory-tree" {...listProps}>
        {tree.map((node) => (
          <DirectoryBranch
            key={node.directory}
            node={node}
            selectedId={selectedId}
            collapsedDirectories={collapsedDirectories}
            tabStopKey={tabStopKey}
            isRoot
            onToggle={toggleDirectory}
            onSelect={onSelect}
            onCopyPath={onCopyPath}
            onRemove={onRemove}
            onFavorite={onFavorite}
            onRemoveEntries={onRemoveEntries}
          />
        ))}
      </ul>
    </nav>
  );
}

function visibleRowKeys(
  node: DirectoryTreeNode,
  collapsedDirectories: ReadonlySet<string>,
): string[] {
  const key = directoryRowKey(node.directory);
  if (collapsedDirectories.has(node.directory)) return [key];
  return [
    key,
    ...node.entries.map(({ id }) => entryRowKey(id)),
    ...node.children.flatMap((child) =>
      visibleRowKeys(child, collapsedDirectories),
    ),
  ];
}

function DirectoryBranch({
  node,
  selectedId,
  collapsedDirectories,
  tabStopKey,
  isRoot = false,
  onToggle,
  onSelect,
  onCopyPath,
  onRemove,
  onFavorite,
  onRemoveEntries,
}: DirectoryBranchProps) {
  const isExpanded = !collapsedDirectories.has(node.directory);
  const containsSelection = directoryContainsEntry(node, selectedId);
  const entryIds = collectDirectoryEntryIds(node);
  const isTabStop = tabStopKey === directoryRowKey(node.directory);
  const toggleLabel = `${isExpanded ? "Collapse" : "Expand"} directory ${node.directory}`;
  const branchClassName = [
    "directory-branch",
    isRoot && "directory-branch--root",
    containsSelection && !isExpanded && "directory-branch--collapsed-selection",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <li className={branchClassName}>
      <div className="directory-heading" data-row>
        <button
          {...rowButtonProps(directoryRowKey(node.directory), isTabStop)}
          className="directory-toggle"
          data-status-description="Expand or collapse this folder."
          type="button"
          aria-label={toggleLabel}
          aria-expanded={isExpanded}
          onClick={() => onToggle(node.directory)}
        >
          <Icon name={isExpanded ? "chevronDown" : "chevronRight"} size={12} />
          <Icon name="folder" size={14} />
          <strong>{node.name}</strong>
          <span className="directory-entry-count">({entryIds.length})</span>
        </button>
        <Menu
          className="directory-actions"
          isTabStop={isTabStop}
          label={`Actions for folder ${node.directory}`}
          description="Copy the path of this folder or remove its files."
          glyph={<MoreGlyph />}
          items={[
            {
              label: "Copy path",
              description: "Copy this folder path.",
              onSelect: () => onCopyPath(node.directory),
            },
            {
              label: "Remove files in folder…",
              description:
                "Remove files in this folder and its subfolders from the workspace; keep them on disk.",
              onSelect: () => onRemoveEntries(entryIds),
            },
          ]}
        />
      </div>
      {isExpanded && (
        <ul className="directory-children">
          {node.entries.map((entry) => (
            <EntryRow
              grouped
              entry={entry}
              isSelected={entry.id === selectedId}
              isTabStop={tabStopKey === entryRowKey(entry.id)}
              key={entry.id}
              onSelect={onSelect}
              onCopyPath={onCopyPath}
              onRemove={onRemove}
              onFavorite={onFavorite}
            />
          ))}
          {node.children.map((child) => (
            <DirectoryBranch
              key={child.directory}
              node={child}
              selectedId={selectedId}
              collapsedDirectories={collapsedDirectories}
              tabStopKey={tabStopKey}
              onToggle={onToggle}
              onSelect={onSelect}
              onCopyPath={onCopyPath}
              onRemove={onRemove}
              onFavorite={onFavorite}
              onRemoveEntries={onRemoveEntries}
            />
          ))}
        </ul>
      )}
    </li>
  );
}
