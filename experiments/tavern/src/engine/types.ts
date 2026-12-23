// Contrato real entre a Taverna e o backend do Nimrod. Nada aqui e mock —
// estes tipos descrevem o que o backend deve realmente enviar/aceitar.
// server-reference/protocol.ts espelha este arquivo (ver README sobre
// promover isso a um pacote compartilhado front/back).

export type WorldPosition = { x: number; y: number };

// ---------------------------------------------------------------------------
// Personagem / sessao — vem das entidades reais do Nimrod. Nenhum campo aqui
// e inventado pra Taverna: sao os mesmos dados que o resto do app ja usa
// (usuario, personagem, nivel, retrato/token sincronizados do Foundry).
// ---------------------------------------------------------------------------

export interface NimrodCharacter {
  id: string;
  userId: string;
  name: string;
  level: number;
  /** null se o personagem ainda nao foi vinculado a um ator no Foundry. */
  foundryActorId: string | null;
  /** Token de mapa/combate sincronizado do Foundry (bridge BullMQ/Redis existente). */
  tokenImageUrl: string;
  /** Retrato do personagem, tambem sincronizado do Foundry. */
  portraitImageUrl: string;
  /** Opcional: cor de destaque do personagem/classe, se o backend expuser uma. */
  accentColor?: string;
}

export interface NimrodSession {
  userId: string;
  /** Todos os personagens do usuario autenticado (para o seletor, se houver mais de um). */
  characters: NimrodCharacter[];
}

// ---------------------------------------------------------------------------
// Estado de jogador dentro da cena da taverna (o que a TavernScene desenha).
// ---------------------------------------------------------------------------

export interface TavernPlayer {
  id: string; // = NimrodCharacter.id
  name: string;
  level: number;
  tokenImageUrl: string;
  portraitImageUrl: string;
  accentColor?: string;
  position: WorldPosition;
  /** true somente para o personagem do usuario local (controla predicao/input). */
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

// Missoes nao fazem parte do contrato minimo desta integracao (o pedido
// definiu so os eventos de jogador/chat). O tipo fica aqui pronto pra
// quando existir um evento/endpoint real de missoes na Taverna.
export type MissionStatus = "aberta" | "preparando" | "pronta";

export interface MissionSummary {
  id: string;
  title: string;
  levelRange: string;
  status: MissionStatus;
  playersJoined: number;
  playersNeeded: number;
}

// ---------------------------------------------------------------------------
// Protocolo WebSocket — eventos minimos definidos para esta integracao.
// Servidor e autoritativo: o cliente so pede (MOVE_REQUEST/DIRECTION_REQUEST),
// o servidor valida (colisao, limites do mapa, velocidade maxima) e so entao
// propaga PLAYER_MOVED/PLAYER_STOPPED/POSITION_SYNC para todos os clientes.
// ---------------------------------------------------------------------------

export type ServerEvent =
  | { type: "PLAYER_JOINED"; player: TavernPlayer }
  | { type: "PLAYER_LEFT"; playerId: string }
  | { type: "PLAYER_MOVED"; playerId: string; position: WorldPosition; target: WorldPosition | null }
  | { type: "PLAYER_STOPPED"; playerId: string; position: WorldPosition }
  | { type: "POSITION_SYNC"; players: { playerId: string; position: WorldPosition }[]; serverTime: number }
  | { type: "CHAT_MESSAGE"; message: ChatMessage }
  | { type: "ERROR"; code: string; message: string };

export type ClientEvent =
  /** Clique-para-andar: pede um destino unico; o servidor caminha ate la (ou o mais perto possivel). */
  | { type: "MOVE_REQUEST"; target: WorldPosition }
  /** WASD/setas: vetor normalizado continuo; {x:0,y:0} = teclas soltas (para). */
  | { type: "DIRECTION_REQUEST"; direction: WorldPosition }
  | { type: "CHAT_SEND"; channel: ChatChannel; text: string };
