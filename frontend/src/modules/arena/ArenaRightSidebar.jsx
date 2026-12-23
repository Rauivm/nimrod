import { Award, Crown, Medal, Skull, Star } from 'lucide-react';

function PodiumBadge({ badge, rank }) {
  if (badge === 'gold') {
    return (
      <span className="arena-v2-podium-pill is-gold">
        <Crown size={13} /> #1 Campeão
      </span>
    );
  }
  if (badge === 'silver') {
    return (
      <span className="arena-v2-podium-pill is-silver">
        <Medal size={13} /> #2 Prata
      </span>
    );
  }
  if (badge === 'bronze') {
    return (
      <span className="arena-v2-podium-pill is-bronze">
        <Award size={13} /> #3 Bronze
      </span>
    );
  }
  return <span className="arena-v2-rank-num">#{rank}</span>;
}

export default function ArenaRightSidebar({ playerRanking = [], npcLeaderboard = [] }) {
  return (
    <aside className="arena-v2-sidebar" aria-label="Classificação da Arena">
      {/* Ranking da Temporada (Jogadores) */}
      <section className="arena-v2-panel">
        <header className="arena-v2-panel-header">
          <div>
            <p className="arena-v2-eyebrow">Temporada Atual</p>
            <h2>Ranking da Temporada</h2>
          </div>
          <span className="arena-v2-tier-legend">Low +1 • Mid +2 • High +3</span>
        </header>

        {!playerRanking.length ? (
          <p className="arena-muted">Nenhuma pontuação registrada nesta temporada ainda.</p>
        ) : (
          <ol className="arena-v2-ranking-list">
            {playerRanking.map((player) => (
              <li
                key={player.userId}
                className={`arena-v2-ranking-item ${player.rank === 1 ? 'is-leader' : ''}`}
              >
                <div className="arena-v2-ranking-row">
                  <div className="arena-v2-ranking-player">
                    <PodiumBadge badge={player.podiumBadge} rank={player.rank} />
                    <strong className="arena-v2-player-name">{player.displayName}</strong>
                  </div>
                  <div className="arena-v2-ranking-score">
                    <strong>{player.totalPoints} pts</strong>
                    <span>
                      {player.wins}V-{player.losses}D ({player.winRate}%)
                    </span>
                  </div>
                </div>

                {player.showcaseCharacters?.length > 0 && (
                  <div className="arena-v2-showcase">
                    {player.showcaseCharacters.map((char) => (
                      <span
                        key={char.characterId}
                        title={
                          char.isDead
                            ? `Memorial: ${char.name} caiu em campanha (+${char.pointsEarned} pts preservados)`
                            : `${char.name} • Nv.${char.level} (+${char.pointsEarned} pts)`
                        }
                        className={`arena-v2-char-chip ${char.isDead ? 'is-dead' : ''}`}
                      >
                        {char.isDead ? `† ${char.name} 🥀` : char.name}{' '}
                        <small>
                          Nv.{char.level} ({char.wins}V)
                        </small>
                      </span>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}
      </section>

      {/* Mural de NPCs & Lendários */}
      <section className="arena-v2-panel">
        <header className="arena-v2-panel-header">
          <div>
            <p className="arena-v2-eyebrow">Recompensa em Dobro</p>
            <h2>Mural de NPCs &amp; Lendários</h2>
          </div>
          <Star size={16} className="arena-v2-gold-icon" aria-hidden="true" />
        </header>

        {!npcLeaderboard.length ? (
          <p className="arena-muted">Nenhum NPC ativo na Arena no momento.</p>
        ) : (
          <ul className="arena-v2-npc-list">
            {npcLeaderboard.map((npc) => (
              <li
                key={npc.npcId}
                className={`arena-v2-npc-item ${npc.isLegendary ? 'is-legendary' : ''}`}
                title={npc.legendaryProgressText}
              >
                <div className="arena-v2-npc-main">
                  <div className="arena-v2-npc-title">
                    <strong>{npc.name}</strong>
                    {npc.isLegendary && (
                      <span className="arena-v2-legendary-tag">[★ LENDÁRIO]</span>
                    )}
                  </div>
                  <p className="arena-v2-npc-sub">
                    {npc.characterClass} • Nv. {npc.level} • Vale +{npc.pointsRewardOnWin} pts
                  </p>
                </div>

                <div className="arena-v2-npc-record">
                  <strong>
                    {npc.wins}V - {npc.losses}D
                  </strong>
                  <span className={npc.netBalance >= 0 ? 'is-positive' : 'is-negative'}>
                    Saldo {npc.netBalance >= 0 ? `+${npc.netBalance}` : npc.netBalance}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}

        <p className="arena-v2-rule-hint">
          <Skull size={13} />
          Ganha [★ LENDÁRIO] com 3+ vitórias e saldo positivo; perde com saldo ≤ -4.
        </p>
      </section>
    </aside>
  );
}
