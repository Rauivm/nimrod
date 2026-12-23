import {arenaError} from '../catalog.js';
// SRD 5.1 2014 full-caster table. Index = effective caster level.
const full=[[],[2],[3],[4,2],[4,3],[4,3,2],[4,3,3],[4,3,3,1],[4,3,3,2],[4,3,3,3,1],[4,3,3,3,2],[4,3,3,3,2,1],[4,3,3,3,2,1],[4,3,3,3,2,1,1],[4,3,3,3,2,1,1],[4,3,3,3,2,1,1,1],[4,3,3,3,2,1,1,1],[4,3,3,3,2,1,1,1,1],[4,3,3,3,3,1,1,1,1],[4,3,3,3,3,2,1,1,1],[4,3,3,3,3,2,2,1,1]];
const half=[[],[],[2],[3],[3],[4,2],[4,2],[4,3],[4,3],[4,3,2],[4,3,2],[4,3,3],[4,3,3],[4,3,3,1],[4,3,3,1],[4,3,3,2],[4,3,3,2],[4,3,3,3,1],[4,3,3,3,1],[4,3,3,3,2],[4,3,3,3,2]];
export const CASTERS={bard:'cha',cleric:'wis',druid:'wis',paladin:'cha',ranger:'wis',sorcerer:'cha',warlock:'cha',wizard:'int'};
export function fullCasterSlots(level){
  if(!Number.isInteger(level)||level<0||level>20)throw arenaError('Nível efetivo de conjurador inválido.');
  const row=full[level];return [0,...row,...Array(9-row.length).fill(0)];
}
export function spellResources(classId,level){
  if(!Number.isInteger(level)||level<1||level>20||!Object.hasOwn(CASTERS,classId))throw arenaError('Progressão de magia inválida.');
  if(classId==='warlock')return {slots:Array(10).fill(0),pact:{level:Math.min(5,Math.ceil(level/2)),uses:level>=17?4:level>=11?3:level>=2?2:1},arcanum:Object.fromEntries([[6,11],[7,13],[8,15],[9,17]].map(([spellLevel,at])=>[spellLevel,level>=at?1:0]))};
  const row=['paladin','ranger'].includes(classId)?half[level]:full[level];
  return {slots:[0,...row,...Array(9-row.length).fill(0)],pact:null,arcanum:{}};
}
export function multiclassSlots(classes){
  if(!Array.isArray(classes)||classes.length<2||new Set(classes.map(c=>c?.id)).size!==classes.length||classes.some(c=>!c||!['fighter','barbarian','rogue','monk',...Object.keys(CASTERS)].includes(c.id)||!Number.isInteger(c.level)||c.level<1)||classes.reduce((n,c)=>n+c.level,0)>20)throw arenaError('Progressão multiclasse inválida.');
  let caster=0;
  for(const c of classes){if(['bard','cleric','druid','sorcerer','wizard'].includes(c.id))caster+=c.level;else if(['paladin','ranger'].includes(c.id))caster+=Math.floor(c.level/2);}
  const row=full[caster];return [0,...row,...Array(9-row.length).fill(0)];
}
