import {pool,query,transaction} from '../../../db/index.js';
import {arenaError} from '../catalog.js';
import {sourceHash} from '../canonical.js';
import {approved,ownCharacter} from '../arenaService.js';
import {regulationProfileFromCharacter,regulationProfileFromNpc} from '../regulation/profile.js';
import {validateCombatProfile} from '../profileValidation.js';
import {freeRegulationSettings} from '../freeRegulationService.js';
import {submitPreparedMatch} from '../matchSubmission.js';
import {randomNpcOrder} from '../npcSelection.js';
import {badgesFor} from '../badgeService.js';
import {powerKey,checkedModel,measurePower} from './power.js';
import {competitiveConfig,checkedConfig,audit,APEX_POLICY} from './config.js';
import {ALGORITHM,pairing,glicko2,inactive,league,leagueDelta,clamp} from './math.js';
import {competitiveEngineVersion} from './versions.js';

const lock=db=>db.query("SELECT pg_advisory_xact_lock(hashtext('nimrod-arena-matchmaking'))");
const versionOf=c=>sourceHash({source:c.arena_source,actor:c.foundry_actor_id,world:c.foundry_world_id,owner:c.user_id,active:c.active,dead:c.dead,retired:c.retired,level:c.level});
const profileFor=(db,c,mode)=>mode==='regulation'?regulationProfileFromCharacter(c):approved(db,c);
const scope=q=>[q.character_id,q.season_id,q.rules_version,q.engine_version];
const ratingRow=async(db,q)=>(await db.query('SELECT * FROM arena_competitive_ratings WHERE character_id=$1 AND season_id=$2 AND rules_version=$3 AND engine_version=$4 FOR UPDATE',scope(q))).rows[0];
const season=async db=>(await db.query("SELECT * FROM arena_competitive_seasons WHERE status='active'")).rows[0];
const asRating=r=>inactive({rating:r.power+r.residual,deviation:r.deviation,volatility:r.volatility},r.last_played_at?Math.max(0,(Date.now()-new Date(r.last_played_at).getTime())/86400000):0);
const visibleQueue=q=>({id:q.id,characterId:q.character_id,status:q.status,phase:q.power_ready?'searching':'calibrating',createdAt:q.created_at,matchId:q.match_id,reason:q.reason,level:q.profile.level,strategy:q.strategy,rulesMode:q.rules_mode,npcAccepted:q.accept_npc});
async function requireGM(db,userId){if(!(await db.query("SELECT 1 FROM users WHERE id=$1 AND role IN ('GM','GM_PRINCIPAL')",[userId])).rowCount)throw arenaError('Acesso restrito ao mestre.',403);}
export async function enqueueCompetitive(userId,data){
  return transaction(async db=>{
    await lock(db);
    const previous=(await db.query('SELECT * FROM arena_competitive_queue WHERE owner_id=$1 AND request_key=$2',[userId,data.requestKey])).rows[0];
    if(previous){if(previous.character_id!==data.characterId||previous.strategy!==data.strategy||previous.rules_mode!==data.rulesMode||previous.accept_npc!==data.acceptNpc)throw arenaError('Chave já usada para outra busca.',409);return visibleQueue(previous);}
    if((await db.query('SELECT 1 FROM arena_matches WHERE requester_id=$1 AND request_key=$2',[userId,data.requestKey])).rowCount)throw arenaError('Chave já usada por outra modalidade.',409);
    const settings=await competitiveConfig(db),config=checkedConfig(settings.config),currentSeason=await season(db);
    if(!config.enabled||!currentSeason)throw arenaError('A modalidade competitiva ainda não está aberta.',409);
    if(data.acceptRules!==true||data.rulesMode==='regulation'&&data.acceptPackage!==true)throw arenaError('Confirme as regras e o pacote antes de entrar na fila.');
    if(data.acceptNpc&&!config.npcEnabled)throw arenaError('NPCs não estão habilitados nesta fila.');
    const c=await ownCharacter(db,data.characterId,userId),profile=await profileFor(db,c,data.rulesMode),engine=competitiveEngineVersion([{profile}]);
    if((await db.query('SELECT 1 FROM arena_participants WHERE character_id=$1 AND active',[c.id])).rowCount)throw arenaError('Personagem já está em combate.',409);
    if((await db.query("SELECT 1 FROM arena_competitive_queue WHERE character_id=$1 AND status='waiting'",[c.id])).rowCount)throw arenaError('Personagem já está na fila.',409);
    const model=(await db.query('SELECT * FROM arena_power_models WHERE engine_version=$1 AND rules_version=$2 ORDER BY created_at DESC,id LIMIT 1',[engine,profile.rules])).rows[0];
    if(!model)throw arenaError('A calibração deste regulamento ainda não está disponível.',409);
    checkedModel({id:model.id,definition:model.definition});
    const queued=(await db.query(`INSERT INTO arena_competitive_queue(character_id,owner_id,season_id,request_key,rules_mode,strategy,status,profile,profile_hash,source_hash,engine_version,rules_version,model_id,config_revision,accept_npc)
      VALUES($1,$2,$3,$4,$5,$6,'waiting',$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,[c.id,userId,currentSeason.id,data.requestKey,data.rulesMode,data.strategy,JSON.stringify(profile),powerKey(profile,data.strategy),versionOf(c),engine,profile.rules,model.id,settings.revision,data.acceptNpc])).rows[0];
    await audit(db,'queue-join','Inscrição competitiva explícita.',{queueId:queued.id,rules:profile.rules},userId,c.id);return visibleQueue(queued);
  });
}
export async function cancelCompetitive(userId,id){
  return transaction(async db=>{
    await lock(db);const q=(await db.query('SELECT * FROM arena_competitive_queue WHERE id=$1 FOR UPDATE',[id])).rows[0];
    if(!q||q.owner_id!==userId)throw arenaError('Busca não encontrada.',404);
    if(q.status==='matched')throw arenaError('O confronto já foi confirmado.',409);
    if(q.status==='waiting'){await db.query("UPDATE arena_competitive_queue SET status='cancelled',updated_at=now(),reason='Cancelada pelo jogador.' WHERE id=$1",[id]);await audit(db,'queue-cancel','Cancelada pelo jogador.',{queueId:id},userId,q.character_id);}
    return {cancelled:q.status!=='matched'};
  });
}
async function invalidate(db,q,reason,status='invalidated'){
  await db.query('UPDATE arena_competitive_queue SET status=$2,reason=$3,updated_at=now() WHERE id=$1 AND status=\'waiting\'',[q.id,status,reason]);
  await audit(db,'queue-'+status,reason,{queueId:q.id},null,q.character_id);
}
async function refresh(db,q,settings){
  const c=(await db.query('SELECT * FROM player_characters WHERE id=$1 FOR UPDATE',[q.character_id])).rows[0];
  if(!c||c.user_id!==q.owner_id){await invalidate(db,q,'O vínculo da ficha mudou.');return null;}
  if(!settings.config.enabled||q.config_revision!==settings.revision){await invalidate(db,q,'As condições da fila mudaram. Confirme novamente.');return null;}
  if(!c.active||c.dead||c.retired){await invalidate(db,q,'Ficha inativa, morta ou aposentada.');return null;}
  let profile,engine;try{profile=await profileFor(db,c,q.rules_mode);engine=competitiveEngineVersion([{profile}]);}catch(e){if(!e.statusCode)throw e;await invalidate(db,q,e.message);return null;}
  const hash=powerKey(profile,q.strategy);
  if(engine!==q.engine_version||profile.rules!==q.rules_version){await invalidate(db,q,'A edição ou o motor mudou. Confirme uma nova inscrição.');return null;}
  if(hash!==q.profile_hash||versionOf(c)!==q.source_hash||sourceHash(profile)!==sourceHash(q.profile)){
    await db.query('UPDATE arena_competitive_queue SET profile=$2,profile_hash=$3,source_hash=$4,updated_at=now() WHERE id=$1',[q.id,JSON.stringify(profile),hash,versionOf(c)]);
    await audit(db,'queue-source-refresh','Nova versão validada da ficha na fila.',{queueId:q.id,before:q.profile_hash,after:hash},null,c.id);
    q={...q,profile,profile_hash:hash,source_hash:versionOf(c)};
  }
  return {q,c};
}
async function refreshRating(db,q){
  const power=(await db.query('SELECT * FROM arena_character_power WHERE profile_hash=$1 AND model_id=$2',[q.profile_hash,q.model_id])).rows[0];
  if(!power)return null;
  let row=await ratingRow(db,q);
  if(!row){
    const carry=(await db.query('SELECT residual,deviation,volatility FROM arena_competitive_ratings WHERE character_id=$1 AND rules_version=$2 AND engine_version=$3 ORDER BY last_played_at DESC NULLS LAST,season_id DESC LIMIT 1',[q.character_id,q.rules_version,q.engine_version])).rows[0];
    const reset=(await db.query('SELECT settings FROM arena_competitive_seasons WHERE id=$1',[q.season_id])).rows[0].settings.seasonReset;
    row=(await db.query(`INSERT INTO arena_competitive_ratings(character_id,season_id,rules_version,engine_version,profile_hash,model_id,power,residual,deviation,volatility,profile)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,[...scope(q),q.profile_hash,q.model_id,power.power,carry?carry.residual*reset:0,carry?Math.max(200,carry.deviation):350,carry?.volatility??.06,JSON.stringify(q.profile)])).rows[0];
  }else if(row.profile_hash!==q.profile_hash||row.model_id!==q.model_id){
    const changed=Math.abs(row.power-power.power)>50;
    await audit(db,'power-change','Força recalculada; PdL preservados.',{before:row.power,after:power.power,oldProfile:row.profile_hash,newProfile:q.profile_hash},null,q.character_id);
    row=(await db.query(`UPDATE arena_competitive_ratings SET profile_hash=$5,model_id=$6,power=$7,deviation=GREATEST(deviation,$8),version=version+1,profile=$9
      WHERE character_id=$1 AND season_id=$2 AND rules_version=$3 AND engine_version=$4 RETURNING *`,[...scope(q),q.profile_hash,q.model_id,power.power,changed?200:30,JSON.stringify(q.profile)])).rows[0];
  }
  return row;
}
// A session advisory lock bounds calibration work across application replicas.
// No character/queue transaction is kept open during simulations.
export async function prepareOnePower(){
  const client=await pool.connect();let acquired=false;
  try{
    acquired=(await client.query("SELECT pg_try_advisory_lock(hashtext('nimrod-competitive-power')) AS locked")).rows[0].locked;if(!acquired)return false;
    const settings=await competitiveConfig(client);if(!settings.config.enabled)return false;
    const q=(await client.query(`SELECT q.* FROM arena_competitive_queue q LEFT JOIN arena_character_power p ON p.profile_hash=q.profile_hash AND p.model_id=q.model_id
      WHERE q.status='waiting' AND p.profile_hash IS NULL ORDER BY q.created_at LIMIT 1`)).rows[0];
    if(!q){
      if(await refreshOneChangedCharacter(client))return true;
      if(!settings.config.npcEnabled)return false;
      const waiting=(await client.query("SELECT * FROM arena_competitive_queue WHERE status='waiting' AND accept_npc AND created_at<now()-($1::text||' seconds')::interval ORDER BY created_at LIMIT 1",[settings.config.npcAfterSeconds])).rows[0];
      if(!waiting)return false;
      const npcs=(await client.query("SELECT * FROM arena_npcs WHERE active AND 'free'=ANY(modes) AND (profile->>'level')::int BETWEEN $1 AND $2",[Math.max(1,waiting.profile.level-settings.config.maxLevelGap),Math.min(20,waiting.profile.level+settings.config.maxLevelGap)])).rows;
      for(const npc of await randomNpcOrder(client,waiting.character_id,npcs)){
        try{
          const profile=waiting.rules_mode==='regulation'?regulationProfileFromNpc(npc):validateCombatProfile(npc.profile);
          if(profile.rules!==waiting.rules_version||competitiveEngineVersion([{profile}])!==waiting.engine_version||!npc.categories.includes(Math.ceil(profile.level/2)))continue;
          const key=powerKey(profile,npc.strategy);if((await client.query('SELECT 1 FROM arena_character_power WHERE profile_hash=$1 AND model_id=$2',[key,waiting.model_id])).rowCount)continue;
          const model=(await client.query('SELECT id,definition FROM arena_power_models WHERE id=$1',[waiting.model_id])).rows[0],power=await measurePower(profile,npc.strategy,model);
          await client.query('INSERT INTO arena_character_power(profile_hash,model_id,power,base_power,samples,uncertainty) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING',[key,waiting.model_id,power.power,power.basePower,power.samples,power.uncertainty]);return true;
        }catch(e){if(!e.statusCode)throw e;}
      }
      return false;
    }
    const fresh=await transaction(async db=>{await lock(db);const current=(await db.query("SELECT * FROM arena_competitive_queue WHERE id=$1 AND status='waiting' FOR UPDATE",[q.id])).rows[0];return current?refresh(db,current,await competitiveConfig(db)):null;});
    if(!fresh)return false;
    const model=(await client.query('SELECT id,definition FROM arena_power_models WHERE id=$1',[fresh.q.model_id])).rows[0];
    const power=await measurePower(fresh.q.profile,fresh.q.strategy,model);
    await client.query(`INSERT INTO arena_character_power(profile_hash,model_id,power,base_power,samples,uncertainty) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`,[fresh.q.profile_hash,fresh.q.model_id,power.power,power.basePower,power.samples,power.uncertainty]);return true;
  }finally{if(acquired)await client.query("SELECT pg_advisory_unlock(hashtext('nimrod-competitive-power'))");client.release();}
}
// Foundry's existing monotonic upsert remains authoritative. A DB outbox only
// schedules actual accepted edits; duplicates/out-of-order pushes create no new
// competitive version. Long simulations run outside the short commit lock.
export async function refreshOneChangedCharacter(client={query}){
  await client.query(`DELETE FROM arena_competitive_source_queue d WHERE NOT EXISTS(
    SELECT 1 FROM arena_competitive_ratings r JOIN arena_competitive_seasons s ON s.id=r.season_id WHERE r.character_id=d.character_id AND s.status='active')`);
  const pending=(await client.query(`SELECT d.*,pc.* ,d.revision AS source_revision FROM arena_competitive_source_queue d JOIN player_characters pc ON pc.id=d.character_id
    WHERE NOT EXISTS(SELECT 1 FROM arena_participants p WHERE p.character_id=pc.id AND p.active) ORDER BY d.touched_at,d.character_id LIMIT 1`)).rows[0];
  if(!pending)return false;
  const rows=(await client.query("SELECT r.* FROM arena_competitive_ratings r JOIN arena_competitive_seasons s ON s.id=r.season_id WHERE r.character_id=$1 AND s.status='active'",[pending.id])).rows,prepared=[];
  for(const r of rows){
    try{
      if(!pending.active||pending.dead||pending.retired)throw arenaError('Ficha inativa.');
      const profile=await profileFor(client,pending,r.rules_version==='NIMROD-ARENA-1'?'regulation':'official');
      if(competitiveEngineVersion([{profile}])!==r.engine_version||profile.rules!==r.rules_version)continue;
      // Preserve the last chosen strategy for a rating, independently per rules.
      const strategy=(await client.query('SELECT strategy FROM arena_competitive_queue WHERE character_id=$1 AND rules_version=$2 AND engine_version=$3 ORDER BY created_at DESC LIMIT 1',[r.character_id,r.rules_version,r.engine_version])).rows[0]?.strategy??'balanced';
      const key=powerKey(profile,strategy);
      let power=(await client.query('SELECT * FROM arena_character_power WHERE profile_hash=$1 AND model_id=$2',[key,r.model_id])).rows[0];
      if(!power){const model=(await client.query('SELECT id,definition FROM arena_power_models WHERE id=$1',[r.model_id])).rows[0],measured=await measurePower(profile,strategy,model);await client.query('INSERT INTO arena_character_power(profile_hash,model_id,power,base_power,samples,uncertainty) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING',[key,r.model_id,measured.power,measured.basePower,measured.samples,measured.uncertainty]);power={power:measured.power};}
      prepared.push({r,profile,key,power});
    }catch(error){if(!error.statusCode)throw error;prepared.push({r,error:error.message});}
  }
  return transaction(async db=>{
    await lock(db);const c=(await db.query('SELECT * FROM player_characters WHERE id=$1 FOR UPDATE',[pending.id])).rows[0];
    if(!c||versionOf(c)!==versionOf(pending)||c.name!==pending.name)return false;
    const dirty=(await db.query('SELECT revision FROM arena_competitive_source_queue WHERE character_id=$1 FOR UPDATE',[pending.id])).rows[0];
    if(!dirty||dirty.revision!==pending.source_revision||(await db.query('SELECT 1 FROM arena_participants WHERE character_id=$1 AND active',[pending.id])).rowCount)return false;
    const verified=[];
    for(const item of prepared){
      if(!(await db.query("SELECT 1 FROM arena_competitive_seasons WHERE id=$1 AND status='active'",[item.r.season_id])).rowCount)continue;
      const current=await ratingRow(db,{character_id:item.r.character_id,season_id:item.r.season_id,rules_version:item.r.rules_version,engine_version:item.r.engine_version});
      if(!current||current.version!==item.r.version)return false;verified.push({item,current});
    }
    for(const {item,current} of verified){
      if(item.error){await audit(db,'source-ineligible',item.error,{version:versionOf(c)},null,c.id);continue;}
      const changed=current.profile_hash!==item.key;
      await db.query(`UPDATE arena_competitive_ratings SET profile_hash=$5,profile=$6,power=$7,deviation=GREATEST(deviation,$8),version=version+$9 WHERE character_id=$1 AND season_id=$2 AND rules_version=$3 AND engine_version=$4`,[current.character_id,current.season_id,current.rules_version,current.engine_version,item.key,JSON.stringify(item.profile),item.power.power,changed?200:30,+changed]);
      await audit(db,'source-recalibrated','Alteração aceita pelo Foundry; rating residual, PdL e histórico preservados.',{profileHash:item.key,mechanicsChanged:changed},null,c.id);
    }
    await db.query('DELETE FROM arena_competitive_source_queue WHERE character_id=$1 AND revision=$2',[pending.id,pending.source_revision]);return true;
  });
}
async function quota(db,id,config){return Number((await db.query(`SELECT count(*) FROM arena_participants p JOIN arena_matches m ON m.id=p.match_id JOIN arena_competitive_matches c ON c.match_id=m.id
  WHERE p.character_id=$1 AND m.status<>'cancelled' AND m.created_at>now()-interval '24 hours'`,[id])).rows[0].count)<config.dailyLimit;}
async function pairCount(db,a,b,config){return Number((await db.query(`SELECT count(*) FROM arena_participants p JOIN arena_participants o ON o.match_id=p.match_id AND o.slot<>p.slot
  JOIN arena_matches m ON m.id=p.match_id JOIN arena_competitive_matches c ON c.match_id=m.id WHERE p.owner_id=$1 AND o.owner_id=$2
  AND m.status<>'cancelled' AND m.created_at>now()-($3::text||' hours')::interval`,[a,b,config.repeatCooldownHours])).rows[0].count);}
async function submitPair(db,a,b,settings,npc=null){
  const config=settings.config,participants=[a,b].filter(Boolean).map(v=>({character:v.c,snapshot:{profile:v.q.profile,strategy:v.q.strategy,characterId:v.c.id,portrait:v.c.portrait_img}}));
  if(npc)participants.push({npc:npc.row,snapshot:{profile:npc.profile,strategy:npc.row.strategy,npcId:npc.row.id,image:npc.row.image_id?{kind:'media',id:npc.row.image_id}:{kind:'builtin',key:'gladiator-v1'}}});
  const before=[a,b].map(v=>v?{characterId:v.c.id,sourceVersion:v.q.source_hash,profileHash:v.q.profile_hash,modelId:v.q.model_id,version:v.rating.version,power:v.rating.power,residual:v.rating.residual,...asRating(v.rating),leaguePoints:v.rating.league_points,peakPoints:v.rating.peak_points,wins:v.rating.wins,losses:v.rating.losses,draws:v.rating.draws}:null);
  const probability=npc?.probability??pairing(a.candidate,b.candidate,0,{...config,absoluteMmrGap:250}).probability;
  const global=(await db.query('SELECT config FROM arena_settings WHERE id=TRUE')).rows[0].config;
  const matchSettings={...freeRegulationSettings(global),competitive:{algorithm:ALGORITHM,seasonId:a.q.season_id,npc:!!npc}};
  const requestData={mode:'competitive',queueIds:[a.q.id,...(b?[b.q.id]:[])]};
  const match=await submitPreparedMatch(db,{requesterId:a.q.owner_id,requestKey:a.q.request_key,requestData,participants,ranked:false,settings:matchSettings});
  const snapshot={algorithm:ALGORITHM,confirmedAt:new Date().toISOString(),before,profiles:match.snapshots.map(s=>sourceHash(s.profile)),engine:match.engine_version,rules:match.rules_version};
  await db.query(`INSERT INTO arena_competitive_matches(match_id,season_id,algorithm,config,private_snapshot,integrity_hash,expected,eligible,reason) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[match.id,a.q.season_id,ALGORITHM,JSON.stringify(config),JSON.stringify(snapshot),sourceHash(snapshot),probability,!npc,npc?'NPC explícito: sem MMR, PdL ou posicionamento.':null]);
  await db.query("UPDATE arena_competitive_queue SET status='matched',match_id=$2,updated_at=now() WHERE id=ANY($1::uuid[])",[requestData.queueIds,match.id]);
  await audit(db,'match-confirmed','Confronto confirmado com snapshots imutáveis.',{matchId:match.id,queues:requestData.queueIds,npc:!!npc});return match.id;
}
export async function driveCompetitiveQueue(){
  return transaction(async db=>{
    await lock(db);const settings=await competitiveConfig(db),config=checkedConfig(settings.config),activeSeason=await season(db);
    const rows=(await db.query("SELECT * FROM arena_competitive_queue WHERE status='waiting' ORDER BY last_checked_at,created_at,id LIMIT $1 FOR UPDATE",[config.maxCandidates])).rows;
    const ready=[];
    for(const q of rows){
      await db.query('UPDATE arena_competitive_queue SET last_checked_at=now() WHERE id=$1',[q.id]);
      if(!activeSeason||q.season_id!==activeSeason.id){await invalidate(db,q,'Temporada encerrada.');continue;}
      const seconds=(Date.now()-new Date(q.created_at).getTime())/1000;
      if(seconds>=config.maxWaitSeconds){await invalidate(db,q,'Busca expirada. Você pode entrar novamente.','expired');continue;}
      const item=await refresh(db,q,settings);if(!item)continue;
      if((await db.query('SELECT 1 FROM arena_participants WHERE character_id=$1 AND active',[q.character_id])).rowCount){await invalidate(db,q,'Personagem já está em outro confronto.');continue;}
      if(!await quota(db,q.character_id,config)){await invalidate(db,q,'Limite móvel de partidas competitivas atingido.');continue;}
      const rating=await refreshRating(db,item.q);if(!rating)continue;
      ready.push({...item,rating,seconds,candidate:{...asRating(rating),level:item.q.profile.level,rules:q.rules_version,engine:q.engine_version}});
    }
    ready.sort((a,b)=>new Date(a.q.created_at)-new Date(b.q.created_at));const used=new Set(),matches=[];
    for(const a of ready){
      if(used.has(a.q.id))continue;const candidates=[];
      for(const b of ready){
        if(a===b||used.has(b.q.id)||a.q.owner_id===b.q.owner_id||a.q.model_id!==b.q.model_id)continue;
        const eligibility=pairing(a.candidate,b.candidate,Math.min(a.seconds,b.seconds),config);
        if(!eligibility.allowed||await pairCount(db,a.q.owner_id,b.q.owner_id,config)>=config.maxPairGames)continue;
        candidates.push({b,score:eligibility.score});
      }
      candidates.sort((x,y)=>x.score-y.score);const b=candidates[0]?.b;
      if(b){matches.push(await submitPair(db,a,b,settings));used.add(a.q.id);used.add(b.q.id);continue;}
      if(!config.npcEnabled||!a.q.accept_npc||a.seconds<config.npcAfterSeconds)continue;
      const npcs=(await db.query("SELECT * FROM arena_npcs WHERE active AND 'free'=ANY(modes) AND (profile->>'level')::int BETWEEN $1 AND $2",[Math.max(1,a.c.level-config.maxLevelGap),Math.min(20,a.c.level+config.maxLevelGap)])).rows;
      for(const npc of await randomNpcOrder(db,a.c.id,npcs)){
        try{
          const profile=a.q.rules_mode==='regulation'?regulationProfileFromNpc(npc):validateCombatProfile(npc.profile);
          if(!npc.categories.includes(Math.ceil(profile.level/2)))continue;
          const power=(await db.query('SELECT * FROM arena_character_power WHERE profile_hash=$1 AND model_id=$2',[powerKey(profile,npc.strategy),a.q.model_id])).rows[0];if(!power)continue;
          const eligibility=pairing(a.candidate,{rating:power.power,deviation:350,volatility:.06,level:profile.level,rules:profile.rules,engine:competitiveEngineVersion([{profile}])},a.seconds,config);
          if(!eligibility.allowed)continue;
          matches.push(await submitPair(db,a,null,settings,{row:npc,profile,probability:eligibility.probability}));used.add(a.q.id);break;
        }catch(e){if(!e.statusCode)throw e;}
      }
    }
    return {matched:matches.length};
  });
}
export async function settleCompetitive(db,match,participants,result){
  const competition=(await db.query('SELECT * FROM arena_competitive_matches WHERE match_id=$1',[match.id])).rows[0];if(!competition)return;
  if(sourceHash(competition.private_snapshot)!==competition.integrity_hash)throw Error('Competitive snapshot integrity failure');
  if(!competition.eligible)return;
  const before=competition.private_snapshot.before;
  if(!participants.every(p=>p.character_id&&p.owner_id)||participants[0].owner_id===participants[1].owner_id)throw Error('Invalid competitive participants');
  for(const p of participants){
    if((await db.query('SELECT 1 FROM arena_competitive_results WHERE match_id=$1 AND character_id=$2',[match.id,p.character_id])).rowCount)continue;
    const initial=before[p.slot],opponent=before[1-p.slot],outcome=result.winner===null?'draw':result.winner===p.slot?'win':'loss',probability=p.slot===0?competition.expected:1-competition.expected;
    const q={character_id:p.character_id,season_id:competition.season_id,rules_version:match.rules_version,engine_version:match.engine_version},current=await ratingRow(db,q);
    if(!current||current.version!==initial.version||current.profile_hash!==initial.profileHash)throw Error('Competitive rating changed during confirmed combat');
    const next=glicko2(initial,[{...opponent,score:outcome==='win'?1:outcome==='draw'?.5:0}],competition.config.tau),delta=leagueDelta(outcome,probability,current.residual,current.league_points),points=Math.max(0,current.league_points+delta),streak=outcome==='win'?Math.max(0,current.streak)+1:outcome==='loss'?Math.min(0,current.streak)-1:0;
    const after=(await db.query(`UPDATE arena_competitive_ratings SET residual=$5,deviation=$6,volatility=$7,league_points=$8,peak_points=GREATEST(peak_points,$8),wins=wins+$9,losses=losses+$10,draws=draws+$11,streak=$12,best_streak=GREATEST(best_streak,$12),last_played_at=now(),version=version+1
      WHERE character_id=$1 AND season_id=$2 AND rules_version=$3 AND engine_version=$4 RETURNING *`,[...scope(q),clamp(next.rating-current.power,-competition.config.residualLimit,competition.config.residualLimit),next.deviation,next.volatility,points,+(outcome==='win'),+(outcome==='loss'),+(outcome==='draw'),streak])).rows[0];
    const ladder=(await db.query(`SELECT count(*)::int AS size,count(*) FILTER(WHERE league_points>$5 OR league_points=$5 AND character_id<$1)::int+1 AS position FROM arena_competitive_ratings WHERE season_id=$2 AND rules_version=$3 AND engine_version=$4 AND wins+losses+draws>=$6`,[...scope(q),points,competition.config.placements])).rows[0];
    const apex=ladder.size>=APEX_POLICY.minPlayers&&after.wins+after.losses+after.draws>=APEX_POLICY.minGames?(ladder.position<=Math.max(1,Math.floor(ladder.size*APEX_POLICY.legendaryShare))?8:ladder.position<=Math.max(2,Math.floor(ladder.size*APEX_POLICY.grandmasterShare))?7:6):6;
    after.peak_tier=Math.max(after.peak_tier,Math.min(apex,Math.floor(points/400)));
    await db.query('UPDATE arena_competitive_ratings SET peak_tier=$5 WHERE character_id=$1 AND season_id=$2 AND rules_version=$3 AND engine_version=$4',[...scope(q),after.peak_tier]);
    await db.query(`INSERT INTO arena_competitive_results(match_id,character_id,season_id,outcome,expected,before_state,after_state,lp_delta,eligible) VALUES($1,$2,$3,$4,$5,$6,$7,$8,TRUE)`,[match.id,p.character_id,competition.season_id,outcome,probability,JSON.stringify(initial),JSON.stringify(after),points-current.league_points]);
  }
}
export async function competitiveState(userId){
  const settings=await competitiveConfig({query}),currentSeason=await season({query}),queues=(await query("SELECT q.*,p.profile_hash IS NOT NULL AS power_ready FROM arena_competitive_queue q LEFT JOIN arena_character_power p ON p.profile_hash=q.profile_hash AND p.model_id=q.model_id WHERE owner_id=$1 ORDER BY created_at DESC LIMIT 30",[userId])).rows;
  const ratings=(await query(`SELECT r.*,pc.name,pc.level FROM arena_competitive_ratings r JOIN player_characters pc ON pc.id=r.character_id WHERE pc.user_id=$1 AND r.season_id=$2`,[userId,currentSeason?.id??null])).rows;
  const placements=currentSeason?.settings.placements??settings.config.placements;
  return {enabled:settings.config.enabled,season:currentSeason?{id:currentSeason.id,name:currentSeason.name}:null,npcEnabled:settings.config.npcEnabled,placements,queues:queues.map(visibleQueue),characters:ratings.map(r=>publicRating(r,placements))};
}
function publicRating(r,placements,topTier=6){
  const games=r.wins+r.losses+r.draws;
  return {characterId:r.character_id,name:r.name,level:r.profile?.level??r.level,class:r.profile?.class??r.class_id,rules:r.rules_version,engine:r.engine_version,wins:r.wins,losses:r.losses,draws:r.draws,games,winRate:games?Math.round(r.wins/games*1000)/10:0,streak:r.streak,bestStreak:r.best_streak,league:league(r.league_points,games,placements,topTier),peak:league(r.peak_points,games,placements,r.peak_tier??6)};
}
export async function competitiveLeaderboard({seasonId,level,classId,rules,engine,page=1,userId}){
  const currentSeason=seasonId?(await query('SELECT * FROM arena_competitive_seasons WHERE id=$1',[seasonId])).rows[0]:await season({query});
  if(!currentSeason)return {rows:[],total:0,page,season:null,seasons:(await query('SELECT id,name,status FROM arena_competitive_seasons ORDER BY started_at DESC')).rows};
  const placements=currentSeason.settings.placements;
  const values=[currentSeason.id,level??null,classId??null,rules??'NIMROD-ARENA-1',engine??null,placements];
  const base=`WITH ladder AS (
    SELECT r.*,pc.name,pc.user_id,(r.profile->>'level')::int AS level,
      row_number() OVER(PARTITION BY rules_version,engine_version ORDER BY league_points DESC,wins DESC,losses ASC,last_played_at,character_id)::int AS global_position,
      count(*) OVER(PARTITION BY rules_version,engine_version)::int AS ladder_size
    FROM arena_competitive_ratings r JOIN player_characters pc ON pc.id=r.character_id
    WHERE season_id=$1 AND wins+losses+draws>=$6
  )`;
  const filter=`FROM ladder WHERE ($2::int IS NULL OR level=$2) AND ($3::text IS NULL OR profile->>'class'=$3 OR COALESCE(profile->'classes','[]') @> jsonb_build_array(jsonb_build_object('id',$3::text))) AND ($4::text IS NULL OR rules_version=$4) AND ($5::text IS NULL OR engine_version=$5)`;
  const total=Number((await query(base+' SELECT count(*) '+filter,values)).rows[0].count);
  const rows=(await query(base+` SELECT *,row_number() OVER(ORDER BY league_points DESC,wins DESC,losses ASC,last_played_at,character_id,engine_version,rules_version)::int AS position `+filter+` ORDER BY position LIMIT 20 OFFSET $7`,[...values,(page-1)*20])).rows;
  const badges=await badgesFor({query},rows.map(r=>r.character_id));
  return {rows:rows.map(r=>({...publicRating(r,placements,r.ladder_size>=APEX_POLICY.minPlayers&&r.wins+r.losses+r.draws>=APEX_POLICY.minGames&&(currentSeason.ended_at?new Date(currentSeason.ended_at).getTime():Date.now())-new Date(r.last_played_at).getTime()<APEX_POLICY.activeDays*86400000?(r.global_position<=Math.max(1,Math.floor(r.ladder_size*APEX_POLICY.legendaryShare))?8:r.global_position<=Math.max(2,Math.floor(r.ladder_size*APEX_POLICY.grandmasterShare))?7:6):6),position:r.position,own:r.user_id===userId,badges:badges[r.character_id]||[]})),total,page,season:{id:currentSeason.id,name:currentSeason.name,status:currentSeason.status},seasons:(await query('SELECT id,name,status FROM arena_competitive_seasons ORDER BY started_at DESC')).rows};
}
export async function configureCompetitive(actorId,input,reason){
  return transaction(async db=>{await lock(db);await requireGM(db,actorId);const config=checkedConfig(input);if(!reason?.trim())throw arenaError('Justifique a alteração.');
    const running=await season(db);if(running&&config.placements!==running.settings.placements)throw arenaError('O posicionamento é fixado ao abrir a temporada. Encerre a temporada antes de alterar essa quantidade.',409);
    const previous=await competitiveConfig(db);await db.query('UPDATE arena_competitive_settings SET config=$1,revision=revision+1,updated_at=now() WHERE id=TRUE',[JSON.stringify(config)]);
    await db.query("UPDATE arena_competitive_queue SET status='invalidated',reason='Condições alteradas pelo mestre.',updated_at=now() WHERE status='waiting'");
    await audit(db,'configuration',reason,{before:previous.config,after:config},actorId);return config;});
}
export async function manageSeason(actorId,{action,name,reason}){
  return transaction(async db=>{
    await lock(db);await requireGM(db,actorId);if(!reason?.trim())throw arenaError('Justifique a operação.');const current=await season(db);
    if(action==='start'){
      if(current)throw arenaError('Encerre a temporada atual.',409);
      const settings=(await competitiveConfig(db)).config;
      const created=(await db.query("INSERT INTO arena_competitive_seasons(name,status,settings,created_by) VALUES($1,'active',$2,$3) RETURNING *",[name,JSON.stringify(settings),actorId])).rows[0];await audit(db,'season-start',reason,{seasonId:created.id},actorId);return created;
    }
    if(!current)throw arenaError('Nenhuma temporada em andamento.',409);
    if((await db.query("SELECT 1 FROM arena_matches m JOIN arena_competitive_matches c ON c.match_id=m.id WHERE c.season_id=$1 AND m.status IN ('queued','running')",[current.id])).rowCount)throw arenaError('Aguarde a conclusão dos confrontos confirmados.',409);
    await db.query("UPDATE arena_competitive_queue SET status='cancelled',reason='Temporada encerrada.',updated_at=now() WHERE status='waiting'");
    await db.query("UPDATE arena_competitive_seasons SET status='closed',ended_at=now() WHERE id=$1",[current.id]);
    await audit(db,'season-close',reason,{seasonId:current.id},actorId);return {closed:true};
  });
}
export async function importPowerModel(actorId,model,reason){
  checkedModel(model);if(!reason?.trim())throw arenaError('Justifique a importação.');
  return transaction(async db=>{await requireGM(db,actorId);await db.query('INSERT INTO arena_power_models(id,engine_version,rules_version,definition) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',[model.id,model.definition.engine,model.definition.rules,JSON.stringify(model.definition)]);await audit(db,'model-import',reason,{modelId:model.id,brier:model.definition.brier,games:model.definition.games},actorId);return {id:model.id};});
}
export async function adminCompetitive(actorId){
  await requireGM({query},actorId);
  const settings=await competitiveConfig({query}),seasons=(await query('SELECT * FROM arena_competitive_seasons ORDER BY started_at DESC')).rows;
  const ratings=(await query('SELECT * FROM arena_competitive_ratings ORDER BY last_played_at DESC NULLS LAST LIMIT 100')).rows;
  const models=(await query("SELECT id,engine_version,rules_version,definition->'brier' AS brier,definition->'games' AS games,created_at FROM arena_power_models ORDER BY created_at DESC")).rows;
  const events=(await query('SELECT * FROM arena_competitive_audit ORDER BY id DESC LIMIT 100')).rows;
  const metrics=(await query(`SELECT count(*)::int AS searches,count(*) FILTER(WHERE status='matched')::int AS matched,count(*) FILTER(WHERE status='cancelled')::int AS cancelled,count(*) FILTER(WHERE status='expired')::int AS expired,
    percentile_cont(ARRAY[.5,.95,.99]) WITHIN GROUP(ORDER BY extract(epoch FROM updated_at-created_at)) FILTER(WHERE status='matched') AS wait_percentiles FROM arena_competitive_queue`)).rows[0];
  const calibration=(await query("SELECT count(*)::int AS results,avg((expected-CASE outcome WHEN 'win' THEN 1 WHEN 'draw' THEN .5 ELSE 0 END)^2) AS brier FROM arena_competitive_results WHERE eligible")).rows[0];
  return {settings,seasons,ratings,models,events,metrics,calibration};
}
export async function competitiveCharacter(characterId,user){
  const c=(await query('SELECT id,name,user_id FROM player_characters WHERE id=$1',[characterId])).rows[0];if(!c)throw arenaError('Personagem não encontrado.',404);
  const ratings=(await query(`SELECT r.*,s.name AS season_name,s.settings FROM arena_competitive_ratings r JOIN arena_competitive_seasons s ON s.id=r.season_id WHERE character_id=$1 ORDER BY s.started_at DESC`,[characterId])).rows;
  const history=(await query('SELECT match_id,outcome,lp_delta,created_at FROM arena_competitive_results WHERE character_id=$1 ORDER BY created_at DESC LIMIT 30',[characterId])).rows;
  return {name:c.name,badges:(await badgesFor({query},[characterId]))[characterId]||[],seasons:ratings.map(r=>({...publicRating(r,r.settings.placements),seasonId:r.season_id,seasonName:r.season_name})),history:history.map(h=>({id:h.match_id,outcome:h.outcome,lpDelta:h.lp_delta,createdAt:h.created_at,canView:c.user_id===user.id||['GM','GM_PRINCIPAL'].includes(user.role)}))};
}
export async function adjustRating(actorId,{characterId,seasonId,rules,engine,residual,reason}){
  if(!Number.isFinite(residual)||Math.abs(residual)>1000||!reason?.trim())throw arenaError('Ajuste ou justificativa inválidos.');
  return transaction(async db=>{await lock(db);await requireGM(db,actorId);
    if((await db.query('SELECT 1 FROM arena_participants WHERE character_id=$1 AND active',[characterId])).rowCount)throw arenaError('Aguarde o combate em andamento.',409);
    const q={character_id:characterId,season_id:seasonId,rules_version:rules,engine_version:engine},before=await ratingRow(db,q);if(!before)throw arenaError('Rating não encontrado.',404);
    await db.query('UPDATE arena_competitive_ratings SET residual=$5,deviation=GREATEST(deviation,200),version=version+1 WHERE character_id=$1 AND season_id=$2 AND rules_version=$3 AND engine_version=$4',[...scope(q),residual]);await audit(db,'rating-adjustment',reason,{before:before.residual,after:residual,seasonId,rules,engine},actorId,characterId);return {adjusted:true};});
}
