import {arenaError} from '../catalog.js';
import {recoverResources,spendResource} from './resources.js';
export function recoverSlots2024(actor,classId,levels){
  const level=actor.progression.levels[classId],resource=classId==='wizard'?'arcane-recovery':classId==='druid'?'natural-recovery':null;
  if(!resource||!level||!Array.isArray(levels)||!levels.length||levels.some(n=>!Number.isInteger(n)||n<1||n>5)||levels.reduce((n,v)=>n+v,0)>Math.ceil(level/2)||!actor.resources[resource])throw arenaError('Recuperação de espaços fora dos limites da classe.');
  const counts={};for(const n of levels)counts[n]=(counts[n]||0)+1;
  if(Object.entries(counts).some(([n,count])=>actor.spellcasting.slots[n]+count>actor.spellcasting.maximumSlots[n]))throw arenaError('Recuperação excede os espaços gastos.');
  spendResource(actor,resource);for(const n of levels)actor.spellcasting.slots[n]++;
}
export function rest2024(actor,kind,{recoveries={}}={}){
  if(!['short','long'].includes(kind))throw arenaError('Descanso inválido.');
  // These operations belong to an isolated rules state, never a Foundry Actor.
  if(kind==='short')for(const [id,levels]of Object.entries(recoveries))recoverSlots2024(actor,id,levels);
  recoverResources(actor,kind);actor.relentlessDc=10;
  if(actor.spellcasting?.pact)actor.spellcasting.pact.uses=actor.spellcasting.pact.max;
  if(kind==='long'&&actor.spellcasting){actor.spellcasting.slots=[...actor.spellcasting.maximumSlots];actor.spellcasting.arcanum={...actor.progression.spells.arcanum};}
  if(kind==='short'&&actor.progression.levels.ranger>=10)actor.exhaustion=Math.max(0,actor.exhaustion-1);
  if(kind==='short'&&actor.progression.levels.sorcerer>=5&&actor.resources['sorcerous-restoration']&&actor.resources['sorcery-points']<actor.progression.levels.sorcerer){spendResource(actor,'sorcerous-restoration');actor.resources['sorcery-points']=Math.min(actor.progression.levels.sorcerer,actor.resources['sorcery-points']+Math.floor(actor.progression.levels.sorcerer/2));}
  if(kind==='long'){actor.overchannels=0;actor.cunningTurns=0;}
}
export function fontOfInspiration2024(actor,slot){
  if(actor.progression.levels.bard<5||!Number.isInteger(slot)||slot<1||slot>9||!actor.spellcasting?.slots[slot]||actor.resources['bardic-inspiration']>=actor.resourceDefinitions['bardic-inspiration'].max)return false;
  actor.spellcasting.slots[slot]--;actor.resources['bardic-inspiration']++;return true;
}
export function wildResurgence2024(actor,context,{slot=null,createSlot=null}={}){
  const level=actor.progression.levels.druid;
  if(level<5||!actor.spellcasting)return false;
  if(slot!==null){
    if(!Number.isInteger(slot)||slot<1||slot>9||!actor.spellcasting.slots[slot]||actor.resources['wild-shape']||actor.wildResurgenceTurn===context.turnId)return false;
    actor.spellcasting.slots[slot]--;actor.resources['wild-shape']=1;actor.wildResurgenceTurn=context.turnId;
  }else if(createSlot!==null){
    if(!Number.isInteger(createSlot)||createSlot<1||createSlot>8||level<20&&createSlot!==1||level>=20&&createSlot%2!==0)return false;
    const cost=level>=20?Math.ceil(createSlot/2):1,resource=level>=20?'nature-magician':'wild-resurgence';
    if(!actor.resources[resource]||actor.resources['wild-shape']<cost)return false;
    spendResource(actor,'wild-shape',cost);spendResource(actor,resource);actor.spellcasting.slots[createSlot]++;
  }else return false;
  return true;
}
