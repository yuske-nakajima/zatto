import { screen } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";

/** Opens the menu with the given button name and chooses one of its items. */
export async function chooseMenuItem(
  user: UserEvent,
  menu: string | HTMLElement,
  item: string,
): Promise<void> {
  await user.click(
    typeof menu === "string"
      ? await screen.findByRole("button", { name: menu })
      : menu,
  );
  await user.click(screen.getByRole("menuitem", { name: item }));
}
