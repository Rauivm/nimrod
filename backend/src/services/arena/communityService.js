import {sendToUser} from '../../ws/broadcast.js';
import {query} from '../../db/index.js';
import {arenaError} from './catalog.js';
import {badgeDefinition} from './badgeService.js';

const specs = {
  all: 'TRUE',
  decided: "m.status='completed' AND m.result->>'winner' IN ('0','1')",
  draw: "m.status='completed' AND m.result->'winner'='null'::jsonb",
  cancelled: "m.status='cancelled'",
  victory: "m.status='completed' AND m.result->>'winner'=ANY(ARRAY(SELECT p.slot::text FROM arena_participants p WHERE p.match_id=m.id AND p.owner_id=$1))",
  defeat: "m.status='completed' AND m.result->>'winner' IN ('0','1') AND NOT(m.result->>'winner'=ANY(ARRAY(SELECT p.slot::text FROM arena_participants p WHERE p.match_id=m.id AND p.owner_id=$1)))"
};
export async function communityHistory(userId,{scope='all',result='all',q='',page=1,level=0,opponentType='all'}={},db={query}){
  const filter=Object.hasOwn(specs,result)?specs[result]:specs.all;
  const {rows}=await db.query(`
    SELECT m.id,m.status,m.level,m.ranked,m.rules_version,m.created_at,m.finished_at,
      CASE WHEN m.result->>'winner' IN ('0','1') THEN (m.result->>'winner')::int ELSE NULL END AS winner,
      CASE WHEN m.request_data ? 'tournamentId' THEN 'tournament' WHEN m.request_data->>'mode' IN ('competitive','tournament','free-regulation')
        THEN m.request_data->>'mode' ELSE 'official' END AS mode,
      COALESCE(m.snapshots->0->'profile'->>'name',c0.name,n0.name,'Competidor 1') AS first,
      COALESCE(m.snapshots->1->'profile'->>'name',c1.name,n1.name,'Competidor 2') AS second,
      m.request_data ? 'dailyDay' AS daily,
      (p0.npc_id IS NOT NULL OR p1.npc_id IS NOT NULL) AS has_npc,
      COALESCE((m.snapshots->0->'profile'->>'level')::int,m.level) AS first_level,
      COALESCE((m.snapshots->1->'profile'->>'level')::int,m.level) AS second_level,
      CASE WHEN p0.owner_id=$1 THEN 0 WHEN p1.owner_id=$1 THEN 1 ELSE NULL END AS own_slot
    FROM arena_matches m
    JOIN arena_participants p0 ON p0.match_id=m.id AND p0.slot=0
    JOIN arena_participants p1 ON p1.match_id=m.id AND p1.slot=1
    LEFT JOIN player_characters c0 ON c0.id=p0.character_id
    LEFT JOIN player_characters c1 ON c1.id=p1.character_id
    LEFT JOIN arena_npcs n0 ON n0.id=p0.npc_id
    LEFT JOIN arena_npcs n1 ON n1.id=p1.npc_id
    WHERE NOT (m.request_data ?| ARRAY['batchId','automatedTest'])
      AND (p0.character_id IS NOT NULL OR p1.character_id IS NOT NULL)
      AND CASE $6::text WHEN 'pvp' THEN (p0.character_id IS NOT NULL AND p1.character_id IS NOT NULL)
          WHEN 'npc' THEN (p0.npc_id IS NOT NULL OR p1.npc_id IS NOT NULL) ELSE TRUE END
      AND ($5::int=0 OR $5=COALESCE((m.snapshots->0->'profile'->>'level')::int,m.level)
        OR $5=COALESCE((m.snapshots->1->'profile'->>'level')::int,m.level))
      AND CASE WHEN $2::boolean THEN (p0.owner_id=$1 OR p1.owner_id=$1)
        ELSE m.status IN ('completed','cancelled') AND (p0.owner_id IS NOT NULL OR p1.owner_id IS NOT NULL) END
      AND (${filter})
      AND ($3='' OR strpos(lower(concat_ws(' ',m.snapshots->0->'profile'->>'name',
        m.snapshots->1->'profile'->>'name',c0.name,c1.name,n0.name,n1.name)),lower($3))>0)
    ORDER BY m.created_at DESC,m.id DESC LIMIT 26 OFFSET $4
  `,[userId,scope==='mine',q.trim(),(page-1)*25,level,opponentType]);
  return {rows:rows.slice(0,25),hasMore:rows.length>25,page};
}

