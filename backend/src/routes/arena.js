import { query, transaction } from '../db/index.js';
import { requireAuth, requireGM } from '../lib/roles.js';
import * as arena from '../services/arena/arenaService.js';
import { getRanking } from '../services/arena/rankingService.js';
import { STRATEGIES, STYLES, RULES_VERSION, arenaError } from '../services/arena/catalog.js';
import {arenaMediaRoutes} from './arenaMedia.js';
import {previewNpcBatch} from '../services/arena/npcTemplates.js';
import * as tournaments from '../services/arena/tournamentService.js';
import {regulationDefinition} from '../services/arena/regulation/profile.js';
import {enrollFreeRegulation,setFreeRegulationConsent} from '../services/arena/freeRegulationService.js';
import {arenaCompetitiveRoutes} from './arenaCompetitive.js';
import * as arenaV2 from '../services/arena/arenaV2Service.js';
import {communityHistory,badgeProfile,updateShowcase,recentHighlights,opponentAlerts,dismissResult,rematchPair} from '../services/arena/communityService.js';
import {processNextMatch} from '../jobs/arenaWorker.js';

const uuid={type:'string',format:'uuid'};
const strategy={type:'string',enum:STRATEGIES};
const quoteHash={type:'string',pattern:'^[a-f0-9]{64}$'};
const integer=(maximum=100000)=>({type:'integer',minimum:0,maximum});
const object=(properties,required=Object.keys(properties))=>({type:'object',additionalProperties:false,properties,required});
const batch=object({templateIds:{type:'array',minItems:1,maxItems:38,uniqueItems:true,items:{type:'string',maxLength:80}},levels:{type:'array',minItems:1,maxItems:20,uniqueItems:true,items:{type:'integer',minimum:1,maximum:20}},strategy,modes:{type:'array',maxItems:2,uniqueItems:true,items:{enum:['free','tournament']}},active:{type:'boolean'}},['templateIds','levels']);
const spellIds={type:'array',maxItems:2,uniqueItems:true,items:{type:'string',minLength:1,maxLength:80}};
const classChoices=object({land:{enum:['arctic']},woodenShield:{type:'boolean'},wildShapeForms:{type:'array',maxItems:4,uniqueItems:true,items:{enum:['wolf','crocodile','brown-bear','giant-eagle']}},pact:{enum:['blade','tome']},pactWeapon:{type:'string',maxLength:80},tomeCantrips:{type:'array',maxItems:3,uniqueItems:true,items:{type:'string',maxLength:80}},invocations:{type:'array',maxItems:8,uniqueItems:true,items:{type:'string',maxLength:80}},arcanum:object({'6':{type:'string',maxLength:80},'7':{type:'string',maxLength:80},'8':{type:'string',maxLength:80},'9':{type:'string',maxLength:80}},[]),fiendishResistance:{enum:['acid','bludgeoning','cold','fire','force','lightning','necrotic','piercing','poison','psychic','radiant','slashing','thunder']},dragonAncestry:{enum:['black','blue','brass','bronze','copper','gold','green','red','silver','white']},metamagic:{type:'array',maxItems:4,uniqueItems:true,items:{type:'string',maxLength:30}},magicalSecrets:object({'6':spellIds,'10':spellIds,'14':spellIds,'18':spellIds},[]),spellMastery:spellIds,signatureSpells:spellIds,energyResistance:{enum:['acid','cold','fire','lightning','thunder']},hunterPrey:{enum:['colossus-slayer','giant-killer','horde-breaker']},defensiveTactics:{enum:['multiattack-defense','escape-the-horde','steel-will']},multiattack:{enum:['volley','whirlwind-attack']},superiorDefense:{enum:['evasion','uncanny-dodge','stand-against-the-tide']},favoredEnemies:{type:'array',maxItems:6,uniqueItems:true,items:{type:'string',maxLength:50}}},[]);
const selection=object({rules:{const:RULES_VERSION},engineVersion:{enum:['arena-1.0.0','arena-2.0.0']},weaponItemId:{type:'string'},offhandItemId:{type:['string','null']},armorItemId:{type:['string','null']},shieldItemId:{type:['string','null']},focusItemId:{type:['string','null'],maxLength:80},focusOnShield:{type:'boolean'},materialItems:{type:'object',maxProperties:20,additionalProperties:{type:'string',minLength:1,maxLength:80}},classChoices,style:{type:'string',enum:STYLES},secondaryStyle:{type:['string','null'],enum:[...STYLES,null]},twoHanded:{type:'boolean'}},['rules','weaponItemId','style','twoHanded']);
const config=object({currencyMode:{const:'foundry-gp'},entryGold:integer(),winGold:integer(),winXp:integer(),winReputation:integer(),lossReputation:integer(),dailyLimit:{type:'integer',minimum:1,maximum:100},allowCasual:{type:'boolean'},maxRounds:{type:'integer',minimum:1,maximum:200},items:{type:'array',maxItems:20,items:object({name:{type:'string',minLength:1,maxLength:120},quantity:{type:'integer',minimum:1,maximum:100}})}});
const choices2024=object({weaponItemId:{type:'string',minLength:1,maxLength:80},twoHanded:{type:'boolean'},alternativeItemIds:{type:'array',maxItems:20,uniqueItems:true,items:{type:'string',minLength:1,maxLength:80}},masteries:{type:'array',maxItems:12,uniqueItems:true,items:{type:'string',minLength:1,maxLength:80}},classOptions:{type:'object',maxProperties:12,additionalProperties:{type:'object',maxProperties:12}},spellClasses:{type:'object',maxProperties:300,additionalProperties:{type:'string',maxLength:20}},focusItems:{type:'object',maxProperties:12,additionalProperties:{type:'string',minLength:1,maxLength:80}}},['weaponItemId','twoHanded']);

