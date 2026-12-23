import { useEffect, useEffectEvent, useState } from "react";

const RETRY_MIN_MS = 1000;
const RETRY_MAX_MS = 30_000;

/** "expired" means the server no longer accepts this device, so retrying cannot help. */
export type ConnectionState = "connected" | "retrying" | "expired";

interface ViewerSocketOptions {
  onMessage: (event: MessageEvent) => void;
  /** Reloads what was missed; a rejection drops the connection and retries. */
  onReconnect: () => Promise<void>;
  /** Asked after an attempt that never opened, to tell a refusal from an unreachable server. */
  isAccessExpired: () => Promise<boolean>;
}

/**
 * Keeps the viewer's WebSocket connected, retrying until the server answers.
 * @param options - Message, reconnection, and refusal handlers
 * @returns State of the connection
 */
export function useViewerSocket({
  onMessage,
  onReconnect,
  isAccessExpired,
}: ViewerSocketOptions): ConnectionState {
  const [connection, setConnection] = useState<ConnectionState>("connected");
  const handleMessage = useEffectEvent(onMessage);
  const handleReconnect = useEffectEvent(onReconnect);
  const checkExpired = useEffectEvent(isAccessExpired);

  useEffect(() => {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const url = `${protocol}//${window.location.host}/ws?client=viewer`;
    let socket: WebSocket;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let delay = RETRY_MIN_MS;
    let wasLost = false;
    let isExpired = false;
    let disposed = false;

    function connect(): void {
      timer = undefined;
      isExpired = false;
      const next = new WebSocket(url);
      let opened = false;
      let closed = false;
      socket = next;
      next.addEventListener("open", async () => {
        if (disposed) return;
        opened = true;
        if (wasLost) {
          try {
            await handleReconnect();
          } catch {
            if (!closed) next.close();
            return;
          }
          if (disposed || closed) return;
        }
        delay = RETRY_MIN_MS;
        wasLost = false;
        setConnection("connected");
      });
      next.addEventListener("message", (event) => {
        if (!disposed) handleMessage(event);
      });
      next.addEventListener("close", () => {
        closed = true;
        if (disposed) return;
        wasLost = true;
        setConnection("retrying");
        timer = setTimeout(connect, delay);
        delay = Math.min(delay * 2, RETRY_MAX_MS);
        if (!opened) void stopWhenExpired(timer);
      });
    }

    async function stopWhenExpired(
      retry: ReturnType<typeof setTimeout>,
    ): Promise<void> {
      if (!(await checkExpired()) || disposed || timer !== retry) return;
      clearTimeout(retry);
      timer = undefined;
      isExpired = true;
      setConnection("expired");
    }

    function retryWhenVisible(): void {
      // 別のタブでリンクを開き直すと Cookie が替わるため、期限切れでも前面に戻ったら試す
      if (
        document.visibilityState !== "visible" ||
        (timer === undefined && !isExpired)
      )
        return;
      clearTimeout(timer);
      connect();
    }

    connect();
    document.addEventListener("visibilitychange", retryWhenVisible);
    return () => {
      disposed = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", retryWhenVisible);
      socket.close();
    };
  }, []);

  return connection;
}
