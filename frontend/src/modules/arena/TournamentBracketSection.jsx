import { useState } from 'react';
import { Check, Play, Plus, Trophy } from 'lucide-react';
import { TIER_CONFIG } from './arenaV2Helpers';

const STATUS_LABELS = {
  registration: 'Inscrições abertas',
  running: 'Em andamento',
  completed: 'Concluído',
  cancelled: 'Cancelado',
};

function TournamentCard({ t, characters, isGM, busy, onSimulateRound, onJoin, onCancel, onReport }) {
  const [selectedCharId, setSelectedCharId] = useState('');
  const [strategy, setStrategy] = useState('balanced');

  const eligible = characters.filter((c) => !c.isDead && c.active);
  const entryById = new Map((t.entries || []).map((e) => [e.id, e]));
  const rounds = [...new Set((t.games || []).map((g) => g.round))].sort((a, b) => a - b);
  const champion = t.champion_id ? entryById.get(t.champion_id) : null;
  const rewards = t.rewards || {};

  const levelSummary =
    t.levelMode === 'tier' && t.tier
      ? TIER_CONFIG[t.tier]?.label || `Tier ${t.tier}`
      : `Nível ${t.level}`;

  return (
    <article className="arena-v2-panel arena-v2-tournament-card">
      <header className="arena-v2-tournament-head">
        <div>
          <p className="arena-v2-eyebrow">
            {STATUS_LABELS[t.status] || t.status} •{' '}
            {t.format === 'double' ? 'Eliminação Dupla' : 'Mata-mata Simples'} • {levelSummary} •{' '}
            {t.entries?.length || 0}/{t.size} vagas
          </p>
          <h3>{t.name}</h3>
          {(rewards.bonusRankingPoints > 0 || rewards.goldPo > 0 || rewards.championBadgeName) && (
            <p className="arena-v2-tournament-rewards">
              Premiação: +{rewards.bonusRankingPoints || 0} pts • {rewards.goldPo || 0} PO
              {rewards.championBadgeName ? ` • Badge "${rewards.championBadgeName}"` : ''}
            </p>
          )}
        </div>

        {isGM && ['registration', 'running'].includes(t.status) && (
          <div className="arena-v2-tournament-actions">
            <button
              type="button"
              disabled={busy}
              className="arena-v2-btn-primary"
              onClick={() => onSimulateRound(t.id)}
            >
              <Play size={14} />
              Simular Rodada
            </button>
            <button
              type="button"
              disabled={busy}
              className="arena-v2-btn-ghost"
              onClick={() => onCancel(t.id)}
            >
              Cancelar
            </button>
          </div>
        )}
      </header>

      {t.blocked_reason && <p className="arena-v2-form-error">{t.blocked_reason}</p>}

      {champion && (
        <div className="arena-v2-champion-banner">
          <Trophy size={16} />
          <span>
            Campeão: <strong>{champion.name}</strong>
          </span>
        </div>
      )}

      {/* Inscrição rápida do jogador */}
      {t.status === 'registration' && (t.entries?.length || 0) < t.size && eligible.length > 0 && (
        <form
          className="arena-v2-tournament-signup"
          onSubmit={(e) => {
            e.preventDefault();
            if (!selectedCharId) return;
            onJoin(t.id, { characterId: selectedCharId, strategy, quoteHash: t.quoteHash });
          }}
        >
          <select
            aria-label={`Inscrever personagem em ${t.name}`}
            value={selectedCharId}
            onChange={(e) => setSelectedCharId(e.target.value)}
            required
          >
            <option value="">Inscrever meu personagem...</option>
            {eligible.map((c) => (
              <option key={c.characterId} value={c.characterId}>
                {c.name} • Nv. {c.level}
              </option>
            ))}
          </select>
          <select
            aria-label={`Estratégia em ${t.name}`}
            value={strategy}
            onChange={(e) => setStrategy(e.target.value)}
          >
            <option value="balanced">Equilibrado</option>
            <option value="aggressive">Agressivo</option>
            <option value="defensive">Defensivo</option>
          </select>
          <button type="submit" disabled={busy || !selectedCharId} className="arena-v2-btn-secondary">
            Inscrever
          </button>
        </form>
      )}

      {/* Lista de inscritos enquanto não começou */}
      {!rounds.length && t.entries?.length > 0 && (
        <div className="arena-v2-showcase">
          {t.entries.map((e) => (
            <span key={e.id} className="arena-v2-char-chip">
              {e.name} {e.isLegendaryNpc ? '★' : ''}
              <small>Nv.{e.level}</small>
            </span>
          ))}
        </div>
      )}

      {/* Visualização da Chave (Bracket) */}
      {rounds.length > 0 && (
        <div className="arena-v2-bracket-scroll">
          {rounds.map((round) => (
            <div key={round} className="arena-v2-bracket-col">
              <h4>Rodada {round}</h4>
              {t.games
                .filter((g) => g.round === round)
                .map((game) => (
                  <div key={game.id} className="arena-v2-bracket-game">
                    {[0, 1].map((slot) => {
                      const entry = entryById.get(game.entrants[slot]);
                      const won = game.outcome && game.outcome.winner === game.entrants[slot];
                      return (
                        <div key={slot} className={`arena-v2-bracket-slot ${won ? 'is-winner' : ''}`}>
                          <span>
                            {entry ? `${entry.name}${entry.isLegendaryNpc ? ' ★' : ''}` : 'A definir'}
                          </span>
                          {won && <Check size={13} />}
                        </div>
                      );
                    })}
                    {game.attempt?.canView && (
                      <button
                        type="button"
                        className="arena-v2-bracket-report-btn"
                        onClick={() => onReport(game.attempt.matchId)}
                      >
                        Ver relatório
                      </button>
                    )}
                  </div>
                ))}
            </div>
          ))}
        </div>
      )}
    </article>
  );
}

export default function TournamentBracketSection({
  tournaments = [],
  characters = [],
  isGM,
  busy,
  onSimulateRound,
  onJoin,
  onCancel,
  onReport,
  onOpenCreate,
}) {
  if (!tournaments.length) {
    return (
      <div className="arena-v2-empty-state">
        <Trophy size={28} className="arena-v2-gold-icon" />
        <h3>Nenhum torneio ativo no momento</h3>
        <p className="arena-muted">
          O mestre pode criar uma chave de 4, 8 ou 16 vagas e preencher com NPCs em segundos.
        </p>
        {isGM && (
          <button type="button" className="arena-v2-btn-primary" onClick={onOpenCreate}>
            <Plus size={15} />
            Criar Torneio
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="arena-v2-tournaments-stack">
      {tournaments.map((t) => (
        <TournamentCard
          key={t.id}
          t={t}
          characters={characters}
          isGM={isGM}
          busy={busy}
          onSimulateRound={onSimulateRound}
          onJoin={onJoin}
          onCancel={onCancel}
          onReport={onReport}
        />
      ))}
    </div>
  );
}
