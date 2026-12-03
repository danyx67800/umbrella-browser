/**
 * Small Chrome DevTools Protocol client. Node 24 ships a WebSocket client, so
 * the shell needs no dependency to talk to ungoogled-chromium.
 */
export type CdpEventMessage = {
  method: string;
  params: Record<string, unknown>;
  sessionId?: string;
};

type Pending = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};

export type CdpConnectionOptions = {
  requestTimeoutMs?: number;
  connectTimeoutMs?: number;
};

export class CdpConnection {
  private readonly socket: WebSocket;
  private readonly pending = new Map<number, Pending>();
  private readonly listeners = new Set<(event: CdpEventMessage) => void>();
  private nextId = 1;
  private closed = false;
  private readonly requestTimeoutMs: number;

  private constructor(socket: WebSocket, options: CdpConnectionOptions) {
    this.socket = socket;
    this.requestTimeoutMs = options.requestTimeoutMs ?? 20_000;
    socket.addEventListener('message', (event) => this.handleMessage(event.data));
    socket.addEventListener('close', () => this.handleClose(new Error('CDP connection closed')));
    socket.addEventListener('error', () => this.handleClose(new Error('CDP connection error')));
  }

  static connect(url: string, options: CdpConnectionOptions = {}): Promise<CdpConnection> {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(url);
      const timeout = setTimeout(() => {
        try { socket.close(); } catch { /* already closed */ }
        reject(new Error(`Timed out connecting to ${url}`));
      }, options.connectTimeoutMs ?? 15_000);
      socket.addEventListener('open', () => {
        clearTimeout(timeout);
        resolve(new CdpConnection(socket, options));
      }, { once: true });
      socket.addEventListener('error', () => {
        clearTimeout(timeout);
        reject(new Error(`Could not connect to ${url}`));
      }, { once: true });
    });
  }

  private handleMessage(data: string | ArrayBuffer | Blob) {
    if (typeof data !== 'string') return;
    let message: { id?: number; result?: unknown; error?: { message?: string }; method?: string; params?: Record<string, unknown>; sessionId?: string };
    try { message = JSON.parse(data); } catch { return; }

    if (typeof message.id === 'number') {
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      clearTimeout(pending.timer);
      if (message.error) pending.reject(new Error(message.error.message || 'CDP command failed'));
      else pending.resolve(message.result ?? {});
      return;
    }

    if (message.method) {
      const event: CdpEventMessage = {
        method: message.method,
        params: message.params ?? {},
        ...(message.sessionId ? { sessionId: message.sessionId } : {})
      };
      for (const listener of this.listeners) {
        try { listener(event); } catch { /* a listener must not break the connection */ }
      }
    }
  }

  private handleClose(error: Error) {
    if (this.closed) return;
    this.closed = true;
    for (const [, pending] of this.pending) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.pending.clear();
  }

  send<T = Record<string, unknown>>(method: string, params: Record<string, unknown> = {}, sessionId?: string): Promise<T> {
    if (this.closed) return Promise.reject(new Error('CDP connection is closed'));
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP command ${method} timed out`));
      }, this.requestTimeoutMs);
      this.pending.set(id, {
        resolve: (value) => resolve(value as T),
        reject,
        timer
      });
      const payload: Record<string, unknown> = { id, method, params };
      if (sessionId) payload.sessionId = sessionId;
      try {
        this.socket.send(JSON.stringify(payload));
      } catch (error) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  onEvent(listener: (event: CdpEventMessage) => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  close() {
    this.handleClose(new Error('CDP connection closed by Umbrella'));
    try { this.socket.close(); } catch { /* already closed */ }
  }
}

/** `GET /json/version` on the DevTools endpoint, with a bounded retry loop. */
export async function waitForDevTools(port: number, timeoutMs = 30_000, expectedWebSocketPath?: string): Promise<{ webSocketDebuggerUrl: string; browser: string }> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown = null;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(2000) });
      if (response.ok) {
        const payload = await response.json() as { webSocketDebuggerUrl?: string; Browser?: string };
        if (payload.webSocketDebuggerUrl) {
          // A port file left by an earlier run can point at a port that now
          // belongs to another process; the WebSocket path is the identity.
          if (expectedWebSocketPath && !payload.webSocketDebuggerUrl.endsWith(expectedWebSocketPath)) {
            lastError = new Error('DevTools endpoint belongs to another browser instance');
          } else {
            return { webSocketDebuggerUrl: payload.webSocketDebuggerUrl, browser: payload.Browser ?? 'Chromium' };
          }
        }
      }
      lastError = new Error(`DevTools endpoint answered ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`The browser did not expose DevTools on port ${port}: ${lastError instanceof Error ? lastError.message : String(lastError)}`);
}
