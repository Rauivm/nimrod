import { sendToUser } from '../../ws/broadcast.js';
import {randomUUID} from 'node:crypto';
import { query, transaction } from '../../db/index.js';
import { RULES_VERSION, CATEGORIES, ARMOR, WEAPONS, STYLES, STRATEGIES, arenaError } from './catalog.js';
import { eligibleProfile, profileFromCharacter, sourceHash } from './characterAdapter.js';
import { findOpponent, usedQuota } from './matchmakingService.js';
import { settleParticipant } from './rewardService.js';
import { usesFoundryCurrency, currencyState, requireCurrencyReady, currencyBlocking } from './currencyService.js';
import {requireReadyImage} from './mediaService.js';
import {templateCatalog,previewNpcBatch} from './npcTemplates.js';
import {validateCombatProfile} from './profileValidation.js';
import {coverage,WEAPONS as V2_WEAPONS,ENGINE_VERSION as CURRENT_ENGINE,CLASS_RULES} from './v2/rules.js';
import {spellCatalog} from './v2/spellCatalog.js';
import {INVOCATIONS} from './v2/invocations.js';
import {WILD_SHAPES} from './v2/wildShapes.js';
import {automaticCharacterProfile} from './automaticApproval.js';
import {inspectCharacterMechanics} from './characterVerification.js';
import {ENGINE_2024,RULES_2024} from './rules2024/progression.js';
import {submitPreparedMatch} from './matchSubmission.js';
import {regulationPreview} from './regulation/profile.js';
import {dailyChallenges,isNpcPractice} from './freeNpcs.js';
import {rematchPair} from './communityService.js';
import {freeRegulationState} from './freeRegulationService.js';
import {badgesFor,awardMatchBadges} from './badgeService.js';
import {settleCompetitive} from './competitive/service.js';
import {buildMatchSummary} from './tierScoring.js';
import {settleTierAndLegendary} from './arenaV2Service.js';

export const getSettings = async (db={query}) => (await db.query('SELECT config FROM arena_settings WHERE id=TRUE')).rows[0].config;
export async function ownCharacter(db,id,userId) {
  const c=(await db.query('SELECT * FROM player_characters WHERE id=$1 FOR UPDATE',[id])).rows[0];
  if (!c || c.user_id!==userId) throw arenaError('Personagem não vinculado à sua conta.',403);
  return c;
}
export async function approved(db,c) {
  const a=(await db.query('SELECT * FROM arena_combatants WHERE character_id=$1',[c.id])).rows[0];
  try{return eligibleProfile(c,a);}catch(error){if(!error.statusCode)throw error;}
  const review=(await db.query('SELECT * FROM arena_character_choices WHERE character_id=$1 AND foundry_actor_id=$2 AND foundry_world_id=$3',[c.id,c.foundry_actor_id,c.foundry_world_id])).rows[0];
  const adapted=automaticCharacterProfile(c,a,review);
  const fresh=(await db.query(`INSERT INTO arena_combatants(character_id,profile,source_hash,approved_by,approval_mode,selection,validation)
    VALUES($1,$2,$3,NULL,'automatic',$4,$5) ON CONFLICT(character_id) DO UPDATE SET
    profile=EXCLUDED.profile,source_hash=EXCLUDED.source_hash,approved_by=NULL,approval_mode='automatic',selection=EXCLUDED.selection,validation=EXCLUDED.validation,approved_at=now()
    RETURNING *`,[c.id,JSON.stringify(adapted.profile),adapted.sourceHash,JSON.stringify(adapted.selection),adapted.validation?JSON.stringify(adapted.validation):null])).rows[0];
  return eligibleProfile(c,fresh);
}

