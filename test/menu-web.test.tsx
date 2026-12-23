// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Menu } from "../src/web/Menu.js";

const onSelect = vi.fn();
beforeEach(() => {
  onSelect.mockReset();
  render(
    <Menu
      label="Actions"
      description="Test actions."
      glyph="…"
      items={["First", "Second", "Third"].map((label) => ({
        label,
        description: label,
        disabled: label === "Second",
        onSelect: () => onSelect(label),
      }))}
    />,
  );
});
afterEach(cleanup);

const trigger = () => screen.getByRole("button", { name: "Actions" });
const focused = () => document.activeElement?.textContent;

test("矢印で押せる項目だけを巡り、Enter で実行してボタンへ戻る", async () => {
  const user = userEvent.setup();
  trigger().focus();
  await user.keyboard("{ArrowDown}");
  expect(trigger().getAttribute("aria-expanded")).toBe("true");
  expect(focused()).toBe("First");
  await user.keyboard("{ArrowDown}");
  expect(focused()).toBe("Third");
  await user.keyboard("{ArrowDown}");
  expect(focused()).toBe("First");
  await user.keyboard("{ArrowUp}");
  expect(focused()).toBe("Third");
  await user.keyboard("{Home}{End}{Enter}");
  expect(onSelect).toHaveBeenCalledExactlyOnceWith("Third");
  expect(screen.queryByRole("menu")).toBeNull();
  expect(document.activeElement).toBe(trigger());
});

test("Escape で閉じてボタンへ戻り、外側には Escape を渡さない", async () => {
  const user = userEvent.setup();
  const onKeyDown = vi.fn();
  document.body.addEventListener("keydown", onKeyDown);
  await user.click(trigger());
  await user.keyboard("{Escape}");
  document.body.removeEventListener("keydown", onKeyDown);
  expect(screen.queryByRole("menu")).toBeNull();
  expect(document.activeElement).toBe(trigger());
  expect(onKeyDown).not.toHaveBeenCalled();
});

test.each([
  ["外側を押す", () => fireEvent.pointerDown(document.body)],
  ["プレビューへ移る", () => fireEvent.blur(window)],
  ["一覧をスクロールする", () => fireEvent.scroll(document)],
])("%sと閉じる", async (_label, act) => {
  await userEvent.setup().click(trigger());
  expect(screen.getByRole("menu")).toBeTruthy();
  act();
  expect(screen.queryByRole("menu")).toBeNull();
  expect(onSelect).not.toHaveBeenCalled();
});

test("画面全体のキー操作は、開いていても通す", async () => {
  const user = userEvent.setup();
  const onKeyDown = vi.fn();
  window.addEventListener("keydown", onKeyDown);
  await user.click(trigger());
  fireEvent.keyDown(screen.getByRole("menuitem", { name: "First" }), {
    key: "o",
    metaKey: true,
  });
  window.removeEventListener("keydown", onKeyDown);
  expect(onKeyDown).toHaveBeenCalledOnce();
});

test("Enter を押し続けても項目を実行しない", async () => {
  const user = userEvent.setup();
  await user.click(trigger());
  const first = screen.getByRole("menuitem", { name: "First" });
  expect(fireEvent.keyDown(first, { key: "Enter", repeat: true })).toBe(false);
  expect(fireEvent.keyDown(trigger(), { key: "Enter", repeat: true })).toBe(
    false,
  );
  expect(fireEvent.keyDown(first, { key: "Enter" })).toBe(true);
});

test.each([
  ["下", 2000],
  ["上", -2000],
])(
  "ボタンが画面の%sへ外れていても、メニューは画面の中に出す",
  async (_label, y) => {
    vi.spyOn(trigger(), "getBoundingClientRect").mockReturnValue(
      new DOMRect(10, y, 24, 24),
    );
    await userEvent.setup().click(trigger());
    const top = Number.parseFloat(screen.getByRole("menu").style.top);
    expect(top).toBeGreaterThanOrEqual(8);
    expect(top).toBeLessThanOrEqual(window.innerHeight - 8);
  },
);
