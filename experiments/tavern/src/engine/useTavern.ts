import { useCallback, useEffect, useRef, useState } from "react";
import { TavernScene } from "./TavernScene";
import { WebSocketTransport, type ConnectionStatus, type TavernTransport } from "./socket";
import { fetchMySession, selectCharacter as apiSelectCharacter } from "./nimrodApi";
import type {
  ChatChannel,
  ChatMessage,
  NimrodCharacter,
  NimrodSession,
  TavernPlayer,
  WorldPosition,
} from "./types";

const CHAT_HISTORY_LIMIT = 60;

export type TavernStatus =
  | "loading-session"
  | "needs-character-selection"
  | "connecting"
  | "ready"
  | "no-characters"
  | "error";

export interface UseTavernResult {
  mountRef: React.RefObject<HTMLDivElement>;
  status: TavernStatus;
  errorMessage: string | null;
  characters: NimrodCharacter[];
  players: TavernPlayer[];
  chatMessages: ChatMessage[];
  connectionStatus: ConnectionStatus;
  selectCharacterAndEnter: (characterId: string) => void;
  sendChat: (text: string, channel: ChatChannel) => void;
  requestMove: (target: WorldPosition) => void;
  setDirection: (direction: WorldPosition) => void;
}

function characterToLocalPlayer(character: NimrodCharacter, spawn: WorldPosition): TavernPlayer {
  return {
    id: character.id,
    name: character.name,
    level: character.level,
    tokenImageUrl: character.tokenImageUrl,
    portraitImageUrl: character.portraitImageUrl,
    accentColor: character.accentColor,
    position: spawn,
    isLocalPlayer: true,
  };
}

/**
 * Conecta direto no `/ws` que ja existe — mesmo mecanismo do WsContext.jsx
 * do frontend principal (same-origin, sem ticket, sem query string). A
 * identificacao do usuario acontece dentro do proprio backend
 * (cfAuthMiddleware olhando pra headers da conexao), nao aqui.
 */
function buildDirectWsUrl(): string {
  const proto = window.location.protocol === "https:" ? "wss" : "ws";
  return `${proto}://${window.location.host}/ws`;
}

export function useTavern(): UseTavernResult {
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<TavernScene | null>(null);
  const transportRef = useRef<TavernTransport | null>(null);

  const [status, setStatus] = useState<TavernStatus>("loading-session");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [session, setSession] = useState<NimrodSession | null>(null);
  const [activeCharacterId, setActiveCharacterId] = useState<string | null>(null);

  const [players, setPlayers] = useState<Map<string, TavernPlayer>>(new Map());
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>("connecting");

  // 1) Carrega a sessao real (usuario + personagens) assim que o componente monta.
  useEffect(() => {
    let cancelled = false;
    fetchMySession()
      .then((s) => {
        if (cancelled) return;
        setSession(s);
        if (s.characters.length === 0) {
          setStatus("no-characters");
        } else if (s.characters.length === 1) {
          setActiveCharacterId(s.characters[0].id);
        } else {
          setStatus("needs-character-selection");
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMessage(err instanceof Error ? err.message : "Falha ao carregar sessao.");
        setStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // 2) Uma vez com personagem ativo definido, monta a cena Pixi e conecta o WS real.
  useEffect(() => {
    if (!activeCharacterId || !session) return;
    const character = session.characters.find((c) => c.id === activeCharacterId);
    if (!character) return;
    const mount = mountRef.current;
    if (!mount) return;

    setStatus("connecting");
    let cancelled = false;

    const scene = new TavernScene({
      onFloorClick: (worldPos) => {
        scene.setLocalTarget(worldPos);
        transportRef.current?.send({ type: "MOVE_REQUEST", target: worldPos });
      },
    });
    sceneRef.current = scene;

    const transport = new WebSocketTransport(() => Promise.resolve(buildDirectWsUrl()));
    transportRef.current = transport;

    const unsubEvents = transport.onEvent((event) => {
      switch (event.type) {
        case "PLAYER_JOINED":
          scene.addOrUpdatePlayer(event.player);
          setPlayers((prev) => new Map(prev).set(event.player.id, event.player));
          break;
        case "PLAYER_LEFT":
          scene.removePlayer(event.playerId);
          setPlayers((prev) => {
            const next = new Map(prev);
            next.delete(event.playerId);
            return next;
          });
          break;
        case "PLAYER_MOVED":
          scene.applyServerPosition(event.playerId, event.position);
          break;
        case "PLAYER_STOPPED":
          scene.applyServerStop(event.playerId, event.position);
          break;
        case "POSITION_SYNC":
          for (const p of event.players) scene.applyServerPosition(p.playerId, p.position);
          break;
        case "CHAT_MESSAGE":
          scene.say(event.message.authorId, event.message.text);
          setChatMessages((prev) => {
            const next = [...prev, event.message];
            return next.length > CHAT_HISTORY_LIMIT
              ? next.slice(next.length - CHAT_HISTORY_LIMIT)
              : next;
          });
          break;
        case "ERROR":
          console.error("[tavern] erro do servidor:", event.code, event.message);
          break;
      }
    });

    const unsubStatus = transport.onStatusChange((s) => {
      setConnectionStatus(s);
      if (s === "open") {
        transport.send({ type: "JOIN", characterId: character.id } as any);
        if (!cancelled) setStatus("ready");
      }
    });

    // Enquanto o servidor nao manda a posicao autoritativa inicial (ela vem
    // via PLAYER_JOINED do proprio personagem), usamos um spawn provisorio
    // no centro do mapa so pra ter algo pra renderizar; o primeiro
    // PLAYER_JOINED do servidor sobrescreve isso imediatamente.
    scene.init(mount).then(() => {
      if (cancelled) return;
      scene.addOrUpdatePlayer(characterToLocalPlayer(character, { x: 0.5, y: 0.5 }));
      transport.connect();
    });

    return () => {
      cancelled = true;
      unsubEvents();
      unsubStatus();
      transport.disconnect();
      scene.destroy();
      sceneRef.current = null;
      transportRef.current = null;
    };
  }, [activeCharacterId, session]);

  const selectCharacterAndEnter = useCallback((characterId: string) => {
    apiSelectCharacter(characterId).catch((err) => {
      // nao bloqueia a entrada na taverna se a rota de selecao "oficial" do
      // Nimrod falhar/nao existir ainda — so registra e segue com o personagem escolhido.
      console.warn("[tavern] selectCharacter falhou (seguindo mesmo assim):", err);
    });
    setActiveCharacterId(characterId);
  }, []);

  const sendChat = useCallback((text: string, channel: ChatChannel) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    transportRef.current?.send({ type: "CHAT_SEND", channel, text: trimmed });
  }, []);

  const requestMove = useCallback((target: WorldPosition) => {
    sceneRef.current?.setLocalTarget(target);
    transportRef.current?.send({ type: "MOVE_REQUEST", target });
  }, []);

  const setDirection = useCallback((direction: WorldPosition) => {
    sceneRef.current?.setLocalDirection(direction);
    transportRef.current?.send({ type: "DIRECTION_REQUEST", direction });
  }, []);

  return {
    mountRef,
    status,
    errorMessage,
    characters: session?.characters ?? [],
    players: Array.from(players.values()),
    chatMessages,
    connectionStatus,
    selectCharacterAndEnter,
    sendChat,
    requestMove,
    setDirection,
  };
}