import { ARMOR, WEAPONS, RULES_VERSION, arenaError, armorClass, validateProfile } from './catalog.js';
import {adaptV2} from './v2/characterAdapter.js';
import {validateCombatProfile} from './profileValidation.js';
import {adapt2024} from './rules2024/characterAdapter.js';
import {ENGINE_2024} from './rules2024/progression.js';
import {verifyDeterministicProfile} from './profileVerification.js';
import {sourceHash} from './canonical.js';
export {sourceHash};

export function combatSourceHash(source,format=1) {
  if(format===2||format===3){
    // Arena duels begin fully rested. A campaign slot/use spent must not revoke
    // an unchanged loadout; maxima, preparation, components and ammo still do.
    const rested=structuredClone(source);
    if(format===2&&rested?.system?.details)delete rested.system.details.originalClass;
    for(const slot of Object.values(rested?.system?.spells||{})){delete slot.value;delete slot.spent;}
    for(const resource of Object.values(rested?.system?.resources||{}))if(resource&&typeof resource==='object'){delete resource.value;delete resource.spent;}
    for(const item of rested?.items||[]){
      // Consumables and nonrecovering charges are finite inventory, even in
      // rested duels. Only renewable class/feat counters are normalized in v3.
      if(item.system?.uses&&(format===2||item.type==='feat'&&item.system.uses.recovery?.length))delete item.system.uses.spent;
      for(const activity of Object.values(item.system?.activities||{}))if(activity.uses&&(format===2||item.type==='feat'&&activity.uses.recovery?.length))delete activity.uses.spent;
    }
    return sourceHash(rested);
  }
  // Additive v2 sync metadata cannot revoke an unchanged legacy approval.
  const compatible=structuredClone(source);
  if(compatible){delete compatible.combatSchema;delete compatible.combatFlags;if(compatible.system){delete compatible.system.skills;delete compatible.system.spells;delete compatible.system.resources;delete compatible.system.details;if(compatible.system.attributes)delete compatible.system.attributes.movement;}}
  return sourceHash(compatible);
}

export function combatSource(actor) {
  if (actor.arenaSource) return actor.arenaSource;
  // Raw JSONL records without version provenance cannot be silently certified.
  return null;
}

const slug = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const identity = item => slug(item.system?.identifier || item.name);
// dnd5e 5.3 migrated numeric magic bonuses to FormulaField strings. Only
// literal zero/empty values are neutral; arbitrary formulas remain unsupported.
const hasBonus = value => value != null && value !== 0 && value !== false
  && (typeof value !== 'string' || !['', '0'].includes(value.trim()));
