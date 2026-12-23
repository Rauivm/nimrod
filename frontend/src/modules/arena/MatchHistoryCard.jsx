import { ChevronDown, Clock, ExternalLink, Flame, Heart, Shield, Sparkles, Swords } from 'lucide-react';

function CombatantChip({ combatant, align = 'left' }) {
  const initial = (combatant.characterName || '?').slice(0, 1).toUpperCase();
  const displayName = combatant.isDead ? `† ${combatant.characterName} 🥀` : combatant.characterName;

  return (
    <div className={`arena-v2-combatant ${align === 'right' ? 'is-right' : ''}`}>
      {combatant.avatarUrl ? (
        <img src={combatant.avatarUrl} alt={combatant.characterName} className="arena-v2-avatar" />
      ) : (
        <div className="arena-v2-avatar arena-v2-avatar-fallback" aria-hidden="true">
          {initial}
        </div>
      )}

      <div className="arena-v2-combatant-meta">
        <div className="arena-v2-combatant-owner-row">
          <span className="arena-v2-owner">
            {combatant.kind === 'npc' ? 'NPC' : combatant.ownerDisplayName}
          </span>
          {combatant.isLegendaryNpc && (
            <span className="arena-v2-legendary-tag">[★ LENDÁRIO]</span>
          )}
        </div>
        <p className={`arena-v2-char-name ${combatant.isDead ? 'is-dead' : ''}`}>
          {displayName} <span className="arena-v2-level">• Nv. {combatant.level}</span>
        </p>
      </div>
    </div>
  );
}

function ComparativeBar({ label, icon, leftValue, rightValue, toneClass, extraRight = '' }) {
  const max = Math.max(leftValue, rightValue, 1);
  const leftPct = Math.round((leftValue / max) * 100);
  const rightPct = Math.round((rightValue / max) * 100);

  return (
    <div className="arena-v2-stat-row">
      <div className="arena-v2-stat-values">
        <span className="arena-v2-mono">{leftValue}</span>
        <span className="arena-v2-stat-label">
          {icon}
          {label}
          {extraRight ? ` ${extraRight}` : ''}
        </span>
        <span className="arena-v2-mono">{rightValue}</span>
      </div>
      <div className="arena-v2-stat-bars">
        <div className="arena-v2-bar-track is-left">
          <div className={`arena-v2-bar-fill ${toneClass}`} style={{ width: `${leftPct}%` }} />
        </div>
        <div className="arena-v2-bar-track is-right">
          <div className="arena-v2-bar-fill is-opponent" style={{ width: `${rightPct}%` }} />
        </div>
      </div>
    </div>
  );
}

