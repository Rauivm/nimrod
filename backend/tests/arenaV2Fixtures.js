import {buildNpcTemplate} from '../src/services/arena/npcTemplates.js';
import {WEAPONS,ARMOR,armorClass,proficiency,CLASS_RULES} from '../src/services/arena/v2/rules.js';
import {spellResources,CASTERS} from '../src/services/arena/v2/spellProgression.js';
import {SRD_SPELLS} from '../src/services/arena/v2/spellCatalog.js';
export function v2Character(model,level){
  let p=buildNpcTemplate(model,level).profile;
  if(p.format!==2)p={...p,format:2,styles:[p.style],subclass:null,magic:{},speed:30,ammunition:0,skills:{}};
  const saves=[...CLASS_RULES[p.class].saves,...(p.class==='rogue'&&level>=15?['wis']:[]),...(p.class==='monk'&&level>=14?['str','dex','con','int','wis','cha']:[])];
  const walk=30+(p.class==='monk'?(level>=18?30:level>=14?25:level>=10?20:level>=6?15:level>=2?10:0):p.class==='barbarian'&&level>=5?10:0);
  const items=[{_id:'class',name:p.class,type:'class',system:{identifier:p.class,levels:level,source:{rules:'2014'}}}];
  if(p.subclass)items.push({_id:'subclass',name:p.subclass,type:'subclass',system:{identifier:({'berserker':'path-of-the-berserker','open-hand':'way-of-the-open-hand','evocation':'school-of-evocation'}[p.subclass]||p.subclass),classIdentifier:p.class,source:{rules:'2014'}}});
  if(p.class==='sorcerer')for(const id of p.choices.metamagic)items.push({_id:`feat-${id}`,name:id,type:'feat',system:{identifier:id,source:{rules:'2014'}}});
  if(p.class==='warlock')for(const id of [...p.choices.invocations,...(level>=3?[`pact-of-the-${p.choices.pact}`]:[])])items.push({_id:`feat-${id}`,name:id,type:'feat',system:{identifier:id,source:{rules:'2014'}}});
  const weapon=(key,id)=>{
    const spec=WEAPONS[key];items.push({_id:id,name:key,type:'weapon',system:{identifier:key,equipped:true,magicalBonus:'0',quantity:1,
      properties:[...spec[3].map(p=>({ranged:null,finesse:'fin',light:'lgt',heavy:'hvy',twoHanded:'two',reach:'rch',ammunition:'amm',loading:'lod',thrown:'thr'})[p]).filter(Boolean),...(spec[4]?['ver']:[])],
      damage:{base:{number:spec[0],denomination:spec[1],types:[spec[2]]},...(spec[4]?{versatile:`1d${spec[4]}`}:{})},...(spec[5]?{range:{value:spec[5],long:spec[6],units:'ft'}}:{})}});
  };
  if(p.weapon!=='unarmed')weapon(p.weapon,'weapon');if(p.offhand)weapon(p.offhand,'offhand');
  if(p.armor!=='none')items.push({_id:'armor',name:p.armor,type:'equipment',system:{identifier:p.armor,equipped:true,armor:{value:ARMOR[p.armor][0],dex:ARMOR[p.armor][1]}}});
  if(p.shield)items.push({_id:'shield',name:'Shield',type:'equipment',system:{identifier:'shield',equipped:true,armor:{value:2}}});
  if(p.ammunition)items.push({_id:'ammo',name:'Ammunition',type:'consumable',system:{identifier:p.weapon.includes('crossbow')?'crossbow-bolts':'arrows',quantity:p.ammunition}});
  let spellSlots={};
  if(Object.hasOwn(CASTERS,p.class)){
    const r=spellResources(p.class,level);spellSlots=Object.fromEntries(r.slots.slice(1).map((max,i)=>[`spell${i+1}`,{max,value:max}]));
    if(r.pact)spellSlots.pact={max:r.pact.uses,value:r.pact.uses,level:r.pact.level};
    items.push({_id:'focus',name:p.hasHolySymbol?'Holy Symbol':'Component Pouch',type:'equipment',system:{identifier:p.hasHolySymbol?'holy-symbol':'component-pouch',quantity:1}});
    for(const id of p.spells){const s=SRD_SPELLS[id];items.push({_id:`spell-${id}`,name:s.name,type:'spell',system:{identifier:id,source:{rules:'2014'},level:s.level,school:s.school,properties:s.components,activation:s.activation,range:s.range,activities:structuredClone(s.activities),preparation:{mode:'prepared',prepared:true}},effects:structuredClone(s.effects)});}
  }
  return {profile:p,character:{id:'synthetic',name:p.name,level,active:true,arena_source:{combatSchema:2,combatFlags:{},systemId:'dnd5e',systemVersion:'5.3.2',foundryVersion:'14.360',
    system:{abilities:Object.fromEntries(Object.entries(p.abilities).map(([k,value])=>[k,{value,proficient:saves.includes(k)?1:0}])),skills:Object.fromEntries(Object.entries(p.skills||{}).map(([k,value])=>[k,{value}])),attributes:{hp:{max:p.maxHp},ac:{value:armorClass(p)},prof:proficiency(level),movement:{walk,units:'ft'}},traits:{},bonuses:{},spells:spellSlots},items,statuses:[],effects:[]}},
    selection:{rules:'SRD-5.1-2014',engineVersion:'arena-2.0.0',weaponItemId:p.weapon==='unarmed'?'unarmed':'weapon',offhandItemId:p.offhand?'offhand':null,armorItemId:p.armor!=='none'?'armor':null,shieldItemId:p.shield?'shield':null,style:p.styles[0]||'defense',secondaryStyle:p.styles[1]||null,twoHanded:p.twoHanded,...(Object.hasOwn(CASTERS,p.class)?{focusItemId:'focus',classChoices:p.choices}:{})}};
}