export async function overview(userId) {
  const settings=await getSettings(), chars=(await query('SELECT * FROM player_characters WHERE user_id=$1 ORDER BY name',[userId])).rows;
  const characters=[];
  for(const c of chars) {
    let profile=null,reason=null;
    try { profile=await transaction(async db=>{
      const current=(await db.query('SELECT * FROM player_characters WHERE id=$1 FOR UPDATE',[c.id])).rows[0];
      return approved(db,current);
    }); } catch(e) { if(!e.statusCode) throw e; reason=e.message; }
    const used=await usedQuota({query},c.id);
    let registration=(await query('SELECT * FROM arena_registrations WHERE character_id=$1',[c.id])).rows[0];
    if(registration) registration={...registration,active:registration.active && registration.settings_hash===sourceHash(settings)};
    const reputation=(await query('SELECT reputation FROM arena_combatants WHERE character_id=$1',[c.id])).rows[0]?.reputation ?? 0;
    const money=usesFoundryCurrency(settings) ? await currencyState({query},c) : null;
    const regulation=regulationPreview(c);
    regulation.free=await freeRegulationState({query},c,settings,regulation);
    characters.push({id:c.id,name:c.name,level:c.level,gold:money ? money.currency?.gp ?? null:c.gold,currency:money?.currency,currencyPending:money?.pending ?? 0,currencyConnected:money?.connected ?? false,portrait:c.portrait_img,profile,reason,regulation,used,remaining:Math.max(0,settings.dailyLimit-used),registration,reputation});
  }
  const ready = new Set(characters.filter(c => c.regulation.profile).map(c => c.id));
  const daily = await dailyChallenges({query}, chars.filter(c => ready.has(c.id)));
  for (const c of characters) c.regulation.free.daily = daily.get(c.id) || null;
  const awards=await badgesFor({query},characters.map(c=>c.id));
  for(const c of characters)c.badges=awards[c.id]||[];
  const history=await getHistory(userId);
  return {settings,quoteHash:sourceHash(settings),characters,matches:history.rows,history,categories:CATEGORIES};
}

export async function getHistory(userId,page=1) {
  const rows=(await query(`SELECT m.id,m.status,m.level,m.ranked,m.rules_version,m.result,m.created_at,m.error,m.request_data->>'mode' AS mode,p.character_id,p.slot
    FROM arena_matches m JOIN arena_participants p ON p.match_id=m.id WHERE p.owner_id=$1
    ORDER BY m.created_at DESC,m.id DESC LIMIT 30 OFFSET $2`,[userId,(page-1)*30])).rows;
  const total=Number((await query('SELECT count(*) FROM arena_participants WHERE owner_id=$1',[userId])).rows[0].count);
  return {rows,total,page,pageSize:30};
}

export async function setConsent(userId,{characterId,strategy,active,quoteHash}) {
  return transaction(async db=> {
    const c=await ownCharacter(db,characterId,userId);
    if(active) await approved(db,c);
    const hash=sourceHash(await getSettings(db));
    if(active && quoteHash!==hash) throw arenaError('As condições da Arena mudaram. Atualize a página antes de autorizar.',409);
    return (await db.query(`INSERT INTO arena_registrations(character_id,owner_id,strategy,active,settings_hash) VALUES($1,$2,$3,$4,$5)
      ON CONFLICT(character_id) DO UPDATE SET owner_id=EXCLUDED.owner_id,strategy=EXCLUDED.strategy,active=EXCLUDED.active,settings_hash=EXCLUDED.settings_hash,updated_at=now() RETURNING *`,[characterId,userId,strategy,active,hash])).rows[0];
  });
}