export default function MatchHistoryCard({ match, expanded, onToggle, onOpenFullReport }) {
  const isPending = ['queued', 'running'].includes(match.status);
  const isCancelled = match.status === 'cancelled';
  const isWin = match.outcome === 'victory';
  const isLoss = match.outcome === 'defeat';

  const statusTone = isWin ? 'is-win' : isLoss ? 'is-loss' : isCancelled ? 'is-cancelled' : 'is-draw';
  const statusLabel = isPending
    ? match.status === 'queued' ? 'Na fila' : 'Simulando'
    : isCancelled
    ? 'Cancelada'
    : isWin
    ? 'Vitória'
    : isLoss
    ? 'Derrota'
    : 'Empate';

  const viewerSlot = match.viewerSlot === 1 ? 1 : 0;
  const left = match.combatants?.[viewerSlot] || match.combatants?.[0];
  const right = match.combatants?.[1 - viewerSlot] || match.combatants?.[1];
  const leftStats = match.stats?.[viewerSlot] || { damageDealt: 0, damageMitigated: 0, healingDone: 0, criticalHits: 0 };
  const rightStats = match.stats?.[1 - viewerSlot] || { damageDealt: 0, damageMitigated: 0, healingDone: 0, criticalHits: 0 };

  return (
    <article className={`arena-v2-match-card ${statusTone}`}>
      <span className="arena-v2-match-rail" aria-hidden="true" />

      <button
        type="button"
        className="arena-v2-match-summary"
        onClick={onToggle}
        aria-expanded={expanded}
      >
        <div className="arena-v2-match-top">
          <div className="arena-v2-match-pills">
            <span className={`arena-v2-outcome-badge ${statusTone}`}>{statusLabel}</span>
            {match.status === 'completed' && (
              <span className="arena-v2-points-pill">
                +{match.pointsAwarded} {match.pointsAwarded === 1 ? 'pt' : 'pts'}
                {match.legendaryBonusApplied ? ' (2× Lendário)' : ''}
              </span>
            )}
            <span className="arena-v2-turns-pill">
              <Clock size={13} />
              {match.totalTurns} {match.totalTurns === 1 ? 'turno' : 'turnos'}
            </span>
          </div>

          <span className="arena-v2-expand-cta">
            {expanded ? 'Ocultar relatório' : 'Ver relatório →'}
            <ChevronDown size={15} className={expanded ? 'is-rotated' : ''} />
          </span>
        </div>

        <div className="arena-v2-matchup">
          {left && <CombatantChip combatant={left} align="left" />}
          <span className="arena-v2-vs-pill" aria-hidden="true">VS</span>
          {right && <CombatantChip combatant={right} align="right" />}
        </div>

        {match.finishingBlow && (
          <div className="arena-v2-finishing-blow">
            <Flame size={14} className="arena-v2-blow-icon" />
            <span>{match.finishingBlow.formattedLabel}</span>
            {match.finishingBlow.isCritical && <span className="arena-v2-nat20">NAT 20</span>}
          </div>
        )}
      </button>

      {expanded && (
        <div className="arena-v2-match-details">
          <div className="arena-v2-compare-header">
            <strong>{left?.characterName}</strong>
            <span>Estatísticas Comparativas</span>
            <strong>{right?.characterName}</strong>
          </div>

          <div className="arena-v2-compare-grid">
            <ComparativeBar
              label="Dano Total Causado"
              icon={<Swords size={13} />}
              leftValue={leftStats.damageDealt}
              rightValue={rightStats.damageDealt}
              toneClass="is-damage"
            />
            <ComparativeBar
              label="Dano Mitigado / Esquivado"
              icon={<Shield size={13} />}
              leftValue={leftStats.damageMitigated}
              rightValue={rightStats.damageMitigated}
              toneClass="is-mitigated"
              extraRight={
                (leftStats.dodgedAttacks || rightStats.dodgedAttacks)
                  ? `(${leftStats.dodgedAttacks || 0} vs ${rightStats.dodgedAttacks || 0} esq.)`
                  : ''
              }
            />
            <ComparativeBar
              label="Cura Realizada"
              icon={<Heart size={13} />}
              leftValue={leftStats.healingDone}
              rightValue={rightStats.healingDone}
              toneClass="is-healing"
            />
            <ComparativeBar
              label="Críticos (Nat 20)"
              icon={<Sparkles size={13} />}
              leftValue={leftStats.criticalHits}
              rightValue={rightStats.criticalHits}
              toneClass="is-crit"
            />
          </div>

          <div className="arena-v2-log-section">
            <div className="arena-v2-log-head">
              <h4>Log de Combate (Foundry VTT)</h4>
              {onOpenFullReport && (
                <button
                  type="button"
                  className="arena-v2-full-report-btn"
                  onClick={() => onOpenFullReport(match.id)}
                >
                  Auditoria completa <ExternalLink size={12} />
                </button>
              )}
            </div>

            {!match.combatLog?.length ? (
              <p className="arena-muted">
                {isPending ? 'Aguardando simulação do combate...' : 'Sem eventos resumidos registrados.'}
              </p>
            ) : (
              <ol className="arena-v2-turn-list">
                {match.combatLog.map((entry, idx) => (
                  <li
                    key={`${entry.round}-${idx}`}
                    className={`arena-v2-turn-item ${entry.isFinishingBlow ? 'is-lethal' : ''}`}
                  >
                    <span className="arena-v2-turn-badge">
                      {entry.round === 0 ? 'INI' : `T${entry.round}`}
                    </span>
                    <div>
                      <strong>{entry.actorName}: </strong>
                      <span>{entry.summary}</span>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      )}
    </article>
  );
}
