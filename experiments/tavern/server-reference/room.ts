import { randomUUID } from "node:crypto";
import { resolveMovement, type CollisionMap } from "./collision.js";
import { worldToImagePx, imagePxToWorld } from "./projection.js";
import type { ChatMessage, ClientEvent, ServerEvent, TavernPlayer, WorldPosition } from "./protocol.js";
import type { TavernCharacterSnapshot } from "./characterRepository.js";

/**
 * Velocidade maxima autoritativa, em unidades de mundo/segundo. Precisa
 * bater com LOCAL_PREDICTED_SPEED em TavernScene.ts (client-side prediction)
 * — se divergirem, o cliente vai prever movimento mais rapido/lento do que
 * o servidor realmente aplica, e a reconciliacao fica corrigindo toda hora.
 * O cliente NUNCA informa velocidade — so direcao/alvo — entao nao ha
 * "velocidade vinda do cliente" pra validar: ela e sempre a que o servidor
 * decide aqui.
 */
const MAX_SPEED_WORLD_PER_SEC = 0.18;

/** Precisa bater com PLAYER_COLLISION_RADIUS_PX em TavernScene.ts. */
const PLAYER_COLLISION_RADIUS_PX = 20;

const TICK_HZ = 20;
const TICK_INTERVAL_MS = 1000 / TICK_HZ;
const POSITION_SYNC_INTERVAL_MS = 3000;
const ARRIVE_EPSILON = 0.004;

/** Perto da entrada (ver assets/tavern-collision.json / entrada na parte de baixo do mapa). */
const DEFAULT_SPAWN: WorldPosition = { x: 0.5, y: 0.78 };

/** Abstrai o socket real (ws puro ou o `.socket` do @fastify/websocket) — so precisa de send(). */
export interface RoomSocket {
  send(data: string): void;
}

interface RoomPlayer {
  id: string;
  socket: RoomSocket;
  character: TavernCharacterSnapshot;
  position: WorldPosition;
  moveTarget: WorldPosition | null;
  moveDirection: WorldPosition;
}

/**
 * Uma sala = uma instancia da Taverna. Simulacao em memoria de processo
 * unico. Para rodar em multiplas instancias atras de um load balancer,
 * troque o broadcast local por publish/subscribe no Redis que o Nimrod ja
 * usa para o bridge do Foundry (ver README, secao "escalando").
 */