export async function enroll(userId,data) {
  return transaction(async db=> {
    await db.query("SELECT pg_advisory_xact_lock(hashtext('nimrod-arena-matchmaking'))");
    const existing=(await db.query('SELECT * FROM arena_matches WHERE requester_id=$1 AND request_key=$2',[userId,data.requestKey])).rows[0];
    const requestData={characterId:data.characterId,strategy:data.strategy};
    if(existing) {
      if(existing.request_data.mode==='free-regulation'||existing.request_data.characterId!==data.characterId || existing.request_data.strategy!==data.strategy) throw arenaError('Chave já usada para outra inscrição.',409);
      return existing;
    }
    const c=await ownCharacter(db,data.characterId,userId);
    if(c.dead) throw arenaError('Personagem marcado como morto na campanha não pode entrar em novas filas da Arena.',409);
    const profile=await approved(db,c),settings=await getSettings(db);
    if(data.quoteHash!==sourceHash(settings)) throw arenaError('Taxa ou condições da Arena mudaram. Atualize a página e confirme novamente.',409);
    if((await db.query('SELECT 1 FROM arena_participants WHERE character_id=$1 AND active',[c.id])).rowCount) throw arenaError('Personagem já possui uma disputa em andamento.',409);
    const ranked=await usedQuota(db,c.id)<settings.dailyLimit;
    if(!ranked && !settings.allowCasual) throw arenaError('Limite móvel de 24 horas atingido.',409);
    if(usesFoundryCurrency(settings)) await requireCurrencyReady(db,c,ranked?settings.entryGold:0);
    const opponent=await findOpponent(db,c,ranked,settings,profile);
    return submitPreparedMatch(db,{requesterId:userId,requestKey:data.requestKey,requestData,participants:[{character:c,snapshot:{profile,strategy:data.strategy,characterId:c.id,portrait:c.portrait_img}},opponent],ranked,settings});
  });
}

export async function matchReport(id,user) {
  const m=(await query(`SELECT m.* FROM arena_matches m WHERE m.id=$1 AND ($3 OR EXISTS(
    SELECT 1 FROM arena_participants p WHERE p.match_id=m.id AND p.owner_id=$2))`,[id,user.id,['GM','GM_PRINCIPAL'].includes(user.role)])).rows[0];
  if(!m) throw arenaError('Combate não encontrado.',404);
  const events=(await query('SELECT event FROM arena_match_events WHERE match_id=$1 ORDER BY sequence',[id])).rows.map(e=>e.event);
  const rewards=(await query('SELECT * FROM arena_reward_ledger WHERE match_id=$1 ORDER BY id',[id])).rows;
  const competition=(await query('SELECT season_id,eligible,reason FROM arena_competitive_matches WHERE match_id=$1',[id])).rows[0];
  const competitive=competition?{seasonId:competition.season_id,eligible:competition.eligible,reason:competition.reason,changes:(await query('SELECT character_id,lp_delta,outcome FROM arena_competitive_results WHERE match_id=$1',[id])).rows}:null;
  let canRematch = false;
  if (m.status === 'completed' && m.request_data.mode === 'free-regulation' && m.result?.winner != null) {
    try { await rematchPair({query}, user.id, id); canRematch = true; }
    catch (error) { if (![404,409].includes(error.statusCode)) throw error; }
  }
  return {...m,events,rewards,canRematch,...competitive?{competitive}:{}};
}

