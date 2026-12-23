import { useEffect, useRef } from "react";
import type {
  AgentContextView,
  BrowserAgentContext,
} from "../shared/agent-context.js";
import { rpcCall } from "../shared/rpc-client.js";
import {
  claimLastFocusedTab,
  isLastFocusedTab,
  releaseLastFocusedTab,
} from "./last-focused-tab.js";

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
  useEffect(() => {
    if (document.hasFocus()) claimLastFocusedTab();
    window.addEventListener("focus", claimLastFocusedTab);
    window.addEventListener("pagehide", releaseLastFocusedTab);
    return () => {
      window.removeEventListener("focus", claimLastFocusedTab);
      window.removeEventListener("pagehide", releaseLastFocusedTab);
    };
  }, []);

  const syncedConnectionRef = useRef(connectionVersion);
  useEffect(() => {
    const isReconnected = syncedConnectionRef.current !== connectionVersion;
    syncedConnectionRef.current = connectionVersion;
    if (!enabled || !workspaceId) return;
    const context: BrowserAgentContext = { activeEntryId, view };
    const syncContext = () => {
      void rpcCall("agentContext.set", {
        ...context,
        workspaceId,
      }).catch(() => undefined);
    };
    // サーバーは最後に届いた 1 件だけを持つ。つなぎ直しは全部のタブで起きるため、最後に見たタブだけが送る
    if (!isReconnected || isLastFocusedTab()) syncContext();
    window.addEventListener("focus", syncContext);
    return () => window.removeEventListener("focus", syncContext);
  }, [activeEntryId, enabled, view, workspaceId, connectionVersion]);
}
