import {validateProfile2024} from './profile.js';
import {RULES_2024,hitPoints2024} from './progression.js';
import {masteryGrants,basicArmorClass2024} from './equipment.js';
import {arenaError,modifier,STRATEGIES} from '../catalog.js';
import {CLASS_SUBCLASSES_2024} from './classCatalog.js';
export const NPC_TEMPLATE_2024={id:'fighter-champion-2024',name:'Campeão · 2024',class:'fighter',levels:Array.from({length:20},(_,i)=>i+1),strategy:'balanced',rules:RULES_2024};
const names={barbarian:'Berserker',bard:'Bardo do Conhecimento',cleric:'Clérigo da Vida',druid:'Druida da Terra',monk:'Monge da Mão Aberta',paladin:'Paladino da Devoção',ranger:'Patrulheiro Caçador',rogue:'Ladino Ladrão',sorcerer:'Feiticeiro Dracônico',warlock:'Bruxo do Corruptor',wizard:'Mago Evocador'};
export const NPC_TEMPLATES_2024=[NPC_TEMPLATE_2024,...Object.entries(names).map(([id,name])=>({id:`${id}-${CLASS_SUBCLASSES_2024[id][0]}-2024`,name:`${name} · 2024`,class:id,levels:Array.from({length:20},(_,i)=>i+1),strategy:'balanced',rules:RULES_2024}))];
export function buildNpc2024(id,level,{strategy='balanced'}={}){
  const template=NPC_TEMPLATES_2024.find(t=>t.id===id);
  if(!template||!Number.isInteger(level)||level<1||level>20||!STRATEGIES.includes(strategy))throw arenaError('Modelo/nível/estratégia 2024 sem validação.');
  if(id!==NPC_TEMPLATE_2024.id)return buildClassNpc2024(template,level,strategy);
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
function buildClassNpc2024(template,level,strategy){
  const id=template.class,primary={barbarian:'str',bard:'cha',cleric:'wis',druid:'wis',monk:'dex',paladin:'str',ranger:'dex',rogue:'dex',sorcerer:'cha',warlock:'cha',wizard:'int'}[id];
  const order=[primary,...id==='monk'||id==='ranger'?['wis','con']:['dex','con'],...['str','dex','con','int','wis','cha'].filter(k=>k!==primary)];
  const keys=[...new Set(order)],abilities=Object.fromEntries(keys.map((k,i)=>[k,[15,14,13,12,10,8][i]]));
  // Standard array, Soldier (+2 STR or DEX, +1 CON), Human Tough. Casting
  // ability is never fabricated as a background benefit Soldier cannot grant.
  abilities[['str','dex'].includes(primary)?primary:'dex']+=2;abilities.con++;
  for(const at of id==='rogue'?[4,8,10,12,16]:[4,8,12,16])if(level>=at)for(let point=0;point<2;point++){const key=keys.find(k=>abilities[k]<20);abilities[key]++;}
  if(level===20&&id==='barbarian')for(const key of ['str','con'])abilities[key]=Math.min(25,abilities[key]+4);
  if(level===20&&id==='monk')for(const key of ['dex','wis'])abilities[key]=Math.min(25,abilities[key]+4);
  const subclass=level>=3?CLASS_SUBCLASSES_2024[id][0]:null,classes=[{id,rules:'2024',level,subclass,hitPoints:Object.fromEntries(Array.from({length:level},(_,i)=>[i+1,i?'avg':'max']))}],classOptions={},spells=[];
  const add=(spell,at=1,arcanum=false)=>{if(level>=at)spells.push({id:spell,classId:id,...arcanum?{arcanum:true}:{}});};
  const armor=['barbarian','monk','sorcerer','wizard'].includes(id)?'none':id==='paladin'?'chain-mail':id==='cleric'?'chain-shirt':id==='druid'?'hide':'leather',shield=['cleric','druid','paladin'].includes(id);
  const weapon=id==='barbarian'?'greataxe':id==='paladin'?'longsword':id==='cleric'?'mace':id==='monk'?'unarmed':id==='druid'?'quarterstaff':'dagger';
  if(id==='cleric'){classOptions.cleric={order:'thaumaturge',...level>=7?{strikes:'potent-spellcasting'}:{}};add('sacred-flame');add('guiding-bolt');add('healing-word');add('heal',11);}
  if(id==='druid'){classOptions.druid={order:'warden',land:'arid',forms:level>=2?['wolf']:[],...level>=7?{fury:'potent-spellcasting'}:{}};add('starry-wisp');add('cure-wounds');add('blight',7);add('heal',11);}
  if(id==='bard'){add('vicious-mockery');add('healing-word');add('hold-person',3);add('power-word-kill',20);add('power-word-heal',20);}
  if(id==='sorcerer'){classOptions.sorcerer={metamagic:level>=2?['empowered-spell','quickened-spell']:[],...level>=6?{element:'fire'}:{}};add('fire-bolt');add('burning-hands');add('shield');add('scorching-ray',3);add('fireball',5);add('cone-of-cold',9);add('meteor-swarm',17);}
  if(id==='warlock'){classOptions.warlock={invocations:level>=2?['eldritch-mind','agonizing-blast','devils-sight']:['eldritch-mind'],...level>=2?{agonizing:['eldritch-blast']}:{},...level>=10?{resistance:'fire'}:{}};add('eldritch-blast');add('hex');add('hellish-rebuke');add('hold-person',3);add('hold-monster',9);add('finger-of-death',13,true);add('power-word-kill',17,true);}
  if(id==='wizard'){add('fire-bolt');add('magic-missile');add('mage-armor');add('shield');add('scorching-ray',3);add('fireball',5);add('lightning-bolt',5);add('meteor-swarm',17);classOptions.wizard={...level>=18?{mastery:['magic-missile','scorching-ray']}:{},...level>=20?{signature:['fireball','lightning-bolt']}:{}};}
  if(id==='ranger')classOptions.ranger={prey:'colossus-slayer',...level>=7?{defense:'multiattack-defense'}:{}};
  if(id==='monk'&&level>=6)classOptions.monk={unarmedType:'force'};
  const styles=['paladin','ranger'].includes(id)&&level>=2?['dueling']:[],feats=['tough','savage-attacker',...level>=19?['alert']:[]];
  const masteryChoices=id==='barbarian'?['greataxe','handaxe','javelin','greatsword']:id==='rogue'?['dagger','shortbow']:id==='paladin'?['longsword','javelin']:id==='ranger'?['dagger','longbow']:[];
  const masteries=masteryChoices.slice(0,masteryGrants(classes)[0]?.count||0);
  const profile={format:3,rules:RULES_2024,name:`${template.name} · Nível ${level}`,classes,level,primaryClassId:id,abilities,classOptions,spells,
    castingEquipment:Object.fromEntries(['bard','cleric','druid','paladin','ranger','sorcerer','warlock','wizard'].includes(id)?[[id,true]]:[]),
    maxHp:hitPoints2024(classes,modifier(abilities.con),{bonusPerLevel:2,flatBonus:id==='sorcerer'&&level>=3?level:0}),styles,feats,species:{id:'human',rules:'2024',book:'PHB 2024',size:'med'},armor,acMode:id==='barbarian'?'barbarian':id==='monk'?'monk':id==='sorcerer'&&level>=3?'draconic':'ordinary',weapon,offhand:null,shield,twoHanded:id==='barbarian',magic:{},
    conditions:[],exhaustion:0,resistances:[],immunities:[],vulnerabilities:[],speed:30,skills:{ath:1,itm:1},arsenal:[weapon,...weapon!=='unarmed'?['unarmed']:[]],weaponQuantities:{[weapon]:1,unarmed:1},weaponMagic:{[weapon]:0},masteries,ammunitionPools:{},consumables:{},effects:[],unsupported:[]};
  profile.sourceAc=basicArmorClass2024(profile);
  return {name:profile.name,profile:validateProfile2024(profile),strategy,categories:[Math.ceil(level/2)],templateKey:`srd-2024-v1:${template.id}:${level}`};
}
