import { createHash } from 'node:crypto';
import { encodeReplayChunk,decodeReplayChunk,ReplayLimits,planReplayRetention } from './replayArchivePolicy.js';
import { transaction } from '../db/index.js';

const snapshotFields=['tokens','tiles','walls','lights','background','dimensions','grid_size','grid_distance','darkness'];
const movementFields=['path','duration_ms','path_partial','texture','width','height','rotation'];
const appearanceFields=['texture','width','height','rotation','conditions'];
const fields={SCENE_SNAPSHOT:snapshotFields,TOKEN_MOVED:movementFields,TOKEN_APPEARED:appearanceFields,SEQUENCER_EFFECT:['asset','position','width','height','rotation','duration_ms']};
function canonical(value){if(Array.isArray(value))return value.map(canonical);if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]));return value;}
export function splitVisualPayload(eventType,payload){
 const audit={...payload};delete audit.replay_visual_hash;
 const visual={};
 for(const k of fields[eventType]??[])if(Object.hasOwn(audit,k)){visual[k]=audit[k];delete audit[k];}
 if(!Object.keys(visual).length)return {audit,visual:null};
 // Immutable fingerprint supports idempotency after expiration; no raw visual data remains in audit.
 audit.replay_visual_hash=createHash('sha256').update(JSON.stringify(canonical(visual))).digest('hex');
 if(eventType==='SCENE_SNAPSHOT')audit.visual_counts={tokens:visual.tokens?.length??0,tiles:visual.tiles?.length??0,walls:visual.walls?.length??0,lights:visual.lights?.length??0};
 return {audit,visual};
}
export function joinVisualPayload(row){
 if(!row?.payload?.replay_visual_hash)return row;
 if(!row.replay_visual)return {...row,visualUnavailable:true};
 try{
  const [visual]=decodeReplayChunk(row.replay_visual);
  const actual=createHash('sha256').update(JSON.stringify(canonical(visual))).digest('hex');
  if(actual!==row.payload.replay_visual_hash)throw Error('Replay hash mismatch');
  const allowed=fields[row.event_type]??[];
  if(!visual||typeof visual!=='object'||Object.keys(visual).some(k=>!allowed.includes(k)))throw Error('Invalid replay fields');
  return {...row,payload:{...row.payload,...visual}};
 }catch{return {...row,visualUnavailable:true};}
}
const lock=client=>client.query('SELECT pg_advisory_xact_lock(73900421)');
export async function saveVisualFrame(client,{sessionId,worldId,eventId,visual,maxBytes=ReplayLimits.maxBytes}){
 if(!visual||!worldId)return false;
 const compressed=encodeReplayChunk([visual]);
 if(compressed.length>32768)return false;
 await lock(client);
 const total=Number((await client.query('SELECT COALESCE(sum(total_bytes),0) AS bytes FROM replay_visual_sessions')).rows[0].bytes);
 if(total+compressed.length>maxBytes)return false; // audit still commits; never evict open recordings
 const manifest=await client.query(`INSERT INTO replay_visual_sessions(session_id,world_id,total_bytes) VALUES($1,$2,0)
 ON CONFLICT(session_id) DO UPDATE SET world_id=excluded.world_id WHERE replay_visual_sessions.world_id=excluded.world_id RETURNING session_id`,[sessionId,worldId]);
 if(!manifest.rows.length)return false;
 const result=await client.query('INSERT INTO replay_visual_frames(event_id,session_id,compressed) VALUES($1,$2,$3) ON CONFLICT(event_id) DO NOTHING RETURNING event_id',[eventId,sessionId,compressed]);
 if(!result.rows.length)return false;
 await client.query('UPDATE replay_visual_sessions SET total_bytes=total_bytes+$2 WHERE session_id=$1',[sessionId,compressed.length]);
 return true;
}
export async function pruneVisualReplays(client,{maxClosedPerWorld=ReplayLimits.maxClosedPerWorld,maxBytes=ReplayLimits.maxBytes}={}){
 await lock(client);
 // Skip sessions currently locked by ingestion, closing, or reopening. They are never deleted.
 const {rows}=await client.query(`SELECT r.session_id AS id,r.world_id AS "worldId",r.total_bytes AS bytes,s.status,s.closed_at AS "closedAt"
 FROM replay_visual_sessions r JOIN session_logs s ON s.id=r.session_id
 WHERE s.status IN ('closed','archived') AND s.closed_at IS NOT NULL
 AND NOT EXISTS(SELECT 1 FROM session_contexts c WHERE c.session_id=s.id AND c.released_at IS NULL)
 FOR UPDATE OF s SKIP LOCKED`);
 const eligible=rows.map(r=>({...r,bytes:Number(r.bytes)}));
 const reserved=Number((await client.query('SELECT COALESCE(sum(total_bytes),0) AS bytes FROM replay_visual_sessions WHERE NOT(session_id=ANY($1::uuid[]))',[eligible.map(r=>r.id)])).rows[0].bytes);
 const plan=planReplayRetention(eligible,{maxClosedPerWorld,maxBytes:Math.max(0,maxBytes-reserved)});
 if(plan.expire.length)await client.query('DELETE FROM replay_visual_sessions WHERE session_id=ANY($1::uuid[])',[plan.expire]);
 return plan;
}
export function startReplayRetentionWorker(log,interval=60_000){
 let busy=false,stopped=false;
 const run=async()=>{if(busy||stopped)return;busy=true;try{const result=await transaction(client=>pruneVisualReplays(client));if(result.expire.length)log.info({count:result.expire.length},'Expired replay visual artifacts');}catch(error){log.error({message:error.message},'Replay retention failed');}finally{busy=false;}};
 const timer=setInterval(run,interval);timer.unref?.();void run();
 return ()=>{stopped=true;clearInterval(timer);};
}