// Reject untrusted extra properties before Fastify's default coercion/removal.
function rejectExtra(value,schema) {
  if(!value || typeof value!=='object') return;
  if(schema.type==='object' && schema.additionalProperties===false) for(const key of Object.keys(value)) {
    if(!Object.hasOwn(schema.properties,key)) throw arenaError(`Campo não permitido: ${key}`);
    rejectExtra(value[key],schema.properties[key]);
  }
  if(Array.isArray(value) && schema.items) for(const item of value) rejectExtra(item,schema.items);
}
function options(body,gm=false) {
  return {schema:body ? {body} : {},preValidation:async req=> { if(body) rejectExtra(req.body,body); },preHandler:async(req,reply)=> {
    if(!requireAuth(req,reply)) return reply;
    if(gm && !requireGM(req,reply)) return reply;
  }};
}
export async function arenaRoutes(app) {
  await app.register(arenaCompetitiveRoutes);
  await app.register(arenaMediaRoutes);
  app.get('/arena',options(),req=>arena.overview(req.user.id));
  app.get('/arena/v2/overview',options(),req=>arenaV2.getOverviewV2(req.user.id,()=>tournaments.listTournaments(req.user)));
  app.post('/arena/v2/queue',options(object({characterId:uuid,strategy,requestKey:uuid},['characterId'])),async(req,reply)=>reply.code(202).send(await arenaV2.queueMatchV2(req.user.id,req.body)));
  app.get('/arena/history',{...options(),schema:{querystring:object({page:{type:'integer',minimum:1,maximum:100000,default:1}},[])}},req=>arena.getHistory(req.user.id,req.query.page));
  app.get('/arena/community/history',{...options(),schema:{querystring:object({
    scope:{enum:['all','mine'],default:'all'},result:{enum:['all','decided','draw','cancelled','victory','defeat'],default:'all'},
    opponentType:{enum:['all','pvp','npc'],default:'all'},level:{type:'integer',minimum:0,maximum:20,default:0},q:{type:'string',maxLength:80,default:''},page:{type:'integer',minimum:1,maximum:10000,default:1}
  },[])}},req=>communityHistory(req.user.id,req.query));
  app.get('/arena/community/highlights',options(),req=>recentHighlights(req.user.id));
  app.get('/arena/community/alerts',options(),req=>opponentAlerts(req.user.id, undefined, req.query.view === 'inbox'));
  app.post('/arena/community/alerts/:id/dismiss',{...options(),schema:{params:object({id:uuid})}},req=>dismissResult(req.user.id,req.params.id));
  app.get('/arena/community/rematch/:id',{...options(),schema:{params:object({id:uuid})}},async req=>{
    const {characterId,opponent,npcId}=await rematchPair({query},req.user.id,req.params.id);
    return {characterId,opponent,isNpc:!!npcId};
  });
  app.get('/arena/community/profile/:id',{...options(),schema:{params:object({id:uuid})}},req=>badgeProfile(req.params.id));
  app.patch('/arena/community/showcase',options(object({ids:{type:'array',maxItems:3,uniqueItems:true,items:{type:'string',maxLength:180}}})),req=>updateShowcase(req.user.id,req.body.ids));
  app.get('/arena/ranking',{...options(),schema:{querystring:object({level:{type:'integer',minimum:1,maximum:20},page:{type:'integer',minimum:1,maximum:100000,default:1},pageSize:{type:'integer',minimum:1,maximum:100,default:20},season:{type:'string',enum:['mvp'],default:'mvp'}},['level'])}},req=>getRanking({...req.query,userId:req.user.id}));
  app.post('/arena/consent',options(object({characterId:uuid,strategy,active:{type:'boolean'},quoteHash})),req=>arena.setConsent(req.user.id,req.body));
  app.post('/arena/matches',options(object({characterId:uuid,strategy,requestKey:uuid,quoteHash})),async(req,reply)=>reply.code(202).send(await arena.enroll(req.user.id,req.body)));
  app.get('/arena/matches/:id',{...options(),schema:{params:object({id:uuid})}},req=>arena.matchReport(req.params.id,req.user));
  app.get('/arena/admin',options(null,true),()=>arena.adminOverview());
  app.get('/arena/regulation',options(),()=>regulationDefinition());
  app.post('/arena/regulation/free/consent',options(object({characterId:uuid,strategy,active:{type:'boolean'},quoteHash,acceptPackage:{type:'boolean'}},['characterId','strategy','active'])),req=>setFreeRegulationConsent(req.user.id,req.body));
  app.post('/arena/regulation/free/matches',options(object({characterId:uuid,strategy,requestKey:uuid,quoteHash,acceptPackage:{const:true},rematchMatchId:uuid,dailyKey:quoteHash},['characterId','strategy','requestKey','quoteHash','acceptPackage'])),async(req,reply)=>reply.code(202).send(await enrollFreeRegulation(req.user.id,req.body)));
  app.get('/arena/tournaments',options(),req=>tournaments.listTournaments(req.user));
  app.get('/arena/tournaments/npcs',options(null,true),()=>tournaments.tournamentNpcCatalog());
  app.get('/arena/tournaments/:id',{...options(),schema:{params:object({id:uuid})}},req=>tournaments.getTournament(req.params.id,req.user));
  app.post('/arena/tournaments',options(object({name:{type:'string',minLength:1,maxLength:120},level:{type:'integer',minimum:1,maximum:20},exactLevel:{type:['integer','null'],minimum:1,maximum:20},levelMode:{enum:['exact','tier']},tier:{type:['string','null'],enum:['low','mid','high',null]},edition:{enum:['2014','2024','arena']},format:{enum:['single','double','single_elimination','double_elimination']},size:{enum:[2,4,8,16]},autoFillWithNpcs:{type:'boolean'},rewards:object({bonusRankingPoints:{type:'integer',minimum:0,maximum:100},goldPo:{type:'integer',minimum:0,maximum:100000},championBadgeName:{type:'string',maxLength:80}},[])},['name','format','size']),true),async(req,reply)=>reply.code(201).send(await tournaments.createTournament(req.body,req.user.id)));
  const tournamentBody=(body,gm=false)=>({...options(body,gm),schema:{body,params:object({id:uuid})}});
  app.post('/arena/tournaments/:id/entries',tournamentBody(object({characterId:uuid,strategy,quoteHash})),req=>tournaments.registerTournamentCharacter(req.params.id,req.user.id,req.body));
  app.post('/arena/tournaments/:id/withdraw',tournamentBody(object({characterId:uuid})),req=>tournaments.withdrawTournamentCharacter(req.params.id,req.user.id,req.body.characterId));
  app.post('/arena/tournaments/:id/npcs',tournamentBody(object({npcId:uuid}),true),req=>tournaments.addTournamentNpc(req.params.id,req.body.npcId));
  app.post('/arena/tournaments/:id/start',{...options(null,true),schema:{params:object({id:uuid})}},req=>tournaments.startTournament(req.params.id));
  app.post('/arena/tournaments/:id/simulate-round',{...options(null,true),schema:{params:object({id:uuid})}},req=>tournaments.simulateTournamentRound(req.params.id,req.user.id,processNextMatch));
  app.post('/arena/tournaments/:id/cancel',{...options(null,true),schema:{params:object({id:uuid})}},req=>tournaments.cancelTournament(req.params.id));
  app.post('/arena/tournaments/:id/games/:index/retry',{...options(null,true),schema:{params:object({id:uuid,index:{type:'integer',minimum:0,maximum:100}})}},req=>tournaments.retryTournamentGame(req.params.id,req.params.index));
  app.get('/arena/admin/characters/:id/validation',{...options(null,true),schema:{params:object({id:uuid})}},req=>arena.revalidateCharacter(req.params.id));
  app.post('/arena/admin/characters/:id/choices',{...options(choices2024,true),schema:{body:choices2024,params:object({id:uuid})}},req=>arena.saveCharacterChoices(req.params.id,req.body,req.user.id));
  app.post('/arena/admin/npcs/preview',options(batch,true),req=>({npcs:previewNpcBatch(req.body)}));
  app.post('/arena/admin/npcs/generate',options(batch,true),req=>arena.generateNpcs(req.body,req.user.id));
  app.post('/arena/admin/approve',options(object({characterId:uuid,selection}),true),req=>arena.approveCharacter(req.body.characterId,req.body.selection,req.user.id));
  app.post('/arena/admin/settings',options(config,true),req=>transaction(async db=> {
    await db.query('UPDATE arena_settings SET config=$1,updated_by=$2,updated_at=now() WHERE id=TRUE',[JSON.stringify(req.body),req.user.id]);
    return arena.getSettings(db);
  }));
  app.post('/arena/admin/npcs',options(object({id:uuid,name:{type:'string',minLength:1,maxLength:120},profile:{type:'object'},characterId:uuid,selection,imageId:{type:['string','null'],format:'uuid'},modes:{type:'array',maxItems:2,uniqueItems:true,items:{enum:['free','tournament']}},strategy,active:{type:'boolean'},categories:{type:'array',minItems:1,maxItems:10,uniqueItems:true,items:{type:'integer',minimum:1,maximum:10}}},['name','strategy','active','categories']),true),req=> {
    if(!req.body.profile && !(req.body.characterId && req.body.selection)) throw arenaError('Informe perfil ou ficha sincronizada e seleção.');
    return arena.saveNpc(req.body,req.user.id);
  });
  app.post('/arena/admin/npcs/:id/duplicate',{...options(null,true),schema:{params:object({id:uuid})}},req=>arena.duplicateNpc(req.params.id,req.user.id));
  app.get('/arena/admin/npcs/:id/history',{...options(null,true),schema:{params:object({id:uuid}),querystring:object({page:{type:'integer',minimum:1,default:1}},[])}},async req=> {
    const rows=(await query(`SELECT m.id,m.status,m.level,m.result,m.created_at FROM arena_matches m JOIN arena_participants p ON p.match_id=m.id
      WHERE p.npc_id=$1 ORDER BY m.created_at DESC LIMIT 20 OFFSET $2`,[req.params.id,(req.query.page-1)*20])).rows;
    return {rows,page:req.query.page};
  });
}
