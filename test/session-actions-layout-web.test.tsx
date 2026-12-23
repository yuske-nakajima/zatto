// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { type ComponentProps, createRef } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { FilePanel } from "../src/web/FilePanel.js";

const baseProps = {
  entries: [],
  selectedId: null,
  view: "list",
  draggedId: null,
  dropTargetId: null,
  isSearchVisible: false,
  hasSearchState: false,
  searchButtonRef: createRef<HTMLButtonElement>(),
  onViewChange: vi.fn(),
  onSelect: vi.fn(),
  onCopyPath: vi.fn(),
  onRemove: vi.fn(),
  onRemoveEntries: vi.fn(),
  onDragStart: vi.fn(),
  onDragEnter: vi.fn(),
  onDragEnd: vi.fn(),
  onDrop: vi.fn(),
  onDropFavorite: vi.fn(),
  onMove: vi.fn(),
  onOpenSearch: vi.fn(),
} satisfies ComponentProps<typeof FilePanel>;

describe("file panel layout", () => {
  afterEach(cleanup);

  test("listとemptyをスクロール領域に配置する", () => {
    const { container } = render(<FilePanel {...baseProps} />);

    const scrollRegion = container.querySelector(".sidebar-scroll-region");
    expect(scrollRegion?.querySelector(".entry-list")).toBe(
      screen.getByRole("list", { name: "Files" }),
    );
    expect(scrollRegion?.querySelector(".empty-list")).toBeTruthy();
  });

  test("folder treeをスクロール領域に配置する", () => {
    render(
      <FilePanel
        {...baseProps}
        view="directories"
        entries={[
          {
            id: "entry",
            title: "Entry",
            absPath: "/work/entry.html",
            addedAt: 1,
          },
        ]}
      />,
    );

    expect(
      screen
        .getByRole("navigation", { name: "Files by folder" })
        .closest(".sidebar-scroll-region"),
    ).toBeTruthy();
  });

  test("motion軽減時はspinnerを停止し、dialogを画面全体に重ねる", () => {
    const styles = readFileSync(resolve("src/web/styles.css"), "utf8");

    expect(styles).toMatch(
      /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?\.session-action-spinner\s*{[\s\S]*?animation:\s*none/,
    );
    expect(styles).toMatch(
      /\.choice-dialog-overlay\s*{[\s\S]*?position:\s*fixed[\s\S]*?z-index:\s*20[\s\S]*?inset:\s*0/,
    );
    expect(styles).toMatch(
      /\.choice-dialog-backdrop\s*{[\s\S]*?position:\s*absolute[\s\S]*?inset:\s*0/,
    );
  });
});