const armorIdentity = item => ({'padded-armor':'padded','leather-armor':'leather','studded-leather-armor':'studded-leather','hide-armor':'hide','half-plate-armor':'half-plate','splint-armor':'splint','plate-armor':'plate'}[identity(item)] || identity(item));
const FEATURES = new Set(['second-wind','action-surge','fighting-style','fighting-style-defense','fighting-style-dueling','fighting-style-great-weapon-fighting','fighting-style-two-weapon-fighting','fighting-style-archery','fighting-style-protection','defense','dueling','great-weapon-fighting','two-weapon-fighting','archery','protection','human','humano','segundo-folego','retomar-o-folego','surto-de-acao','estilo-de-luta']);
export function profileFromCharacter(character, selection) {
  if(selection.engineVersion===ENGINE_2024){
    const profile=adapt2024(character,selection),hash=combatSourceHash(character.arena_source,3);
    return {profile,sourceHash:hash,validation:{...verifyDeterministicProfile(profile),sourceHash:hash,profileHash:sourceHash(profile),selectionHash:sourceHash(selection)}};
  }
  if(selection.engineVersion==='arena-2.0.0')return {profile:adaptV2(character,selection),sourceHash:combatSourceHash(character.arena_source,2)};
  const s = character.arena_source;
  if (!s || s.systemId !== 'dnd5e' || !/^(?:[34]\.|5\.3\.)/.test(s.systemVersion || '')) throw arenaError('Sincronize uma ficha dnd5e versão 3, 4 ou 5.3 com metadados completos.');
  if (selection.rules !== RULES_VERSION) throw arenaError('O GM deve confirmar a ficha SRD 5.1 (2014).');
  const items = s.items || [], system = s.system || {}, classes = items.filter(i=>i.type==='class');
  if (classes.length !== 1 || !['fighter','guerreiro'].includes(identity(classes[0]))) throw arenaError('Multiclasse ou classe não suportada.');
  const level = classes[0].system?.levels;
  if (level !== character.level) throw arenaError('Nível sincronizado diverge dos itens de classe.');
  const unsupported = [];
  for (const i of items) {
    if (i.system?.source?.rules === '2024') unsupported.push(`${i.name}: regras 2024`);
    if (['feat','race','subclass','background'].includes(i.type) && !FEATURES.has(identity(i)) && i.type !== 'background') unsupported.push(i.name);
    if (i.type === 'spell') unsupported.push(`magia ${i.name}`);
    if (i.effects?.some(e=>!e.disabled)) unsupported.push(`efeito ${i.name}`);
  }
  if (s.effects?.some(e=>!e.disabled)) unsupported.push('efeitos ativos');
  if (system.attributes?.exhaustion && system.attributes.exhaustion!==0) unsupported.push('exaustão');
  if (hasBonus(system.attributes?.init?.bonus) || system.attributes?.init?.ability && system.attributes.init.ability!=='dex') unsupported.push('iniciativa customizada');
  if (system.attributes?.prof!=null && system.attributes.prof!==2) unsupported.push('proficiência customizada');
  if (system.traits?.size && system.traits.size!=='med') unsupported.push('tamanho diferente de Médio');
  for (const [key,value] of Object.entries(system.bonuses || {})) if (value && JSON.stringify(value).match(/[1-9@]/)) unsupported.push(`bônus ${key}`);
  const selectedIds = [selection.weaponItemId,selection.offhandItemId,selection.armorItemId,selection.shieldItemId].filter(Boolean);
  if(selection.twoHanded && (selection.offhandItemId || selection.shieldItemId)) throw arenaError('Duas mãos incompatíveis com escudo/segunda arma.');
  if (new Set(selectedIds).size !== selectedIds.length) throw arenaError('O mesmo item não pode ocupar duas mãos/posições.');
  const findItem = (id,type) => {
    const item = items.find(i=>i._id===id && i.type===type && i.system?.equipped);
    if (!item) throw arenaError(`Item ${id || '(ausente)'} não encontrado/equipado.`);
    return item;
  };
  const weapon = id => {
    const i = findItem(id,'weapon'), key = identity(i), spec = WEAPONS[key];
    if (!spec) throw arenaError(`Arma ${i.name} não suportada; use identificador SRD.`);
    const sys = i.system;
    const flags = Array.isArray(sys.properties) ? new Set(sys.properties) : new Set(Object.entries(sys.properties || {}).filter(([,enabled])=>enabled).map(([key])=>key));
    const required = {fin:spec[3].includes('finesse'),lgt:spec[3].includes('light'),hvy:spec[3].includes('heavy'),two:spec[3].includes('twoHanded'),ver:!!spec[4]};
    if(!sys.properties || Object.entries(required).some(([flag,expected])=>flags.has(flag)!==expected) || ['rch','spc','amm','lod','mgc'].some(flag=>flags.has(flag))) throw arenaError(`Propriedades de ${i.name} divergem do catálogo SRD.`);
    if(sys.type?.value && !['simpleM','martialM'].includes(sys.type.value)) throw arenaError('A Arena suporta apenas armas corpo a corpo.');
    const base = sys.damage?.base;
    const formula = sys.damage?.parts?.[0]?.[0];
    const type = base?.types?.[0] ?? sys.damage?.parts?.[0]?.[1];
    if (!(base?.number===spec[0] && base?.denomination===spec[1] || formula===`${spec[0]}d${spec[1]}`) || type!==spec[2]) throw arenaError(`Dano de ${i.name} diverge do SRD.`);
    if (sys.damage?.parts?.length>1 || sys.damage?.includeBase===false || hasBonus(sys.magicalBonus) || hasBonus(sys.attackBonus) || hasBonus(sys.damage?.bonus) || hasBonus(base?.bonus) || base?.custom?.enabled || base?.scaling?.mode || base?.types?.length>1 || sys.proficient===0) throw arenaError(`Modificadores de ${i.name} não suportados.`);
    if(selection.twoHanded && spec[4]) {
      const versatile=sys.damage?.versatile;
      const automatic=versatile && versatile.number==null && !versatile.denomination && flags.has('ver');
      if(!(typeof versatile==='object' && !versatile?.bonus && !versatile?.custom?.enabled && !versatile?.scaling?.mode && (automatic || versatile.number===1 && versatile.denomination===spec[4]) || versatile===`1d${spec[4]}`)) throw arenaError(`Dano versátil de ${i.name} não corresponde ao SRD.`);
    }
    for(const activity of Object.values(sys.activities || {})) {
      if(activity.type!=='attack' || activity.attack?.bonus || activity.attack?.flat || activity.attack?.ability || activity.attack?.critical?.threshold && activity.attack.critical.threshold!==20 || activity.damage?.critical?.bonus || activity.damage?.parts?.length || activity.damage?.includeBase===false || activity.effects?.length || activity.consumption?.targets?.length || activity.activation?.override) throw arenaError(`Atividade customizada de ${i.name} não suportada.`);
    }
    return key;
  };
  const armor = selection.armorItemId ? armorIdentity(findItem(selection.armorItemId,'equipment')) : 'none';
  if (!Object.hasOwn(ARMOR,armor)) throw arenaError('Armadura fora do catálogo SRD.');
  if (selection.armorItemId && findItem(selection.armorItemId,'equipment').system?.armor?.value !== ARMOR[armor][0]) throw arenaError('CA da armadura diverge do SRD.');
  if(selection.armorItemId) {
    const item=findItem(selection.armorItemId,'equipment');
    if(item.system.armor.dex!==undefined && item.system.armor.dex!==ARMOR[armor][1]) unsupported.push('limite de Destreza da armadura customizado');
  }
  if (selection.shieldItemId) {
    const shield = findItem(selection.shieldItemId,'equipment');
    if (identity(shield)!=='shield' || shield.system?.armor?.value!==2) throw arenaError('Escudo não suportado.');
  }
  for (const i of items.filter(i=>i.system?.equipped && ['weapon','equipment'].includes(i.type))) {
    if (!selectedIds.includes(i._id)) unsupported.push(`equipamento não mapeado: ${i.name}`);
    if (hasBonus(i.system?.magicalBonus) || hasBonus(i.system?.armor?.magicalBonus) || i.system?.properties?.includes?.('mgc')) unsupported.push(`item mágico: ${i.name}`);
  }
  const traits = system.traits || {};
  const types = key => {
    if (traits[key]?.custom || traits[key]?.bypasses?.length) unsupported.push(`traço ${key} customizado/condicional`);
    return traits[key]?.value || [];
  };
  const conditions = s.statuses || [];
  const p = validateProfile({ rules:RULES_VERSION, class:'fighter', level, name:character.name,
    abilities:Object.fromEntries(['str','dex','con','int','wis','cha'].map(k=>[k,system.abilities?.[k]?.value])),
    maxHp:system.attributes?.hp?.max, weapon:weapon(selection.weaponItemId),
    offhand:selection.offhandItemId ? weapon(selection.offhandItemId) : null, armor,
    shield:!!selection.shieldItemId, twoHanded:selection.twoHanded, style:selection.style,
    resistances:types('dr'), vulnerabilities:types('dv'), immunities:types('di'), conditions, unsupported });
  if(Number.isFinite(system.attributes?.ac?.value) && system.attributes.ac.value!==armorClass(p)) throw arenaError('CA sincronizada diverge dos equipamentos e estilo selecionados.');
  return { profile:p, sourceHash:combatSourceHash(s) };
}

export function eligibleProfile(character, approval) {
  if (!character.active || character.dead || character.retired) throw arenaError('Personagem inativo, morto ou aposentado.');
  if(character.arena_projection_status==='awaiting-sync')throw arenaError('Aguardando projeção completa do Foundry: a última atualização recebida não contém os dados de combate atuais.');
  if (!approval || !character.arena_source || combatSourceHash(character.arena_source,approval.profile?.format)!==approval.source_hash) throw arenaError('Ficha precisa de revisão atualizada do GM para a Arena.');
  if(approval.profile?.format===3&&(!approval.validation?.deterministic||!approval.validation?.inputUnchanged||approval.validation?.engineVersion!==ENGINE_2024||approval.validation?.sourceHash!==approval.source_hash||approval.validation?.profileHash!==sourceHash(approval.profile)||approval.validation?.selectionHash!==sourceHash(approval.selection)))throw arenaError('Ficha 2024 exige validação determinística atualizada.');
  const profile = validateCombatProfile(approval.profile);
  if (profile.level!==character.level) throw arenaError('Nível mudou: solicite nova revisão do GM.');
  return { ...profile, name:character.name };
}
