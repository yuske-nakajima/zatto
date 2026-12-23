// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { WorkspaceControls } from "../src/web/WorkspaceControls.js";
import { chooseMenuItem } from "./menu-fixture.js";

type Transfer = ComponentProps<typeof WorkspaceControls>["transfer"];

function controls(transfer: Partial<Transfer> = {}) {
  return (
    <WorkspaceControls
      state={{
        activeWorkspaceId: "default",
        workspaces: [{ id: "default", name: "Default" }],
      }}
      entries={[]}
      reportError={vi.fn()}
      transfer={{
        pending: null,
        onImport: vi.fn(),
        onExport: vi.fn(),
        ...transfer,
      }}
      add={{
        canPickFiles: false,
        canPickDirectory: false,
        pending: null,
        onPickFiles: vi.fn(),
        onPickDirectory: vi.fn(),
      }}
      onClear={vi.fn()}
    />
  );
}
const trigger = () => screen.getByRole("button", { name: "Workspace actions" });

describe("session actions", () => {
  afterEach(cleanup);

  test("使えない操作を押せない状態で出し、選べるファイルがなければ追加のメニューを出さない", async () => {
    const user = userEvent.setup();
    render(controls());
    await user.click(trigger());
    expect(
      screen
        .getAllByRole<HTMLButtonElement>("menuitem")
        .map(({ textContent, disabled }) => [textContent, disabled]),
    ).toEqual([
      ["New workspace…", false],
      ["Rename…", false],
      ["Import…", false],
      ["Export…", false],
      ["Remove all files…", true],
      ["Delete workspace…", true],
    ]);
    expect(screen.queryByRole("button", { name: "Add files" })).toBeNull();
  });

  test.each([
    ["import", "Importing…"],
    ["export", "Exporting…"],
  ] as const)(
    "%s中は進行を伝え、取り込みと書き出しを押せなくする",
    async (pending, label) => {
      const user = userEvent.setup();
      const { container } = render(controls({ pending }));
      expect(screen.getByRole("status").textContent).toBe(label);
      expect(container.querySelector(".session-action-spinner")).toBeTruthy();
      await user.click(trigger());
      for (const name of ["Import…", "Export…"])
        expect(
          screen.getByRole<HTMLButtonElement>("menuitem", { name }).disabled,
        ).toBe(true);
    },
  );

  test("Importはファイルの選択を開き、cancelしても同じfileを選び直せる", async () => {
    const onImport = vi.fn();
    const user = userEvent.setup();
    render(controls({ onImport }));
    const input = screen.getByLabelText<HTMLInputElement>(
      "Import workspace file",
    );
    const openPicker = vi.spyOn(input, "click");
    await chooseMenuItem(user, "Workspace actions", "Import…");
    expect(openPicker).toHaveBeenCalledOnce();

    const file = new File(["{}"], "session.json", {
      type: "application/json",
    });
    await user.upload(input, file);
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onImport).not.toHaveBeenCalled();
    await user.upload(input, file);
    expect(
      screen.getByRole("dialog", { name: "Import workspace" }),
    ).toBeTruthy();
  });

  test("exportをcancelするとrequestせずメニューのボタンへfocusを戻す", async () => {
    const onExport = vi.fn();
    const user = userEvent.setup();
    render(controls({ onExport }));
    await chooseMenuItem(user, "Workspace actions", "Export…");
    await user.keyboard("{Escape}");
    expect(onExport).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(trigger());
  });

  test("exportのあともメニューのボタンへfocusを戻す", async () => {
    const onExport = vi.fn();
    const user = userEvent.setup();
    render(controls({ onExport }));
    await chooseMenuItem(user, "Workspace actions", "Export…");
    await user.click(screen.getByRole("button", { name: "Export" }));
    expect(onExport).toHaveBeenCalledWith("keep");
    expect(document.activeElement).toBe(trigger());
  });
});
