import { useState } from "react";
import type { TavernPlayer } from "../engine/types";

interface PlayersPanelProps {
  players: TavernPlayer[];
}

export function PlayersPanel({ players }: PlayersPanelProps) {
  const [collapsed, setCollapsed] = useState(false);
  const sorted = [...players].sort((a, b) => b.level - a.level);

  return (
    <section className="tavern-panel tavern-players" aria-label="Jogadores na taverna">
      <div className="tavern-players__header">
        <span>Jogadores na Taverna ({players.length})</span>
        <button
          type="button"
          className="tavern-players__toggle"
          onClick={() => setCollapsed((c) => !c)}
          aria-expanded={!collapsed}
        >
          {collapsed ? "▸" : "▾"}
        </button>
      </div>
      {!collapsed && (
        <ul className="tavern-players__list">
          {sorted.map((p) => (
            <li className="tavern-players__row" key={p.id}>
              {/* retrato real, sincronizado do Foundry — sem placeholder de classe */}
              <img
                className="tavern-players__portrait"
                src={p.portraitImageUrl}
                alt=""
                width={26}
                height={26}
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.visibility = "hidden";
                }}
              />
              <span className="tavern-players__name">{p.name}</span>
              <span className="tavern-players__level">Lv {p.level}</span>
            </li>
          ))}
          {sorted.length === 0 && (
            <li className="tavern-players__row">Ninguem mais na taverna agora.</li>
          )}
        </ul>
      )}
    </section>
  );
}
