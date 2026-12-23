import {arenaError,ARMOR,modifier} from '../catalog.js';
import {RULES_2024,classProgression2024} from './progression.js';
import {classesFromSource,itemIdentity,mechanicalManifest2024} from './manifest.js';
import {validateProfile2024,SUPPORTED_FEATS_2024,SUPPORTED_STYLES_2024} from './profile.js';
import {WEAPONS_2024,masteryGrants,validateMasteries} from './equipment.js';
import {validateSourceItem2024,validatePreparedStatistics2024} from './sourceValidation.js';
import {GEAR_2024} from './gear.js';
import {unarmoredMovement2024} from './classes/monk.js';
import {aarakocraMpmm} from './species.js';
const fail=message=>{throw arenaError(message);};
const armorKey=i=>({'padded-armor':'padded','leather-armor':'leather','studded-leather-armor':'studded-leather','hide-armor':'hide','half-plate-armor':'half-plate','splint-armor':'splint','plate-armor':'plate'}[itemIdentity(i)]||itemIdentity(i));
const weaponKey=i=>itemIdentity(i)==='unarmed-strike'?'unarmed':itemIdentity(i);
const ammo=['arrow','bolt','bullet-sling','bullet-firearm','needle'];
export function adapt2024(character,selection={}){
  if(selection.rules&&selection.rules!==RULES_2024)fail('A seleção deve preservar explicitamente as regras 2024.');
  const source=character.arena_source;
  if(source?.combatSchema!==2||source.systemId!=='dnd5e'||!/^5\.3\./.test(source.systemVersion||'')||character.arena_projection_status==='awaiting-sync')fail('Aguardando projeção oficial dnd5e 5.3/v2 completa.');
  const items=source.items||[],system=source.system||{},classes=classesFromSource(source),manifest=mechanicalManifest2024(character);
  if(!classes.length)fail('Classe e nível ausentes.');
  const primaryItem=items.find(i=>i._id===system.details?.originalClass&&i.type==='class');
  const primaryClassId=classes.length===1?classes[0].id:primaryItem?itemIdentity(primaryItem):null;
  const abilities=Object.fromEntries(['str','dex','con','int','wis','cha'].map(k=>[k,system.abilities?.[k]?.value]));
  const progression=classProgression2024(classes,{primaryClassId,abilities});
  if(character.level!==progression.level)fail('Nível sincronizado diverge da soma dos itens de classe.');
  const unsupported=manifest.mechanics.filter(m=>!m.supported&&!['transferred-effect','combat-gear'].includes(m.kind));
  if(unsupported.length)fail(`Mecânicas pendentes: ${unsupported.map(m=>`${m.kind}/${m.key} (${m.itemId})`).join(', ')}.`);
  if((source.effects||[]).some(e=>!e.disabled))fail('Efeito ativo exige resolver específico de origem e duração.');
  // Every item structure is compared, including inactive activity definitions.
  // A known identifier cannot hide a custom formula or an extra effect.
  for(const item of items)validateSourceItem2024(item,items);
  const species=manifest.species;if(!species)fail('Espécie oficial ambígua ou ausente.');
  const features=items.filter(i=>i.type==='feat'),ids=features.map(itemIdentity);
  const feats=ids.filter(id=>SUPPORTED_FEATS_2024.includes(id));
  const styles=ids.map(id=>id.replace(/^fighting-style-/, '')).filter(id=>SUPPORTED_STYLES_2024.includes(id));
  const expectedFighter={'fighting-style':1,'second-wind':1,'weapon-mastery':1,'action-surge':2,'tactical-mind':2};
  for(const [id,at]of Object.entries(expectedFighter))if(progression.levels.fighter>=at&&!ids.includes(id))fail(`Capacidade obrigatória ausente nos itens sincronizados: ${id}.`);
  const equipped=items.filter(i=>i.system?.equipped),armors=equipped.filter(i=>i.type==='equipment'&&Object.hasOwn(ARMOR,armorKey(i))),shields=equipped.filter(i=>i.type==='equipment'&&itemIdentity(i)==='shield');
  if(armors.length>1||shields.length>1)fail('Mais de uma armadura/escudo equipado: escolha oficial ambígua.');
  const armor=armors[0]?armorKey(armors[0]):'none',shield=shields.length===1;
  if(armors[0]&&armors[0].system.armor?.value!==ARMOR[armor][0])fail('CA da armadura diverge do catálogo 2024.');
  if(shields[0]&&shields[0].system.armor?.value!==2)fail('Escudo diverge do catálogo.');
  const weapons=equipped.filter(i=>i.type==='weapon'),main=selection.weaponItemId==='unarmed'?null:weapons.find(i=>i._id===selection.weaponItemId);
  if(selection.weaponItemId!=='unarmed'&&!main)fail('Escolha a arma inicial da Arena no Nimrod, identificada pelo ID do item oficial.');
  const weapon=main?weaponKey(main):'unarmed',spec=WEAPONS_2024[weapon];if(!spec)fail('Arma sem definição 2024.');
  let twoHanded=spec[3].includes('twoHanded');
  if(spec[4]){if(typeof selection.twoHanded!=='boolean')fail('Confirme a empunhadura versátil apenas na Arena.');twoHanded=selection.twoHanded;}
  else if(selection.twoHanded!==undefined&&selection.twoHanded!==twoHanded)fail('Empunhadura escolhida incompatível com a arma.');
  const alternatives=selection.alternativeItemIds||[];
  if(!Array.isArray(alternatives)||new Set(alternatives).size!==alternatives.length||alternatives.some(id=>!weapons.some(i=>i._id===id)))fail('Alternativas devem apontar para armas equipadas oficiais.');
  const selectedWeapons=[main,...alternatives.map(id=>weapons.find(i=>i._id===id))].filter(Boolean),arsenal=[...new Set([...selectedWeapons.map(weaponKey),'unarmed'])];
  const weaponQuantities={unarmed:1},weaponMagic={},ammunitionPools={},consumables={};
  for(const item of items){
    const key=itemIdentity(item),quantity=item.system?.quantity;
    if(['weapon','consumable','loot','equipment','tool'].includes(item.type)&&quantity!==undefined&&(!Number.isInteger(quantity)||quantity<0||quantity>10000))fail(`Quantidade inválida: ${item.name}.`);
    if(item.type==='weapon'){
      const id=weaponKey(item),definition=WEAPONS_2024[id];if(!definition)fail(`Arma sem definição: ${item.name}.`);
      if(arsenal.includes(id)&&id!=='unarmed'){weaponQuantities[id]=(weaponQuantities[id]||0)+(quantity||0);weaponMagic[id]=0;}
      if(definition[3].includes('thrown'))ammunitionPools[`weapon:${id}`]=(ammunitionPools[`weapon:${id}`]||0)+(quantity||0);
      const base=item.system.damage?.base;
      if(base?.custom?.enabled){
        const formula=base.custom.formula?.replaceAll(' ','');
        const gwf=styles.includes('great-weapon-fighting')&&formula===`${definition[0]}d${definition[1]}min3+@mod`;
        const unarmed=id==='unarmed'&&(formula==='1+@mod'||formula==='1'&&base.bonus==='@mod'||progression.levels.monk&&formula==='@scale.monk.die+@mod');
        if(!gwf&&!unarmed)fail(`Fórmula de ${item.name} exige handler próprio, não uma avaliação arbitrária.`);
      }else if(id!=='unarmed'&&(base?.number!==definition[0]||base?.denomination!==definition[1]||base?.types?.length!==1||base.types[0]!==definition[2]))fail(`Dado/tipo da arma diverge de 2024: ${item.name}.`);
    }
    if(ammo.includes(key))ammunitionPools[key]=(ammunitionPools[key]||0)+(quantity||0);
    if(GEAR_2024.includes(key)){
      let remaining=quantity||0;
      if(key==='healers-kit')remaining=Math.max(0,(quantity||0)*10-Number(item.system.uses?.spent||0));
      else if(item.system?.uses?.max==='1'&&item.system.uses.spent)remaining=Math.max(0,remaining-item.system.uses.spent);
      consumables[key]=(consumables[key]||0)+remaining;
    }
  }
  const sourceMasteries=system.traits?.weaponProf?.mastery?.value||[],masteries=sourceMasteries.length?sourceMasteries:selection.masteries;
  if(masteryGrants(classes).length&&!Array.isArray(masteries))fail('As armas de maestria não estão registradas; confirme as escolhas oficiais apenas no Nimrod.');
  validateMasteries(masteries||[],classes,{primaryClassId,requireComplete:true});
  if(sourceMasteries.length&&selection.masteries&&[...sourceMasteries].sort().join('|')!==[...selection.masteries].sort().join('|'))fail('As maestrias confirmadas no Nimrod divergem das escolhas oficiais do Foundry; atualize a revisão no Nimrod.');
  const acMode=system.attributes?.ac?.calc==='unarmoredMonk'?'monk':system.attributes?.ac?.calc==='unarmoredBarb'?'barbarian':'ordinary';
  const skills=Object.fromEntries(Object.entries(system.skills||{}).map(([id,s])=>[id,s.value]));
  const p=validateProfile2024({format:3,rules:RULES_2024,name:character.name,level:character.level,classes,primaryClassId,abilities,
    maxHp:system.attributes?.hp?.max,styles,feats,species,armor,acMode,sourceAc:system.attributes?.ac?.value,weapon,offhand:null,shield,twoHanded,magic:{},
    conditions:source.statuses||[],exhaustion:system.attributes?.exhaustion,skills,masteries:masteries||[],arsenal,weaponQuantities,weaponMagic,ammunitionPools,consumables,
    resistances:system.traits?.dr?.value||[],immunities:system.traits?.di?.value||[],vulnerabilities:system.traits?.dv?.value||[],speed:30,spells:[],effects:[],unsupported:[]});
  p.sourceEvidence=validatePreparedStatistics2024(source,p);
  const movement=30+(progression.levels.monk&&armor==='none'&&!shield?unarmoredMovement2024(progression.levels.monk):0);
  const flight=aarakocraMpmm(species)&&['none','padded','leather','studded-leather'].includes(armor)?movement:0;
  if(system.attributes?.movement?.units!=='ft'||system.attributes.movement.walk!==movement||system.attributes.movement.fly!==flight)fail('Movimento sincronizado exige um handler específico da espécie/efeitos.');
  if(!Number.isInteger(p.maxHp)||p.maxHp<1||modifier(abilities.con)<-5)fail('PV/atributos inválidos.');
  return p;
}
