import {arenaError} from './catalog.js';
export const BADGES=Object.freeze([
  {code:'arena-debut',name:'Primeiro duelo',description:'Concluiu uma partida da Arena.',icon:'swords',tone:'iron',automatic:true},
  {code:'first-pvp-win',name:'Primeira vitória',description:'Venceu outro jogador na Arena.',icon:'trophy',tone:'bronze',automatic:true},
  {code:'veteran',name:'Veterano',description:'Concluiu dez duelos contra outros jogadores.',icon:'shield',tone:'silver',automatic:true},
  {code:'streak-three',name:'Imparável',description:'Venceu três duelos seguidos contra outros jogadores.',icon:'flame',tone:'gold',automatic:true},
  {code:'tournament-champion',name:'Campeão de torneio',description:'Campeão de um torneio com outros jogadores.',icon:'crown',tone:'diamond',automatic:true},
  {code:'sportsmanship',name:'Espírito esportivo',description:'Reconhecimento concedido pelo mestre.',icon:'heart',tone:'emerald',automatic:false},
  {code:'arena-distinction',name:'Distinção da Arena',description:'Destaque concedido pelo mestre.',icon:'star',tone:'purple',automatic:false},
]);
export const badgeDefinition=code=>BADGES.find(b=>b.code===code);
export async function badgesFor(db,ids){
  if(!ids.length)return {};
  const rows=(await db.query('SELECT character_id,code,season_id,earned_at FROM arena_badges WHERE character_id=ANY($1::uuid[]) AND revoked_at IS NULL ORDER BY earned_at,code',[ids])).rows;
  const result={};for(const r of rows)(result[r.character_id]??=[]).push({...badgeDefinition(r.code),season:r.season_id,earnedAt:r.earned_at});
  return result;
}
export async function grantBadge(db,{characterId,code,season='',matchId=null,actorId=null,reason}){
  if(!badgeDefinition(code))throw arenaError('Badge desconhecido.');
  const inserted=await db.query(`INSERT INTO arena_badges(character_id,code,season_id,match_id,awarded_by,reason)
    VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING *`,[characterId,code,season,matchId,actorId,reason]);
  if(inserted.rowCount)await db.query(`INSERT INTO arena_badge_events(character_id,code,season_id,action,actor_id,match_id,reason) VALUES($1,$2,$3,'grant',$4,$5,$6)`,[characterId,code,season,actorId,matchId,reason]);
  return inserted.rows[0];
}
export async function manageBadge(db,actorId,{characterId,code,action,reason}){
  if(!reason?.trim()||reason.trim().length<3)throw arenaError('Uma justificativa é obrigatória.');
  if(!(await db.query("SELECT 1 FROM users WHERE id=$1 AND role IN ('GM','GM_PRINCIPAL')",[actorId])).rowCount)throw arenaError('Apenas mestres podem conceder badges.',403);
  const definition=badgeDefinition(code);if(!definition)throw arenaError('Badge desconhecido.');
  if(!(await db.query('SELECT 1 FROM player_characters WHERE id=$1',[characterId])).rowCount)throw arenaError('Personagem não encontrado.',404);
  if(action==='grant'){
    if(definition.automatic)throw arenaError('Este badge exige a conquista comprovada em combate.');
    const row=(await db.query(`UPDATE arena_badges SET revoked_at=NULL,awarded_by=$3,reason=$4,earned_at=now() WHERE character_id=$1 AND code=$2 AND season_id='' AND revoked_at IS NOT NULL RETURNING *`,[characterId,code,actorId,reason.trim()])).rows[0];
    if(row){await db.query("INSERT INTO arena_badge_events(character_id,code,action,actor_id,reason) VALUES($1,$2,'grant',$3,$4)",[characterId,code,actorId,reason.trim()]);return row;}
    return (await grantBadge(db,{characterId,code,actorId,reason:reason.trim()}))||{unchanged:true};
  }
  const removed=await db.query("UPDATE arena_badges SET revoked_at=now() WHERE character_id=$1 AND code=$2 AND season_id='' AND revoked_at IS NULL RETURNING *",[characterId,code]);
  if(removed.rowCount)await db.query("INSERT INTO arena_badge_events(character_id,code,action,actor_id,reason) VALUES($1,$2,'revoke',$3,$4)",[characterId,code,actorId,reason.trim()]);
  return {revoked:!!removed.rowCount};
}
export async function awardMatchBadges(db,match,participants,result){
  // GM demonstration/test batches remain identifiable, but grant no achievements.
  if(match.request_data?.batchId||match.request_data?.automatedTest)return;
  const pvp=participants.every(p=>p.character_id)&&participants[0].owner_id!==participants[1].owner_id&&participants.every(p=>p.owner_id);
  for(const p of participants.filter(p=>p.character_id)){
    const grant=code=>grantBadge(db,{characterId:p.character_id,code,matchId:match.id,reason:'Conquista verificada no resultado da Arena.'});
    await grant('arena-debut');if(!pvp)continue;
    if(result.winner===p.slot)await grant('first-pvp-win');
    const previous=(await db.query(`SELECT m.result,p.slot FROM arena_participants p JOIN arena_matches m ON m.id=p.match_id
      JOIN arena_participants o ON o.match_id=m.id AND o.slot<>p.slot
      WHERE p.character_id=$1 AND m.status='completed' AND o.character_id IS NOT NULL AND o.owner_id<>p.owner_id
      AND NOT (m.request_data ? 'batchId') AND NOT (m.request_data ? 'automatedTest') ORDER BY m.finished_at DESC,m.id DESC LIMIT 9`,[p.character_id])).rows;
    if(previous.length>=9)await grant('veteran');
    if(result.winner===p.slot&&previous.length>=2&&previous.slice(0,2).every(r=>r.result.winner===r.slot))await grant('streak-three');
  }
}