// Leases ensure only the current owner can commit an execution or a refund.
export async function finishMatch(id,lease,result,error=null,durationMs=0) {
  return transaction(async db=> {
    const m=(await db.query('SELECT * FROM arena_matches WHERE id=$1 FOR UPDATE',[id])).rows[0];
    if(!m || m.status!=='running' || m.lease!==lease) return false;
    if(usesFoundryCurrency(m.settings) && await currencyBlocking(db,id)) throw arenaError('Cobrança em PO ainda não confirmada no Foundry.',409);
    const participants=(await db.query('SELECT * FROM arena_participants WHERE match_id=$1 ORDER BY character_id NULLS LAST',[id])).rows;
    for(const p of participants.filter(p=>p.character_id)) await db.query('SELECT id FROM player_characters WHERE id=$1 FOR UPDATE',[p.character_id]);
    if(!error) {
      if(!result || ![null,0,1].includes(result.winner) || result.engineVersion!==m.engine_version || result.rulesVersion!==m.rules_version) throw new Error('Invalid engine result');
      await db.query(`INSERT INTO arena_match_events(match_id,sequence,event)
        SELECT $1,(e->>'sequence')::int,e FROM jsonb_array_elements($2::jsonb) e`,[id,JSON.stringify(result.events)]);
    }
    for(const p of participants) await settleParticipant(db,m,p,result,!!error);
    if (!error && !isNpcPractice(m)) {
      await settleCompetitive(db,m,participants,result);
      await awardMatchBadges(db,m,participants,result);
      await settleTierAndLegendary(db,m,participants,result);
    }
    const summary=result ? Object.fromEntries(Object.entries(result).filter(([key])=>key!=='events')) : null;
    const matchSummary=!error && result ? buildMatchSummary({events:result.events,snapshots:m.snapshots,result}) : null;
    await db.query(`UPDATE arena_matches SET status=$2,result=$3,error=$4,finished_at=now(),duration_ms=$5,summary=$6,lease=NULL,leased_until=NULL WHERE id=$1`,[id,error?'cancelled':'completed',summary ? JSON.stringify(summary) : null,error,durationMs,matchSummary ? JSON.stringify(matchSummary) : null]);
    await db.query('UPDATE arena_participants SET active=FALSE WHERE match_id=$1',[id]);
    // Signal after commit only. The authenticated alerts query decides what is visible.
    if (!error && m.requester_id && !('batchId' in m.request_data || 'automatedTest' in m.request_data)
        && participants.length === 2 && participants.every(p => p.owner_id && p.character_id)
        && participants[0].owner_id !== participants[1].owner_id) {
      for (const { owner_id } of participants) {
        if (owner_id !== m.requester_id) {
          db.afterCommit.push(() => sendToUser(owner_id, 'ARENA_ALERTS_CHANGED', {}));
        }
      }
    }
    return true;
  });
}

export async function cancelUnpaidMatch(id) {
  return transaction(async db=> {
    const m=(await db.query("SELECT * FROM arena_matches WHERE id=$1 AND status='queued' FOR UPDATE",[id])).rows[0];
    if(!m || !usesFoundryCurrency(m.settings)) return false;
    await db.query("SELECT pg_advisory_xact_lock(hashtext('nimrod-arena-currency'))");
    const failed=(await db.query(`SELECT 1 FROM arena_currency_operations WHERE match_id=$1 AND kind='entry'
      AND (status='rejected' OR (status='pending' AND created_at<now()-interval '10 minutes'))`,[id])).rowCount;
    if(!failed) return false;
    await db.query(`UPDATE arena_currency_operations SET status='rejected',error='Inscrição cancelada antes da cobrança.'
      WHERE match_id=$1 AND kind='entry' AND status='pending'`,[id]);
    await db.query(`UPDATE arena_reward_ledger l SET status='failed' WHERE match_id=$1 AND kind='entry' AND EXISTS
      (SELECT 1 FROM arena_currency_operations o WHERE o.match_id=l.match_id AND o.character_id=l.character_id AND o.kind='entry' AND o.status='rejected')`,[id]);
    const participants=(await db.query('SELECT * FROM arena_participants WHERE match_id=$1',[id])).rows;
    for(const p of participants) await settleParticipant(db,m,p,null,true);
    await db.query("UPDATE arena_matches SET status='cancelled',error='Cobrança em PO não confirmada. Valores já cobrados aguardam estorno no Foundry.',finished_at=now() WHERE id=$1",[id]);
    await db.query('UPDATE arena_participants SET active=FALSE WHERE match_id=$1',[id]);
    return true;
  });
}

