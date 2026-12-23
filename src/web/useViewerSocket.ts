import { useEffect, useEffectEvent, useState } from "react";

const RETRY_MIN_MS = 1000;
const RETRY_MAX_MS = 30_000;

interface ViewerSocketOptions {
  onMessage: (event: MessageEvent) => void;
  /** Called when the connection opens after it was lost, to reload what was missed. */
  onReconnect: () => void;
}

/**
 * Keeps the viewer's WebSocket connected, retrying until the server answers.
 * @param options - Message and reconnection handlers
 * @returns Whether the connection is lost and being retried
 */
export function useViewerSocket({
  onMessage,
  onReconnect,
}: ViewerSocketOptions): { isDisconnected: boolean } {
  const [isDisconnected, setIsDisconnected] = useState(false);
  const handleMessage = useEffectEvent(onMessage);
  const handleReconnect = useEffectEvent(onReconnect);

  useEffect(() => {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const url = `${protocol}//${window.location.host}/ws?client=viewer`;
    let socket: WebSocket;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let delay = RETRY_MIN_MS;
    let wasLost = false;
    let disposed = false;

    function connect(): void {
      timer = undefined;
      const next = new WebSocket(url);
      socket = next;
      next.addEventListener("open", () => {
        if (disposed) return;
        delay = RETRY_MIN_MS;
        setIsDisconnected(false);
        if (wasLost) handleReconnect();
        wasLost = false;
      });
      next.addEventListener("message", (event) => {
        if (!disposed) handleMessage(event);
      });
      next.addEventListener("close", () => {
        if (disposed) return;
        wasLost = true;
        setIsDisconnected(true);
        timer = setTimeout(connect, delay);
        delay = Math.min(delay * 2, RETRY_MAX_MS);
      });
    }

    function retryWhenVisible(): void {
      if (document.visibilityState !== "visible" || timer === undefined) return;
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

  return { isDisconnected };
}
