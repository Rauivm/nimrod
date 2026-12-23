import {randomUUID} from 'node:crypto';
import {query,transaction} from '../../db/index.js';
import {arenaError,RULES_VERSION} from './catalog.js';
import {RULES_2024} from './rules2024/progression.js';
import {createTournamentBracket,resolveTournamentBracket} from './tournamentBracket.js';
import {approved,ownCharacter,getSettings} from './arenaService.js';
import {combatSourceHash,sourceHash} from './characterAdapter.js';
import {validateCombatProfile} from './profileValidation.js';
import {submitPreparedMatch} from './matchSubmission.js';
import {grantBadge} from './badgeService.js';
import {usedQuota} from './matchmakingService.js';
import {REGULATION_RULES,REGULATION_VERSION} from './regulation/constants.js';
import {regulationProfileFromCharacter,regulationProfileFromNpc,regulationSourceHash,regulationPolicyHash} from './regulation/profile.js';
import {resolveTier,tierLevelRange} from './tierScoring.js';
import {awardTournamentBonusPoints,getActiveSeason} from './arenaV2Service.js';
import {buildNpcTemplate,templateCatalog} from './npcTemplates.js';
const isRegulation=t=>t.rules_version===REGULATION_RULES;
function regulationGuard(t){if(isRegulation(t)&&t.settings.arenaRegulation?.policyHash!==regulationPolicyHash)throw arenaError('A versão deste regulamento não corresponde ao motor disponível.',409);}
const characterProfile=async(db,t,c)=>{regulationGuard(t);return isRegulation(t)?regulationProfileFromCharacter(c):approved(db,c);};
const characterHash=(t,c,p)=>isRegulation(t)?regulationSourceHash(c):combatSourceHash(c.arena_source,p.format);
export const tournamentQuote=t=>sourceHash({id:t.id,level:t.level,rules:t.rules_version,format:t.format,size:t.size,settings:t.settings});
const lock=async(db,id)=>{const t=(await db.query('SELECT * FROM arena_tournaments WHERE id=$1 FOR UPDATE',[id])).rows[0];if(!t)throw arenaError('Torneio não encontrado.',404);return t;};
const checkProfile=(t,p)=>{
  if(t.level_mode==='tier'&&t.tier){if(resolveTier(p.level)!==t.tier||p.rules!==t.rules_version)throw arenaError('Torneio exige personagem no tier e edição definidos na inscrição.');return;}
  if(p.level!==t.level||p.rules!==t.rules_version)throw arenaError('Torneio exige o nível exato e a edição definidos na inscrição.');
};
async function entries(db,id){return (await db.query('SELECT * FROM arena_tournament_entries WHERE tournament_id=$1 ORDER BY registered_at,id',[id])).rows;}
async function state(db,t){
  const roster=await entries(db,t.id),attempts=(await db.query(`SELECT a.*,m.status,m.result,m.error FROM arena_tournament_attempts a JOIN arena_matches m ON m.id=a.match_id
    WHERE a.tournament_id=$1 ORDER BY a.game_index,a.attempt DESC`,[t.id])).rows,latest=new Map();
  for(const a of attempts)if(!latest.has(a.game_index))latest.set(a.game_index,a);
  const results=Object.fromEntries([...latest].filter(([,a])=>a.status==='completed'&&[0,1].includes(a.result?.winner)).map(([index,a])=>[index,{winnerSlot:a.result.winner,entrants:[a.entry0_id,a.entry1_id]}]));
  return {roster,attempts,latest,plan:t.seeds?resolveTournamentBracket(t.bracket,t.seeds,results):null};
}
export async function createTournament(data,gmId){
  const normalizedFormat=data.format==='single_elimination'?'single':data.format==='double_elimination'?'double':data.format;
  const levelMode=data.levelMode==='tier'?'tier':'exact';
  const resolvedLevel=levelMode==='tier'?(data.exactLevel??data.level??tierLevelRange(data.tier||'mid')[0]):(data.exactLevel??data.level);
  const tier=levelMode==='tier'?(data.tier||resolveTier(resolvedLevel)):resolveTier(resolvedLevel);
  const edition=data.edition||'2024';
  const autoFillNpcs=Boolean(data.autoFillWithNpcs??data.autoFillNpcs);
  const rewards={bonusRankingPoints:Math.max(0,Number(data.rewards?.bonusRankingPoints??0)),goldPo:Math.max(0,Number(data.rewards?.goldPo??0)),championBadgeName:String(data.rewards?.championBadgeName??'').trim().slice(0,80)};
  const bracket=createTournamentBracket(data.size,normalizedFormat),originalSettings=await getSettings(),settings=edition==='arena'?{...originalSettings,entryGold:0,winGold:0,winXp:0,winReputation:0,lossReputation:0,items:[],maxRounds:Math.min(originalSettings.maxRounds,50),arenaRegulation:{version:REGULATION_VERSION,policyHash:regulationPolicyHash}}:originalSettings;
  return (await query(`INSERT INTO arena_tournaments(name,level,rules_version,format,size,settings,bracket,created_by,level_mode,tier,auto_fill_npcs,rewards)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,[data.name,resolvedLevel,edition==='arena'?REGULATION_RULES:edition==='2024'?RULES_2024:RULES_VERSION,normalizedFormat,data.size,JSON.stringify(settings),JSON.stringify(bracket),gmId,levelMode,tier,autoFillNpcs,JSON.stringify(rewards)])).rows[0];
}
export async function getTournament(id,viewer){
  const t=(await query('SELECT * FROM arena_tournaments WHERE id=$1',[id])).rows[0];if(!t)throw arenaError('Torneio não encontrado.',404);
  const s=await state({query},t),admin=['GM','GM_PRINCIPAL'].includes(viewer.role);
  const npcIds=s.roster.map(e=>e.npc_id).filter(Boolean),pcIds=s.roster.map(e=>e.character_id).filter(Boolean);
  const npcMap=new Map(npcIds.length?(await query('SELECT id,is_legendary FROM arena_npcs WHERE id=ANY($1::uuid[])',[npcIds])).rows.map(r=>[r.id,r]):[]);
  const pcMap=new Map(pcIds.length?(await query('SELECT id,dead,portrait_img,token_img FROM player_characters WHERE id=ANY($1::uuid[])',[pcIds])).rows.map(r=>[r.id,r]):[]);
  const games=s.plan?.games.map(g=>({...g,attempt:s.latest.get(g.id)?{status:s.latest.get(g.id).status,matchId:s.latest.get(g.id).match_id,error:s.latest.get(g.id).error,canView:admin||s.roster.some(e=>g.entrants.includes(e.id)&&e.owner_id===viewer.id)}:null}))||[];
  const readyRounds=games.filter(g=>g.status==='ready').map(g=>g.round);
  return {...t,levelMode:t.level_mode||'exact',tier:t.tier||resolveTier(t.level),autoFillWithNpcs:Boolean(t.auto_fill_npcs),rewards:t.rewards||{bonusRankingPoints:0,goldPo:0,championBadgeName:''},currentRound:readyRounds.length?Math.min(...readyRounds):Math.max(1,...games.map(g=>g.round),1),
    quoteHash:tournamentQuote(t),entries:s.roster.map(e=>({id:e.id,characterId:e.character_id,npcId:e.npc_id,kind:e.npc_id?'npc':'player',profileId:e.id===t.champion_id?e.owner_id:null,name:e.profile.name,level:e.profile.level,characterClass:e.profile.class||e.profile.classes?.[0]?.id||'adventurer',isDead:Boolean(pcMap.get(e.character_id)?.dead),isLegendaryNpc:Boolean(npcMap.get(e.npc_id)?.is_legendary),avatarUrl:pcMap.get(e.character_id)?.portrait_img||pcMap.get(e.character_id)?.token_img||null,strategy:e.strategy,active:e.active,own:e.owner_id===viewer.id})),
    games,complete:s.plan?.complete||false};
}
export async function listTournaments(viewer){
  const rows=(await query('SELECT id FROM arena_tournaments ORDER BY created_at DESC LIMIT 50')).rows;
  return Promise.all(rows.map(t=>getTournament(t.id,viewer)));
}
export async function tournamentNpcCatalog(){
  const rows=(await query("SELECT id,name,profile,profile->>'rules' AS rules,(profile->>'level')::integer AS level FROM arena_npcs WHERE active AND 'tournament'=ANY(modes) ORDER BY name,id")).rows;
  return rows.map(({profile,...row})=>{let regulationEligible=false;try{regulationProfileFromNpc({...row,profile});regulationEligible=true;}catch(error){if(!error.statusCode)throw error;}return {...row,regulationEligible};});
}
export async function registerTournamentCharacter(id,userId,{characterId,strategy,quoteHash}){
  return transaction(async db=>{
    const t=await lock(db,id);if(!['registration','running'].includes(t.status))throw arenaError('Inscrições encerradas.',409);
    if(quoteHash!==tournamentQuote(t))throw arenaError('As condições do torneio mudaram; atualize e confirme a inscrição.',409);
    const c=await ownCharacter(db,characterId,userId),profile=await characterProfile(db,t,c);checkProfile(t,profile);
    const old=(await db.query('SELECT * FROM arena_tournament_entries WHERE tournament_id=$1 AND character_id=$2',[id,c.id])).rows[0];
    if(t.status==='running'&&!old)throw arenaError('A chave iniciada não aceita novos participantes.',409);
    if(!old&&(await entries(db,id)).length>=t.size)throw arenaError('Torneio completo.',409);
    if(old&&(await db.query('SELECT 1 FROM arena_participants WHERE character_id=$1 AND active',[c.id])).rowCount)throw arenaError('Aguarde o combate em andamento antes de atualizar a inscrição.',409);
    return (await db.query(`INSERT INTO arena_tournament_entries(tournament_id,character_id,owner_id,profile,source_hash,strategy,consent_hash)
      VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(tournament_id,character_id) DO UPDATE SET owner_id=EXCLUDED.owner_id,profile=EXCLUDED.profile,
      source_hash=EXCLUDED.source_hash,strategy=EXCLUDED.strategy,consent_hash=EXCLUDED.consent_hash,active=TRUE RETURNING id`,
      [id,c.id,userId,JSON.stringify(profile),characterHash(t,c,profile),strategy,quoteHash])).rows[0];
  });
}
export async function withdrawTournamentCharacter(id,userId,characterId){
  return transaction(async db=>{
    const t=await lock(db,id);if(!['registration','running'].includes(t.status))throw arenaError('Torneio já encerrado.',409);
    await ownCharacter(db,characterId,userId);
    if(t.status==='registration')await db.query('DELETE FROM arena_tournament_entries WHERE tournament_id=$1 AND character_id=$2',[id,characterId]);
    else await db.query('UPDATE arena_tournament_entries SET active=FALSE WHERE tournament_id=$1 AND character_id=$2',[id,characterId]);
    return {ok:true};
  });
}
export async function addTournamentNpc(id,npcId){
  return transaction(async db=>{
    const t=await lock(db,id);if(t.status!=='registration')throw arenaError('Inscrições encerradas.',409);
    const npc=(await db.query('SELECT * FROM arena_npcs WHERE id=$1',[npcId])).rows[0];if(!npc?.active||!npc.modes.includes('tournament'))throw arenaError('NPC deve estar ativo e autorizado para torneios.');
    regulationGuard(t);const profile=isRegulation(t)?regulationProfileFromNpc(npc):validateCombatProfile(npc.profile);checkProfile(t,profile);
    const old=(await db.query('SELECT id FROM arena_tournament_entries WHERE tournament_id=$1 AND npc_id=$2',[id,npc.id])).rows[0];
    if(!old&&(await entries(db,id)).length>=t.size)throw arenaError('Torneio completo.',409);
    return (await db.query(`INSERT INTO arena_tournament_entries(tournament_id,npc_id,profile,source_hash,strategy,consent_hash)
      VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(tournament_id,npc_id) DO UPDATE SET profile=EXCLUDED.profile,source_hash=EXCLUDED.source_hash,strategy=EXCLUDED.strategy RETURNING id`,
      [id,npc.id,JSON.stringify(profile),sourceHash(npc.profile),npc.strategy,tournamentQuote(t)])).rows[0];
  });
}
export async function startTournament(id){
  return transaction(async db=>{
    const t=await lock(db,id);if(t.status!=='registration')throw arenaError('Torneio já iniciado ou encerrado.',409);
    const roster=await entries(db,id);if(roster.length!==t.size)throw arenaError(`São necessários ${t.size} inscritos para iniciar a chave.`,409);
    for(const e of roster){checkProfile(t,validateCombatProfile(e.profile));if(!e.active||e.consent_hash!==tournamentQuote(t))throw arenaError('Inscrição exige nova confirmação das condições.',409);}
    await db.query("UPDATE arena_tournaments SET status='running',seeds=$2,updated_at=now() WHERE id=$1",[id,roster.map(e=>e.id)]);return {ok:true};
  });
}
async function participant(db,t,e){
  if(!e||!e.active)throw arenaError('Inscrição retirada: os próximos duelos aguardam nova autorização do participante.',409);
  if(e.consent_hash!==tournamentQuote(t))throw arenaError('Inscrição sem consentimento para as condições deste torneio.',409);
  if(e.character_id){
    const c=(await db.query('SELECT * FROM player_characters WHERE id=$1 FOR UPDATE',[e.character_id])).rows[0];
    if(!c||c.user_id!==e.owner_id)throw arenaError('Vínculo de proprietário mudou; o jogador deve confirmar novamente a inscrição.',409);
    if(characterHash(t,c,e.profile)!==e.source_hash)throw arenaError(`${c.name}: ficha mudou; atualize a inscrição usando os dados oficiais.`,409);
    const profile=await characterProfile(db,t,c);checkProfile(t,profile);
    if(characterHash(t,c,profile)!==e.source_hash)throw arenaError(`${c.name}: ficha mudou; atualize a inscrição usando os dados oficiais.`,409);
    return {character:c,snapshot:{profile,strategy:e.strategy,characterId:c.id,portrait:c.portrait_img}};
  }
  const npc=(await db.query('SELECT * FROM arena_npcs WHERE id=$1',[e.npc_id])).rows[0];
  if(!npc?.active||!npc.modes.includes('tournament')||sourceHash(npc.profile)!==e.source_hash)throw arenaError('NPC alterado/inativo; revise sua inscrição antes de continuar.',409);
  regulationGuard(t);const profile=isRegulation(t)?regulationProfileFromNpc(npc):validateCombatProfile(npc.profile);checkProfile(t,profile);
  return {npc,snapshot:{profile,strategy:e.strategy,npcId:npc.id,isLegendaryNpc:Boolean(npc.is_legendary),image:npc.image_id?{kind:'media',id:npc.image_id}:{kind:'builtin',key:'gladiator-v1'}}};
}
async function submitGame(db,t,s,game,attempt){
  const participants=[];for(const id of game.entrants)participants.push(await participant(db,t,s.roster.find(e=>e.id===id)));
  let ranked=!isRegulation(t)&&participants.some(p=>p.character);
  if(!isRegulation(t))for(const p of participants.filter(p=>p.character))if(await usedQuota(db,p.character.id)>=t.settings.dailyLimit){if(!t.settings.allowCasual)throw arenaError('Limite móvel de 24 horas: o torneio aguardará a cota dos participantes.',409);ranked=false;}
  const match=await submitPreparedMatch(db,{requesterId:t.created_by,requestKey:randomUUID(),requestData:{tournamentId:t.id,gameIndex:game.id,attempt,allowTierPairing:t.level_mode==='tier'},participants,ranked,settings:t.settings});
  await db.query(`INSERT INTO arena_tournament_attempts(tournament_id,game_index,attempt,entry0_id,entry1_id,match_id) VALUES($1,$2,$3,$4,$5,$6)`,[t.id,game.id,attempt,...game.entrants,match.id]);return match;
}
export async function driveTournament(id){
  return transaction(async db=>{
    await db.query("SELECT pg_advisory_xact_lock(hashtext('nimrod-arena-matchmaking'))");
    const t=await lock(db,id);if(t.status!=='running')return {queued:0};await db.query('UPDATE arena_tournaments SET last_checked_at=now() WHERE id=$1',[id]);const s=await state(db,t);
    if(s.plan.complete){
      await db.query("UPDATE arena_tournaments SET status='completed',champion_id=$2,blocked_reason=NULL,updated_at=now() WHERE id=$1",[id,s.plan.champion]);
      const roster=await entries(db,id),champion=roster.find(e=>e.id===s.plan.champion);
      if(champion?.character_id&&new Set(roster.map(e=>e.owner_id).filter(Boolean)).size>=2)await grantBadge(db,{characterId:champion.character_id,code:'tournament-champion',reason:'Campeão de torneio concluído contra jogadores.'});
      if(champion?.character_id){
        const rewards=t.rewards||{};
        if(Number(rewards.bonusRankingPoints)>0){
          const season=await getActiveSeason(db);
          await awardTournamentBonusPoints(db,{seasonId:season.id,characterId:champion.character_id,ownerId:champion.owner_id,bonusPoints:Number(rewards.bonusRankingPoints)});
        }
        if(Number(rewards.goldPo)>0){
          await db.query('UPDATE player_characters SET gold=gold+$1 WHERE id=$2',[Number(rewards.goldPo),champion.character_id]);
        }
        if(typeof rewards.championBadgeName==='string'&&rewards.championBadgeName.trim().length>=3){
          await grantBadge(db,{characterId:champion.character_id,code:'arena-distinction',reason:`${t.name}: ${rewards.championBadgeName.trim()}`});
        }
      }
      return {queued:0,complete:true};
    }
    let queued=0;const blocked=[];
    for(const game of s.plan.games.filter(g=>g.status==='ready')){
      const previous=s.latest.get(game.id);if(previous){if(['cancelled','completed'].includes(previous.status))blocked.push('Duelo empatado ou cancelado: o mestre deve solicitar nova tentativa.');continue;}
      await db.query('SAVEPOINT arena_tournament_game');
      try{await submitGame(db,t,s,game,1);queued++;}
      catch(error){await db.query('ROLLBACK TO SAVEPOINT arena_tournament_game');if(!error.statusCode)throw error;blocked.push(error.message);}
      finally{await db.query('RELEASE SAVEPOINT arena_tournament_game');}
    }
    const reason=[...new Set(blocked)].join(' ')||null;
    await db.query('UPDATE arena_tournaments SET blocked_reason=$2,updated_at=now() WHERE id=$1 AND blocked_reason IS DISTINCT FROM $2',[id,reason]);return {queued};
  });
}
export async function retryTournamentGame(id,index){
  return transaction(async db=>{
    await db.query("SELECT pg_advisory_xact_lock(hashtext('nimrod-arena-matchmaking'))");const t=await lock(db,id);if(t.status!=='running')throw arenaError('Torneio não está em andamento.',409);
    const s=await state(db,t),game=s.plan.games.find(g=>g.id===index),previous=s.latest.get(index);
    if(!game||game.status!=='ready'||!previous||!['cancelled','completed'].includes(previous.status))throw arenaError('Apenas empate/cancelamento sem avanço pode ser repetido.',409);
    const match=await submitGame(db,t,s,game,previous.attempt+1);return {matchId:match.id};
  });
}
export async function cancelTournament(id){
  return transaction(async db=>{
    const t=await lock(db,id);if(!['registration','running'].includes(t.status))throw arenaError('Torneio já encerrado.',409);
    if((await db.query(`SELECT 1 FROM arena_tournament_attempts a JOIN arena_matches m ON m.id=a.match_id WHERE a.tournament_id=$1 AND m.status IN ('queued','running')`,[id])).rowCount)throw arenaError('Aguarde os duelos em andamento; nenhum combate será interrompido.',409);
    await db.query("UPDATE arena_tournaments SET status='cancelled',blocked_reason=NULL,updated_at=now() WHERE id=$1",[id]);return {ok:true};
  });
}
export async function driveTournaments(){
  const rows=(await query("SELECT id FROM arena_tournaments WHERE status='running' AND (last_checked_at IS NULL OR last_checked_at<now()-interval '2 seconds') ORDER BY COALESCE(last_checked_at,created_at),id LIMIT 8")).rows;
  for(const row of rows)await driveTournament(row.id);
}
export async function autoFillTournamentWithNpcs(id,gmId){
  return transaction(async db=>{
    const t=await lock(db,id);if(t.status!=='registration')return {added:0};
    let roster=await entries(db,t.id),needed=t.size-roster.length;if(needed<=0)return {added:0};
    const usedNpcIds=new Set(roster.map(e=>e.npc_id).filter(Boolean));
    const existing=(await db.query("SELECT * FROM arena_npcs WHERE active AND 'tournament'=ANY(modes) ORDER BY random()")).rows;
    let added=0;
    for(const npc of existing){
      if(added>=needed)break;
      if(usedNpcIds.has(npc.id))continue;
      try{
        const profile=isRegulation(t)?regulationProfileFromNpc(npc):validateCombatProfile(npc.profile);
        checkProfile(t,profile);
        await db.query(`INSERT INTO arena_tournament_entries(tournament_id,npc_id,profile,source_hash,strategy,consent_hash)
          VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`,[t.id,npc.id,JSON.stringify(profile),sourceHash(npc.profile),npc.strategy,tournamentQuote(t)]);
        usedNpcIds.add(npc.id);added++;
      }catch(error){if(!error.statusCode)throw error;}
    }
    if(added<needed){
      const catalog=templateCatalog({include2024:true}).filter(tpl=>isRegulation(t)||tpl.rules===t.rules_version);
      for(let i=0;added<needed&&catalog.length;i++){
        const tpl=catalog[i%catalog.length];
        const built=buildNpcTemplate(tpl.id,t.level);
        const npcRow=(await db.query(`INSERT INTO arena_npcs(name,profile,strategy,active,categories,created_by,modes)
          VALUES($1,$2,$3,TRUE,$4,$5,ARRAY['free','tournament']) RETURNING *`,
          [`${built.name} #${i+1}`,JSON.stringify(built.profile),built.strategy,built.categories,gmId])).rows[0];
        const profile=isRegulation(t)?regulationProfileFromNpc(npcRow):validateCombatProfile(npcRow.profile);
        await db.query(`INSERT INTO arena_tournament_entries(tournament_id,npc_id,profile,source_hash,strategy,consent_hash)
          VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`,[t.id,npcRow.id,JSON.stringify(profile),sourceHash(npcRow.profile),npcRow.strategy,tournamentQuote(t)]);
        added++;
      }
    }
    return {added};
  });
}
export async function simulateTournamentRound(id,gmId,processNextMatchFn){
  const t=(await query('SELECT * FROM arena_tournaments WHERE id=$1',[id])).rows[0];
  if(!t)throw arenaError('Torneio não encontrado.',404);
  if(t.status==='registration'){
    await autoFillTournamentWithNpcs(id,gmId);
    await startTournament(id);
  }
  await driveTournament(id);
  if(typeof processNextMatchFn==='function'){
    for(let i=0;i<t.size;i++){
      const pending=(await query(`SELECT 1 FROM arena_tournament_attempts a JOIN arena_matches m ON m.id=a.match_id
        WHERE a.tournament_id=$1 AND m.status='queued' LIMIT 1`,[id])).rowCount;
      if(!pending)break;
      const ran=await processNextMatchFn();
      if(!ran)break;
    }
    await driveTournament(id);
  }
  return {ok:true};
}
