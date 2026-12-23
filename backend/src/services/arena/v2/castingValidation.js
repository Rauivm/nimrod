import {arenaError} from '../catalog.js';
import {CASTERS,spellResources} from './spellProgression.js';
import {spellSpec} from './spellCatalog.js';
import {alwaysPrepared,expandedList} from './expandedSpells.js';
import {validateClassChoices} from './classChoices.js';
import {invocationSpells} from './invocations.js';
const mod=n=>Math.floor((n-10)/2);
const cantripCount={bard:[2,3,4],cleric:[3,4,5],druid:[2,3,4],sorcerer:[4,5,6],warlock:[2,3,4],wizard:[3,4,5],paladin:[0,0,0],ranger:[0,0,0]};
const known={bard:[4,5,6,7,8,9,10,11,12,14,15,15,16,18,19,19,20,22,22,22],sorcerer:[2,3,4,5,6,7,8,9,10,11,12,12,13,13,14,14,15,15,15,15],warlock:[2,3,4,5,6,7,8,9,10,10,11,11,12,12,13,13,14,14,15,15],ranger:[0,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11]};
export function castingLimits(p){
  const ability=CASTERS[p.class],progression=spellResources(p.class,p.level);
  const maximum=progression.pact?.level||progression.slots.reduce((n,uses,i)=>uses?i:n,0);
  let prepared=known[p.class]?.[p.level-1]??Math.max(1,(p.class==='paladin'?Math.floor(p.level/2):p.level)+mod(p.abilities[ability]));
  if(!maximum)prepared=0;
  return {maximum,prepared,cantrips:cantripCount[p.class][p.level>=10?2:p.level>=4?1:0]+(p.class==='druid'&&p.level>=2?1:0)};
}
function wizardChoices(p,choices){
  for(const [key,at,count,levels] of [['spellMastery',18,2,[1,2]],['signatureSpells',20,2,[3,3]]]){
    if(p.level<at){if(choices[key]?.length)throw arenaError(`Escolha ${key} antes do nível ${at}.`);continue;}
    const ids=choices[key];if(!Array.isArray(ids)||ids.length!==count||new Set(ids).size!==count)throw arenaError(`Escolha ${count} magias para ${key}.`);
    const selected=ids.map(spellSpec);if(selected.some((s,i)=>s.level!==levels[i]||!s.classes.includes('wizard')))throw arenaError(`Magias inválidas para ${key}.`);
  }
}
export function validateCasting(p){
  const spells=p.spells||[],choices=structuredClone(p.choices||{});
  if(!Array.isArray(spells)||spells.length>100||new Set(spells).size!==spells.length||spells.some(id=>typeof id!=='string'))throw arenaError('Seleção de magias inválida.');
  if(!Object.hasOwn(CASTERS,p.class)){if(spells.length)throw arenaError('Esta classe não possui Spellcasting.');return {spells:[],choices:{},hasFocus:false,materials:{}};}
  if(!choices||typeof choices!=='object'||Array.isArray(choices))throw arenaError('Escolhas de classe inválidas.');
  validateClassChoices(p,choices);
  if(choices.energyResistance&&!['acid','cold','fire','lightning','thunder'].includes(choices.energyResistance))throw arenaError('Resistência de energia inválida.');
  if(p.class==='wizard')wizardChoices(p,choices);
  const limits=castingLimits(p),specs=spells.map(spellSpec);
  const always=alwaysPrepared(p),expanded=expandedList(p),signature=p.class==='wizard'&&p.level>=20?choices.signatureSpells:[];
  const secrets=p.class==='bard'?Object.values(choices.magicalSecrets||{}).flat():[],lore=p.class==='bard'?(choices.magicalSecrets?.[6]||[]):[];
  const invoked=p.class==='warlock'?invocationSpells(choices):[],arcana=p.class==='warlock'?Object.values(choices.arcanum||{}):[],tome=p.class==='warlock'?(choices.tomeCantrips||[]):[];
  if([...invoked,...arcana,...tome].some(id=>!spells.includes(id)))throw arenaError('Inclua as magias/truques concedidos pelo pacto e invocações.');
  for(const [at,ids] of Object.entries(p.class==='bard'?choices.magicalSecrets||{}:{}))if(ids.some(id=>spellSpec(id).level>Math.min(9,Math.ceil(Number(at)/2))||!spells.includes(id)))throw arenaError('Segredo Mágico acima do círculo disponível no nível da escolha ou ausente da ficha.');
  if(always.some(id=>!spells.includes(id)))throw arenaError('Inclua todas as magias sempre preparadas da subclasse.');
  if(specs.some(s=>!s.classes.includes(p.class)&&![...always,...expanded,...secrets,...invoked,...tome].includes(s.id)||s.level>limits.maximum&&!arcana.includes(s.id)))throw arenaError('Magia fora da lista ou progressão da classe.');
  if(specs.filter(s=>s.level===0&&!secrets.includes(s.id)&&!tome.includes(s.id)).length>limits.cantrips||specs.filter(s=>(s.level>0||secrets.includes(s.id))&&![...signature,...always,...lore,...invoked,...arcana].includes(s.id)).length>limits.prepared)throw arenaError('Quantidade de magias/truques acima da progressão da classe.');
  if(typeof p.hasFocus!=='boolean')throw arenaError('Declare o foco/bolsa de componentes da ficha.');
  const materials=p.materials||{};
  if(!materials||typeof materials!=='object'||Array.isArray(materials)||Object.entries(materials).some(([id,n])=>!spells.includes(id)||!Number.isInteger(n)||n<0||n>100))throw arenaError('Componentes materiais inválidos.');
  if(p.focusOnShield&&(!p.hasFocus||!p.hasHolySymbol||!p.shield||!['cleric','paladin'].includes(p.class)))throw arenaError('Foco no escudo exige símbolo sagrado e escudo apropriados.');
  return {spells:[...spells],alwaysPrepared:always,choices,hasFocus:p.hasFocus,focusOnShield:!!p.focusOnShield,hasHolySymbol:!!p.hasHolySymbol,materials:structuredClone(materials)};
}
