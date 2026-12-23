import { useEffect, useState } from "react";
import { useTavern } from "./engine/useTavern";
import { useKeyboardMovement } from "./engine/useKeyboardMovement";
import type { MissionSummary } from "./engine/types";
import { TavernHeader, LeftMenu, type MenuItem } from "./components/HeaderAndMenu";
import { ActionBar, type ActionBarItem } from "./components/ActionBar";
import { ChatPanel } from "./components/ChatPanel";
import { PlayersPanel } from "./components/PlayersPanel";
import { MissionsPanel } from "./components/MissionsPanel";
import { CharacterSelect } from "./components/CharacterSelect";
import { StatusScreen } from "./components/StatusScreen";
import "./styles/tavern.css";

const MENU_ITEMS: MenuItem[] = [
  { id: "missoes", label: "Missoes", icon: "📜" },
  { id: "personagem", label: "Personagem", icon: "🛡" },
  { id: "inventario", label: "Inventario", icon: "🎒" },
  { id: "mensagens", label: "Mensagens", icon: "✉" },
  { id: "configuracoes", label: "Configuracoes", icon: "⚙" },
];

const ACTION_ITEMS: ActionBarItem[] = [
  { id: "mapa", label: "Mapa do Mundo", icon: "🗺" },
  { id: "taverna", label: "Taverna", icon: "📖" },
  { id: "perfil", label: "Perfil", icon: "👤" },
  { id: "guilda", label: "Guilda", icon: "🏰" },
  { id: "ranking", label: "Ranking", icon: "🏆" },
];

export function Tavern() {
  const {
    mountRef,
    status,
    errorMessage,
    characters,
    players,
    chatMessages,
    connectionStatus,
    selectCharacterAndEnter,
    sendChat,
    setDirection,
  } = useTavern();

  const [activeSection, setActiveSection] = useState<string>("");
  const [activeTab, setActiveTab] = useState("taverna");
  const clock = useClock();

  // WASD/setas: so ativo quando ja estamos de fato dentro da taverna.
  useKeyboardMovement(setDirection, status === "ready");

  // Sem missoes reais ainda: PLAYER_JOINED/LEFT/MOVED/CHAT_MESSAGE sao os
  // unicos eventos deste contrato. O painel fica pronto pra receber dados
  // reais assim que existir um evento/endpoint de missoes.
  const missions: MissionSummary[] = [];

  return (
    <div className="tavern-stage">
      <div className="tavern-stage__canvas-mount" ref={mountRef} />

      <div className="tavern-stage__ui">
        <TavernHeader
          tavernName="Taverna do Grifo Dourado"
          realm="Kassanthar"
          clock={clock}
          connectionStatus={connectionStatus}
        />

        {status === "ready" && (
          <>
            <LeftMenu items={MENU_ITEMS} activeId={activeSection} onSelect={setActiveSection} />
            <ActionBar items={ACTION_ITEMS} activeId={activeTab} onSelect={setActiveTab} />
            <ChatPanel messages={chatMessages} onSend={sendChat} />
            <PlayersPanel players={players} />
            <MissionsPanel missions={missions} />
          </>
        )}

        {status === "loading-session" && (
          <StatusScreen title="Carregando sua sessao..." message="Buscando seus personagens no Nimrod." />
        )}

        {status === "connecting" && (
          <StatusScreen title="Entrando na taverna..." message="Conectando ao servidor." />
        )}

        {status === "needs-character-selection" && (
          <CharacterSelect characters={characters} onSelect={selectCharacterAndEnter} />
        )}

        {status === "no-characters" && (
          <StatusScreen
            tone="error"
            title="Nenhum personagem encontrado"
            message="Voce precisa de um personagem no Nimrod antes de entrar na Taverna."
          />
        )}

        {status === "error" && (
          <StatusScreen
            tone="error"
            title="Nao foi possivel entrar na taverna"
            message={errorMessage ?? "Erro desconhecido."}
          />
        )}
      </div>
    </div>
  );
}

/** Relogio do reino simples, so para preencher o cabecalho (HH:MM local). */
function useClock(): string {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  return `${now.getHours().toString().padStart(2, "0")}:${now
    .getMinutes()
    .toString()
    .padStart(2, "0")}`;
}
