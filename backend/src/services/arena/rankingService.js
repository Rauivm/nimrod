import { query } from '../../db/index.js';
import {badgesFor} from './badgeService.js';
export const pointsFor = outcome => ({win:3,draw:1,loss:0})[outcome];
export const rankingOrder = `points DESC, win_rate DESC, wins DESC, losses ASC, reached_at ASC, character_id ASC`;

export async function recordRanking(client, match, participant, outcome) {
  if (!match.ranked || !participant.ranked || !participant.character_id) return;
  const points = pointsFor(outcome);
  await client.query(`INSERT INTO arena_rankings(season_id,character_id,level,wins,losses,draws,points)
    VALUES($1,$2,$3,$4,$5,$6,$7)
    ON CONFLICT(season_id,character_id,level) DO UPDATE SET
      wins=arena_rankings.wins+EXCLUDED.wins, losses=arena_rankings.losses+EXCLUDED.losses,
      draws=arena_rankings.draws+EXCLUDED.draws, points=arena_rankings.points+EXCLUDED.points,
      reached_at=CASE WHEN EXCLUDED.points>0 THEN now() ELSE arena_rankings.reached_at END`,
  [match.season_id,participant.character_id,match.level,+(outcome==='win'),+(outcome==='loss'),+(outcome==='draw'),points]);
}

export async function getRanking({level, page=1, pageSize=20, season='mvp', userId}) {
  const base = `WITH rates AS (
    SELECT r.*,pc.name,pc.token_img,pc.portrait_img,pc.user_id,
      CASE WHEN media.id IS NOT NULL THEN jsonb_build_object('kind','media','id',media.id) END AS image,
      wins::numeric/NULLIF(wins+losses+draws,0) AS win_rate
    FROM arena_rankings r JOIN player_characters pc ON pc.id=r.character_id
    LEFT JOIN LATERAL (SELECT id FROM arena_media WHERE character_id=r.character_id AND status='ready' ORDER BY created_at DESC,id DESC LIMIT 1) media ON true
    WHERE r.season_id=$1 AND r.level=$2 AND wins+losses+draws>0
  ), ordered AS (SELECT *,row_number() OVER(ORDER BY ${rankingOrder})::int AS position FROM rates)`;
  const params=[season,level];
  const rows=(await query(`${base} SELECT *,win_rate*100 AS percentage FROM ordered ORDER BY position LIMIT $3 OFFSET $4`,[...params,pageSize,(page-1)*pageSize])).rows;
  const podium=(await query(`${base} SELECT *,win_rate*100 AS percentage FROM ordered ORDER BY position LIMIT 3`,params)).rows;
  const personal=(await query(`${base} SELECT *,win_rate*100 AS percentage FROM ordered WHERE user_id=$3 ORDER BY position`,[...params,userId])).rows;
  const total=Number((await query('SELECT count(*) FROM arena_rankings WHERE season_id=$1 AND level=$2 AND wins+losses+draws>0',params)).rows[0].count);
  const period=(await query('SELECT * FROM arena_seasons WHERE id=$1',[season])).rows[0];
  // Do not expose account identifiers in a public leaderboard.
  const awards=await badgesFor({query},[...new Set([...rows,...podium,...personal].map(r=>r.character_id))]);
  const visible = row => { const {user_id,...rest}=row; return {...rest,own:user_id===userId,badges:awards[row.character_id]||[]}; };
  return {rows:rows.map(visible),podium:podium.map(visible),personal:personal.map(visible),total,page,pageSize,level,supported:Number.isInteger(level)&&level>=1&&level<=20,period};
}
