import { type DragEvent, useId, useState } from "react";
import type { Entry } from "../server/session.js";
import { BubbleIcon, ResolvedBubbleIcon } from "./BubbleIcon.js";
import { FavoriteButton } from "./FavoriteButton.js";
import { fileName } from "./file-panel-model.js";
import { MoreGlyph } from "./glyphs.js";
import { Icon } from "./icons.js";
import { Menu } from "./Menu.js";
import { useRemoteAccess } from "./remote-access.js";
import { useReviewFileState } from "./review-status-context.js";
import { entryRowKey, rowButtonProps } from "./useRowNavigation.js";

interface EntryRowProps {
  entry: Entry;
  isSelected: boolean;
  /** Whether Tab reaches this row; the others are reached with the arrow keys. */
  isTabStop: boolean;
  isDragging?: boolean;
  isDropTarget?: boolean;
  grouped?: boolean;
  onSelect: (id: string) => void;
  onCopyPath: (path: string) => void;
  onRemove: (id: string) => void;
  onFavorite?: (id: string, favorite: boolean) => Promise<void>;
  /** 並べ替えられる表示だけで渡す。 */
  move?: {
    canMoveUp: boolean;
    canMoveDown: boolean;
    onMove: (offset: -1 | 1) => void;
  };
  onDragStart?: (event: DragEvent<HTMLButtonElement>, id: string) => void;
  onDragEnter?: (id: string) => void;
  onDragEnd?: () => void;
  onDrop?: (id: string) => void;
}

interface TooltipState {
  text: string;
  left: number;
  top?: number;
  bottom?: number;
}

/** 2 行のタイトルが入る高さ。画面の下端でこれより狭ければ、行の上に出す。 */
const TOOLTIP_SPACE = 72;

export function EntryRow({
  entry,
  isSelected,
  isTabStop,
  isDragging = false,
  isDropTarget = false,
  grouped = false,
  onSelect,
  onCopyPath,
  onRemove,
  onFavorite,
  move,
  onDragStart,
  onDragEnter,
  onDragEnd,
  onDrop,
}: EntryRowProps) {
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const isRemote = useRemoteAccess();
  const { isReviewing, openThreads, resolvedThreads } = useReviewFileState(
    entry.id,
  );
  const tooltipId = useId();
  const pathDescriptionId = `entry-path-${entry.id}`;
  const draggable = Boolean(onDragStart);
  const rowClassName = [
    "entry-row",
    !draggable && "entry-row--static",
    isSelected && "entry-row--selected",
    isDragging && "entry-row--dragging",
    isDropTarget && !isDragging && "entry-row--drop-target",
    grouped && "entry-row--grouped",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <li
      className={rowClassName}
      data-row
      onDragOver={
        onDrop
          ? (event) => {
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
              onDragEnter?.(entry.id);
            }
          : undefined
      }
      onDrop={
        onDrop
          ? (event) => {
              event.preventDefault();
              void onDrop(entry.id);
            }
          : undefined
      }
    >
      {draggable && (
        <button
          className="entry-drag"
          data-status-description="Drag to reorder this file."
          type="button"
          draggable
          // キーボードでは「…」の Move up と Move down で並べ替える
          tabIndex={-1}
          aria-label={`Reorder ${entry.title}`}
          onDragStart={(event) => onDragStart?.(event, entry.id)}
          onDragEnd={onDragEnd}
        >
          <Icon name={isSelected ? "gripAccent" : "gripDefault"} size={10} />
        </button>
      )}
      <button
        {...rowButtonProps(entryRowKey(entry.id), isTabStop)}
        className="entry-select"
        data-status-description="Open this file in the preview."
        type="button"
        aria-label={`Open ${entry.title}`}
        aria-describedby={`${pathDescriptionId}${tooltip ? ` ${tooltipId}` : ""}`}
        onClick={() => onSelect(entry.id)}
        onFocus={(event) => showTooltip(event.currentTarget, entry.title)}
        onBlur={() => setTooltip(null)}
        onMouseOver={(event) => {
          if (
            event.target instanceof HTMLElement &&
            event.target.dataset.tooltip
          ) {
            showTooltip(event.target, event.target.dataset.tooltip);
          }
        }}
        onMouseOut={() => setTooltip(null)}
      >
        <span className="entry-copy">
          <strong data-tooltip={entry.title}>{entry.title}</strong>
          <small data-tooltip={entry.absPath}>{fileName(entry.absPath)}</small>
          {(isReviewing || openThreads > 0 || resolvedThreads > 0) && (
            <span
              className={
                isReviewing
                  ? "entry-review-label entry-review-label--active"
                  : "entry-review-label"
              }
            >
              {openThreads > 0 && (
                <span className="review-count review-count--open">
                  <BubbleIcon size={11} />
                  {openThreads}
                  <span className="visually-hidden"> open</span>
                </span>
              )}
              {resolvedThreads > 0 && (
                <span className="review-count review-count--resolved">
                  <ResolvedBubbleIcon size={11} />
                  {resolvedThreads}
                  <span className="visually-hidden"> resolved</span>
                </span>
              )}
              {isReviewing && <span>In review</span>}
            </span>
          )}
          <span className="visually-hidden" id={pathDescriptionId}>
            {entry.absPath}
          </span>
          {tooltip && (
            <span
              className="browser-tooltip entry-tooltip"
              role="tooltip"
              id={tooltipId}
              style={{
                left: tooltip.left,
                top: tooltip.top ?? "auto",
                bottom: tooltip.bottom,
              }}
            >
              {tooltip.text}
            </span>
          )}
        </span>
      </button>
      {!isRemote && (
        <span className="entry-actions">
          {onFavorite && (
            <FavoriteButton
              entry={entry}
              isTabStop={isTabStop}
              onFavorite={onFavorite}
            />
          )}
          <Menu
            isTabStop={isTabStop}
            label={`Actions for ${entry.title}`}
            description="Copy the path of this file, move it, or remove it."
            glyph={<MoreGlyph />}
            items={[
              {
                label: "Copy path",
                description: "Copy this file path.",
                onSelect: () => onCopyPath(entry.absPath),
              },
              ...(move
                ? [
                    {
                      label: "Move up",
                      description: "Move this file one place up.",
                      disabled: !move.canMoveUp,
                      onSelect: () => move.onMove(-1),
                    },
                    {
                      label: "Move down",
                      description: "Move this file one place down.",
                      disabled: !move.canMoveDown,
                      onSelect: () => move.onMove(1),
                    },
                  ]
                : []),
              {
                label: "Remove from workspace",
                description:
                  "Remove this file from the workspace; keep it on disk.",
                onSelect: () => onRemove(entry.id),
              },
            ]}
          />
        </span>
      )}
    </li>
  );

  function showTooltip(target: HTMLElement, text: string): void {
    const bounds = target.getBoundingClientRect();
    setTooltip({
      text,
      left: Math.max(12, bounds.left),
      ...(bounds.bottom + TOOLTIP_SPACE > window.innerHeight
        ? { bottom: window.innerHeight - bounds.top + 8 }
        : { top: bounds.bottom + 8 }),
    });
  }
}
