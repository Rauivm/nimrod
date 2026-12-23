import {arenaError} from '../catalog.js';
export function resourceDefinitions2024(progression,{lucky=false,humanResourceful=false}={}){
  const defs={};
  for(const[key,max]of Object.entries(progression.resources))if(max>0){
    const short=['action-surge','focus'].includes(key)?'all':['second-wind','rage'].includes(key)?1:0;
    defs[key]={max,short,long:'all'};
  }
  if(lucky)defs.luck={max:progression.proficiency,short:0,long:'all'};
  defs['heroic-inspiration']={max:1,initial:humanResourceful?1:0,short:0,long:humanResourceful?'all':0};
  return defs;
}
export function createResources(definitions){return Object.fromEntries(Object.entries(definitions).map(([id,d])=>[id,d.initial??d.max]));}
export function spendResource(actor,id,count=1){
  if(!Number.isInteger(count)||count<1||!actor.resourceDefinitions?.[id])throw arenaError(`Recurso não definido: ${id}.`);
  if(actor.resources[id]<count)return false;actor.resources[id]-=count;return true;
}
export function recoverResources(actor,rest){
  if(!['short','long'].includes(rest))throw arenaError('Tipo de descanso inválido.');
  for(const[id,d]of Object.entries(actor.resourceDefinitions)){
    const gain=d[rest];if(gain==='all')actor.resources[id]=d.max;else if(Number.isInteger(gain)&&gain>0)actor.resources[id]=Math.min(d.max,actor.resources[id]+gain);
  }
}
