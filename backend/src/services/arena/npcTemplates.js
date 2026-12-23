import {RULES_VERSION,STRATEGIES,validateProfile,arenaError,modifier} from './catalog.js';
import {validateProfile as validateV2,CLASS_RULES} from './v2/rules.js';
import {CASTERS} from './v2/spellProgression.js';
import {npcCasting} from './npcCasting.js';
import {NPC_TEMPLATES_2024,buildNpc2024} from './rules2024/npcTemplates.js';

// Rules and standard-array progression: docs/rules/SRD-5.1-ATTRIBUTION.md.
// Templates are declarative loadouts, never a separate NPC combat engine.
const templates=[
  {id:'fighter-bulwark',name:'Guardião',class:'fighter',weapon:'longsword',armor:'chain-mail',shield:true,twoHanded:false,style:'defense',strategy:'defensive'},
  {id:'fighter-duelist',name:'Duelista',class:'fighter',weapon:'rapier',armor:'chain-mail',shield:true,twoHanded:false,style:'dueling',strategy:'balanced'},
  {id:'fighter-greatweapon',name:'Carrasco',class:'fighter',weapon:'greatsword',armor:'chain-mail',shield:false,twoHanded:true,style:'great-weapon-fighting',strategy:'aggressive'},
  {id:'fighter-twinblade',name:'Lâminas Gêmeas',class:'fighter',weapon:'shortsword',offhand:'shortsword',armor:'chain-mail',shield:false,twoHanded:false,style:'two-weapon-fighting',strategy:'aggressive'},
  {id:'barbarian-berserker',name:'Berserker',class:'barbarian',weapon:'greataxe',armor:'none',shield:false,twoHanded:true,strategy:'aggressive'},
  {id:'barbarian-warden',name:'Sentinela Selvagem',class:'barbarian',weapon:'battleaxe',armor:'breastplate',shield:true,twoHanded:false,strategy:'defensive'},
  {id:'rogue-duelist',name:'Lâmina Silenciosa',class:'rogue',weapon:'rapier',armor:'studded-leather',shield:false,twoHanded:false,strategy:'balanced'},
  {id:'rogue-archer',name:'Sombra do Arco',class:'rogue',weapon:'shortbow',armor:'studded-leather',shield:false,twoHanded:true,strategy:'defensive',ammunition:40},
  {id:'monk-staff',name:'Guardião do Caminho',class:'monk',weapon:'quarterstaff',armor:'none',shield:false,twoHanded:true,strategy:'balanced'},
  {id:'monk-openhand',name:'Punho do Amanhecer',class:'monk',weapon:'unarmed',armor:'none',shield:false,twoHanded:false,strategy:'aggressive'},
  {id:'wizard-evoker',name:'Evocador da Torre',class:'wizard',weapon:'quarterstaff',armor:'none',shield:false,twoHanded:true,strategy:'aggressive'},
  {id:'wizard-guardian',name:'Guardião Arcano',class:'wizard',weapon:'dagger',armor:'none',shield:false,twoHanded:false,strategy:'defensive'},
  {id:'cleric-life',name:'Guardião da Vida',class:'cleric',weapon:'mace',armor:'chain-mail',shield:true,twoHanded:false,strategy:'balanced'},
  {id:'cleric-radiance',name:'Arauto Radiante',class:'cleric',weapon:'quarterstaff',armor:'chain-mail',shield:true,twoHanded:false,strategy:'aggressive'},
  {id:'paladin-devotion',name:'Cavaleiro da Devoção',class:'paladin',weapon:'longsword',armor:'chain-mail',shield:true,twoHanded:false,style:'dueling',strategy:'balanced'},
  {id:'paladin-avenger',name:'Lâmina Sagrada',class:'paladin',weapon:'greatsword',armor:'chain-mail',shield:false,twoHanded:true,style:'great-weapon-fighting',strategy:'aggressive'},
  {id:'ranger-hunter',name:'Caçador das Trilhas',class:'ranger',weapon:'longbow',armor:'studded-leather',shield:false,twoHanded:true,style:'archery',strategy:'balanced',ammunition:60},
  {id:'ranger-twinblade',name:'Lâminas da Floresta',class:'ranger',weapon:'shortsword',offhand:'shortsword',armor:'studded-leather',shield:false,twoHanded:false,style:'two-weapon-fighting',strategy:'aggressive'},
  {id:'bard-lore',name:'Cronista da Arena',class:'bard',weapon:'rapier',armor:'studded-leather',shield:false,twoHanded:false,strategy:'balanced'},
  {id:'bard-satirist',name:'Menestrel das Lâminas',class:'bard',weapon:'dagger',armor:'leather',shield:false,twoHanded:false,strategy:'defensive'},
  {id:'sorcerer-draconic',name:'Herdeiro da Chama',class:'sorcerer',weapon:'quarterstaff',armor:'none',shield:false,twoHanded:true,strategy:'aggressive'},
  {id:'sorcerer-warder',name:'Escama Arcana',class:'sorcerer',weapon:'dagger',armor:'none',shield:false,twoHanded:false,strategy:'defensive'},
  {id:'warlock-fiend',name:'Escriba do Corruptor',class:'warlock',pact:'tome',weapon:'quarterstaff',armor:'leather',shield:false,twoHanded:true,strategy:'balanced'},
  {id:'warlock-blade',name:'Lâmina do Pacto',class:'warlock',pact:'blade',weapon:'greatsword',armor:'leather',shield:false,twoHanded:true,strategy:'aggressive'},
  {id:'druid-arctic',name:'Guardião do Inverno',class:'druid',weapon:'quarterstaff',armor:'leather',shield:false,twoHanded:true,strategy:'balanced'},
  {id:'druid-shaper',name:'Presa Selvagem',class:'druid',weapon:'scimitar',armor:'hide',shield:true,twoHanded:false,strategy:'aggressive'},
];
export function templateCatalog({include2024=false}={}) {
  return [...templates.map(t=>({id:t.id,name:t.name,class:t.class,levels:Array.from({length:20},(_,i)=>i+1),strategy:t.strategy,rules:RULES_VERSION})),...(include2024?structuredClone(NPC_TEMPLATES_2024):[])];
}
export function buildNpcTemplate(id,level,{strategy}={}) {
  if(NPC_TEMPLATES_2024.some(t=>t.id===id))return buildNpc2024(id,level,{strategy});
  const t=templates.find(t=>t.id===id);
  if(!t || !Number.isInteger(level) || level<1 || level>20)throw arenaError('Modelo/nível ainda não validado pelo motor de combate.');
  if(strategy!==undefined && !STRATEGIES.includes(strategy))throw arenaError('Estratégia inválida.');
  // Standard array [15,13,14,8,10,12], human +1 to every score.
  const abilities=t.class==='druid'?{str:11,dex:14,con:15,int:13,wis:16,cha:9}:t.pact==='blade'?{str:16,dex:14,con:13,int:9,wis:11,cha:15}:['bard','sorcerer','warlock'].includes(t.class)?{str:9,dex:15,con:14,int:13,wis:11,cha:16}:t.class==='ranger'?{str:13,dex:16,con:14,int:11,wis:15,cha:9}:t.class==='paladin'?{str:16,dex:11,con:14,int:9,wis:13,cha:15}:t.class==='cleric'?{str:13,dex:11,con:15,int:9,wis:16,cha:14}:t.class==='wizard'?{str:9,dex:15,con:14,int:16,wis:13,cha:11}:t.class==='monk'?{str:13,dex:16,con:14,int:11,wis:15,cha:9}:t.class==='rogue'?{str:11,dex:16,con:15,int:14,wis:13,cha:9}:{str:16,dex:14,con:15,int:9,wis:11,cha:13};
  for(const at of CLASS_RULES[t.class].asi)if(level>=at)for(let point=0;point<2;point++){
    const order=t.class==='druid'?['wis','con','dex','int','str','cha']:t.pact==='blade'?['str','cha','con','dex','wis','int']:['bard','sorcerer','warlock'].includes(t.class)?['cha','con','dex','int','wis','str']:t.class==='paladin'?['str','cha','con','wis','dex','int']:t.class==='cleric'?['wis','con','str','dex','cha','int']:t.class==='wizard'?['int','con','dex','wis','cha','str']:['monk','ranger'].includes(t.class)?['dex','wis','con','str','int','cha']:t.class==='rogue'?['dex','con','wis','int','cha','str']:['str','con','dex','wis','cha','int'];
    const key=order.find(k=>abilities[k]<20);abilities[key]++;
  }
  if(t.class==='barbarian'&&level===20){abilities.str+=4;abilities.con+=4;}
  const name=`${t.name} · Nível ${level}`;
  const weapon=t.pact==='blade'&&level<3?'quarterstaff':t.weapon,armor=t.class==='warlock'&&level>=7?'none':t.armor;
  const base={rules:RULES_VERSION,class:t.class,level,name,abilities,
    maxHp:CLASS_RULES[t.class].hitDie+modifier(abilities.con)+(level-1)*(CLASS_RULES[t.class].hitDie/2+1+modifier(abilities.con))+(CLASS_RULES[t.class].extraHpPerLevel||0)*level,
    weapon,offhand:t.offhand || null,armor,shield:t.shield,twoHanded:t.twoHanded,style:t.style,
    resistances:[],vulnerabilities:[],immunities:[],conditions:[],unsupported:[]};
  const profile=level<=2&&t.class==='fighter'?validateProfile(base):validateV2({...base,format:2,subclass:level>=CLASS_RULES[t.class].subclassAt?CLASS_RULES[t.class].subclasses[0]:null,styles:t.class==='fighter'?[t.style,...(level>=10?[t.style==='defense'?'dueling':'defense']:[])]:['paladin','ranger'].includes(t.class)&&level>=2?[t.style]:[],magic:{},speed:30,ammunition:t.ammunition||0,skills:t.class==='rogue'?{acr:2,ste:2,prc:1,ath:1}: {ath:1,prc:1},...(Object.hasOwn(CASTERS,t.class)?npcCasting(t.class,level,abilities,{pact:t.pact,weapon}):{})});
  return {name,profile,strategy:strategy || t.strategy,categories:[Math.ceil(level/2)],templateKey:`srd-2014-v1:${id}:${level}`};
}
export function previewNpcBatch({templateIds,levels,strategy}) {
  if(!Array.isArray(templateIds)||!templateIds.length||templateIds.length>38||new Set(templateIds).size!==templateIds.length
    ||!Array.isArray(levels)||!levels.length||levels.length>20||new Set(levels).size!==levels.length)throw arenaError('Selecione modelos e níveis sem repetições.');
  if(templateIds.length*levels.length>760)throw arenaError('Lote acima de 760 gladiadores.');
  return templateIds.flatMap(id=>levels.map(level=>buildNpcTemplate(id,level,{strategy})));
}
