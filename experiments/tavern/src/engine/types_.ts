// Tipos compartilhados entre a cena PixiJS, os paineis React e o socket.
// Pensados para mapear direto em cima do dominio que ja existe no Nimrod
// (Character, Session, Mission) quando este experimento for integrado ao backend real.

export type CharacterClass =
  | "mago"
  | "guerreiro"
  | "arqueiro"
  | "bardo"
  | "clerigo"
  | "generico";

export type PresenceStatus = "online" | "ausente" | "offline";

/** Posicao normalizada (0..1) dentro do "chao" da taverna, nao em pixels. */
export interface WorldPosition {
  x: number;
  y: number;
}

export interface TavernPlayer {
  id: string;
  name: string;
  level: number;
  class: CharacterClass;
  status: PresenceStatus;
  /** Posicao atual (para interpolacao suave no render). */
  position: WorldPosition;
  /** Destino atual de movimento; null quando parado/sentado. */
  target: WorldPosition | null;
  /** Velocidade de movimento em unidades de mundo/segundo. */
  speed: number;
  /** true quando o personagem esta sentado numa mesa (nao anda ate ser liberado). */
  seated: boolean;
  isLocalPlayer?: boolean;
}

export interface ChatMessage {
  id: string;
  authorId: string;
  authorName: string;
  channel: "global" | "taverna" | "grupo" | "sistema";
  text: string;
  timestamp: number;
}

export type MissionStatus = "aberta" | "preparando" | "pronta";

export interface MissionSummary {
  id: string;
  title: string;
  levelRange: string;
  status: MissionStatus;
  playersJoined: number;
  playersNeeded: number;
}

/** Eventos que chegam do servidor (real ou mock) para o cliente. */
export type ServerEvent =
  | { type: "player_joined"; player: TavernPlayer }
  | { type: "player_left"; playerId: string }
  | { type: "player_moved"; playerId: string; target: WorldPosition }
  | { type: "player_seated"; playerId: string; seated: boolean }
  | { type: "chat_message"; message: ChatMessage }
  | { type: "mission_update"; mission: MissionSummary }
  | { type: "presence_changed"; playerId: string; status: PresenceStatus };

/** Eventos que o cliente pode emitir para o servidor (real ou mock). */
export type ClientEvent =
  | { type: "move_request"; target: WorldPosition }
  | { type: "chat_send"; channel: ChatMessage["channel"]; text: string }
  | { type: "sit_request"; seated: boolean };
