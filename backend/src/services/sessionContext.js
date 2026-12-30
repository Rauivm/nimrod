import { transaction, query } from '../db/index.js';
import { fail, requireUuid } from './missionRules.js';
import { isGM } from '../lib/roles.js';
import { foundryClient } from './foundryIdentity.js';

const playerActions=new Set([
  'PLAYER_CONNECTED','PLAYER_DISCONNECTED','PLAYER_RECONNECTED','PLAYER_HEARTBEAT','PLAYER_IDLE','PLAYER_ACTIVE',
  'PLAYER_VIEWED_SCENE','TOKEN_APPEARED','TOKEN_REMOVED','ITEM_EQUIPPED','ITEM_UNEQUIPPED','ITEM_ATTUNED','ITEM_UNATTUNED'
]);

export async function tableAccess(db, sessionId, user, world, missionId) {
  requireUuid(sessionId);
  const row = (await db.query(`SELECT s.id,s.mission_id,s.narrator_ids,s.player_ids,s.status,m.status AS state,
      p.user_id AS participant,r.character_id,pc.foundry_actor_id,pc.foundry_world_id,
      c.world_id,c.id AS context_id,c.narrator_id
    FROM session_logs s JOIN missions m ON m.id=s.mission_id
    LEFT JOIN mission_participants p ON p.mission_id=m.id AND p.user_id=$2 AND p.type='PLAYER' AND p.approval_status='APPROVED'
    LEFT JOIN session_character_roster r ON r.session_id=s.id AND r.user_id=p.user_id
    LEFT JOIN player_characters pc ON pc.id=r.character_id AND pc.user_id=r.user_id AND pc.active AND NOT pc.retired AND NOT COALESCE(pc.dead,false)
    LEFT JOIN session_contexts c ON c.session_id=s.id AND c.released_at IS NULL
    WHERE s.id=$1 AND s.deleted_at IS NULL`,[sessionId,user.id])).rows[0];
  const narrator = isGM(user) && row?.narrator_ids.includes(user.id);
  if (!row || (!narrator && !(row.participant && row.player_ids.includes(user.id)))) fail(403,'Sem acesso a esta mesa.');
  if (row.status!=='open' || row.state!=='RUNNING' || row.mission_id!==missionId) fail(409,'A sessão mudou. Atualize e escolha a aventura novamente.');
  if (row.context_id && row.world_id!==world) fail(409,'Sessão vinculada a outro mundo. Libere a mesa primeiro.');
  if (!row.context_id && (await db.query('SELECT 1 FROM session_contexts WHERE world_id=$1 AND released_at IS NULL',[world])).rowCount)
    fail(409,'Há outra sessão neste mundo. Libere a mesa atual antes de trocar.');
  if (!narrator && !row.context_id) fail(409,'Aguarde o narrador confirmar a mesa no Foundry.');
  if (!narrator && row.character_id && (!row.foundry_actor_id || row.foundry_world_id!==world)) fail(409,'Confira a ficha e o mundo com o narrador.');
  return {sessionId,missionId,worldId:world,narrator,contextId:row.context_id,narratorId:row.narrator_id,
    characterId:narrator?null:row.character_id,actorId:narrator?null:row.foundry_actor_id};
}

export async function selectTable(sessionId, identity, body, release=false) {
  const {worldId,user}=identity;
  if (!worldId || worldId!==body.worldId) fail(403,'Confirme a associação deste mundo.');
  requireUuid(sessionId);
  return transaction(async db=>{
    await db.query('SELECT id FROM session_logs WHERE id=$1 FOR UPDATE',[sessionId]);
    const ctx=await tableAccess(db,sessionId,user,worldId,body.missionId);
    const bound=await db.query(`SELECT 1 FROM foundry_handshakes WHERE session_id=$1 AND world_id<>$2 AND (expires_at IS NULL OR expires_at>NOW())`,[sessionId,worldId]);
    if (!release && bound.rowCount) fail(409,'O código pertence a outro mundo. Confira o vínculo.');
    if (!ctx.narrator) {
      if (release || ctx.contextId!==body.contextId) fail(403,'A mesa selecionada mudou.');
      return ctx;
    }
    if (ctx.narratorId && ctx.narratorId!==user.id) fail(409,'Outro narrador está conduzindo. Peça a liberação da mesa.');
    if (release) {
      if (!ctx.contextId || ctx.contextId!==body.contextId) fail(409,'A seleção mudou. Atualize a mesa.');
      await db.query('UPDATE session_contexts SET released_at=clock_timestamp() WHERE id=$1',[ctx.contextId]);
    } else if (!ctx.contextId) {
      if (body.contextId) fail(409,'Vínculo encerrado. Atualize e confirme de novo.');
      const {rows}=await db.query(`INSERT INTO session_contexts(session_id,mission_id,world_id,narrator_id)
        VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id`,[sessionId,body.missionId,worldId,user.id]);
      if (!rows.length) fail(409,'Há outra sessão neste mundo. Libere a mesa atual antes de trocar.');
      await db.query("UPDATE session_logs SET context_required=true WHERE id=$1",[sessionId]);
      ctx.contextId=rows[0].id;
      ctx.narratorId=user.id;
    } else if (body.contextId && body.contextId!==ctx.contextId) fail(409,'Vínculo diferente. Atualize a mesa.');
    else return ctx;
    // Versioned baseline of authorizations, not evidence of attendance or of the scene loaded in Foundry.
    const snapshot=release ? {} : (await db.query(`SELECT s.arc_id AS "arcId",s.session_number AS "sessionNumber",
      COALESCE((SELECT jsonb_agg(jsonb_build_object('userId',r.user_id,'characterId',r.character_id,'levelAtStart',r.level_at_start)
        ORDER BY r.user_id) FROM session_character_roster r WHERE r.session_id=s.id),'[]') AS roster
      FROM session_logs s WHERE s.id=$1`,[sessionId])).rows[0];
    await db.query(`INSERT INTO session_events(session_id,mission_id,event_type,context_id,payload,submitted_by,schema_version)
      VALUES($1,$2,$3,$4,$5,$6,1)`,[sessionId,body.missionId,release?'TABLE_RELEASED':'TABLE_SELECTED',ctx.contextId,{version:1,narratorId:user.id,...snapshot},user.id]);
    return release?{released:true}:ctx;
  });
}

