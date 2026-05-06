export interface XaiRealtimeSessionToken {
  provider: "xai";
  model: string;
  voice: string;
  websocket_url: string;
  browser_protocol_prefix: string;
  turn_detection: string;
  client_secret: unknown;
}

export type XaiRealtimeEventHandler = (event: Record<string, unknown>) => void;

function extractClientSecretValue(payload: unknown): string {
  if (!payload || typeof payload !== "object") return "";
  const record = payload as Record<string, unknown>;
  if (typeof record.value === "string") return record.value;
  const nested = record.client_secret;
  if (nested && typeof nested === "object" && typeof (nested as Record<string, unknown>).value === "string") {
    return String((nested as Record<string, unknown>).value);
  }
  if (typeof record.secret === "string") return record.secret;
  return "";
}

export class XaiRealtimeClient {
  private socket: WebSocket | null = null;
  private readonly handlers = new Set<XaiRealtimeEventHandler>();
  private readonly token: XaiRealtimeSessionToken;

  constructor(token: XaiRealtimeSessionToken) {
    this.token = token;
  }

  connect(): Promise<void> {
    const secret = extractClientSecretValue(this.token.client_secret);
    if (!secret) {
      return Promise.reject(new Error("xAI realtime session did not return a usable client secret."));
    }

    return new Promise((resolve, reject) => {
      const protocol = `${this.token.browser_protocol_prefix}${secret}`;
      const socket = new WebSocket(this.token.websocket_url, [protocol]);
      this.socket = socket;

      socket.onopen = () => {
        this.sendJson({
          type: "session.update",
          session: {
            model: this.token.model,
            voice: this.token.voice,
            turn_detection: { type: this.token.turn_detection || "server_vad" },
          },
        });
        resolve();
      };
      socket.onerror = () => reject(new Error("xAI realtime WebSocket failed to connect."));
      socket.onmessage = (message) => {
        try {
          const parsed = JSON.parse(String(message.data)) as Record<string, unknown>;
          for (const handler of this.handlers) handler(parsed);
        } catch {
          for (const handler of this.handlers) handler({ type: "unparsed", data: message.data });
        }
      };
    });
  }

  onEvent(handler: XaiRealtimeEventHandler): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  sendJson(payload: Record<string, unknown>): void {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(payload));
    }
  }

  close(): void {
    this.socket?.close();
    this.socket = null;
    this.handlers.clear();
  }
}

export async function requestXaiRealtimeSessionToken(): Promise<XaiRealtimeSessionToken> {
  const response = await fetch("/api/voice/realtime/xai/session", { method: "POST" });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.detail || `xAI realtime session failed: ${response.status}`);
  }
  return data as XaiRealtimeSessionToken;
}