export async function badgeProfile(userId,db={query}){
  const owned=(await db.query(`SELECT c.name AS character,b.character_id,b.code,b.season_id,b.earned_at,b.match_id
    FROM arena_badges b JOIN player_characters c ON c.id=b.character_id
    WHERE c.user_id=$1 AND b.revoked_at IS NULL ORDER BY b.earned_at DESC,b.code`,[userId])).rows;
  const tournamentWins=(await db.query(`
    SELECT t.id, t.name, e.profile->>'name' AS character, t.updated_at AS completed_at,
      to_jsonb(t)->'rewards'->>'championBadgeName' AS title
    FROM arena_tournaments t JOIN arena_tournament_entries e ON e.id=t.champion_id AND e.tournament_id=t.id
    JOIN player_characters c ON c.id=e.character_id
    WHERE c.user_id=$1 AND t.status='completed' AND length(trim(to_jsonb(t)->'rewards'->>'championBadgeName'))>=3
    ORDER BY t.updated_at DESC NULLS LAST,t.id
  `,[userId])).rows;
  const badges=owned.flatMap(row=>{
    const definition=badgeDefinition(row.code);
    return definition ? [{id:`${row.character_id}:${row.code}:${row.season_id}`,name:definition.name,description:definition.description,
      icon:definition.icon,tone:definition.tone,character:row.character,earnedAt:row.earned_at}] : [];
  });
  for(const win of tournamentWins){
    badges.push({id:`tournament:${win.id}`,name:win.title,description:`Campeão de ${win.name}.`,icon:'crown',tone:'diamond',
      character:win.character,earnedAt:win.completed_at,tournamentId:win.id});
  }
  let stored=(await db.query('SELECT badge_ids FROM arena_profile_showcases WHERE user_id=$1',[userId])).rows[0]?.badge_ids;
  if(!stored)stored=badges.slice(0,3).map(b=>b.id);
  return {badges,featured:stored.filter(id=>badges.some(b=>b.id===id))};
}
export async function updateShowcase(userId,ids,db={query}){
  const {badges}=await badgeProfile(userId,db);
  if(ids.length>3||new Set(ids).size!==ids.length||ids.some(id=>!badges.some(b=>b.id===id)))throw arenaError('Selecione até três insígnias da sua coleção.',400);
  await db.query(`INSERT INTO arena_profile_showcases(user_id,badge_ids) VALUES($1,$2)
    ON CONFLICT(user_id) DO UPDATE SET badge_ids=excluded.badge_ids`,[userId,ids]);
  return {featured:ids};
}

// Only profile-visible achievements. Never return game reports or the GM's reason.
export async function recentHighlights(userId) {
  const {rows} = await query(`
    SELECT * FROM (
      SELECT DISTINCT ON (c.user_id) c.user_id AS "userId", c.name AS character,
        b.code, b.earned_at AS "earnedAt"
      FROM arena_badges b
      JOIN player_characters c ON c.id=b.character_id
      LEFT JOIN arena_profile_showcases s ON s.user_id=c.user_id
      WHERE c.user_id<>$1 AND b.revoked_at IS NULL AND b.earned_at >= now() - interval '30 days'
        AND (s.user_id IS NULL OR concat(c.id,':',b.code,':',b.season_id) = ANY(s.badge_ids))
      ORDER BY c.user_id,b.earned_at DESC,b.code,c.id
    ) recent ORDER BY "earnedAt" DESC,"userId" LIMIT 3
  `, [userId]);
  return rows.flatMap(({code, ...row}) => {
    const badge = badgeDefinition(code);
    return badge ? [{ ...row, name: badge.name }] : [];
  });
}

