import {ARMOR,WEAPONS as LEGACY_WEAPONS,DAMAGE_TYPES,RULES_VERSION,arenaError,modifier} from '../catalog.js';
import {validateCasting} from './castingValidation.js';

export const ENGINE_VERSION='arena-2.0.0';
export {ARMOR,DAMAGE_TYPES,RULES_VERSION,modifier};
// [dice, sides, type, properties, versatile, normal range, long range]
export const WEAPONS={...LEGACY_WEAPONS,
  unarmed:[0,0,'bludgeoning',[],null,null,null,1],
  glaive:[1,10,'slashing',['heavy','twoHanded','reach']],halberd:[1,10,'slashing',['heavy','twoHanded','reach']],
  pike:[1,10,'piercing',['heavy','twoHanded','reach']],whip:[1,4,'slashing',['finesse','reach']],
  'light-crossbow':[1,8,'piercing',['ranged','twoHanded','loading','ammunition'],null,80,320],
  shortbow:[1,6,'piercing',['ranged','twoHanded','ammunition'],null,80,320],
  longbow:[1,8,'piercing',['ranged','heavy','twoHanded','ammunition'],null,150,600],
  'heavy-crossbow':[1,10,'piercing',['ranged','heavy','twoHanded','loading','ammunition'],null,100,400],
  'hand-crossbow':[1,6,'piercing',['ranged','light','loading','ammunition'],null,30,120],
  sling:[1,4,'bludgeoning',['ranged','ammunition'],null,30,120],
  dart:[1,4,'piercing',['ranged','finesse','thrown'],null,20,60],
};
export const CONDITIONS=['blinded','deafened','frightened','grappled','incapacitated','invisible','paralyzed','petrified','poisoned','prone','restrained','stunned','unconscious'];
export const proficiency=level=>2+Math.floor((level-1)/4);
const scoreKeys=['str','dex','con','int','wis','cha'];
export const CLASS_RULES={
  fighter:{hitDie:10,saves:['str','con'],asi:[4,6,8,12,14,16,19],subclassAt:3,subclasses:['champion'],validated:true},
  barbarian:{hitDie:12,saves:['str','con'],asi:[4,8,12,16,19],subclassAt:3,subclasses:['berserker'],unarmored:'con',validated:true},
  bard:{hitDie:8,saves:['dex','cha'],asi:[4,8,12,16,19],subclassAt:3,subclasses:['lore'],validated:true},
  cleric:{hitDie:8,saves:['wis','cha'],asi:[4,8,12,16,19],subclassAt:1,subclasses:['life'],validated:true},
  druid:{hitDie:8,saves:['int','wis'],asi:[4,8,12,16,19],subclassAt:2,subclasses:['land'],validated:true},
  monk:{hitDie:8,saves:['str','dex'],asi:[4,8,12,16,19],subclassAt:3,subclasses:['open-hand'],unarmored:'wis',validated:true},
  paladin:{hitDie:10,saves:['wis','cha'],asi:[4,8,12,16,19],subclassAt:3,subclasses:['devotion'],validated:true},
  ranger:{hitDie:10,saves:['str','dex'],asi:[4,8,12,16,19],subclassAt:3,subclasses:['hunter'],validated:true},
  rogue:{hitDie:8,saves:['dex','int'],asi:[4,8,10,12,16,19],subclassAt:3,subclasses:['thief'],validated:true},
  sorcerer:{hitDie:6,saves:['con','cha'],asi:[4,8,12,16,19],subclassAt:1,subclasses:['draconic'],baseUnarmored:13,extraHpPerLevel:1,validated:true},
  warlock:{hitDie:8,saves:['wis','cha'],asi:[4,8,12,16,19],subclassAt:1,subclasses:['fiend'],validated:true},
  wizard:{hitDie:6,saves:['int','wis'],asi:[4,8,12,16,19],subclassAt:2,subclasses:['evocation'],validated:true},
};
export function coverage() {
  return Object.entries(CLASS_RULES).map(([id,c])=>({id,levels:c.validated?Array.from({length:20},(_,i)=>i+1):[],subclasses:c.validated?c.subclasses:[],
    status:c.validated?'validated':'pending',reason:c.validated?null:'Capacidades de combate ainda em implementação; elegibilidade bloqueada.'}));
}
const styles=['defense','dueling','great-weapon-fighting','two-weapon-fighting','archery','protection'];
const integer=(value,min,max)=>Number.isInteger(value)&&value>=min&&value<=max;
function strings(value,allowed){return Array.isArray(value)&&new Set(value).size===value.length&&value.every(v=>allowed.includes(v));}
export function validateProfile(p,{legacyTraits=false}={}) {
  if(!p || p.format!==2)throw arenaError('Formato de ficha de combate v2 ausente.');
  const c=CLASS_RULES[p.class];
  if(!c?.validated)throw arenaError(`Classe ${p.class || '(ausente)'} ainda não validada no motor v2.`);
  if(p.rules!==RULES_VERSION || !integer(p.level,1,20))throw arenaError('Regras 2014 e nível 1–20 obrigatórios.');
  if(p.level>=c.subclassAt?!c.subclasses.includes(p.subclass):p.subclass!=null)throw arenaError('Subclasse incompatível com a progressão ou ainda sem suporte.');
  if(typeof p.name!=='string'||!p.name.trim()||p.name.length>120)throw arenaError('Nome inválido.');
  if(scoreKeys.some(k=>!integer(p.abilities?.[k],1,p.class==='barbarian'&&p.level===20&&['str','con'].includes(k)?24:20)))throw arenaError('Atributos inválidos.');
  const gainedPoints=2*c.asi.filter(at=>p.level>=at).length;
  const requiredPoints=scoreKeys.reduce((sum,key)=>sum+Math.max(0,p.abilities[key]-19-(p.class==='barbarian'&&p.level===20&&['str','con'].includes(key)?4:0)),0);
  if(!legacyTraits&&requiredPoints>gainedPoints)throw arenaError('Atributos acima do máximo inicial Humano e dos aumentos disponíveis neste nível.');
  const con=modifier(p.abilities.con),extra=(c.extraHpPerLevel||0)*p.level,minimum=Math.max(1,c.hitDie+con)+(p.level-1)*Math.max(1,1+con)+extra,maximum=p.level*Math.max(1,c.hitDie+con)+extra;
  if(!integer(p.maxHp,minimum,maximum))throw arenaError('PV fora dos dados de vida da classe.');
  if(!Object.hasOwn(ARMOR,p.armor)||!Object.hasOwn(WEAPONS,p.weapon))throw arenaError('Equipamento sem capacidade implementada.');
  if(p.class==='barbarian'&&ARMOR[p.armor][1]===0)throw arenaError('Armadura pesada sem proficiência ainda não habilitada para Bárbaro.');
  if(p.class==='rogue'&&(!['none','padded','leather','studded-leather'].includes(p.armor)||p.shield))throw arenaError('Armadura/escudo sem proficiência de Ladino ainda não habilitados.');
  if(p.class==='rogue'&&[p.weapon,p.offhand].filter(Boolean).some(w=>!['club','dagger','greatclub','handaxe','javelin','light-hammer','mace','quarterstaff','sickle','spear','light-crossbow','shortbow','sling','dart','hand-crossbow','longsword','rapier','shortsword'].includes(w)))throw arenaError('Arma sem proficiência do Ladino.');
  if(p.class==='monk'&&(p.armor!=='none'||p.shield))throw arenaError('Armadura/escudo sem proficiência do Monge ainda não habilitados.');
  if(p.class==='monk'&&[p.weapon,p.offhand].filter(Boolean).some(w=>!['unarmed','club','dagger','greatclub','handaxe','javelin','light-hammer','mace','quarterstaff','sickle','spear','light-crossbow','shortbow','sling','dart','shortsword'].includes(w)))throw arenaError('Arma sem proficiência do Monge.');
  if(['wizard','sorcerer'].includes(p.class)&&(p.armor!=='none'||p.shield||[p.weapon,p.offhand].filter(Boolean).some(w=>!['unarmed','dagger','dart','sling','quarterstaff','light-crossbow'].includes(w))))throw arenaError('Equipamento sem proficiência de Mago/Feiticeiro.');
  if(p.class==='cleric'&&[p.weapon,p.offhand].filter(Boolean).some(w=>!['unarmed','club','dagger','greatclub','handaxe','javelin','light-hammer','mace','quarterstaff','sickle','spear','light-crossbow','shortbow','sling','dart'].includes(w)))throw arenaError('Arma sem proficiência de Clérigo.');
  if(p.class==='ranger'&&ARMOR[p.armor][1]===0)throw arenaError('Armadura pesada sem proficiência de Patrulheiro.');
  if(p.class==='druid'&&(!['none','padded','leather','studded-leather','hide'].includes(p.armor)||[p.weapon,p.offhand].filter(Boolean).some(w=>!['unarmed','club','dagger','dart','javelin','mace','quarterstaff','scimitar','sickle','sling','spear'].includes(w))))throw arenaError('Equipamento fora das proficiências/armaduras não metálicas do Druida.');
  if(p.class==='bard'&&(!['none','padded','leather','studded-leather'].includes(p.armor)||p.shield||[p.weapon,p.offhand].filter(Boolean).some(w=>!['unarmed','club','dagger','greatclub','handaxe','javelin','light-hammer','mace','quarterstaff','sickle','spear','light-crossbow','shortbow','sling','dart','hand-crossbow','longsword','rapier','shortsword'].includes(w))))throw arenaError('Equipamento sem proficiência de Bardo.');
  if(typeof p.shield!=='boolean'||typeof p.twoHanded!=='boolean')throw arenaError('Empunhadura inválida.');
  const weapon=WEAPONS[p.weapon],properties=weapon[3];
  if(properties.includes('twoHanded')!==p.twoHanded && (!weapon[4] || !p.twoHanded))throw arenaError('Arma e empunhadura incompatíveis.');
  if(p.twoHanded&&(p.shield||p.offhand))throw arenaError('Duas mãos incompatíveis com escudo ou segunda arma.');
  if(p.offhand && (!Object.hasOwn(WEAPONS,p.offhand)||!properties.includes('light')||!WEAPONS[p.offhand][3].includes('light')||properties.includes('ranged')||WEAPONS[p.offhand][3].includes('ranged')||p.shield))throw arenaError('Duas armas exigem armas leves corpo a corpo e mãos livres.');
  // Ammunition weapons need a free hand to load, even a one-handed crossbow.
  if(properties.includes('ammunition') && p.shield)throw arenaError('Munição exige mão livre para carregar.');
  const count=p.class==='fighter'?(p.level>=10?2:1):['paladin','ranger'].includes(p.class)&&p.level>=2?1:0;
  if(!strings(p.styles,styles)||p.styles.length!==count)throw arenaError('Quantidade de estilos incompatível com a classe/subclasse.');
  if(p.class==='paladin'&&p.styles.some(s=>!['defense','dueling','great-weapon-fighting','protection'].includes(s)))throw arenaError('Estilo fora da lista de Paladino.');
  if(p.class==='ranger'&&p.styles.some(s=>!['defense','dueling','archery','two-weapon-fighting'].includes(s)))throw arenaError('Estilo fora da lista de Patrulheiro.');
  for(const key of ['resistances','immunities','vulnerabilities'])if(!strings(p[key],DAMAGE_TYPES))throw arenaError(`Traço ${key} inválido.`);
  if(!legacyTraits&&(p.resistances.length||p.vulnerabilities.length||p.immunities.some(type=>type!=='poison'||!['monk','druid'].includes(p.class)||p.level<10)))throw arenaError('Traços permanentes sem origem racial, equipamento ou capacidade de classe validada.');
  if(!strings(p.conditions,CONDITIONS))throw arenaError('Condição sem implementação.');
  if(p.unsupported?.length!==0||!Array.isArray(p.unsupported))throw arenaError(`Mecânicas pendentes: ${Array.isArray(p.unsupported)?p.unsupported.map(s=>String(s).slice(0,160)).join(', '):'não declaradas'}.`);
  if(p.feats?.length || p.classes?.length)throw arenaError('Talentos e multiclasse exigem capacidades adicionais ainda pendentes.');
  const casting=validateCasting(p);
  if(p.class==='warlock'&&(!['none','padded','leather','studded-leather'].includes(p.armor)||p.shield))throw arenaError('Armadura/escudo sem proficiência de Bruxo.');
  if(p.class==='warlock'&&casting.choices.pact==='blade'&&(p.weapon==='unarmed'||weapon[3].includes('ranged')))throw arenaError('Arma de pacto de 2014 deve ser uma arma corpo a corpo, não um ataque desarmado.');
  if(p.class==='warlock'&&casting.choices.pact!=='blade'&&[p.weapon,p.offhand].filter(Boolean).some(w=>!['unarmed','club','dagger','greatclub','handaxe','javelin','light-hammer','mace','quarterstaff','sickle','spear','light-crossbow','shortbow','sling','dart'].includes(w)))throw arenaError('Arma sem proficiência de Bruxo.');
  const magic=p.magic || {};
  if(Object.keys(magic).some(k=>!['weapon','offhand','armor','shield'].includes(k))||Object.values(magic).some(v=>!integer(v,0,3)))throw arenaError('Somente bônus mágicos literais de +0 a +3.');
  if(p.weapon==='unarmed'&&magic.weapon||!p.offhand&&magic.offhand||p.armor==='none'&&magic.armor||!p.shield&&magic.shield)throw arenaError('Bônus mágico sem equipamento correspondente.');
  if((p.speed??30)!==30||!integer(p.ammunition ?? 40,0,1000))throw arenaError('Deslocamento base Humano deve ser 30 pés; munição deve respeitar o limite.');
  const skills=p.skills||{};
  if(Object.keys(skills).some(k=>!['acr','ani','arc','ath','dec','his','ins','itm','inv','med','nat','prc','prf','per','rel','slt','ste','sur'].includes(k))||Object.values(skills).some(v=>![0,.5,1,2].includes(v)))throw arenaError('Proficiências de perícias inválidas.');
  const expertise=p.class==='rogue'?(p.level>=6?4:2):p.class==='bard'&&p.level>=3?(p.level>=10?4:2):0;
  const skillLimit=(p.class==='rogue'?6:['bard','ranger'].includes(p.class)?5:4)+(p.class==='warlock'&&casting.choices.invocations.includes('beguiling-influence')?2:0);
  if(Object.values(skills).some(v=>v===.5)||Object.values(skills).filter(v=>v===2).length>expertise||Object.values(skills).filter(v=>v>=1).length>skillLimit)throw arenaError('Proficiências/expertise acima dos recursos de classe e antecedente do Humano.');
  const grantedSkills=p.class==='warlock'&&casting.choices.invocations.includes('beguiling-influence')?{dec:Math.max(1,skills.dec||0),per:Math.max(1,skills.per||0)}:{};
  return {...Object.fromEntries(['format','rules','class','subclass','level','name','abilities','maxHp','styles','armor','weapon','offhand','shield','twoHanded','resistances','vulnerabilities','immunities','conditions','unsupported','magic','speed','ammunition','skills'].map(k=>[k,structuredClone(p[k] ?? ({magic:{},skills:{},speed:30,ammunition:40,offhand:null,subclass:null}[k]??null))])),...casting,skills:{...skills,...grantedSkills}};
}
export function armorClass(a,attacker=null) {
  const override=a.capabilities?.armorClass?.(a);
  const [armorBase,cap]=ARMOR[a.armor],base=a.armor==='none'?(CLASS_RULES[a.class].baseUnarmored||armorBase):armorBase,dex=modifier(a.abilities.dex);
  const native=override??base+(cap===0?0:cap===null?dex:Math.min(cap,dex))+(a.shield?2+(a.magic?.shield||0):0)
    +(a.armor==='none'&&CLASS_RULES[a.class].unarmored?modifier(a.abilities[CLASS_RULES[a.class].unarmored]):0)
    +(a.armor!=='none'?(a.magic?.armor||0)+(a.styles.includes('defense')?1:0):0);
  const alternative=a.armor==='none'?Math.max(0,...(a.effects||[]).map(e=>e.baseAc?e.baseAc+dex+(a.shield?2+(a.magic?.shield||0):0):0)):0;
  const bonuses=new Map();for(const e of a.effects||[])if(e.ac&&(e.attacker==null||e.attacker===attacker?.slot))bonuses.set(e.id,Math.max(bonuses.get(e.id)??-Infinity,e.ac));
  return Math.max(native,alternative)+[...bonuses.values()].reduce((n,v)=>n+v,0)+(a.capabilities?.coverBonus?.(a,attacker)||0);
}
export function fromLegacy(p) {
  return validateProfile({...p,format:2,subclass:null,styles:[p.style],magic:{},speed:30,ammunition:40},{legacyTraits:true});
}
