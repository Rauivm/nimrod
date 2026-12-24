import { isNpcPractice } from './freeNpcs.js';
import { randomUUID } from 'node:crypto';
import { query, transaction } from '../../db/index.js';
import { arenaError } from './catalog.js';
import { approved, getSettings, ownCharacter } from './arenaService.js';
import { findOpponent, usedQuota } from './matchmakingService.js';
import { findRegulationOpponent, freeRegulationSettings } from './freeRegulationService.js';
import { regulationProfileFromCharacter } from './regulation/profile.js';
import { usesFoundryCurrency, requireCurrencyReady } from './currencyService.js';
import { submitPreparedMatch } from './matchSubmission.js';
import {
  buildMatchSummary,
  calculateMatchPoints,
  describeNpcLegendaryProgress,
  evaluateNpcLegendaryStatus,
  resolveTier,
} from './tierScoring.js';

const CLASS_LABELS = {
  barbarian: 'Bárbaro',
  bard: 'Bardo',
  cleric: 'Clérigo',
  druid: 'Druida',
  fighter: 'Guerreiro',
  monk: 'Monge',
  paladin: 'Paladino',
  ranger: 'Patrulheiro',
  rogue: 'Ladino',
  sorcerer: 'Feiticeiro',
  warlock: 'Bruxo',
  wizard: 'Mago',
  artificer: 'Artífice',
};

function formatClassName(profile) {
  if (!profile) return 'Aventureiro';
  if (Array.isArray(profile.classes) && profile.classes.length) {
    return profile.classes
      .map(c => `${CLASS_LABELS[c.id] || c.id} ${c.level}`)
      .join(' / ');
  }
  return CLASS_LABELS[profile.class] || profile.class || 'Aventureiro';
}

function avatarFromSnapshot(snapshot, pcRow) {
  if (snapshot?.image?.kind === 'media' && snapshot.image.id) {
    return `/api/arena/media/${snapshot.image.id}`;
  }
  return snapshot?.portrait || pcRow?.portrait_img || pcRow?.token_img || null;
}

export async function getActiveSeason(db = { query }) {
  const row = (await db.query('SELECT id, name, started_at FROM arena_seasons ORDER BY started_at DESC LIMIT 1')).rows[0];
  return row || { id: 'mvp', name: 'Período inaugural', started_at: new Date().toISOString() };
}

export async function settleTierAndLegendary(db, match, participants, result) {
  if (!result || match.request_data?.mode === 'competitive') return;

  for (const p of participants) {
    if (p.npc_id) {
      const npc = (
        await db.query(
          'SELECT id, is_legendary, legendary_wins, legendary_losses FROM arena_npcs WHERE id=$1 FOR UPDATE',
          [p.npc_id]
        )
      ).rows[0];
      if (!npc) continue;
      const won = result.winner === p.slot;
      const lost = result.winner === 1 - p.slot;
      const nextWins = npc.legendary_wins + (won ? 1 : 0);
      const nextLosses = npc.legendary_losses + (lost ? 1 : 0);
      const nextLegendary = evaluateNpcLegendaryStatus(npc.is_legendary, nextWins, nextLosses);
      await db.query(
        `UPDATE arena_npcs
         SET legendary_wins=$2, legendary_losses=$3, is_legendary=$4, legendary_updated_at=now()
         WHERE id=$1`,
        [npc.id, nextWins, nextLosses, nextLegendary]
      );
    }
  }

  const isTournamentMatch = Boolean(match.request_data?.tournamentId);
  if (isTournamentMatch) return;

  for (const p of participants) {
    if (!p.character_id || !p.owner_id) continue;
    const won = result.winner === p.slot;
    const lost = result.winner === 1 - p.slot;
    const draw = result.winner === null;
    const oppSlot = 1 - p.slot;
    const oppParticipant = participants.find(o => o.slot === oppSlot);
    const defeatedLegendaryNpc = Boolean(
      won && oppParticipant?.npc_id && match.snapshots?.[oppSlot]?.isLegendaryNpc
    );
    const points = calculateMatchPoints({
      won,
      level: match.level,
      defeatedLegendaryNpc,
    });

    await db.query(
      `INSERT INTO arena_season_character_scores
         (season_id, character_id, owner_id, wins, losses, draws, points, legendary_kills)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (season_id, character_id) DO UPDATE SET
         owner_id = EXCLUDED.owner_id,
         wins = arena_season_character_scores.wins + EXCLUDED.wins,
         losses = arena_season_character_scores.losses + EXCLUDED.losses,
         draws = arena_season_character_scores.draws + EXCLUDED.draws,
         points = arena_season_character_scores.points + EXCLUDED.points,
         legendary_kills = arena_season_character_scores.legendary_kills + EXCLUDED.legendary_kills,
         updated_at = now()`,
      [
        match.season_id,
        p.character_id,
        p.owner_id,
        won ? 1 : 0,
        lost ? 1 : 0,
        draw ? 1 : 0,
        points,
        defeatedLegendaryNpc ? 1 : 0,
      ]
    );
  }
}

