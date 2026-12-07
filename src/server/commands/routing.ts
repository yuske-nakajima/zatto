import { resolve } from "node:path";
import type { CommandContext } from "./context.js";
import type { CommandHandlers } from "./session.js";
/**
 * 振り分けの設定と、登録先を zatto が決める登録の操作を作る。
 * @param context - Store and shared publication
 * @returns Routing handlers
 * @throws Never during construction
 */
export function routingCommands(context: CommandContext) {
  const store = context.sessionStore;
  return {
    "routing.get": () => store.getRouting(),
    "routing.setGuide": async ({ guide }) => {
      await store.setRoutingGuide(guide);
      return store.getRouting();
    },
    "routing.setWorkspace": async ({
      workspaceId,
      description,
      directories,
    }) => {
      await store.setWorkspaceRouting(workspaceId, {
        ...(description === undefined ? {} : { description }),
        ...(directories === undefined ? {} : { directories }),
      });
      return store.getRouting();
    },
    "routing.add": async ({ paths, workingDirectory }) => {
      const result = await store.addRoutedEntries(
        paths.map((path) => resolve(path)),
        workingDirectory === undefined ? undefined : resolve(workingDirectory),
      );
      if (result.files.some((file) => file.status === "added"))
        await context.publish();
      return result;
    },
  } satisfies Pick<
    CommandHandlers,
    "routing.get" | "routing.setGuide" | "routing.setWorkspace" | "routing.add"
  >;
}
