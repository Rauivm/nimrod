import {arenaError} from '../catalog.js';
import {spell2024} from './spellCatalog.js';
const fail=message=>{throw arenaError(message);};
const unique=(v,allowed,max)=>Array.isArray(v)&&v.length<=max&&new Set(v).size===v.length&&v.every(x=>allowed.includes(x));
const schema={barbarian:['brutal'],bard:[],cleric:['order','strikes','intervention'],druid:['order','fury','land','forms','familiar'],fighter:[],monk:['unarmedType'],paladin:['steed'],ranger:['prey','defense'],rogue:['cunning','poisonersKit'],sorcerer:['element','metamagic','dragonCompanion'],warlock:['invocations','agonizing','repelling','resistance'],wizard:['mastery','signature','overchannel']};
export const METAMAGIC_2024=['empowered-spell','heightened-spell','quickened-spell','seeking-spell','subtle-spell'];
export const INVOCATIONS_2024={'armor-of-shadows':1,'eldritch-mind':1,'devils-sight':2,'agonizing-blast':2,'repelling-blast':2};
export function validateClassOptions2024(input,progression,spells){
  if(input==null)input={};if(typeof input!=='object'||Array.isArray(input))fail('Escolhas de classe inválidas.');
  const options=structuredClone(input),l=progression.levels;
  for(const [id,o]of Object.entries(options))if(!l[id]||!o||typeof o!=='object'||Array.isArray(o)||Object.keys(o).some(k=>!schema[id]?.includes(k)))fail(`Escolha de classe sem origem: ${id}.`);
  const list=(id,key,values,max,required=false)=>{const v=options[id]?.[key];if(v===undefined&&!required)return;if(!unique(v,values,max))fail(`Escolhas ${id}/${key} inválidas.`);};
  const choice=(id,key,values,required=false)=>{const v=options[id]?.[key];if(v===undefined&&!required)return;if(!values.includes(v))fail(`Confirme ${id}/${key} entre as escolhas oficiais suportadas.`);};
  list('barbarian','brutal',['hamstring','forceful'],l.barbarian>=17?2:l.barbarian>=9?1:0);
  choice('cleric','order',['protector','thaumaturge'],!!l.cleric);choice('cleric','strikes',['divine-strike','potent-spellcasting'],l.cleric>=7);
  const sub=(id,key)=>progression.classes.some(c=>c.id===id&&c.subclass===key&&c.level>=3);
  choice('druid','order',['warden','magician'],!!l.druid);choice('druid','fury',['primal-strike','potent-spellcasting'],l.druid>=7);choice('druid','land',['arid','polar','temperate','tropical'],sub('druid','land'));
  list('druid','forms',['wolf','brown-bear','eagle'],l.druid>=8?8:l.druid>=4?6:4);
  choice('druid','familiar',['owl']);if(options.druid?.familiar&&l.druid<2)fail('Wild Companion exige Druida 2.');
  for(const [id,key,at]of [['paladin','steed',5],['sorcerer','dragonCompanion',18]])if(options[id]?.[key]!==undefined&&(typeof options[id][key]!=='boolean'||l[id]<at))fail(`Capacidade ${key} exige ${id} ${at}.`);
  if(options.druid?.forms?.some(id=>id==='brown-bear'&&l.druid<8||id==='eagle'&&l.druid<8))fail('Forma selvagem indisponível para o nível da classe.');
  choice('monk','unarmedType',['bludgeoning',...l.monk>=6?['force']:[]]);
  choice('ranger','prey',['colossus-slayer','horde-breaker'],sub('ranger','hunter'));choice('ranger','defense',['escape-the-horde','multiattack-defense'],sub('ranger','hunter')&&l.ranger>=7);
  list('rogue','cunning',l.rogue>=14?['trip','poison','daze','obscure','knock-out']:l.rogue>=5?['trip','poison']:[],l.rogue>=11?2:1);
  if(options.rogue?.poisonersKit!==undefined&&typeof options.rogue.poisonersKit!=='boolean'||options.rogue?.cunning?.includes('poison')&&!options.rogue.poisonersKit)fail('Poison exige evidência de um Poisoner’s Kit.');
  choice('sorcerer','element',['acid','cold','fire','lightning','poison'],sub('sorcerer','draconic')&&l.sorcerer>=6);list('sorcerer','metamagic',METAMAGIC_2024,l.sorcerer>=17?6:l.sorcerer>=10?4:l.sorcerer>=2?2:0);
  list('warlock','invocations',Object.keys(INVOCATIONS_2024),l.warlock>=18?10:l.warlock>=15?9:l.warlock>=12?8:l.warlock>=9?7:l.warlock>=7?6:l.warlock>=5?5:l.warlock>=2?3:1);
  if(options.warlock?.invocations?.some(id=>INVOCATIONS_2024[id]>l.warlock))fail('Pré-requisito de invocação não atendido.');
  list('warlock','agonizing',spells.filter(e=>e.classId==='warlock'&&spell2024(e.id).level===0&&['attack','save'].includes(spell2024(e.id).kind)).map(e=>e.id),1);
  list('warlock','repelling',spells.filter(e=>e.classId==='warlock'&&spell2024(e.id).level===0&&spell2024(e.id).kind==='attack').map(e=>e.id),1);
  for(const [feature,key]of [['agonizing-blast','agonizing'],['repelling-blast','repelling']])if(options.warlock?.invocations?.includes(feature)&&options.warlock[key]?.length!==1||!options.warlock?.invocations?.includes(feature)&&options.warlock?.[key]?.length)fail(`Confirme o truque escolhido para ${feature}.`);
  choice('warlock','resistance',['acid','bludgeoning','cold','fire','lightning','necrotic','piercing','poison','psychic','radiant','slashing','thunder'],sub('warlock','fiend')&&l.warlock>=10);
  if(options.warlock?.resistance&&!(l.warlock>=10&&progression.classes.some(c=>c.id==='warlock'&&c.subclass==='fiend')))fail('Fiendish Resilience exige Fiend 10 e não admite Force.');
  const wizard=options.wizard||{};
  for(const [key,at,levels]of [['mastery',18,[1,2]],['signature',20,[3,3]]])if(wizard[key]!==undefined){
    if(l.wizard<at||!Array.isArray(wizard[key])||wizard[key].length!==2||new Set(wizard[key]).size!==2)fail(`Escolhas ${key} exigem nível ${at} e dois feitiços.`);
    const chosen=wizard[key].map(id=>{if(!spells.some(e=>e.id===id&&e.classId==='wizard'))fail('A escolha deve estar na preparação oficial de Mago.');return spell2024(id);});
    if(chosen.some((s,i)=>s.level!==levels[i]||key==='mastery'&&s.activation!=='action'))fail('Nível/tempo de conjuração incompatível com a capacidade de Mago.');
  }
  if(wizard.overchannel!==undefined&&(typeof wizard.overchannel!=='boolean'||l.wizard<14))fail('Overchannel exige Mago 14.');
  if(options.cleric?.intervention!==undefined){const s=spell2024(options.cleric.intervention);if(l.cleric<10||s.level>5||s.activation==='reaction'||!s.classes.includes('cleric'))fail('Divine Intervention exige magia de Clérigo até nível 5 sem reação.');}
  return options;
}
