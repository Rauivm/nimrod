import type { TavernTransport, ConnectionStatus } from "./socket";
import type {
  ClientEvent,
  ServerEvent,
  TavernPlayer,
  ChatMessage,
  MissionSummary,
} from "./types";

/**
 * Simula o backend da taverna em memoria: personagens caminhando,
 * mensagens de chat aparecendo e status de missao mudando.
 * Serve para desenvolver/demonstrar a UI sem depender do Fastify/Redis
 * ainda nao conectados a este experimento.
 */
export class MockTavernTransport implements TavernTransport {
  private eventHandlers = new Set<(event: ServerEvent) => void>();
  private statusHandlers = new Set<(status: ConnectionStatus) => void>();
  private timers: number[] = [];

  private players: TavernPlayer[] = SEED_PLAYERS.map((p) => ({ ...p }));

  connect(): void {
    this.emit("connecting");
    this.timers.push(
      window.setTimeout(() => {
        this.emit("open");
        this.players.forEach((player) =>
          this.dispatch({ type: "player_joined", player })
        );
        SEED_MISSIONS.forEach((mission) =>
          this.dispatch({ type: "mission_update", mission })
        );
        this.startAmbientLoop();
      }, 400)
    );
  }

  disconnect(): void {
    this.timers.forEach((t) => window.clearTimeout(t));
    this.timers = [];
    this.emit("closed");
  }

  send(event: ClientEvent): void {
    // Eco simplificado: o "servidor" mock aceita qualquer movimento/chat
    // do jogador local sem validacao (o backend real faria validacao de
    // colisao, permissao de canal, etc).
    if (event.type === "chat_send") {
      const message: ChatMessage = {
        id: crypto.randomUUID(),
        authorId: "local-player",
        authorName: "Arthur Dent",
        channel: event.channel,
        text: event.text,
        timestamp: Date.now(),
      };
      this.dispatch({ type: "chat_message", message });
    }
    if (event.type === "move_request") {
      this.dispatch({
        type: "player_moved",
        playerId: "local-player",
        target: event.target,
      });
    }
    if (event.type === "sit_request") {
      this.dispatch({
        type: "player_seated",
        playerId: "local-player",
        seated: event.seated,
      });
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

  private emit(status: ConnectionStatus): void {
    this.statusHandlers.forEach((h) => h(status));
  }

  private dispatch(event: ServerEvent): void {
    this.eventHandlers.forEach((h) => h(event));
  }

  /** Movimento aleatorio leve + falas ocasionais, so para dar vida ao protótipo. */
  private startAmbientLoop(): void {
    const wanderers = this.players.filter((p) => !p.seated && !p.isLocalPlayer);

    const moveTick = () => {
      const walker = wanderers[Math.floor(Math.random() * wanderers.length)];
      if (walker) {
        const target = {
          x: clamp01(walker.position.x + (Math.random() - 0.5) * 0.18),
          y: clamp01(walker.position.y + (Math.random() - 0.5) * 0.12),
        };
        walker.position = target;
        this.dispatch({ type: "player_moved", playerId: walker.id, target });
      }
      this.timers.push(window.setTimeout(moveTick, 3500 + Math.random() * 3000));
    };

    const chatTick = () => {
      const speaker = this.players[Math.floor(Math.random() * this.players.length)];
      const line = AMBIENT_LINES[Math.floor(Math.random() * AMBIENT_LINES.length)];
      if (speaker) {
        this.dispatch({
          type: "chat_message",
          message: {
            id: crypto.randomUUID(),
            authorId: speaker.id,
            authorName: speaker.name,
            channel: "global",
            text: line,
            timestamp: Date.now(),
          },
        });
      }
      this.timers.push(window.setTimeout(chatTick, 9000 + Math.random() * 6000));
    };

    const missionTick = () => {
      const mission = SEED_MISSIONS[Math.floor(Math.random() * SEED_MISSIONS.length)];
      this.dispatch({ type: "mission_update", mission });
      this.timers.push(window.setTimeout(missionTick, 20000));
    };

    this.timers.push(window.setTimeout(moveTick, 2500));
    this.timers.push(window.setTimeout(chatTick, 6000));
    this.timers.push(window.setTimeout(missionTick, 15000));
  }
}

function clamp01(v: number): number {
  return Math.min(0.92, Math.max(0.08, v));
}

const AMBIENT_LINES = [
  "Alguem para uma aventura?",
  "Tenho uma missao preparada!",
  "Bora! Cade o grupo?",
  "To dentro. Chama ai.",
  "Uma cancao para os herois!",
  "Precisando de um curandeiro.",
  "Vamos nessa.",
  "Quem topa a Mina Esquecida?",
];

const SEED_PLAYERS: TavernPlayer[] = [
  {
    id: "local-player",
    name: "Arthur Dent",
    level: 12,
    class: "mago",
    status: "online",
    position: { x: 0.4925, y: 0.2424 },
    target: null,
    speed: 0.05,
    seated: false,
    isLocalPlayer: true,
  },
  {
    id: "maegor",
    name: "Maegor",
    level: 14,
    class: "guerreiro",
    status: "online",
    position: { x: 0.0746, y: 0.1364 },
    target: null,
    speed: 0.04,
    seated: false,
  },
  {
    id: "lyra",
    name: "Lyra Stark",
    level: 11,
    class: "clerigo",
    status: "online",
    position: { x: 0.4776, y: 0.5606 },
    target: null,
    speed: 0.04,
    seated: false,
  },
  {
    id: "nereu",
    name: "Nereu",
    level: 10,
    class: "arqueiro",
    status: "online",
    position: { x: 0.7313, y: 0.2879 },
    target: null,
    speed: 0.045,
    seated: false,
  },
  {
    id: "bardo-ellion",
    name: "Bardo Ellion",
    level: 9,
    class: "bardo",
    status: "online",
    position: { x: 0.403, y: 0.053 },
    target: null,
    speed: 0,
    seated: false,
  },
  {
    id: "eldric",
    name: "Eldric",
    level: 13,
    class: "guerreiro",
    status: "ausente",
    position: { x: 0.7761, y: 0.6136 },
    target: null,
    speed: 0.03,
    seated: true,
  },
  {
    id: "selene",
    name: "Selene",
    level: 9,
    class: "arqueiro",
    status: "online",
    position: { x: 0.1896, y: 0.9045 },
    target: null,
    speed: 0.03,
    seated: true,
  },
];

const SEED_MISSIONS: MissionSummary[] = [
  {
    id: "goblins-floresta",
    title: "Goblins na Floresta",
    levelRange: "Nivel 5-7",
    status: "aberta",
    playersJoined: 2,
    playersNeeded: 5,
  },
  {
    id: "mina-esquecida",
    title: "Mina Esquecida",
    levelRange: "Nivel 8-10",
    status: "preparando",
    playersJoined: 4,
    playersNeeded: 4,
  },
  {
    id: "arena-aberta",
    title: "Arena Aberta",
    levelRange: "Todos os niveis",
    status: "aberta",
    playersJoined: 0,
    playersNeeded: 3,
  },
];

export { SEED_MISSIONS };
