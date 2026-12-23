// Espelha ../src/engine/types.ts EXATAMENTE. Isso e duplicacao deliberada
// (front e back sao projetos/runtimes separados hoje) — se este experimento
// virar producao, promova este arquivo + o do frontend a um pacote
// compartilhado (ex: packages/tavern-protocol) importado dos dois lados,
// pra nunca divergirem silenciosamente.

export type WorldPosition = { x: number; y: number };

export interface TavernPlayer {
  id: string;
  name: string;
  level: number;
  tokenImageUrl: string;
  portraitImageUrl: string;
  accentColor?: string;
  position: WorldPosition;
  isLocalPlayer?: boolean;
}

export type ChatChannel = "global" | "taverna" | "grupo" | "sistema";

export interface ChatMessage {
  id: string;
  authorId: string;
  authorName: string;
  channel: ChatChannel;
  text: string;
  timestamp: number;
}

export type ServerEvent =
  | { type: "PLAYER_JOINED"; player: TavernPlayer }
  | { type: "PLAYER_LEFT"; playerId: string }
  | { type: "PLAYER_MOVED"; playerId: string; position: WorldPosition; target: WorldPosition | null }
  | { type: "PLAYER_STOPPED"; playerId: string; position: WorldPosition }
  | { type: "POSITION_SYNC"; players: { playerId: string; position: WorldPosition }[]; serverTime: number }
  | { type: "CHAT_MESSAGE"; message: ChatMessage }
  | { type: "ERROR"; code: string; message: string };

export type ClientEvent =
  | { type: "MOVE_REQUEST"; target: WorldPosition }
  | { type: "DIRECTION_REQUEST"; direction: WorldPosition }
  | { type: "CHAT_SEND"; channel: ChatChannel; text: string };