export async function approveCharacter(characterId,selection,gmId) {
  return transaction(async db=> {
    const c=(await db.query('SELECT * FROM player_characters WHERE id=$1 FOR UPDATE',[characterId])).rows[0];
    if(!c) throw arenaError('Personagem não encontrado.',404);
    const adapted=profileFromCharacter(c,selection);
    await db.query(`INSERT INTO arena_combatants(character_id,profile,source_hash,approved_by,approval_mode,selection,validation) VALUES($1,$2,$3,$4,'manual',$5,$6)
      ON CONFLICT(character_id) DO UPDATE SET profile=EXCLUDED.profile,source_hash=EXCLUDED.source_hash,approved_by=EXCLUDED.approved_by,approval_mode='manual',selection=EXCLUDED.selection,validation=EXCLUDED.validation,approved_at=now()`,[characterId,JSON.stringify(adapted.profile),adapted.sourceHash,gmId,JSON.stringify(selection),adapted.validation?JSON.stringify(adapted.validation):null]);
    return adapted;
  });
}
export async function saveNpc(data,userId) {
  let profile=data.profile;
  if(profile?.format===4)throw arenaError('O perfil padronizado é gerado na inscrição do torneio; preserve o cadastro original do NPC.');
  if(data.characterId) {
    const c=(await query('SELECT * FROM player_characters WHERE id=$1',[data.characterId])).rows[0];
    if(!c) throw arenaError('Ficha Foundry não encontrada.',404);
    profile=profileFromCharacter(c,data.selection).profile;
  }
  profile=validateCombatProfile({...profile,name:data.name});
  if(!Array.isArray(data.categories)||!data.categories.includes(Math.ceil(profile.level/2)))throw arenaError('A categoria deve incluir o nível real do gladiador.');
  const existing=data.id?(await query('SELECT image_id,modes,profile FROM arena_npcs WHERE id=$1',[data.id])).rows[0]:null;
  if(existing&&(existing.profile?.format===3)!==(profile.format===3))throw arenaError('Crie outro NPC para usar uma edição diferente; o cadastro existente preserva suas regras.');
  const imageId=await requireReadyImage(Object.hasOwn(data,'imageId')?data.imageId:existing?.image_id);
  const modes=data.modes ?? existing?.modes ?? ['free'];
  if(!Array.isArray(modes) || modes.length>2 || modes.some(m=>!['free','tournament'].includes(m)) || new Set(modes).size!==modes.length)throw arenaError('Modos de participação inválidos.');
  const id=data.id ?? randomUUID();
  return (await query(`INSERT INTO arena_npcs(id,name,profile,strategy,active,categories,created_by,image_id,modes) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
    ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name,profile=EXCLUDED.profile,strategy=EXCLUDED.strategy,active=EXCLUDED.active,categories=EXCLUDED.categories,image_id=EXCLUDED.image_id,modes=EXCLUDED.modes,updated_at=now() RETURNING *`,[id,data.name,JSON.stringify(profile),data.strategy,data.active,data.categories,userId,imageId,modes])).rows[0];
}
export async function duplicateNpc(id,userId) {
  const npc=(await query('SELECT * FROM arena_npcs WHERE id=$1',[id])).rows[0];
  if(!npc)throw arenaError('Gladiador não encontrado.',404);
  return saveNpc({name:`${npc.name.slice(0,110)} · cópia`,profile:npc.profile,strategy:npc.strategy,active:false,categories:npc.categories,modes:npc.modes,imageId:npc.image_id},userId);
}
export async function generateNpcs(data,userId) {
  const generated=previewNpcBatch(data);
  const modes=data.modes ?? ['free'];
  if(!Array.isArray(modes)||modes.length>2||new Set(modes).size!==modes.length||modes.some(m=>!['free','tournament'].includes(m)))throw arenaError('Modos inválidos.');
  return transaction(async db=>{
    const created=[],skipped=[];
    for(const npc of generated) {
      const row=(await db.query(`INSERT INTO arena_npcs(name,profile,strategy,active,categories,created_by,modes,template_key)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(template_key) WHERE template_key IS NOT NULL DO NOTHING RETURNING *`,
      [npc.name,JSON.stringify(npc.profile),npc.strategy,data.active===true,npc.categories,userId,modes,npc.templateKey])).rows[0];
      if(row)created.push(row);else skipped.push(npc.templateKey);
    }
    return {created,skipped};
  });
}
export async function adminOverview() {
  const rows=(await query('SELECT * FROM player_characters ORDER BY name')).rows;
  const approvals=new Map((await query('SELECT * FROM arena_combatants')).rows.map(a=>[a.character_id,a]));
  const choices=new Map((await query('SELECT * FROM arena_character_choices')).rows.map(r=>[r.character_id,r]));
  const verifiedChoice=c=>{const r=choices.get(c.id);return r?.foundry_actor_id===c.foundry_actor_id&&r?.foundry_world_id===c.foundry_world_id?r:null;};
  const characters=rows.map(c=>({id:c.id,name:c.name,level:c.level,user_id:c.user_id,arena_source:c.arena_source,foundry_actor_id:c.foundry_actor_id,foundry_world_id:c.foundry_world_id,
    active:c.active,dead:c.dead,retired:c.retired,projectionStatus:c.arena_projection_status,
    reviewSelection:verifiedChoice(c)?.selection||null,
    verification:inspectCharacterMechanics(c,{approval:approvals.get(c.id),selection:verifiedChoice(c)?.selection}),regulation:regulationPreview(c)}));
  const npcs=(await query(`SELECT n.*, (SELECT count(*) FROM arena_participants p WHERE p.npc_id=n.id) AS participations FROM arena_npcs n ORDER BY name`)).rows;
  return {characters,npcs,settings:await getSettings(),catalog:{weapons:WEAPONS,weaponsV2:V2_WEAPONS,armor:ARMOR,styles:STYLES,strategies:STRATEGIES,rules:RULES_VERSION,templates:templateCatalog({include2024:true}),coverage:coverage(),classes:CLASS_RULES,spells:spellCatalog(),invocations:INVOCATIONS,wildShapes:Object.values(WILD_SHAPES),engineVersion:CURRENT_ENGINE}};
}
export async function revalidateCharacter(characterId){
  const c=(await query('SELECT * FROM player_characters WHERE id=$1',[characterId])).rows[0];if(!c)throw arenaError('Personagem não encontrado.',404);
  const a=(await query('SELECT * FROM arena_combatants WHERE character_id=$1',[c.id])).rows[0];
  const review=(await query('SELECT * FROM arena_character_choices WHERE character_id=$1 AND foundry_actor_id=$2 AND foundry_world_id=$3',[c.id,c.foundry_actor_id,c.foundry_world_id])).rows[0];
  return inspectCharacterMechanics(c,{approval:a,selection:review?.selection});
}
export async function saveCharacterChoices(characterId,selection,gmId){
  return transaction(async db=>{
    const c=(await db.query('SELECT * FROM player_characters WHERE id=$1 FOR UPDATE',[characterId])).rows[0];if(!c)throw arenaError('Personagem não encontrado.',404);
    if(!c.foundry_actor_id||!c.foundry_world_id)throw arenaError('Sincronize o mundo e o ID do Actor oficial antes de confirmar as escolhas da Arena.');
    const chosen={...selection,rules:RULES_2024,engineVersion:ENGINE_2024},adapted=profileFromCharacter(c,chosen);
    await db.query(`INSERT INTO arena_character_choices(character_id,foundry_actor_id,foundry_world_id,selection,confirmed_by,confirmation_channel)
      VALUES($1,$2,$3,$4,$5,'nimrod-gm') ON CONFLICT(character_id) DO UPDATE SET foundry_actor_id=EXCLUDED.foundry_actor_id,foundry_world_id=EXCLUDED.foundry_world_id,
      selection=EXCLUDED.selection,confirmed_by=EXCLUDED.confirmed_by,confirmation_channel='nimrod-gm',confirmation_reference=NULL,updated_at=now()`,
      [c.id,c.foundry_actor_id,c.foundry_world_id,JSON.stringify(chosen),gmId]);
    await db.query('UPDATE arena_combatants SET validation=NULL WHERE character_id=$1 AND profile->>\'format\'=\'3\'',[c.id]);
    return {characterId:c.id,status:'ready',selection:chosen,validation:adapted.validation};
  });
}
