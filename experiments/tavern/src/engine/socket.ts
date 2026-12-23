import type { ClientEvent, ServerEvent } from "./types";

/**
 * Contrato que a cena/UI da taverna precisa do transporte. Esta e a UNICA
 * implementacao usada em producao — nao ha mais modo de demonstracao.
 */
export interface TavernTransport {
  connect(): void;
  disconnect(): void;
  send(event: ClientEvent): void;
  onEvent(handler: (event: ServerEvent) => void): () => void;
  onStatusChange(handler: (status: ConnectionStatus) => void): () => void;
}

export type ConnectionStatus = "connecting" | "open" | "closed" | "error";

/**
 * Fala com o gateway WS real do Nimrod (ver server-reference/tavernGateway.ts).
 * A autenticacao nao e refeita aqui: a URL ja chega com um ws-ticket de vida
 * curta (emitido por POST /api/tavern/ws-ticket usando a sessao/autenticacao
 * ja existentes) — ver nimrodApi.ts. O servidor valida o ticket na conexao e
 * so entao aceita o socket.
 */
export class WebSocketTransport implements TavernTransport {
  private ws: WebSocket | null = null;
  private eventHandlers = new Set<(event: ServerEvent) => void>();
  private statusHandlers = new Set<(status: ConnectionStatus) => void>();
  private reconnectTimer: number | null = null;
  private shouldReconnect = true;

  /**
   * urlProvider e assincrono de proposito: um ws-ticket e de vida curta e
   * uso unico, entao cada tentativa de conexao (incluindo reconexao apos
   * queda) busca um ticket novo em vez de reusar a URL original.
   */
  constructor(private readonly urlProvider: () => Promise<string>) {}

  connect(): void {
    this.shouldReconnect = true;
    this.open();
  }

  private open(): void {
    this.emitStatus("connecting");
    this.urlProvider()
      .then((url) => this.openWithUrl(url))
      .catch((err) => {
        console.error("[tavern socket] falha ao obter ws-ticket:", err);
        this.emitStatus("error");
        if (this.shouldReconnect) this.scheduleReconnect();
      });
  }

  private openWithUrl(url: string): void {
    if (!this.shouldReconnect) return; // disconnect() foi chamado enquanto o ticket carregava
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.addEventListener("open", () => this.emitStatus("open"));

    ws.addEventListener("message", (raw) => {
      try {
        const event = JSON.parse(raw.data) as ServerEvent;
        this.eventHandlers.forEach((handler) => handler(event));
      } catch (err) {
        console.error("[tavern socket] payload invalido:", err);
      }
    });

    ws.addEventListener("close", () => {
      this.emitStatus("closed");
      if (this.shouldReconnect) this.scheduleReconnect();
    });

    ws.addEventListener("error", () => {
      this.emitStatus("error");
    });
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (this.shouldReconnect) this.open();
    }, 2000);
  }

  disconnect(): void {
    this.shouldReconnect = false;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.ws?.close();
    this.ws = null;
  }

  send(event: ClientEvent): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(event));
    }
  }

  onEvent(handler: (event: ServerEvent) => void): () => void {
    this.eventHandlers.add(handler);
    return () => this.eventHandlers.delete(handler);
  }

  onStatusChange(handler: (status: ConnectionStatus) => void): () => void {
    this.statusHandlers.add(handler);
    return () => this.statusHandlers.delete(handler);
  }

  private emitStatus(status: ConnectionStatus): void {
    this.statusHandlers.forEach((handler) => handler(status));
  }
}