export async function opponentAlerts(userId,db={query},inbox=false){
  // Merge a reminder into its original result without clearing any past dismissal.
  const unread = '(CASE WHEN n.match_id IS NULL THEN d.match_id IS NULL ELSE n.read_at IS NULL END)';
  const {rows}=await db.query(`
    SELECT m.id, n.created_at AS "reminderAt", COALESCE((m.snapshots->own.slot->'profile'->>'level')::int,m.level) AS level, (m.request_data->>'mode'='free-regulation' AND NOT (m.request_data ? 'tournamentId') AND m.result->>'winner'=rival.slot::text) AS "canRematch", m.finished_at AS "finishedAt",
      ${inbox ? `NOT ${unread} AS seen,
        (count(*) FILTER (WHERE ${unread}) OVER ())::int AS unread_count,` : ''}
      COALESCE(m.snapshots->own.slot->'profile'->>'name',c.name) AS character,
      COALESCE(m.snapshots->rival.slot->'profile'->>'name',op.name,npc.name) AS opponent,
      CASE WHEN m.result->'winner'='null'::jsonb THEN 'draw'
        WHEN m.result->>'winner'=own.slot::text THEN 'win' ELSE 'loss' END AS outcome
    FROM arena_participants own
    JOIN arena_matches m ON m.id=own.match_id
    JOIN arena_participants rival ON rival.match_id=m.id AND rival.slot<>own.slot
    JOIN player_characters c ON c.id=own.character_id
    LEFT JOIN player_characters op ON op.id=rival.character_id
    LEFT JOIN arena_npcs npc ON npc.id=rival.npc_id
    LEFT JOIN arena_home_dismissals d ON d.user_id=$1 AND d.match_id=m.id
    LEFT JOIN arena_rematch_notices n ON n.user_id=$1 AND n.match_id=m.id
    WHERE own.owner_id=$1 AND (
      (rival.owner_id<>$1 AND op.id IS NOT NULL AND (m.requester_id<>$1 OR n.match_id IS NOT NULL))
      OR (n.match_id IS NOT NULL AND npc.id IS NOT NULL AND m.result->>'winner'=rival.slot::text)
    )
      AND m.status='completed' AND m.result ? 'winner' AND NOT (m.request_data ?| ARRAY['batchId','automatedTest'])
      AND ($2 OR ${unread})
    ORDER BY ${unread} DESC,COALESCE(n.created_at,m.finished_at) DESC NULLS LAST,m.id DESC LIMIT $3
  `,[userId,inbox,inbox ? 100 : 6]);
  return rows;
}
export async function dismissResult(userId,matchId,db={query}){
  const result = await db.query(`
    WITH reminder AS (
      UPDATE arena_rematch_notices SET read_at=now()
      WHERE user_id=$1 AND match_id=$2 AND read_at IS NULL RETURNING match_id
    ), dismissed AS (
      INSERT INTO arena_home_dismissals(user_id,match_id)
      SELECT $1,m.id FROM arena_matches m
      JOIN arena_participants own ON own.match_id=m.id AND own.owner_id=$1 AND own.character_id IS NOT NULL
      JOIN arena_participants rival ON rival.match_id=m.id AND rival.slot<>own.slot AND rival.character_id IS NOT NULL
      WHERE m.id=$2 AND m.status='completed' AND rival.owner_id<>$1 AND m.requester_id<>$1
        AND NOT (m.request_data ?| ARRAY['batchId','automatedTest'])
      ON CONFLICT DO NOTHING RETURNING match_id
    ) SELECT match_id FROM reminder UNION SELECT match_id FROM dismissed
  `,[userId,matchId]);
  if (result.rowCount) sendToUser(userId, 'ARENA_ALERTS_CHANGED', {});
  return {dismissed:true};
}
export async function rematchPair(db,userId,matchId){
  const {rows}=await db.query(`
    SELECT own.character_id AS "characterId",rival.character_id AS "opponentId",rival.owner_id AS "opponentOwnerId",
      rival.npc_id AS "npcId", COALESCE(n.name,m.snapshots->rival.slot->'profile'->>'name',c.name) AS opponent
    FROM arena_matches m
    JOIN arena_participants own ON own.match_id=m.id AND own.owner_id=$1 AND own.character_id IS NOT NULL
    JOIN player_characters me ON me.id=own.character_id AND me.user_id=$1
    JOIN arena_participants rival ON rival.match_id=m.id AND rival.slot<>own.slot
    LEFT JOIN player_characters c ON c.id=rival.character_id
    LEFT JOIN arena_npcs n ON n.id=rival.npc_id
    WHERE m.id=$2 AND m.status='completed'
      AND ((c.user_id=rival.owner_id AND rival.owner_id<>$1)
        OR (n.active AND 'free'=ANY(n.modes) AND n.profile->>'level'=me.level::text
          AND ceil(me.level/2.0)::int=ANY(n.categories) AND me.active AND NOT me.retired AND NOT COALESCE(me.dead,false)))
      AND m.result->>'winner'=rival.slot::text AND m.request_data->>'mode'='free-regulation' AND NOT (m.request_data ? 'tournamentId')
      AND NOT (m.request_data ?| ARRAY['batchId','automatedTest'])
    LIMIT 1
  `,[userId,matchId]);
  if(!rows[0])throw arenaError('Revanche indisponível para esta luta.',404);
  return rows[0];
}
