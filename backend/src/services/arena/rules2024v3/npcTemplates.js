import {validateProfile2024} from './profile.js';
import {RULES_2024,hitPoints2024} from './progression.js';
import {masteryGrants,basicArmorClass2024} from './equipment.js';
import {arenaError,modifier,STRATEGIES} from '../catalog.js';
export const NPC_TEMPLATE_2024={id:'fighter-champion-2024',name:'Campeão · 2024',class:'fighter',levels:Array.from({length:20},(_,i)=>i+1),strategy:'balanced',rules:RULES_2024};
export function buildNpc2024(id,level,{strategy='balanced'}={}){
  if(id!==NPC_TEMPLATE_2024.id||!Number.isInteger(level)||level<1||level>20||!STRATEGIES.includes(strategy))throw arenaError('Modelo/nível/estratégia 2024 sem validação.');
  // Standard array. Soldier applies +2 STR/+1 CON; Human grants Tough and
  // Soldier grants Savage Attacker. ASIs are allocated explicitly and capped.
  const abilities={str:17,dex:13,con:15,int:8,wis:12,cha:10};
  for(const at of [4,6,8,12,14,16])if(level>=at)for(let n=0;n<2;n++){const key=['str','con','dex','wis','int','cha'].find(k=>abilities[k]<20);abilities[key]++;}
  const classes=[{id:'fighter',rules:'2024',level,subclass:level>=3?'champion':null,hitPoints:Object.fromEntries(Array.from({length:level},(_,i)=>[i+1,i?'avg':'max']))}];
  const masteries=['greataxe','longsword','shortbow','javelin','rapier','pike'].slice(0,masteryGrants(classes)[0].count);
  const profile={format:3,rules:RULES_2024,name:`Campeão da Arena · 2024 · Nível ${level}`,classes,level,primaryClassId:'fighter',abilities,maxHp:hitPoints2024(classes,modifier(abilities.con),{bonusPerLevel:2}),
    styles:['great-weapon-fighting',...(level>=7?['defense']:[])],feats:['tough','savage-attacker',...(level>=19?['alert']:[])],species:{id:'human',rules:'2024',book:'PHB 2024',size:'med'},
    armor:'chain-mail',acMode:'ordinary',weapon:'greataxe',offhand:null,shield:false,twoHanded:true,magic:{},conditions:[],exhaustion:0,resistances:[],immunities:[],vulnerabilities:[],speed:30,
    skills:{ath:1,itm:1,acr:1,prc:1,ins:1},arsenal:['greataxe','unarmed'],weaponQuantities:{greataxe:1,unarmed:1},weaponMagic:{greataxe:0},masteries,ammunitionPools:{},consumables:{},spells:[],effects:[],unsupported:[]};
  profile.sourceAc=basicArmorClass2024(profile);
  return {name:profile.name,profile:validateProfile2024(profile),strategy,categories:[Math.ceil(level/2)],templateKey:`srd-2024-v1:${id}:${level}`};
}
