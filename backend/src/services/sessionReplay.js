import { joinVisualPayload } from './replayVisualStore.js';
import { query } from '../db/index.js';
import { isGM, isGMPrincipal, requireAuth } from '../lib/roles.js';
import { isValidUuid } from '../lib/validation.js';

const shared = ['TABLE_SELECTED','TABLE_RELEASED','SESSION_STARTED','SESSION_ENDED','COMBAT_STARTED','COMBAT_ENDED','COMBAT_ROUND_CHANGED'];
const own = ['PLAYER_CONNECTED','PLAYER_DISCONNECTED','PLAYER_RECONNECTED','ATTENDANCE_CONFIRMED','TOKEN_MOVED'];
const safeText=(v,max=160)=>typeof v==='string'?v.slice(0,max):null;
const num=v=>v!==null && v!==undefined && v!=='' && Number.isFinite(Number(v))?Number(v):null;
const pos=v=>v && num(v.x)!==null && num(v.y)!==null?{x:num(v.x),y:num(v.y),elevation:num(v.elevation)}:null;
const visual=t=>({texture:safeText(t?.texture,500),width:num(t?.width),height:num(t?.height),rotation:num(t?.rotation)});
const liveRolls=p=>p?.visibility==='public' && Array.isArray(p.rolls)
  ? p.rolls.slice(0,20).filter(r=>typeof r?.total==='number'&&Number.isFinite(r.total)).map(r=>({formula:safeText(r.formula),total:r.total})) : [];
export function replayAccess(session,user){
  if(isGMPrincipal(user)||(isGM(user)&&session.narrator_ids?.includes(user.id)))return 'narrator';
  if(session.player_ids?.includes(user.id))return 'participant';
  return null;
}
export function projectReplayRow(row,userId,access){
  const narrator=access==='narrator', mine=row.player_id===userId;
  if(narrator)row=joinVisualPayload(row);
  const type=row.event_type,p=row.payload??{};
  const base={id:row.kind+':'+row.id,kind:row.kind,occurredAt:row.occurred_at,type,...(row.visualUnavailable?{visualUnavailable:true}:{})};
  if(row.kind==='resource'){
    if(!narrator&&!mine)return null;
    return {...base,actorName:safeText(row.actor_name),resource:safeText(type),delta:num(row.delta),
      before:num(row.value_before),after:num(row.value_after),snapshot:p.snapshot===true};
  }
  if(type==='PLAYER_HEARTBEAT')return null;
  if(type==='DICE_ROLLED'){
    const rolls=liveRolls(p); if(!rolls.length)return null;
    return {...base,actorName:narrator||mine?safeText(row.actor_name):null,rolls,...(narrator?{action:safeText(p.action),itemName:safeText(p.item_name),sceneId:safeText(p.scene_id),tokenId:safeText(p.token_id)}:{})};
  }
  if(!narrator && !shared.includes(type) && !(mine&&own.includes(type)))return null;
  if(type==='SEQUENCER_EFFECT'){if(!narrator)return null;return {...base,sceneId:safeText(p.scene_id),asset:safeText(p.asset,500),position:pos(p.position),width:num(p.width),height:num(p.height),rotation:num(p.rotation),durationMs:num(p.duration_ms)};}
  if(type==='COMBAT_ACTION'){if(!narrator||p.visibility!=='public')return null;return {...base,actorName:safeText(row.actor_name),action:safeText(p.action),itemName:safeText(p.item_name),sceneId:safeText(p.scene_id),tokenId:safeText(p.token_id)};}
  if(type==='SCENE_SNAPSHOT'){
    if(!narrator)return null;
    return {...base,sceneId:safeText(p.scene_id),sceneName:safeText(p.scene_name),partial:p.partial===true||row.visualUnavailable===true,walls:Array.isArray(p.walls)?p.walls.slice(0,120).filter(w=>Array.isArray(w.c)&&w.c.length===4&&w.c.every(Number.isFinite)).map(w=>({id:safeText(w.id),c:w.c,door:num(w.door),ds:num(w.ds)})):[],lights:Array.isArray(p.lights)?p.lights.slice(0,32).filter(l=>Number.isFinite(l.x)&&Number.isFinite(l.y)).map(l=>({x:l.x,y:l.y,hidden:l.hidden!==false,bright:num(l.bright),dim:num(l.dim),color:safeText(l.color,16),alpha:num(l.alpha)})):[],gridSize:num(p.grid_size),gridDistance:num(p.grid_distance),darkness:num(p.darkness),background:safeText(p.background,500),dimensions:p.dimensions?{x:num(p.dimensions.x),y:num(p.dimensions.y),width:num(p.dimensions.width),height:num(p.dimensions.height)}:null,
      tiles:Array.isArray(p.tiles)?p.tiles.slice(0,40).map(t=>({id:safeText(t.id),x:num(t.x),y:num(t.y),sort:num(t.sort),hidden:t.hidden!==false,...visual(t)})).filter(t=>t.id&&t.texture&&t.x!==null&&t.y!==null&&t.width>0&&t.height>0):[],
      tokens:Array.isArray(p.tokens)?p.tokens.slice(0,100).map(t=>({id:safeText(t.token_id),actorName:safeText(t.actor_name),position:pos(t.position),hidden:t.hidden!==false,conditions:Array.isArray(t.conditions)?t.conditions.slice(0,20).map(v=>safeText(v,60)).filter(Boolean):[],...visual(t)})).filter(t=>t.id&&t.position):[]};
  }
  if(type==='TOKEN_MOVED'){
    if(!narrator&&p.hidden!==false)return null;
    const from=pos(p.from),to=pos(p.to);if(!from||!to)return null;
    // Participant only receives their own token movement; never send hidden map/token data.
    return {...base,actorName:safeText(row.actor_name),from,to,
      ...(narrator?{sceneId:safeText(p.scene_id),sceneName:safeText(p.scene_name),tokenId:safeText(p.token_id),hidden:p.hidden!==false,...visual(p),path:Array.isArray(p.path)?p.path.slice(0,64).map(pos).filter(Boolean):null,durationMs:num(p.duration_ms),pathPartial:p.path_partial===true}:{})};
  }
  if(narrator)return {...base,actorName:safeText(row.actor_name),
    sceneName:safeText(p.scene_name??p.sceneName),round:num(p.round??p.new_round),turn:num(p.turn??p.new_turn),
    sceneId:safeText(p.scene_id),tokenId:safeText(p.token_id),position:pos(p.position),hidden:p.hidden!==false,...visual(p)};
  // The shared structural events deliberately contain no hidden actors, scene information or raw payload.
  return {...base,actorName:mine?safeText(row.actor_name):null,
    ...(type==='COMBAT_ROUND_CHANGED'?{round:num(p.round??p.new_round)}:{})};
}

