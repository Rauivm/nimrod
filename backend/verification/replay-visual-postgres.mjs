import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { pool,query,transaction } from '../src/db/index.js';
import { splitVisualPayload,saveVisualFrame,pruneVisualReplays } from '../src/services/replayVisualStore.js';
import { loadReplay,listWorldReplays } from '../src/services/sessionReplay.js';
const gmId=randomUUID(),playerId=randomUUID(),gm={id:gmId,role:'GM'},player={id:playerId,role:'PLAYER'},world='qa-world';
try{
 await query(`CREATE TABLE session_logs(id uuid primary key,title text,session_number int,status text,started_at timestamptz,closed_at timestamptz,deleted_at timestamptz,narrator_ids uuid[],player_ids uuid[]);
 CREATE TABLE session_events(id uuid primary key,session_id uuid references session_logs(id),occurred_at timestamptz,event_type text,player_id uuid,actor_name text,payload jsonb);
 CREATE TABLE session_contexts(session_id uuid,world_id text,released_at timestamptz);
 CREATE TABLE resource_deltas(id uuid,session_id uuid,occurred_at timestamptz,resource_type text,player_id uuid,actor_name text,delta_meta jsonb,delta numeric,value_before numeric,value_after numeric,deleted_at timestamptz);`);
 await query(await readFile(new URL('../migrations/057_replay_visual_store.sql',import.meta.url),'utf8'));
 const sessions=[];
 async function session(status,n){
  const id=randomUUID(),date=new Date(Date.UTC(2027,0,1,0,n));
  await query('INSERT INTO session_logs VALUES($1,$2,$3,$4,$5,$6,NULL,$7,$8)',[id,'QA '+n,n,status,date,status==='open'?null:date,[gmId],[playerId]]);
  await query('INSERT INTO session_contexts VALUES($1,$2,$3)',[id,world,status==='open'?null:date]);return id;
 }
 const payload={scene_id:'qa',scene_name:'Sala QA',token_id:'t1',from:{x:10,y:20},to:{x:30,y:40},hidden:false,path:[{x:10,y:20},{x:30,y:20},{x:30,y:40}],duration_ms:1234,texture:'/secret.png',width:100,height:100,rotation:0};
 async function add(id,n,maxBytes){
  const {audit,visual}=splitVisualPayload('TOKEN_MOVED',payload);assert.equal(audit.texture,undefined);assert.equal(audit.path,undefined);assert.ok(audit.replay_visual_hash);
  const eventId=randomUUID();let recorded;
  await transaction(async db=>{await db.query('INSERT INTO session_events VALUES($1,$2,$3,$4,$5,$6,$7)',[eventId,id,new Date(Date.UTC(2027,0,1,0,n)),'TOKEN_MOVED',playerId,'QA',audit]);recorded=await saveVisualFrame(db,{sessionId:id,worldId:world,eventId,visual,maxBytes});});
  return {eventId,recorded};
 }
 const t=performance.now();
 for(let i=0;i<13;i++){const id=await session('closed',i);sessions.push(id);assert.equal((await add(id,i)).recorded,true);}
 const active=await session('open',14);assert.equal((await add(active,14)).recorded,true);
 const before=Number((await query('SELECT sum(total_bytes) AS n FROM replay_visual_sessions')).rows[0].n);
 const reply={status:200,code(n){this.status=n;return this;},send(v){return v;}};
 const load=(id,user)=>loadReplay({params:{id},query:{}},reply,user,world);
 const newest=await load(sessions.at(-1),gm);assert.equal(newest.events[0].texture,'/secret.png');assert.equal(newest.events[0].path.length,3);
 const limited=await load(sessions.at(-1),player);assert.ok(!JSON.stringify(limited).includes('secret.png'));assert.ok(!limited.events[0].path);
 const plan=await transaction(db=>pruneVisualReplays(db));assert.equal(plan.expire.length,3);assert.deepEqual(new Set(plan.expire),new Set(sessions.slice(0,3)));
 assert.equal(Number((await query('SELECT count(*) AS n FROM session_events')).rows[0].n),14);
 assert.equal(Number((await query('SELECT count(*) AS n FROM replay_visual_frames')).rows[0].n),11);
 const expired=await load(sessions[0],gm);assert.equal(expired.events[0].visualUnavailable,true);assert.equal(expired.events[0].texture,null);assert.deepEqual(expired.events[0].to,{x:30,y:40,elevation:null});
 const list=await listWorldReplays(gm,world);assert.equal(list.length,10);assert.equal(list[0].id,sessions.at(-1));
 assert.equal((await add(active,15,0)).recorded,false);assert.equal(Number((await query('SELECT count(*) AS n FROM session_events')).rows[0].n),15);
 const bytes=Number((await query('SELECT sum(total_bytes) AS n FROM replay_visual_sessions')).rows[0].n);
 if(process.env.REPLAY_BENCHMARK==='1'){
 const benchId=await session('open',20),count=1000,started=performance.now(),cpu=process.cpuUsage(),latencies=[];
 for(let i=0;i<count;i++){const at=performance.now();assert.equal((await add(benchId,i)).recorded,true);latencies.push(performance.now()-at);}
 latencies.sort((a,b)=>a-b);const usage=process.cpuUsage(cpu);
 const archive=(await query('SELECT total_bytes FROM replay_visual_sessions WHERE session_id=$1',[benchId])).rows[0];
 console.log(JSON.stringify({benchmark:'1000 visual frames, real Postgres transactions',writes:count,elapsedMs:Math.round(performance.now()-started),p95WriteMs:Math.round(latencies[Math.floor(count*.95)]*100)/100,nodeCpuMs:Math.round((usage.user+usage.system)/1000),rssBytes:process.memoryUsage().rss,compressedPayloadBytes:Number(archive.total_bytes),productionWrites:0}));
 }
 console.log(JSON.stringify({postgres:'real',retainedClosed:10,activeProtected:1,expired:3,auditRowsPreserved:15,prePruneBytes:before,postPruneBytes:bytes,quotaRejectsOnlyVisual:true,participantPrivacy:true,elapsedMs:Math.round(performance.now()-t)}));
}finally{await pool.end();}
