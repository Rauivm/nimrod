import {RULES_2024,hitPoints2024} from '../src/services/arena/rules2024/progression.js';
export function profile2024(level=3,overrides={}){
  const classes=overrides.classes||[{id:'fighter',level,rules:'2024',subclass:level>=3?'champion':null,hitPoints:Object.fromEntries(Array.from({length:level},(_,i)=>[i+1,i===0?'max':'avg']))}];
  const feats=overrides.feats||[],hp=hitPoints2024(classes,2,{bonusPerLevel:feats.includes('tough')?2:0});
  return {format:3,rules:RULES_2024,name:'Engine regression',classes,level:classes.reduce((n,c)=>n+c.level,0),primaryClassId:classes[0].id,abilities:{str:16,dex:14,con:14,int:10,wis:14,cha:10},
    maxHp:hp,styles:level>=7?['great-weapon-fighting','defense']:['great-weapon-fighting'],feats,species:{id:'human',rules:'2024',book:'PHB 2024',size:'med'},armor:'splint',acMode:'ordinary',weapon:'greataxe',offhand:null,shield:false,twoHanded:true,magic:{},sourceAc:level>=7?18:17,
    conditions:[],exhaustion:0,resistances:[],immunities:[],vulnerabilities:[],speed:30,skills:{ath:1},arsenal:['greataxe','unarmed'],weaponQuantities:{greataxe:1,unarmed:1},weaponMagic:{greataxe:0},masteries:['greataxe'],ammunitionPools:{},consumables:{},spells:[],effects:[],unsupported:[],...overrides};
}
