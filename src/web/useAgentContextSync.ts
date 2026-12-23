import { useEffect } from "react";
import type {
  AgentContextView,
  BrowserAgentContext,
} from "../shared/agent-context.js";
import { rpcCall } from "../shared/rpc-client.js";

interface AgentContextSyncOptions {
  workspaceId?: string | null;
  activeEntryId: string | null;
  view: AgentContextView;
  enabled: boolean;
  /** Changes when the server connection is restored; a restarted server has no context. */
  connectionVersion?: number;
}

export function useAgentContextSync({
  workspaceId,
  activeEntryId,
  view,
  enabled,
  connectionVersion = 0,
}: AgentContextSyncOptions): void {
  // biome-ignore lint/correctness/useExhaustiveDependencies: connectionVersion はつなぎ直したあとに送り直す合図
  useEffect(() => {
    if (!enabled || !workspaceId) return;
    const context: BrowserAgentContext = { activeEntryId, view };
    const syncContext = () => {
      void rpcCall("agentContext.set", {
        ...context,
        workspaceId,
      }).catch(() => undefined);
    };
    syncContext();
    window.addEventListener("focus", syncContext);
    return () => window.removeEventListener("focus", syncContext);
  }, [activeEntryId, enabled, view, workspaceId, connectionVersion]);
}
