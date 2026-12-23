import {arenaError} from '../catalog.js';
export const APEX_POLICY=Object.freeze({minPlayers:100,minGames:50,activeDays:7,grandmasterShare:.05,legendaryShare:.01});
export const DEFAULT_CONFIG=Object.freeze({enabled:false,placements:10,maxLevelGap:3,absoluteMmrGap:250,minWinProbability:.25,npcEnabled:false,npcAfterSeconds:180,maxWaitSeconds:900,dailyLimit:10,repeatCooldownHours:24,maxPairGames:2,tau:.5,seasonReset:.75,maxCandidates:60,residualLimit:400});
const bounds={placements:[1,30],maxLevelGap:[0,5],absoluteMmrGap:[50,250],minWinProbability:[.25,.45],npcAfterSeconds:[30,900],maxWaitSeconds:[60,3600],dailyLimit:[1,100],repeatCooldownHours:[1,168],maxPairGames:[1,5],tau:[.3,1.2],seasonReset:[0,1],maxCandidates:[2,100],residualLimit:[100,600]};
export function checkedConfig(input){
  if(!input||Object.keys(input).some(k=>!Object.hasOwn(DEFAULT_CONFIG,k)))throw arenaError('Configuração competitiva inválida.');
  const config={...DEFAULT_CONFIG,...input};
  for(const [key,[lo,hi]] of Object.entries(bounds))if(!Number.isFinite(config[key])||config[key]<lo||config[key]>hi||(!['minWinProbability','tau','seasonReset'].includes(key)&&!Number.isInteger(config[key])))throw arenaError('Parâmetro competitivo inválido: '+key);
  for(const key of ['enabled','npcEnabled'])if(typeof config[key]!=='boolean')throw arenaError('Parâmetro booleano inválido.');
  if(config.maxWaitSeconds<config.npcAfterSeconds)throw arenaError('A expiração deve ocorrer depois do prazo para NPCs.');
  return config;
}
export const competitiveConfig=async db=>(await db.query('SELECT * FROM arena_competitive_settings WHERE id=TRUE')).rows[0];
export const audit=(db,kind,reason,data={},actorId=null,characterId=null)=>db.query('INSERT INTO arena_competitive_audit(kind,reason,data,actor_id,character_id) VALUES($1,$2,$3,$4,$5)',[kind,reason,JSON.stringify(data),actorId,characterId]);
