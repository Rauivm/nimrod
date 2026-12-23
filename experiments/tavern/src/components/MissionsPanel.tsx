import type { MissionSummary } from "../engine/types";

const STATUS_LABEL: Record<MissionSummary["status"], string> = {
  aberta: "Aberta",
  preparando: "Preparando...",
  pronta: "Pronta",
};

interface MissionsPanelProps {
  missions: MissionSummary[];
}

export function MissionsPanel({ missions }: MissionsPanelProps) {
  return (
    <section className="tavern-panel tavern-missions" aria-label="Missoes disponiveis">
      <div className="tavern-missions__header">Missoes Disponiveis</div>
      <ul className="tavern-missions__list">
        {missions.map((m) => (
          <li className="tavern-missions__item" key={m.id}>
            <div>
              <div className="tavern-missions__title">{m.title}</div>
              <div className="tavern-missions__meta">
                {m.levelRange} · {m.playersJoined}/{m.playersNeeded} jogadores
              </div>
            </div>
            <span className="tavern-missions__status" data-status={m.status}>
              {STATUS_LABEL[m.status]}
            </span>
          </li>
        ))}
        {missions.length === 0 && (
          <li className="tavern-missions__meta">Nenhuma missao publicada agora.</li>
        )}
      </ul>
    </section>
  );
}