export async function awardTournamentBonusPoints(db, { seasonId, characterId, ownerId, bonusPoints }) {
  if (!characterId || !ownerId || !Number.isInteger(bonusPoints) || bonusPoints <= 0) return;
  await db.query(
    `INSERT INTO arena_season_character_scores
       (season_id, character_id, owner_id, tournament_bonus_points)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (season_id, character_id) DO UPDATE SET
       owner_id = EXCLUDED.owner_id,
       tournament_bonus_points = arena_season_character_scores.tournament_bonus_points + EXCLUDED.tournament_bonus_points,
       updated_at = now()`,
    [seasonId, characterId, ownerId, bonusPoints]
  );
}

export async function queueMatchV2(userId, { characterId, strategy = 'balanced', requestKey }) {
  const key = requestKey || randomUUID();
  return transaction(async db => {
    await db.query("SELECT pg_advisory_xact_lock(hashtext('nimrod-arena-matchmaking'))");
    const existing = (
      await db.query('SELECT * FROM arena_matches WHERE requester_id=$1 AND request_key=$2', [userId, key])
    ).rows[0];
    if (existing) return existing;

    const c = await ownCharacter(db, characterId, userId);
    if (c.dead) {
      throw arenaError('Personagem marcado como morto na campanha não pode entrar em novas filas da Arena.', 409);
    }
    if (!c.active || c.retired) {
      throw arenaError('Apenas personagens ativos na campanha podem entrar na fila.', 409);
    }
    if ((await db.query('SELECT 1 FROM arena_participants WHERE character_id=$1 AND active', [c.id])).rowCount) {
      throw arenaError('Personagem já possui uma disputa em andamento.', 409);
    }

    const settings = await getSettings(db);
    let officialProfile = null;
    try {
      officialProfile = await approved(db, c);
    } catch (e) {
      if (!e.statusCode) throw e;
    }

    if (officialProfile) {
      const ranked = (await usedQuota(db, c.id)) < settings.dailyLimit;
      if (ranked || settings.allowCasual) {
        try {
          if (usesFoundryCurrency(settings)) {
            await requireCurrencyReady(db, c, ranked ? settings.entryGold : 0);
          }
          const opponent = await findOpponent(db, c, ranked, settings, officialProfile);
          return submitPreparedMatch(db, {
            requesterId: userId,
            requestKey: key,
            requestData: { mode: 'ranked_queue', characterId: c.id, strategy },
            participants: [
              { character: c, snapshot: { profile: officialProfile, strategy, characterId: c.id, portrait: c.portrait_img } },
              opponent,
            ],
            ranked,
            settings,
          });
        } catch (err) {
          if (!err.statusCode) throw err;
          // Fall through to regulation mode if official opponent/currency is unavailable
        }
      }
    }

    const regProfile = regulationProfileFromCharacter(c);
    const opponent = await findRegulationOpponent(db, c, settings);
    return submitPreparedMatch(db, {
      requesterId: userId,
      requestKey: key,
      requestData: { mode: 'ranked_queue', characterId: c.id, strategy },
      participants: [
        { character: c, snapshot: { profile: regProfile, strategy, characterId: c.id, portrait: c.portrait_img } },
        opponent,
      ],
      ranked: false,
      settings: freeRegulationSettings(settings),
    });
  });
}

