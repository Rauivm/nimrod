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
export function classResourceDefinitions2024(profile){
  const l=profile.progression.levels,mods=Object.fromEntries(Object.entries(profile.abilities).map(([k,n])=>[k,Math.floor((n-10)/2)])),defs={};
  const add=(id,max,short=0)=>{if(max>0)defs[id]={max,short,long:'all'};};
  const subclass=(id,sub)=>profile.classes.some(c=>c.id===id&&c.subclass===sub&&c.level>=3);
  add('persistent-rage',l.barbarian>=15?1:0);add('intimidating-presence',l.barbarian>=14&&subclass('barbarian','berserker')?1:0);
  add('stroke-of-luck',l.rogue>=20?1:0,'all');
  add('wholeness-of-body',l.monk>=6&&subclass('monk','open-hand')?Math.max(1,mods.wis):0);
  add('bardic-inspiration',l.bard?Math.max(1,mods.cha):0,l.bard>=5?'all':0);
  add('cleric-channel',l.cleric>=18?4:l.cleric>=6?3:l.cleric>=2?2:0,1);add('divine-intervention',l.cleric>=10?1:0);
  add('paladin-channel',l.paladin>=11?3:l.paladin>=3?2:0,1);add('lay-on-hands',l.paladin?5*l.paladin:0);add('paladin-smite',l.paladin>=2?1:0);add('holy-nimbus',l.paladin>=20&&subclass('paladin','devotion')?1:0);
  add('favored-enemy',l.ranger?l.ranger>=17?6:l.ranger>=13?5:l.ranger>=9?4:l.ranger>=5?3:2:0);add('tireless',l.ranger>=10?Math.max(1,mods.wis):0);add('natures-veil',l.ranger>=14?Math.max(1,mods.wis):0);
  add('sorcery-points',l.sorcerer>=2?l.sorcerer:0);add('innate-sorcery',l.sorcerer?2:0);add('sorcerous-restoration',l.sorcerer>=5?1:0);add('dragon-wings',l.sorcerer>=14&&subclass('sorcerer','draconic')?1:0);
  add('magical-cunning',l.warlock>=2?1:0);add('dark-ones-own-luck',l.warlock>=6&&subclass('warlock','fiend')?Math.max(1,mods.cha):0);add('hurl-through-hell',l.warlock>=14&&subclass('warlock','fiend')?1:0);
  add('wild-shape',l.druid>=17?4:l.druid>=6?3:l.druid>=2?2:0,1);add('wild-resurgence',l.druid>=5?1:0);add('nature-magician',l.druid>=20?1:0);add('natural-recovery',l.druid>=6&&subclass('druid','land')?1:0);add('natural-recovery-spell',l.druid>=6&&subclass('druid','land')?1:0);
  add('arcane-recovery',l.wizard?1:0);for(const id of profile.classOptions?.wizard?.signature||[])add(`signature:${id}`,1,'all');
  add('faithful-steed',l.paladin>=5?1:0);add('dragon-companion',l.sorcerer>=18&&subclass('sorcerer','draconic')?1:0);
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
