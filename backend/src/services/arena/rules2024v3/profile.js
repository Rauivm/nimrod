import {arenaError,DAMAGE_TYPES,ARMOR,modifier} from '../catalog.js';
import {RULES_2024,classProgression2024,hitPoints2024} from './progression.js';
import {WEAPONS_2024,basicArmorClass2024,validateMasteries,weaponTraining2024} from './equipment.js';
import {GEAR_2024} from './gear.js';
import {speciesSupported2024} from './species.js';
const integer=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
const strings=(v,list)=>Array.isArray(v)&&new Set(v).size===v.length&&v.every(x=>list.includes(x));
const fail=message=>{throw arenaError(message);};
export const SUPPORTED_FEATS_2024=['tough','savage-attacker','lucky','alert','skilled'];
export const SUPPORTED_STYLES_2024=['defense','dueling','great-weapon-fighting','two-weapon-fighting','archery'];
export function validateProfile2024(input){
  if(input?.format!==3||input.rules!==RULES_2024)fail('Projeção de combate 2024 v3 obrigatória.');
  if(typeof input.name!=='string'||!input.name.trim()||input.name.length>120)fail('Nome inválido.');
  const abilities=structuredClone(input.abilities);
  if(['str','dex','con','int','wis','cha'].some(k=>!integer(abilities?.[k],1,20)))fail('Atributos fora das capacidades de aumento implementadas.');
  const progression=classProgression2024(input.classes,{primaryClassId:input.primaryClassId,abilities});
  if(input.level!==progression.level)fail('Nível total diverge dos níveis individuais.');
  // Coverage gates describe complete class packs; numerical progressions alone
  // never authorize a class whose combat features have not been implemented.
  for(const c of progression.classes){
    if(c.id==='fighter'&&c.level>=3&&c.subclass!=='champion')fail(`Subclasse 2024 sem pacote de combate: fighter/${c.subclass||'ausente'}.`);
    if(c.id==='fighter')continue;
    if(c.id==='monk'&&c.level<=2)continue;
    fail(`Pacote de combate 2024 ainda pendente: ${c.id} ${c.level}.`);
  }
  if(!strings(input.feats,SUPPORTED_FEATS_2024))fail('Talento desconhecido ou duplicado.');
  if(!strings(input.styles,SUPPORTED_STYLES_2024))fail('Estilo sem implementação 2024.');
  const styleCount=(progression.levels.fighter?1:0)+(progression.classes.some(c=>c.id==='fighter'&&c.subclass==='champion'&&c.level>=7)?1:0);
  if(input.styles.length!==styleCount)fail('Quantidade de estilos diverge das classes/subclasses.');
  const maxHp=hitPoints2024(progression.classes,modifier(abilities.con),{bonusPerLevel:input.feats.includes('tough')?2:0});
  if(input.maxHp!==maxHp)fail(`PV sincronizados ${input.maxHp} divergem dos dados de vida e bônus validados (${maxHp}).`);
  if(!Object.hasOwn(ARMOR,input.armor)||!Object.hasOwn(WEAPONS_2024,input.weapon)||input.offhand&&!Object.hasOwn(WEAPONS_2024,input.offhand))fail('Equipamento sem definição 2024.');
  if(typeof input.shield!=='boolean'||typeof input.twoHanded!=='boolean'||input.twoHanded&&(input.shield||input.offhand))fail('Mãos incompatíveis.');
  const properties=WEAPONS_2024[input.weapon][3];
  if(properties.includes('twoHanded')&&!input.twoHanded||input.twoHanded&&!properties.includes('twoHanded')&&!WEAPONS_2024[input.weapon][4])fail('Empunhadura incompatível com a arma.');
  if(input.offhand&&(!properties.includes('light')||!WEAPONS_2024[input.offhand][3].includes('light')||input.shield||input.weapon===input.offhand&&(input.weaponQuantities?.[input.weapon]||0)<2))fail('Duas armas exigem duas armas leves e mãos livres.');
  if(input.shield&&properties.includes('ammunition'))fail('Munição exige mão livre para carregar.');
  if(!['ordinary','monk','barbarian'].includes(input.acMode)||input.acMode==='monk'&&!progression.levels.monk||input.acMode==='barbarian'&&!progression.levels.barbarian)fail('Fórmula de CA sem origem na classe.');
  const armorType=input.armor==='none'?null:['padded','leather','studded-leather'].includes(input.armor)?'light':ARMOR[input.armor][1]===0?'heavy':'medium';
  // Until the untrained armor D20/Magic policy is integrated, it is explicitly
  // blocked rather than granting the benefits without the rule's penalties.
  if(armorType&&!progression.armorTraining.includes(armorType)||input.shield&&!progression.armorTraining.includes('shield'))fail('Armadura sem treinamento: política de penalidades ainda pendente.');
  const magic=structuredClone(input.magic);
  if(!magic||Object.keys(magic).some(k=>!['weapon','offhand','armor','shield'].includes(k))||Object.values(magic).some(n=>!integer(n,0,3)))fail('Bônus mágico inválido.');
  for(const key of ['resistances','immunities','vulnerabilities'])if(!strings(input[key],DAMAGE_TYPES))fail(`Defesas inválidas: ${key}.`);
  if(input.resistances.length||input.immunities.length||input.vulnerabilities.length)fail('Origem das defesas permanentes exige um pacote específico de espécie/efeito.');
  if(!strings(input.conditions,['poisoned','prone','blinded','deafened']))fail('Condição inicial exige uma política de origem/duração validada.');
  if(!integer(input.exhaustion,0,5))fail('Exaustão incompatível com uma ficha viva.');
  if(!speciesSupported2024(input.species,progression.level))fail('Espécie/edição/nível ainda sem adaptador validado.');
  if(input.speed!==30)fail('Deslocamento da espécie diverge das regras implementadas.');
  if(!input.ammunitionPools||Object.keys(input.ammunitionPools).some(k=>!['arrow','bolt','bullet-sling','bullet-firearm','needle',...Object.keys(WEAPONS_2024).map(w=>`weapon:${w}`)].includes(k))||Object.values(input.ammunitionPools).some(n=>!integer(n,0,10000)))fail('Quantidades de munição inválidas.');
  if(!Array.isArray(input.arsenal)||!input.arsenal.length||input.arsenal.some(id=>!Object.hasOwn(WEAPONS_2024,id))||!input.arsenal.includes(input.weapon)||input.offhand&&!input.arsenal.includes(input.offhand))fail('Arsenal sem armas oficiais válidas.');
  for(const[key,min,max]of [['weaponQuantities',0,10000],['weaponMagic',0,3]])if(!input[key]||Object.entries(input[key]).some(([id,n])=>!input.arsenal.includes(id)||!integer(n,min,max)))fail(`Dados de armas inválidos: ${key}.`);
  if(input.weapon!=='unarmed'&&!(input.weaponQuantities[input.weapon]>0)||input.offhand&&!(input.weaponQuantities[input.offhand]>0))fail('Arma selecionada sem quantidade disponível.');
  if(!input.skills||Object.keys(input.skills).some(k=>!['acr','ani','arc','ath','dec','his','ins','itm','inv','med','nat','prc','prf','per','rel','slt','ste','sur'].includes(k))||Object.values(input.skills).some(n=>![0,1,2].includes(n)))fail('Perícias inválidas.');
  if(!Array.isArray(input.spells)||input.spells.length||!Array.isArray(input.effects)||input.effects.length||!Array.isArray(input.unsupported)||input.unsupported.length)fail('Magia, efeito ou mecânica ainda não implementada no pacote desta ficha.');
  if(!input.consumables||Object.entries(input.consumables).some(([id,n])=>!GEAR_2024.includes(id)||!integer(n,0,10000)))fail('Consumíveis exigem uma política de combate validada e quantidades finitas.');
  const weaponTraining=weaponTraining2024(progression.classes,{primaryClassId:progression.primaryClassId});
  // The attack engine correctly omits PB on an untrained weapon. Mastery
  // training is separately constrained to weapons with proficiency.
  const masteries=validateMasteries(input.masteries,progression.classes,{primaryClassId:progression.primaryClassId});
  const closedKeys=['format','rules','name','abilities','level','classes','primaryClassId','maxHp','styles','feats','species','armor','acMode','weapon','offhand','shield','twoHanded','magic','conditions','exhaustion','resistances','immunities','vulnerabilities','speed','skills','arsenal','weaponQuantities','weaponMagic','ammunitionPools','consumables','spells','effects','unsupported'];
  const profile={...Object.fromEntries(closedKeys.map(k=>[k,structuredClone(input[k])])),class:progression.primaryClassId,progression,weaponTraining,masteries};
  const ac=basicArmorClass2024(profile);if(input.sourceAc!==ac)fail(`CA sincronizada ${input.sourceAc} diverge da fórmula validada (${ac}).`);
  profile.sourceAc=ac;return profile;
}