export async function getOverviewV2(userId, listTournamentsFn) {
  const season = await getActiveSeason({ query });

  const myCharRows = (
    await query(
      `SELECT pc.id, pc.name, pc.level, pc.dead, pc.active, pc.retired, pc.portrait_img, pc.token_img,
              COALESCE(s.wins, 0) AS wins, COALESCE(s.losses, 0) AS losses,
              COALESCE(s.points, 0) + COALESCE(s.tournament_bonus_points, 0) AS points_earned
       FROM player_characters pc
       LEFT JOIN arena_season_character_scores s
         ON s.character_id = pc.id AND s.season_id = $2
       WHERE pc.user_id = $1
       ORDER BY COALESCE(pc.dead, FALSE) ASC, pc.level DESC, pc.name ASC`,
      [userId, season.id]
    )
  ).rows;

  const myCharacters = myCharRows.map(c => ({
    characterId: c.id,
    name: c.name,
    level: c.level,
    tier: resolveTier(c.level),
    wins: Number(c.wins),
    losses: Number(c.losses),
    pointsEarned: Number(c.points_earned),
    isDead: Boolean(c.dead),
    active: Boolean(c.active) && !c.retired && !c.dead,
    avatarUrl: c.portrait_img || c.token_img || null,
  }));

  const matchRows = (
    await query(
      `SELECT m.id, m.season_id, m.created_at, m.level, m.status, m.result, m.summary,
              m.snapshots, m.request_data, p.slot AS viewer_slot
       FROM arena_matches m
       JOIN arena_participants p ON p.match_id = m.id
       WHERE p.owner_id = $1
       ORDER BY m.created_at DESC, m.id DESC
       LIMIT 30`,
      [userId]
    )
  ).rows;

  const matchIds = matchRows.map(r => r.id);
  const participantsByMatch = new Map();
  if (matchIds.length) {
    const partRows = (
      await query(
        `SELECT ap.match_id, ap.slot, ap.character_id, ap.npc_id, ap.owner_id,
                pc.name AS pc_name, pc.level AS pc_level, pc.dead AS pc_dead,
                pc.portrait_img AS pc_portrait, pc.token_img AS pc_token,
                COALESCE(u.display_name, u.name) AS owner_name,
                n.name AS npc_name, n.is_legendary AS npc_is_legendary
         FROM arena_participants ap
         LEFT JOIN player_characters pc ON pc.id = ap.character_id
         LEFT JOIN users u ON u.id = ap.owner_id
         LEFT JOIN arena_npcs n ON n.id = ap.npc_id
         WHERE ap.match_id = ANY($1::uuid[])
         ORDER BY ap.match_id, ap.slot`,
        [matchIds]
      )
    ).rows;
    for (const row of partRows) {
      if (!participantsByMatch.has(row.match_id)) participantsByMatch.set(row.match_id, []);
      participantsByMatch.get(row.match_id).push(row);
    }
  }

  const matches = [];
  for (const m of matchRows) {
    const parts = participantsByMatch.get(m.id) || [];
    const combatants = [0, 1].map(slot => {
      const part = parts.find(p => p.slot === slot);
      const snap = m.snapshots?.[slot] || {};
      const isNpc = Boolean(part?.npc_id || snap.npcId);
      return {
        kind: isNpc ? 'npc' : 'player',
        participantId: part?.character_id || part?.npc_id || snap.characterId || snap.npcId || `${m.id}-${slot}`,
        ownerUserId: part?.owner_id || null,
        ownerDisplayName: isNpc ? 'Arena' : part?.owner_name || 'Jogador',
        characterName: part?.pc_name || part?.npc_name || snap.profile?.name || 'Combatente',
        characterClass: formatClassName(snap.profile),
        level: snap.profile?.level || part?.pc_level || m.level,
        avatarUrl: avatarFromSnapshot(snap, part ? { portrait_img: part.pc_portrait, token_img: part.pc_token } : null),
        isDead: Boolean(part?.pc_dead),
        isLegendaryNpc: Boolean(snap.isLegendaryNpc || part?.npc_is_legendary),
      };
    });

    let summary = m.summary;
    if (!summary && m.status === 'completed') {
      const evRows = (
        await query('SELECT event FROM arena_match_events WHERE match_id=$1 ORDER BY sequence', [m.id])
      ).rows.map(r => r.event);
      summary = buildMatchSummary({ events: evRows, snapshots: m.snapshots || [], result: m.result });
    }
    if (!summary) {
      summary = buildMatchSummary({ events: [], snapshots: m.snapshots || [], result: m.result });
    }

    const viewerSlot = m.viewer_slot === 1 ? 1 : 0;
    const outcome =
      m.status !== 'completed' || !m.result
        ? null
        : m.result.winner === null
        ? 'draw'
        : m.result.winner === viewerSlot
        ? 'victory'
        : 'defeat';

    const oppSlot = 1 - viewerSlot;
    const practice = isNpcPractice(m);
    const legendaryBonusApplied = Boolean(
      !practice && outcome === 'victory' && combatants[oppSlot]?.kind === 'npc' && m.snapshots?.[oppSlot]?.isLegendaryNpc
    );
    const pointsAwarded = practice || m.request_data?.tournamentId
      ? 0
      : calculateMatchPoints({
          won: outcome === 'victory',
          level: m.level,
          defeatedLegendaryNpc: legendaryBonusApplied,
        });

    matches.push({
      id: m.id,
      seasonId: m.season_id,
      createdAt: m.created_at,
      mode: m.request_data?.tournamentId ? 'tournament' : 'ranked_queue',
      tournamentId: m.request_data?.tournamentId || null,
      level: m.level,
      tier: resolveTier(m.level),
      status: m.status,
      viewerSlot,
      outcome,
      pointsAwarded,
      legendaryBonusApplied,
      totalTurns: summary.totalTurns ?? m.result?.rounds ?? 0,
      finishingBlow: summary.finishingBlow || null,
      combatants,
      stats: summary.stats,
      combatLog: summary.combatLog || [],
    });
  }

  const scoreRows = (
    await query(
      `SELECT s.*, pc.name AS character_name, pc.level AS character_level,
              COALESCE(pc.dead, FALSE) AS is_dead, pc.portrait_img, pc.token_img,
              COALESCE(u.display_name, u.name) AS user_display_name, u.avatar_url AS user_avatar
       FROM arena_season_character_scores s
       JOIN player_characters pc ON pc.id = s.character_id
       JOIN users u ON u.id = s.owner_id
       WHERE s.season_id = $1`,
      [season.id]
    )
  ).rows;

  const byOwner = new Map();
  for (const r of scoreRows) {
    if (!byOwner.has(r.owner_id)) {
      byOwner.set(r.owner_id, {
        userId: r.owner_id,
        displayName: r.user_display_name,
        avatarUrl: r.user_avatar || null,
        totalPoints: 0,
        wins: 0,
        losses: 0,
        showcaseCharacters: [],
      });
    }
    const entry = byOwner.get(r.owner_id);
    const charTotal = Number(r.points) + Number(r.tournament_bonus_points);
    entry.totalPoints += charTotal;
    entry.wins += Number(r.wins);
    entry.losses += Number(r.losses);
    entry.showcaseCharacters.push({
      characterId: r.character_id,
      name: r.character_name,
      level: r.character_level,
      tier: resolveTier(r.character_level),
      wins: Number(r.wins),
      losses: Number(r.losses),
      pointsEarned: charTotal,
      isDead: Boolean(r.is_dead),
      avatarUrl: r.portrait_img || r.token_img || null,
    });
  }

  const playerRanking = [...byOwner.values()]
    .sort((a, b) => b.totalPoints - a.totalPoints || b.wins - a.wins || a.losses - b.losses || a.displayName.localeCompare(b.displayName))
    .map((entry, idx) => {
      const rank = idx + 1;
      const totalGames = entry.wins + entry.losses;
      return {
        rank,
        podiumBadge: rank === 1 ? 'gold' : rank === 2 ? 'silver' : rank === 3 ? 'bronze' : null,
        userId: entry.userId,
        displayName: entry.displayName,
        avatarUrl: entry.avatarUrl,
        totalPoints: entry.totalPoints,
        wins: entry.wins,
        losses: entry.losses,
        winRate: totalGames > 0 ? Math.round((entry.wins / totalGames) * 100) : 0,
        showcaseCharacters: entry.showcaseCharacters
          .sort((a, b) => b.wins - a.wins || b.pointsEarned - a.pointsEarned || b.level - a.level)
          .slice(0, 4),
      };
    });

  const npcRows = (
    await query(
      `SELECT id, name, profile, image_id, is_legendary, legendary_wins, legendary_losses
       FROM arena_npcs
       WHERE active = TRUE
       ORDER BY is_legendary DESC, legendary_wins DESC, (legendary_wins - legendary_losses) DESC, name ASC
       LIMIT 30`
    )
  ).rows;

  const npcLeaderboard = npcRows.map(npc => {
    const level = Number(npc.profile?.level || 1);
    const wins = Number(npc.legendary_wins || 0);
    const losses = Number(npc.legendary_losses || 0);
    const isLegendary = Boolean(npc.is_legendary);
    return {
      npcId: npc.id,
      name: npc.name,
      characterClass: formatClassName(npc.profile),
      level,
      tier: resolveTier(level),
      avatarUrl: npc.image_id ? `/api/arena/media/${npc.image_id}` : null,
      wins,
      losses,
      netBalance: wins - losses,
      isLegendary,
      pointsRewardOnWin: calculateMatchPoints({ won: true, level, defeatedLegendaryNpc: isLegendary }),
      legendaryProgressText: describeNpcLegendaryProgress(isLegendary, wins, losses),
    };
  });

  const tournaments = listTournamentsFn ? await listTournamentsFn() : [];
  return {
    season: { id: season.id, name: season.name, startedAt: season.started_at },
    myCharacters,
    matches,
    playerRanking,
    npcLeaderboard,
    tournaments,
  };
}
