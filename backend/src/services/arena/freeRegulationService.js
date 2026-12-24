import {transaction} from '../../db/index.js';
import {arenaError} from './catalog.js';
import {sourceHash} from './canonical.js';
import {regulationProfileFromCharacter,regulationPolicyHash} from './regulation/profile.js';
import {REGULATION_RULES,REGULATION_VERSION} from './regulation/constants.js';
import {submitPreparedMatch} from './matchSubmission.js';
import {rematchPair} from './communityService.js';
import {confirmDaily,exactFreeNpc,freeNpcParticipant} from './freeNpcs.js';
import {randomNpcOrder} from './npcSelection.js';

// Consent and matchmaking for adapted free duels are independent of official
// approvals, registrations, quotas and rewards. Profiles use the same frozen
// regulation and worker as tournaments.
export const freeRegulationSettings=settings=>({...settings,entryGold:0,winGold:0,winXp:0,winReputation:0,lossReputation:0,items:[],maxRounds:Math.min(settings.maxRounds,50),arenaRegulation:{version:REGULATION_VERSION,policyHash:regulationPolicyHash}});
export const freeRegulationQuote=(profile,settings)=>sourceHash({mode:'free-regulation',profile,settings:freeRegulationSettings(settings)});
const settingsFor=async db=>(await db.query('SELECT config FROM arena_settings WHERE id=TRUE')).rows[0].config;
async function ownCharacter(db,id,userId){
  const c=(await db.query('SELECT * FROM player_characters WHERE id=$1 FOR UPDATE',[id])).rows[0];
  if(!c||c.user_id!==userId)throw arenaError('Personagem não vinculado à sua conta.',403);
  return c;
}
export async function freeRegulationState(db,character,settings,preview){
  const registration=(await db.query('SELECT * FROM arena_regulation_registrations WHERE character_id=$1',[character.id])).rows[0]||null;
  const quoteHash=preview.profile?freeRegulationQuote(preview.profile,settings):null;
  return {quoteHash,registration:registration?{...registration,active:!!quoteHash&&registration.active&&registration.owner_id===character.user_id&&registration.consent_hash===quoteHash}:null};
}
export async function setFreeRegulationConsent(userId,{characterId,strategy,active,quoteHash,acceptPackage}){
  return transaction(async db=>{
    const c=await ownCharacter(db,characterId,userId);
    if(active && c.dead)throw arenaError('Personagem marcado como morto na campanha não pode entrar em filas da Arena.',409);
    if(!active){await db.query('UPDATE arena_regulation_registrations SET active=FALSE,updated_at=now() WHERE character_id=$1',[c.id]);return {active:false};}
    if(acceptPackage!==true)throw arenaError('Confira e aceite o pacote adaptado antes de autorizar adversários.');
    const profile=regulationProfileFromCharacter(c),hash=freeRegulationQuote(profile,await settingsFor(db));
    if(quoteHash!==hash)throw arenaError('O pacote ou as condições do regulamento mudaram. Atualize e aceite novamente.',409);
    return (await db.query(`INSERT INTO arena_regulation_registrations(character_id,owner_id,strategy,consent_hash,active) VALUES($1,$2,$3,$4,TRUE)
      ON CONFLICT(character_id) DO UPDATE SET owner_id=EXCLUDED.owner_id,strategy=EXCLUDED.strategy,consent_hash=EXCLUDED.consent_hash,active=TRUE,updated_at=now() RETURNING *`,[c.id,userId,strategy,hash])).rows[0];
  });
}
export async function findRegulationOpponent(db,character,settings,target=null){
  if(target?.npcId)return exactFreeNpc(db,character.level,target.npcId);
  const candidates=(await db.query(`SELECT pc.*,r.strategy,r.consent_hash FROM arena_regulation_registrations r
    JOIN player_characters pc ON pc.id=r.character_id WHERE r.active AND r.owner_id=pc.user_id AND pc.user_id<>$1 AND pc.level=$2
    AND pc.active AND NOT pc.retired AND NOT COALESCE(pc.dead,FALSE)
    AND NOT EXISTS(SELECT 1 FROM arena_participants p WHERE p.character_id=pc.id AND p.active)
    AND ($3::uuid IS NULL OR (pc.id=$3 AND pc.user_id=$4))
    ORDER BY r.updated_at,pc.id FOR UPDATE OF pc,r` ,[character.user_id,character.level,target?.opponentId||null,target?.opponentOwnerId||null])).rows;
  for(const c of candidates){
    try{
      const profile=regulationProfileFromCharacter(c);
      if(c.consent_hash!==freeRegulationQuote(profile,settings))continue;
      return {character:c,snapshot:{profile,strategy:c.strategy,characterId:c.id,portrait:c.portrait_img}};
    }catch(error){if(!error.statusCode)throw error;}
  }
  if(target)throw arenaError('Seu adversário não está disponível para uma revanche no mesmo nível e regulamento. Nenhum duelo foi iniciado.',409);
  const npcs=(await db.query(`SELECT * FROM arena_npcs WHERE active AND $2=ANY(categories) AND 'free'=ANY(modes)
    AND (profile->>'level')::int=$1 ORDER BY updated_at,id`,[character.level,Math.ceil(character.level/2)])).rows;
  for(const npc of await randomNpcOrder(db,character.id,npcs)){
    try{
      return freeNpcParticipant(npc);
    }catch(error){if(!error.statusCode)throw error;}
  }
  throw arenaError('Nenhum adversário do regulamento neste nível. Aguarde um jogador que tenha aceitado o pacote ou um NPC ativo para a Arena Livre.',409);
}
export async function enrollFreeRegulation(userId,data){
  return transaction(async db=>{
    await db.query("SELECT pg_advisory_xact_lock(hashtext('nimrod-arena-matchmaking'))");
    const existing=(await db.query('SELECT * FROM arena_matches WHERE requester_id=$1 AND request_key=$2',[userId,data.requestKey])).rows[0];
    if(data.dailyKey && data.rematchMatchId)throw arenaError('Escolha o desafio diário ou a revanche.');
    if(existing){
      if(existing.rules_version!==REGULATION_RULES||existing.request_data.mode!=='free-regulation'||existing.request_data.characterId!==data.characterId||existing.request_data.strategy!==data.strategy||existing.request_data.quoteHash!==data.quoteHash||(existing.request_data.dailyKey||null)!==(data.dailyKey||null)||(existing.request_data.rematchMatchId||null)!==(data.rematchMatchId||null)||data.acceptPackage!==true)throw arenaError('Chave já usada para outra inscrição.',409);
      return existing;
    }
    const c=await ownCharacter(db,data.characterId,userId);
    if(c.dead)throw arenaError('Personagem marcado como morto na campanha não pode entrar em filas da Arena.',409);
    const profile=regulationProfileFromCharacter(c),settings=await settingsFor(db);
    if(data.acceptPackage!==true)throw arenaError('Confira e aceite o pacote adaptado antes de confirmar o duelo.');
    if(data.quoteHash!==freeRegulationQuote(profile,settings))throw arenaError('O pacote ou as condições do regulamento mudaram. Atualize e aceite novamente.',409);
    if((await db.query('SELECT 1 FROM arena_participants WHERE character_id=$1 AND active',[c.id])).rowCount)throw arenaError('Personagem já possui uma disputa em andamento.',409);
    const rematch=data.rematchMatchId?await rematchPair(db,userId,data.rematchMatchId):null;
    if(rematch&&rematch.characterId!==c.id)throw arenaError('Use o personagem que participou desta luta.',409);
    const daily=data.dailyKey?await confirmDaily(db,c,data.dailyKey):null;
    const opponent=daily?.opponent ?? await findRegulationOpponent(db,c,settings,rematch);
    return submitPreparedMatch(db,{requesterId:userId,requestKey:data.requestKey,requestData:{mode:'free-regulation',characterId:c.id,strategy:data.strategy,quoteHash:data.quoteHash,...(daily?{dailyDay:daily.day,dailyKey:data.dailyKey}:{}),...(rematch?{rematchMatchId:data.rematchMatchId}:{})},participants:[{character:c,snapshot:{profile,strategy:data.strategy,characterId:c.id,portrait:c.portrait_img}},opponent],ranked:false,settings:freeRegulationSettings(settings)});
  });
}