export class TavernRoom {
  private players = new Map<string, RoomPlayer>();
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private syncTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly collisionMap: CollisionMap,
    private readonly imageWidth: number,
    private readonly imageHeight: number
  ) {}

  join(character: TavernCharacterSnapshot, socket: RoomSocket): void {
    // se o personagem ja tinha uma conexao (ex: aba antiga ainda nao fechou), derruba a antiga
    const existingConnection = this.players.get(character.id);
    if (existingConnection) this.leave(character.id);

    // estado atual pro recem-chegado, antes de adiciona-lo
    for (const existing of this.players.values()) {
      this.sendTo(socket, { type: "PLAYER_JOINED", player: this.toTavernPlayer(existing) });
    }

    const player: RoomPlayer = {
      id: character.id,
      socket,
      character,
      position: { ...DEFAULT_SPAWN },
      moveTarget: null,
      moveDirection: { x: 0, y: 0 },
    };
    this.players.set(player.id, player);

    // confirma pro proprio jogador (inclui a posicao de spawn autoritativa) + avisa os outros
    this.broadcast({ type: "PLAYER_JOINED", player: this.toTavernPlayer(player) });

    if (this.players.size === 1) this.start();
  }

  leave(characterId: string): void {
    if (!this.players.delete(characterId)) return;
    this.broadcast({ type: "PLAYER_LEFT", playerId: characterId });
    if (this.players.size === 0) this.stop();
  }

  handleClientEvent(characterId: string, event: ClientEvent): void {
    const player = this.players.get(characterId);
    if (!player) return;

    switch (event.type) {
      case "MOVE_REQUEST":
        player.moveTarget = this.clampToWorld(event.target);
        player.moveDirection = { x: 0, y: 0 };
        break;
      case "DIRECTION_REQUEST":
        player.moveDirection = this.normalizeDirection(event.direction);
        player.moveTarget = null;
        break;
      case "CHAT_SEND": {
        const text = event.text.trim().slice(0, 280);
        if (!text) break;
        const message: ChatMessage = {
          id: randomUUID(),
          authorId: player.id,
          authorName: player.character.name, // nome vem do personagem no servidor, nunca do payload do cliente
          channel: event.channel,
          text,
          timestamp: Date.now(),
        };
        this.broadcast({ type: "CHAT_MESSAGE", message });
        break;
      }
    }
  }

  isEmpty(): boolean {
    return this.players.size === 0;
  }

  private start(): void {
    if (this.tickTimer) return;
    this.tickTimer = setInterval(() => this.tick(), TICK_INTERVAL_MS);
    this.syncTimer = setInterval(() => this.broadcastPositionSync(), POSITION_SYNC_INTERVAL_MS);
  }

  private stop(): void {
    if (this.tickTimer) clearInterval(this.tickTimer);
    if (this.syncTimer) clearInterval(this.syncTimer);
    this.tickTimer = null;
    this.syncTimer = null;
  }

  private tick(): void {
    for (const player of this.players.values()) this.stepPlayer(player);
  }

  /** O coracao da autoridade do servidor: decide se/quanto cada jogador anda, validando colisao a cada passo. */
  private stepPlayer(player: RoomPlayer): void {
    const dt = TICK_INTERVAL_MS / 1000;
    const dir = player.moveDirection;
    const hasDirection = dir.x !== 0 || dir.y !== 0;

    let proposed: WorldPosition | null = null;
    if (hasDirection) {
      const len = Math.hypot(dir.x, dir.y) || 1;
      const step = MAX_SPEED_WORLD_PER_SEC * dt;
      proposed = {
        x: player.position.x + (dir.x / len) * step,
        y: player.position.y + (dir.y / len) * step,
      };
    } else if (player.moveTarget) {
      const target = player.moveTarget;
      const dx = target.x - player.position.x;
      const dy = target.y - player.position.y;
      const dist = Math.hypot(dx, dy);
      const step = MAX_SPEED_WORLD_PER_SEC * dt;
      proposed =
        dist <= step || dist < 0.001
          ? { ...target }
          : { x: player.position.x + (dx / dist) * step, y: player.position.y + (dy / dist) * step };
    }

    if (!proposed) return;

    const fromPx = worldToImagePx(player.position, this.imageWidth, this.imageHeight);
    const proposedPx = worldToImagePx(proposed, this.imageWidth, this.imageHeight);
    const resolvedPx = resolveMovement(this.collisionMap, fromPx, proposedPx, PLAYER_COLLISION_RADIUS_PX);

    if (resolvedPx === fromPx) {
      if (player.moveTarget || hasDirection) {
        player.moveTarget = null;
        player.moveDirection = { x: 0, y: 0 };
        this.broadcast({ type: "PLAYER_STOPPED", playerId: player.id, position: player.position });
      }
      return;
    }

    player.position = imagePxToWorld(resolvedPx, this.imageWidth, this.imageHeight);

    const reachedTarget =
      player.moveTarget !== null &&
      resolvedPx === proposedPx &&
      Math.hypot(player.position.x - player.moveTarget.x, player.position.y - player.moveTarget.y) <
        ARRIVE_EPSILON;

    if (reachedTarget) {
      player.moveTarget = null;
      this.broadcast({ type: "PLAYER_STOPPED", playerId: player.id, position: player.position });
    } else {
      this.broadcast({
        type: "PLAYER_MOVED",
        playerId: player.id,
        position: player.position,
        target: player.moveTarget,
      });
    }
  }

  private broadcastPositionSync(): void {
    if (this.players.size === 0) return;
    this.broadcast({
      type: "POSITION_SYNC",
      players: Array.from(this.players.values()).map((p) => ({ playerId: p.id, position: p.position })),
      serverTime: Date.now(),
    });
  }

  private clampToWorld(pos: WorldPosition): WorldPosition {
    return { x: Math.min(1, Math.max(0, pos.x)), y: Math.min(1, Math.max(0, pos.y)) };
  }

  /** So aceita vetores logicos (-1/0/1 por eixo) — nao confia em magnitude arbitraria vinda do cliente. */
  private normalizeDirection(dir: WorldPosition): WorldPosition {
    return { x: Math.sign(dir.x), y: Math.sign(dir.y) };
  }

  private toTavernPlayer(player: RoomPlayer): TavernPlayer {
    return {
      id: player.id,
      name: player.character.name,
      level: player.character.level,
      tokenImageUrl: player.character.tokenImageUrl,
      portraitImageUrl: player.character.portraitImageUrl,
      accentColor: player.character.accentColor,
      position: player.position,
    };
  }

  private broadcast(event: ServerEvent): void {
    const payload = JSON.stringify(event);
    for (const player of this.players.values()) player.socket.send(payload);
  }

  private sendTo(socket: RoomSocket, event: ServerEvent): void {
    socket.send(JSON.stringify(event));
  }
}