export function registerReplayRoute(fastify){
  fastify.get('/sessions/:id/replay',async(req,reply)=>{
    if(!requireAuth(req,reply))return reply;
    return loadReplay(req,reply,req.user);
  });
}
export async function listWorldReplays(user,worldId) {
  const rows=(await query(`WITH latest AS (SELECT id,title,session_number,status,started_at,closed_at,narrator_ids,player_ids
    FROM session_logs s WHERE s.deleted_at IS NULL AND s.status IN ('closed','archived')
    AND EXISTS(SELECT 1 FROM session_contexts c WHERE c.session_id=s.id AND c.world_id=$1)
    AND NOT EXISTS(SELECT 1 FROM session_contexts c WHERE c.session_id=s.id AND c.world_id<>$1)
    ORDER BY s.closed_at DESC NULLS LAST,s.id DESC LIMIT 10)
    SELECT * FROM latest WHERE ($2::boolean OR ($3::boolean AND $4=ANY(narrator_ids)) OR $4=ANY(player_ids))
    ORDER BY closed_at DESC NULLS LAST,id DESC`,[worldId,isGMPrincipal(user),isGM(user),user.id])).rows;
  return rows.filter(s=>replayAccess(s,user)).map(s=>({id:s.id,title:s.title,number:s.session_number,startedAt:s.started_at,closedAt:s.closed_at}));
}
export async function loadReplay(req,reply,user,worldId=null) {
    if(!isValidUuid(req.params.id))return reply.code(400).send({error:'Sessão inválida.'});
    const session=(await query('SELECT id,title,session_number,status,started_at,closed_at,narrator_ids,player_ids FROM session_logs WHERE id=$1 AND deleted_at IS NULL',[req.params.id])).rows[0];
    if(!session)return reply.code(404).send({error:'Sessão não encontrada.'});
    if(worldId && !(await query('SELECT 1 FROM session_contexts WHERE session_id=$1 AND world_id=$2 AND NOT EXISTS(SELECT 1 FROM session_contexts c WHERE c.session_id=$1 AND c.world_id<>$2) LIMIT 1',[session.id,worldId])).rows.length)
      return reply.code(403).send({error:'Sessão de outro mundo.'});
    const access=replayAccess(session,user);
    if(!access)return reply.code(403).send({error:'Replay restrito à mesa da sessão.'});
    if(!['closed','archived'].includes(session.status))return reply.code(409).send({error:'O replay fica disponível após encerrar a sessão.'});
    const rawPage=String(req.query.page??'0');
    if(!/^\d{1,5}$/.test(rawPage))return reply.code(400).send({error:'Página inválida.'});
    const page=Number(rawPage),limit=250,narrator=access==='narrator';
    // Filtering occurs before paging, then an explicit projection strips untrusted/raw metadata.
    const rows=(await query(`SELECT * FROM (
      SELECT se.id,occurred_at,'audit'::text kind,event_type::text,player_id,actor_name,payload,
        NULL::numeric delta,NULL::numeric value_before,NULL::numeric value_after,rv.compressed AS replay_visual
      FROM session_events se LEFT JOIN replay_visual_frames rv ON rv.event_id=se.id AND $3::boolean WHERE se.session_id=$1 AND event_type<>'PLAYER_HEARTBEAT'
        AND ($3::boolean OR event_type=ANY($4::text[]) OR
         (event_type='DICE_ROLLED' AND payload->>'visibility'='public') OR
         (player_id=$2 AND event_type=ANY($5::text[])))
      UNION ALL
      SELECT id,occurred_at,'resource'::text kind,resource_type::text,player_id,actor_name,delta_meta,
        delta,value_before,value_after,NULL::bytea AS replay_visual FROM resource_deltas WHERE session_id=$1 AND deleted_at IS NULL AND ($3::boolean OR player_id=$2)
      ) e ORDER BY occurred_at,id,kind LIMIT $6 OFFSET $7`,
      [session.id,user.id,narrator,shared,own,limit+1,page*limit])).rows;
    const events=rows.slice(0,limit).map(row=>projectReplayRow(row,user.id,access)).filter(Boolean);
    return {session:{id:session.id,title:session.title,number:session.session_number,status:session.status,startedAt:session.started_at,closedAt:session.closed_at},
      access,events,next:rows.length>limit?page+1:null};
}
