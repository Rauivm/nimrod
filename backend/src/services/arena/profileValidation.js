import {validateProfile as legacy,ENGINE_VERSION as LEGACY_ENGINE,RULES_VERSION,arenaError} from './catalog.js';
import {validateProfile as current,ENGINE_VERSION} from './v2/rules.js';
import {validateProfile2024} from './rules2024/profile.js';
import {ENGINE_2024,RULES_2024} from './rules2024/progression.js';
import {validateRegulationProfile} from './regulation/profile.js';
import {REGULATION_ENGINE,REGULATION_RULES} from './regulation/constants.js';
export const validateCombatProfile=p=>p?.format===4?validateRegulationProfile(p):p?.format===3?validateProfile2024(p):p?.format===2?current(p):p?.format==null||p?.format===1?legacy(p):(()=>{throw arenaError('Formato de combate desconhecido.');})();
export const compatibleEditions=(a,b)=>(a.format===4?'regulation':a.format===3?'2024':'2014')===(b.format===4?'regulation':b.format===3?'2024':'2014');
export function matchEngineVersion(snapshots){
  if(snapshots.some(s=>s.profile.format===4)){if(snapshots.some(s=>s.profile.format!==4))throw arenaError('O regulamento padronizado exige dois perfis da mesma versão.',409);return REGULATION_ENGINE;}
  if(snapshots.some(s=>s.profile.format===3)){
    if(snapshots.some(s=>s.profile.format!==3))throw arenaError('Encontro entre edições exige uma política de compatibilidade explícita.',409);
    return ENGINE_2024;
  }
  if(snapshots.some(s=>s.profile.format!=null&&![1,2].includes(s.profile.format)))throw arenaError('Formato de combate desconhecido.');
  return snapshots.some(s=>s.profile.format===2)?ENGINE_VERSION:LEGACY_ENGINE;
}
export const matchRulesVersion=snapshots=>{const engine=matchEngineVersion(snapshots);return engine===REGULATION_ENGINE?REGULATION_RULES:engine===ENGINE_2024?RULES_2024:RULES_VERSION;};
