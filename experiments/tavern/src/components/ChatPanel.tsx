import { useState, type FormEvent } from "react";
import type { ChatMessage } from "../engine/types";

const CHANNELS: { id: ChatMessage["channel"]; label: string }[] = [
  { id: "global", label: "Global" },
  { id: "taverna", label: "Taverna" },
  { id: "grupo", label: "Grupo" },
];

interface ChatPanelProps {
  messages: ChatMessage[];
  onSend: (text: string, channel: ChatMessage["channel"]) => void;
}

export function ChatPanel({ messages, onSend }: ChatPanelProps) {
  const [activeChannel, setActiveChannel] = useState<ChatMessage["channel"]>("global");
  const [draft, setDraft] = useState("");

  const visible = messages.filter(
    (m) => m.channel === activeChannel || m.channel === "sistema"
  );

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!draft.trim()) return;
    onSend(draft, activeChannel);
    setDraft("");
  }

  return (
    <section className="tavern-panel tavern-chat" aria-label="Chat da taverna">
      <div className="tavern-chat__tabs" role="tablist">
        {CHANNELS.map((c) => (
          <button
            key={c.id}
            type="button"
            role="tab"
            aria-selected={activeChannel === c.id}
            className="tavern-chat__tab"
            data-active={activeChannel === c.id}
            onClick={() => setActiveChannel(c.id)}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div className="tavern-chat__log">
        {visible.length === 0 && (
          <p className="tavern-chat__text">Nenhuma mensagem ainda neste canal.</p>
        )}
        {visible.map((m) => (
          <p className="tavern-chat__line" key={m.id}>
            <span
              className="tavern-chat__author"
              style={{ color: m.channel === "sistema" ? undefined : authorColor(m.authorId) }}
            >
              {m.authorName}
            </span>
            <span className="tavern-chat__text">{m.text}</span>
            <span className="tavern-chat__time">{formatTime(m.timestamp)}</span>
          </p>
        ))}
      </div>

      <form className="tavern-chat__form" onSubmit={handleSubmit}>
        <input
          className="tavern-chat__input"
          placeholder="Digite uma mensagem..."
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={280}
        />
        <button type="submit" className="tavern-chat__send">
          Enviar
        </button>
      </form>
    </section>
  );
}

function formatTime(ts: number): string {
  const d = new Date(ts);
  return `${d.getHours().toString().padStart(2, "0")}:${d
    .getMinutes()
    .toString()
    .padStart(2, "0")}`;
}

const PALETTE = ["#e7c77a", "#7fb3d5", "#e08a3c", "#6ea15a", "#c98a8a", "#a892d1"];
function authorColor(authorId: string): string {
  let hash = 0;
  for (let i = 0; i < authorId.length; i++) hash = (hash * 31 + authorId.charCodeAt(i)) >>> 0;
  return PALETTE[hash % PALETTE.length];
}