// Called under the session lock. No global setting, handshake code or actor label grants access.
export async function captureContext(db,req,sl,foundry,identity) {
  if (!foundry) return {contextId:null,submittedBy:req.user.id};
  const {contextId,worldId,missionId}=req.body;
  if (!contextId) {
    if ((await db.query('SELECT 1 FROM session_logs WHERE id=$1 AND context_required UNION ALL SELECT 1 FROM session_contexts WHERE session_id=$1 LIMIT 1',[sl.id])).rowCount)
      fail(409,'Selecione a mesa novamente no painel Nimrod.');
    return {contextId:null,submittedBy:null}; // Compatibility only for legacy sessions never bound to a table.
  }
  const {user,worldId:linked}=await foundryClient(req,db);
  if (worldId!==linked) fail(403,'Mundo incompatível.');
  const ctx=await tableAccess(db,sl.id,user,linked,missionId);
  if (ctx.contextId!==contextId || (ctx.narrator && ctx.narratorId!==user.id)) fail(409,'Mesa alterada. Selecione novamente.');
  if (!ctx.narrator && req.body.eventType && !playerActions.has(req.body.eventType.trim())) fail(403,'Evento reservado ao narrador.');
  if (!ctx.narrator && (identity?.playerId!==user.id || !ctx.actorId || ctx.actorId!==req.body.actorId)) fail(403,'A ficha não pertence à sua participação.');
  if (identity?.characterId && !(await db.query(`SELECT 1 FROM session_character_roster r
    JOIN player_characters p ON p.id=r.character_id AND p.user_id=r.user_id
    WHERE r.session_id=$1 AND r.character_id=$2 AND p.foundry_world_id=$3 AND p.foundry_actor_id=$4`,
    [sl.id,identity.characterId,linked,req.body.actorId])).rowCount) fail(403,'Ficha fora da escalação desta sessão.');
  return {contextId,submittedBy:user.id};
}

export async function validateLaunch(payload) {
  if (!payload.sessionId || !payload.missionId || !payload.world || !payload.userId) fail(403,'Link sem contexto de mesa.');
  const user=(await query('SELECT id,role FROM users WHERE id=$1',[payload.userId])).rows[0];
  if (!user) fail(403,'Conta indisponível.');
  const ctx=await tableAccess({query},payload.sessionId,user,payload.world,payload.missionId);
  if (ctx.contextId!==payload.contextId || ctx.characterId!==payload.characterId || ctx.narrator!==payload.narrator)
    fail(409,'A mesa mudou. Abra novamente pelo Nimrod.');
}

export async function tableChoices(user,worldId) {
  const {rows}=await query(`SELECT m.id,m.title,m.description,m.status,m.gm_id,m.min_players,m.max_players,m.min_level,m.max_level,m.datetime,
    m.gm_id=$1 AND $2 AS "canManage",s.id AS active_session_id,s.started_at,s.session_number,prev.id AS last_session_id,
    c.id AS context_id,c.narrator_id,COALESCE(s.started_at,m.datetime,prev.started_at,m.created_at) AS display_date,
    (s.id IS NOT NULL AND $2 AND $1=ANY(s.narrator_ids)) AS narrator,
    COALESCE((SELECT json_agg(json_build_object('userId',p.user_id,'name',COALESCE(u.display_name,u.name),'type',p.type,'approvalStatus',p.approval_status))
       FROM mission_participants p JOIN users u ON u.id=p.user_id WHERE p.mission_id=m.id AND
       (p.user_id=$1 OR ($2 AND (m.gm_id=$1 OR $1=ANY(s.narrator_ids))))),'[]') AS participants
    FROM missions m LEFT JOIN session_logs s ON s.mission_id=m.id AND s.status='open' AND s.deleted_at IS NULL
    LEFT JOIN session_contexts c ON c.session_id=s.id AND c.released_at IS NULL
    LEFT JOIN LATERAL (SELECT id,started_at FROM session_logs WHERE mission_id=m.id AND deleted_at IS NULL ORDER BY started_at DESC,id DESC LIMIT 1) prev ON true
    WHERE m.kind='MISSION' AND (
      ($2 AND ((m.gm_id=$1 AND m.status IN ('OPEN','CLOSED','PAUSED')) OR
        (m.status='RUNNING' AND $1=ANY(s.narrator_ids)))) OR
      (c.world_id=$3 AND m.status='RUNNING' AND $1=ANY(s.player_ids) AND EXISTS(SELECT 1 FROM mission_participants p
        WHERE p.mission_id=m.id AND p.user_id=$1 AND p.type='PLAYER' AND p.approval_status='APPROVED')))
    ORDER BY m.title,m.id`,[user.id,isGM(user),worldId]);
  return rows;
}
