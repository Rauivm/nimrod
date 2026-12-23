import {query,transaction} from '../db/index.js';
import {requireAuth,requireGM} from '../lib/roles.js';
import {arenaError} from '../services/arena/catalog.js';
import {BADGES,badgesFor,manageBadge} from '../services/arena/badgeService.js';
import * as competitive from '../services/arena/competitive/service.js';
const uuid={type:'string',format:'uuid'},reason={type:'string',minLength:3,maxLength:500};
const object=(properties,required=Object.keys(properties))=>({type:'object',additionalProperties:false,properties,required});
function options(body,gm=false){
  return {schema:body?{body}:{},preValidation:async req=>{if(body&&req.body&&Object.keys(req.body).some(k=>!Object.hasOwn(body.properties,k)))throw arenaError('Campos adicionais não são permitidos.');},preHandler:async(req,reply)=>{if(!requireAuth(req,reply))return reply;if(gm&&!requireGM(req,reply))return reply;}};
}
export async function arenaCompetitiveRoutes(app){
  app.get('/arena/badges',options(),()=>({badges:BADGES}));
  app.get('/arena/characters/:id/badges',{...options(),schema:{params:object({id:uuid})}},async req=>({badges:(await badgesFor({query},[req.params.id]))[req.params.id]||[]}));
  app.post('/arena/admin/badges',options(object({characterId:uuid,code:{enum:BADGES.map(b=>b.code)},action:{enum:['grant','revoke']},reason}),true),req=>transaction(db=>manageBadge(db,req.user.id,req.body)));
  app.get('/arena/competitive',options(),req=>competitive.competitiveState(req.user.id));
  app.get('/arena/competitive/characters/:id',{...options(),schema:{params:object({id:uuid})}},req=>competitive.competitiveCharacter(req.params.id,req.user));
  app.post('/arena/competitive/queue',options(object({characterId:uuid,requestKey:uuid,strategy:{enum:['balanced','aggressive','defensive']},rulesMode:{enum:['regulation','official']},acceptRules:{const:true},acceptPackage:{type:'boolean'},acceptNpc:{type:'boolean'}})),async(req,reply)=>reply.code(202).send(await competitive.enqueueCompetitive(req.user.id,req.body)));
  app.delete('/arena/competitive/queue/:id',{...options(),schema:{params:object({id:uuid})}},req=>competitive.cancelCompetitive(req.user.id,req.params.id));
  app.get('/arena/competitive/ranking',{...options(),schema:{querystring:object({seasonId:uuid,level:{type:'integer',minimum:1,maximum:20},classId:{enum:['fighter','barbarian','bard','cleric','druid','monk','paladin','ranger','rogue','sorcerer','warlock','wizard']},rules:{enum:['NIMROD-ARENA-1','SRD-5.1-2014','SRD-5.2.1-2024']},engine:{type:'string',maxLength:80},page:{type:'integer',minimum:1,maximum:100000,default:1}},[])}},req=>competitive.competitiveLeaderboard({...req.query,userId:req.user.id}));
  app.get('/arena/admin/competitive',options(null,true),req=>competitive.adminCompetitive(req.user.id));
  app.post('/arena/admin/competitive/settings',options(object({config:{type:'object'},reason}),true),req=>competitive.configureCompetitive(req.user.id,req.body.config,req.body.reason));
  app.post('/arena/admin/competitive/seasons',options(object({action:{enum:['start','close']},name:{type:'string',minLength:1,maxLength:120},reason},['action','reason']),true),req=>{if(req.body.action==='start'&&!req.body.name)throw arenaError('Nome da temporada obrigatório.');return competitive.manageSeason(req.user.id,req.body);});
  app.post('/arena/admin/competitive/models',options(object({model:{type:'object'},reason}),true),req=>competitive.importPowerModel(req.user.id,req.body.model,req.body.reason));
  app.post('/arena/admin/competitive/adjust',options(object({characterId:uuid,seasonId:uuid,rules:{type:'string',maxLength:40},engine:{type:'string',maxLength:80},residual:{type:'number',minimum:-1000,maximum:1000},reason}),true),req=>competitive.adjustRating(req.user.id,req.body));
}
