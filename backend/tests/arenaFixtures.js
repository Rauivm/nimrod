import { RULES_VERSION,WEAPONS } from '../src/services/arena/catalog.js';
export const profile = (overrides={})=>({rules:RULES_VERSION,class:'fighter',level:1,name:'Test Fighter',maxHp:12,
  abilities:{str:16,dex:12,con:14,int:10,wis:10,cha:10},style:'defense',armor:'chain-mail',weapon:'longsword',offhand:null,
  shield:true,twoHanded:false,resistances:[],vulnerabilities:[],immunities:[],conditions:[],unsupported:[],...overrides});
export const strong=()=>profile({abilities:{str:20,dex:20,con:20,int:10,wis:10,cha:10},maxHp:15,armor:'plate',style:'dueling'});
export const weak=()=>profile({abilities:{str:1,dex:1,con:1,int:10,wis:10,cha:10},maxHp:5,armor:'none',shield:false,style:'protection',weapon:'club'});
export const harmless=()=>profile({abilities:{str:1,dex:1,con:20,int:10,wis:10,cha:10},maxHp:15,armor:'plate',shield:true,style:'defense',weapon:'club'});
export const selection={rules:RULES_VERSION,weaponItemId:'sword',armorItemId:'armor',shieldItemId:'shield',style:'defense',twoHanded:false};
export function source(p=profile()) {
  const weapon = p.weapon === 'club' ? {number:1,denomination:4,types:['bludgeoning']} : {number:1,denomination:8,types:['slashing']};
  const armorValues={'none':null,'chain-mail':16,plate:18};
  return {systemId:'dnd5e',systemVersion:'4.4.4',foundryVersion:'13.351',
    system:{abilities:Object.fromEntries(Object.entries(p.abilities).map(([key,value])=>[key,{value}])),attributes:{hp:{max:p.maxHp}},traits:{},bonuses:{}},
    effects:[],statuses:[],items:[
      {_id:'fighter',name:'Fighter',type:'class',system:{identifier:'fighter',levels:p.level,source:{rules:'2014'}}},
      {_id:'sword',name:p.weapon,type:'weapon',system:{identifier:p.weapon,equipped:true,properties:[...WEAPONS[p.weapon][3].map(k=>({light:'lgt',finesse:'fin',heavy:'hvy',twoHanded:'two'})[k]),...(WEAPONS[p.weapon][4]?['ver']:[])],damage:{base:weapon}}},
      ...(p.armor==='none'?[]:[{_id:'armor',name:p.armor,type:'equipment',system:{identifier:p.armor,equipped:true,armor:{value:armorValues[p.armor]}}}]),
      ...(p.shield?[{_id:'shield',name:'Shield',type:'equipment',system:{identifier:'shield',equipped:true,armor:{value:2}}}]:[]),
    ]};
}
export const snapshots=(p=profile(),strategy='balanced')=>[{profile:p,strategy},{profile:structuredClone(p),strategy}];
