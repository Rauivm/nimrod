import {validateProfile,armorClass,proficiency,WEAPONS,ARMOR,RULES_VERSION,ENGINE_VERSION,CLASS_RULES} from './rules.js';
import {arenaError} from '../catalog.js';
import {CASTERS,spellResources} from './spellProgression.js';
import {activeSpells,castingEquipment} from './spellAdapter.js';
import {INVOCATIONS} from './invocations.js';

const slug=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const identity=i=>slug(i.system?.identifier||i.name);
const neutral=v=>v==null||v===false||v===0||typeof v==='string'&&['','0'].includes(v.trim());
const magic=v=>{if(neutral(v))return 0;if(!/^[123]$/.test(String(v)))throw arenaError('Bônus mágico deve ser literal de +1 a +3.');return Number(v);};
const armorKey=i=>({'padded-armor':'padded','leather-armor':'leather','studded-leather-armor':'studded-leather','hide-armor':'hide','half-plate-armor':'half-plate','splint-armor':'splint','plate-armor':'plate'}[identity(i)]||identity(i));
const classFeatures={
  'second-wind':1,'segundo-folego':1,'retomar-o-folego':1,'fighting-style':1,'estilo-de-luta':1,'action-surge':2,'surto-de-acao':2,
  'improved-critical':3,'martial-archetype':3,'ability-score-improvement':4,'extra-attack':5,'remarkable-athlete':7,'indomitable':9,
  'additional-fighting-style':10,'superior-critical':15,survivor:18,
};
const knownStyles=['defense','dueling','great-weapon-fighting','two-weapon-fighting','archery','protection'];
for(const id of knownStyles){classFeatures[id]=1;classFeatures[`fighting-style-${id}`]=1;}
const barbarianFeatures={rage:1,'unarmored-defense':1,'unarmored-defense-barbarian':1,'reckless-attack':2,'danger-sense':2,frenzy:3,'primal-path':3,'ability-score-improvement':4,'extra-attack':5,'fast-movement':5,'mindless-rage':6,'feral-instinct':7,'brutal-critical':9,'intimidating-presence':10,'relentless-rage':11,retaliation:14,'persistent-rage':15,'indomitable-might':18,'primal-champion':20};
const rogueFeatures={expertise:1,'sneak-attack':1,'thieves-cant':1,'cunning-action':2,'roguish-archetype':3,'fast-hands':3,'second-story-work':3,'ability-score-improvement':4,'uncanny-dodge':5,evasion:7,'supreme-sneak':9,'reliable-talent':11,'use-magic-device':13,blindsense:14,'slippery-mind':15,'thiefs-reflexes':17,elusive:18,'stroke-of-luck':20};
const monkFeatures={'unarmored-defense':1,'martial-arts':1,ki:2,'unarmored-movement':2,'flurry-of-blows':2,'patient-defense':2,'step-of-the-wind':2,'deflect-missiles':3,'monastic-tradition':3,'open-hand-technique':3,'ability-score-improvement':4,'slow-fall':4,'extra-attack':5,'stunning-strike':5,'ki-empowered-strikes':6,'wholeness-of-body':6,evasion:7,'stillness-of-mind':7,'purity-of-body':10,tranquility:11,'tongue-of-the-sun-and-moon':13,'diamond-soul':14,'timeless-body':15,'quivering-palm':17,'empty-body':18,'perfect-self':20};
const wizardFeatures={spellcasting:1,'arcane-recovery':1,'arcane-tradition':2,'evocation-savant':2,'sculpt-spells':2,'ability-score-improvement':4,'potent-cantrip':6,'empowered-evocation':10,overchannel:14,'spell-mastery':18,'signature-spells':20};
const clericFeatures={spellcasting:1,'divine-domain':1,'bonus-proficiency':1,'bonus-proficiencies':1,'disciple-of-life':1,'channel-divinity':2,'channel-divinity-turn-undead':2,'turn-undead':2,'channel-divinity-preserve-life':2,'preserve-life':2,'ability-score-improvement':4,'destroy-undead':5,'blessed-healer':6,'divine-strike':8,'divine-intervention':10,'supreme-healing':17};
const paladinFeatures={'divine-sense':1,'lay-on-hands':1,'fighting-style':2,spellcasting:2,'divine-smite':2,'divine-health':3,'sacred-oath':3,'channel-divinity':3,'channel-divinity-sacred-weapon':3,'channel-divinity-turn-the-unholy':3,'ability-score-improvement':4,'extra-attack':5,'aura-of-protection':6,'aura-of-devotion':7,'aura-of-courage':10,'improved-divine-smite':11,'radiant-strikes':11,'cleansing-touch':14,'restoring-touch':14,'purity-of-spirit':15,'holy-nimbus':20};
const rangerFeatures={'favored-enemy':1,'natural-explorer':1,'deft-explorer':1,'fighting-style':2,spellcasting:2,'primeval-awareness':3,'ranger-archetype':3,'hunters-prey':3,'colossus-slayer':3,'giant-killer':3,'horde-breaker':3,'ability-score-improvement':4,'extra-attack':5,'defensive-tactics':7,'multiattack-defense':7,'escape-the-horde':7,'steel-will':7,'lands-stride':8,'hide-in-plain-sight':10,multiattack:11,volley:11,'whirlwind-attack':11,vanish:14,'natures-veil':14,'superior-hunters-defense':15,evasion:15,'uncanny-dodge':15,'stand-against-the-tide':15,'feral-senses':18,'foe-slayer':20};
const bardFeatures={spellcasting:1,'bardic-inspiration':1,'jack-of-all-trades':2,'song-of-rest':2,'bard-college':3,expertise:3,'bonus-proficiencies':3,'cutting-words':3,'ability-score-improvement':4,'font-of-inspiration':5,countercharm:6,'additional-magical-secrets':6,'magical-secrets':10,'peerless-skill':14,'superior-inspiration':20};
const sorcererFeatures={spellcasting:1,'sorcerous-origins':1,'dragon-ancestor':1,'draconic-resilience':1,'font-of-magic':2,'sorcery-points':2,'flexible-casting':2,metamagic:3,'careful-spell':3,'distant-spell':3,'empowered-spell':3,'extended-spell':3,'heightened-spell':3,'quickened-spell':3,'subtle-spell':3,'twinned-spell':3,'ability-score-improvement':4,'elemental-affinity':6,'dragon-wings':14,'draconic-presence':18,'sorcerous-restoration':20};
const warlockFeatures={'pact-magic':1,'otherworldly-patron':1,'expanded-spell-list':1,'dark-ones-blessing':1,'eldritch-invocations':2,'pact-boon':3,'pact-of-the-blade':3,'pact-of-the-tome':3,'ability-score-improvement':4,'dark-ones-own-luck':6,'fiendish-resilience':10,'mystic-arcanum':11,'hurl-through-hell':14,'eldritch-master':20,...Object.fromEntries(Object.entries(INVOCATIONS).map(([id,s])=>[id,s.at]))};
const druidFeatures={druidic:1,spellcasting:1,'wild-shape':2,'druid-circle':2,'bonus-cantrip':2,'natural-recovery':2,'circle-spells':3,'ability-score-improvement':4,'lands-stride':6,'natures-ward':10,'natures-sanctuary':14,'beast-spells':18,'timeless-body':18,archdruid:20};
Object.assign(monkFeatures,{'monks-focus':2,'deflect-attacks':3,'empowered-strikes':6,'self-restoration':7,'disciplined-survivor':14,'superior-defense':18,'perfect-focus':20});
clericFeatures['sear-undead']=5;
export const CLASS_FEATURES={fighter:classFeatures,barbarian:barbarianFeatures,rogue:rogueFeatures,monk:monkFeatures,wizard:wizardFeatures,cleric:clericFeatures,paladin:paladinFeatures,ranger:rangerFeatures,bard:bardFeatures,sorcerer:sorcererFeatures,warlock:warlockFeatures,druid:druidFeatures};
for(const id of ['defense','dueling','great-weapon-fighting','protection']){paladinFeatures[id]=2;paladinFeatures[`fighting-style-${id}`]=2;}
for(const id of ['defense','dueling','two-weapon-fighting','archery']){rangerFeatures[id]=2;rangerFeatures[`fighting-style-${id}`]=2;}
// Only these exact transferred effects are equivalent to capabilities already
// calculated by this engine. Other live effects require an explicit resolver.
const canonicalEffects={
  barbarian:{'unarmored-defense-barbarian':['system.attributes.ac.calc',5,'unarmoredBarb'],'fast-movement':['system.attributes.movement.walk',2,'10'],'feral-instinct':['system.attributes.init.roll.mode',2,'1']},
  monk:{'unarmored-defense':['system.attributes.ac.calc',5,'unarmoredMonk'],'unarmored-movement':['system.attributes.movement.walk',2,'@scale.monk.unarmored-movement'],'diamond-soul':['flags.dnd5e.diamondSoul',5,'true']},
  fighter:{defense:['system.attributes.ac.bonus',2,'+1'],'fighting-style-defense':['system.attributes.ac.bonus',2,'+1']},
  paladin:{defense:['system.attributes.ac.bonus',2,'+1'],'fighting-style-defense':['system.attributes.ac.bonus',2,'+1']},
  ranger:{defense:['system.attributes.ac.bonus',2,'+1'],'fighting-style-defense':['system.attributes.ac.bonus',2,'+1']},
  bard:{'jack-of-all-trades':['flags.dnd5e.jackOfAllTrades',5,'true']},
  sorcerer:{'draconic-resilience':['system.attributes.ac.calc',5,'draconic']},
  druid:{'natures-ward':[['system.traits.ci.value',2,'diseased'],['system.traits.ci.value',2,'poisoned']]},
  rogue:{'reliable-talent':['flags.dnd5e.reliableTalent',5,'true']},
  warlock:{'devils-sight':['system.attributes.senses.darkvision',4,'120'],'fiendish-resilience':['system.traits.dr.custom',2,'Fiendish Resilience']},
};
canonicalEffects.monk['disciplined-survivor']=['flags.dnd5e.diamondSoul',5,'true'];
for(const classId of ['fighter','paladin','ranger']){
  canonicalEffects[classId].dueling=['system.bonuses.mwak.damage',2,'+2'];canonicalEffects[classId]['fighting-style-dueling']=canonicalEffects[classId].dueling;
}
for(const classId of ['fighter','ranger']){canonicalEffects[classId].archery=['system.bonuses.rwak.attack',2,'+2'];canonicalEffects[classId]['fighting-style-archery']=canonicalEffects[classId].archery;}
for(const id of ['radiant-strikes','improved-divine-smite'])canonicalEffects.paladin[id]=['system.bonuses.mwak.damage',2,'+1d8[Radiant]'];
function canonicalEffect(item,effect,classId,level){
  const id=identity(item),known=canonicalEffects[classId]?.[id],features=CLASS_FEATURES[classId];
  const expected=known?(Array.isArray(known[0])?known:[known]):[];
  return known&&features[id]<=level&&effect.transfer===true&&!effect.statuses?.length
    &&effect.changes?.length===expected.length&&expected.every(([key,mode,value])=>effect.changes.some(c=>c.key===key&&c.mode===mode&&String(c.value)===value))
    &&!effect.duration?.seconds&&!effect.duration?.rounds&&!effect.duration?.turns;
}
export function adaptV2(character,selection) {
  if(selection.engineVersion!==ENGINE_VERSION||selection.rules!==RULES_VERSION)throw arenaError('Confirme o motor v2 e as regras SRD 2014.');
  const s=character.arena_source;
  if(!s||s.systemId!=='dnd5e'||!/^(?:[34]\.|5\.3\.)/.test(s.systemVersion||''))throw arenaError('Metadados/versionamento do dnd5e incompatíveis.');
  if(s.combatSchema!==2)throw arenaError('Ressincronize a ficha com a projeção de combate v2 do Nimrod Sync.');
  const items=s.items||[],sys=s.system||{},classes=items.filter(i=>i.type==='class');
  const classId=classes.length===1?({'guerreiro':'fighter','barbaro':'barbarian','ladino':'rogue','monge':'monk','mago':'wizard'}[identity(classes[0])]||identity(classes[0])):null;
  if(!classId||!CLASS_RULES[classId]?.validated)throw arenaError('As capacidades desta classe/multiclasse ainda estão pendentes no motor v2.');
  const level=classes[0].system?.levels;
  if(level!==character.level)throw arenaError('Nível sincronizado diverge da classe.');
  const subclasses=items.filter(i=>i.type==='subclass');
  const subclass=subclasses.length===1?({'champiao':'champion','path-of-the-berserker':'berserker','way-of-the-open-hand':'open-hand','school-of-evocation':'evocation','life-domain':'life','oath-of-devotion':'devotion','college-of-lore':'lore','draconic-bloodline':'draconic','the-fiend':'fiend','circle-of-the-land':'land'}[identity(subclasses[0])]||identity(subclasses[0])):null;
  if(level>=CLASS_RULES[classId].subclassAt?(subclasses.length!==1||!CLASS_RULES[classId].subclasses.includes(subclass)):subclasses.length!==0)throw arenaError('Subclasse incompatível com a classe/nível ou ainda sem capacidade implementada.');
  if(subclasses[0]?.system?.classIdentifier&&subclasses[0].system.classIdentifier!==classId)throw arenaError('Subclasse vinculada a outra classe.');
  const features={barbarian:barbarianFeatures,rogue:rogueFeatures,fighter:classFeatures,monk:monkFeatures,wizard:wizardFeatures,cleric:clericFeatures,paladin:paladinFeatures,ranger:rangerFeatures,bard:bardFeatures,sorcerer:sorcererFeatures,warlock:warlockFeatures,druid:druidFeatures}[classId];
  const caster=Object.hasOwn(CASTERS,classId),choices=selection.classChoices||{};
  const unsupported=[];
  const selectedStyles=classId==='fighter'?[selection.style,selection.secondaryStyle].filter(Boolean):['paladin','ranger'].includes(classId)&&level>=2?[selection.style]:[];
  const specificStyles=items.filter(i=>i.type==='feat'&&knownStyles.includes(identity(i).replace(/^fighting-style-/,''))).map(i=>identity(i).replace(/^fighting-style-/,''));
  if(new Set(specificStyles).size!==specificStyles.length||specificStyles.some(id=>!selectedStyles.includes(id)))unsupported.push('estilos da ficha divergem das escolhas de revisão');
  const nativeChanges=items.flatMap(item=>(item.effects||[]).filter(e=>!e.disabled&&canonicalEffect(item,e,classId,level)).flatMap(e=>e.changes));
  const formulaParts=value=>String(value).toLowerCase().replace(/\s+/g,'').replace(/\+\+/g,'+').replace(/^\+/,'').split('+').filter(Boolean).sort().join('+');
  const nativeBonus=(key,value)=>{const changes=nativeChanges.filter(c=>c.key===key);return changes.length&&formulaParts(changes.map(c=>c.value).join('+'))===formulaParts(value);};
  if(classId==='sorcerer')for(const id of choices.metamagic||[])if(!items.some(i=>i.type==='feat'&&identity(i)===id))unsupported.push(`metamagia ausente na ficha: ${id}`);
  if(classId==='warlock')for(const id of [...(choices.invocations||[]),...(level>=3?[`pact-of-the-${choices.pact}`]:[])])if(!items.some(i=>i.type==='feat'&&identity(i)===id))unsupported.push(`invocação/pacto ausente na ficha: ${id}`);
  for(const item of items){
    if(item.system?.source?.rules==='2024')unsupported.push(`${item.name}: regras 2024`);
    if(item.type!=='spell'&&item.effects?.some(e=>e.transfer!==false&&!e.disabled&&!canonicalEffect(item,e,classId,level)))unsupported.push(`efeito ativo: ${item.name}`);
    const id=identity(item);
    if(item.type==='spell'&&!caster)unsupported.push(`magia: ${item.name}`);
    if(item.type==='feat'&&(!Object.hasOwn(features,id)||features[id]>level))unsupported.push(`habilidade: ${item.name}`);
    if(item.type==='race'&&!['human','humano'].includes(id))unsupported.push(`raça: ${item.name}`);
    if(item.type==='background'&&(item.system?.activities&&Object.keys(item.system.activities).length))unsupported.push(`atividade de antecedente: ${item.name}`);
  }
  if(s.effects?.some(e=>{if(e.disabled)return false;const id=e.origin?.match(/(?:^|\.)Item\.([^.]*)$/)?.[1],owner=items.find(i=>i._id===id);return !owner||!canonicalEffect(owner,e,classId,level);}))unsupported.push('efeitos ativos do Actor');
  if(sys.attributes?.exhaustion)unsupported.push('exaustão inicial');
  if(sys.attributes?.prof!==proficiency(level))unsupported.push('proficiência ausente/customizada');
  const expectedFlags={jackOfAllTrades:classId==='bard'&&level>=2,remarkableAthlete:classId==='fighter'&&level>=7,reliableTalent:classId==='rogue'&&level>=11,diamondSoul:classId==='monk'&&level>=14,weaponCriticalThreshold:classId==='fighter'&&level>=3?(level>=15?18:19):20,spellCriticalThreshold:20,meleeCriticalDamageDice:classId==='barbarian'&&level>=9?(level>=17?3:level>=13?2:1):0};
  for(const [key,value] of Object.entries(s.combatFlags||{}))if(!neutral(value)&&value!==expectedFlags[key])unsupported.push(`flag de combate: ${key}`);
  for(const [key,ability] of Object.entries(sys.abilities||{})){
    for(const [kind,value] of Object.entries(ability.bonuses||{}))if(!neutral(value))unsupported.push(`bônus de ${key}/${kind}`);
    if(ability.proficient!=null&&Number(ability.proficient)!==([...CLASS_RULES[classId].saves,...(classId==='rogue'&&level>=15?['wis']:[]),...(classId==='monk'&&level>=14?['str','dex','con','int','wis','cha']:[])].includes(key)?1:0))unsupported.push(`proficiência de salvaguarda: ${key}`);
  }
  const skills=Object.fromEntries(Object.entries(sys.skills||{}).map(([key,skill])=>{
    if(Object.values(skill.bonuses||{}).some(v=>!neutral(v)))unsupported.push(`bônus de perícia: ${key}`);
    return [key,skill.value??0];
  }));
  if(Object.values(skills).filter(v=>v===2).length>(classId==='rogue'?(level>=6?4:2):classId==='bard'&&level>=3?(level>=10?4:2):0)||Object.values(skills).some(v=>v===.5))unsupported.push('expertise/proficiência sem recurso correspondente');
  if(caster){
    const resources=spellResources(classId,level);
    if(classId==='warlock'&&(sys.spells?.pact?.max!==resources.pact.uses||sys.spells?.pact?.level!==resources.pact.level))unsupported.push('espaços/nível de pacto customizados ou ausentes');
    for(let i=1;i<=9;i++){const actual=sys.spells?.[`spell${i}`]?.max;if((resources.slots[i]>0||actual!=null)&&actual!==resources.slots[i])unsupported.push(`espaços de magia de círculo ${i} customizados/ausentes`);}
    for(const id of [...(choices.spellMastery||[]),...(choices.signatureSpells||[])])if(!items.some(i=>i.type==='spell'&&identity(i)===id))unsupported.push(`escolha sem magia no livro: ${id}`);
  }
  if(!neutral(sys.attributes?.init?.bonus)||sys.attributes?.init?.ability&&!['dex',''].includes(sys.attributes.init.ability))unsupported.push('iniciativa customizada');
  if(sys.traits?.size&&sys.traits.size!=='med')unsupported.push('tamanho diferente de Médio');
  const ci=sys.traits?.ci,knownCi=['monk','druid'].includes(classId)&&level>=10?['poisoned','diseased']:classId==='paladin'&&level>=3?['diseased']:[];
  if(ci?.custom||ci?.bypasses?.length||(ci?.value||[]).some(id=>!knownCi.includes(id)))unsupported.push('imunidade a condição sem capacidade validada');
  if(classId==='warlock'&&choices.invocations?.includes('beguiling-influence')&&['dec','per'].some(id=>(skills[id]||0)<1))unsupported.push('proficiências de Beguiling Influence ausentes');
  for(const [key,value] of Object.entries(sys.bonuses||{}))for(const [kind,v] of Object.entries(typeof value==='object'&&value?value:{value}))if(!neutral(v)&&!nativeBonus(`system.bonuses.${key}.${kind}`,v))unsupported.push(`bônus customizado: ${key}/${kind}`);
  const ids=[selection.weaponItemId,selection.offhandItemId,selection.armorItemId,selection.shieldItemId].filter(Boolean);
  if(new Set(ids).size!==ids.length)throw arenaError('O mesmo item ocupa mais de uma posição.');
  const item=(id,type)=>{const i=items.find(i=>i._id===id&&i.type===type&&i.system?.equipped);if(!i)throw arenaError(`Item ${id} ausente, sem tipo correto ou não equipado.`);return i;};
  const bonuses={};
  const weapon=(id,slot)=>{
    if(id==='unarmed'){bonuses[slot]=0;return 'unarmed';}
    const i=item(id,'weapon'),key=identity(i),spec=WEAPONS[key],v=i.system;
    if(!spec)throw arenaError(`Arma sem capacidade: ${i.name}.`);
    const flags=Array.isArray(v.properties)?new Set(v.properties):new Set(Object.entries(v.properties||{}).filter(([,enabled])=>enabled).map(([key])=>key));
    const expected={fin:spec[3].includes('finesse'),lgt:spec[3].includes('light'),hvy:spec[3].includes('heavy'),two:spec[3].includes('twoHanded'),ver:!!spec[4],rch:spec[3].includes('reach'),amm:spec[3].includes('ammunition'),lod:spec[3].includes('loading')};
    if(!v.properties||Object.entries(expected).some(([key,value])=>flags.has(key)!==value)||[...flags].some(k=>!['fin','lgt','hvy','two','ver','rch','amm','lod','mgc','thr'].includes(k)))throw arenaError(`Propriedades de ${i.name} divergem do SRD.`);
    const base=v.damage?.base,part=v.damage?.parts?.[0];
    if(!(base?.number===spec[0]&&base?.denomination===spec[1]||part?.[0]===`${spec[0]}d${spec[1]}`)||(base?.types?.[0]??part?.[1])!==spec[2])throw arenaError(`Dano de ${i.name} diverge do SRD.`);
    if(v.damage?.parts?.length>1||v.damage?.includeBase===false||!neutral(v.attackBonus)||!neutral(v.damage?.bonus)||!neutral(base?.bonus)||base?.custom?.enabled||base?.scaling?.mode||base?.types?.length>1||v.proficient===0)throw arenaError(`Modificadores adicionais em ${i.name} ainda sem capacidade.`);
    bonuses[slot]=magic(v.magicalBonus);
    if(flags.has('mgc')&&!bonuses[slot]&&!(classId==='warlock'&&choices.pact==='blade'&&choices.pactWeapon===key&&slot==='weapon'))throw arenaError('Arma mágica exige um bônus canônico explícito; propriedades adicionais ainda pendentes.');
    if(selection.twoHanded&&spec[4]){
      const versatile=v.damage?.versatile,automatic=versatile&&versatile.number==null&&!versatile.denomination&&flags.has('ver');
      if(!(typeof versatile==='object'&&neutral(versatile?.bonus)&&!versatile?.custom?.enabled&&!versatile?.scaling?.mode&&(automatic||versatile.number===1&&versatile.denomination===spec[4])||versatile===`1d${spec[4]}`))throw arenaError('Dano versátil diverge do SRD.');
    }
    for(const a of Object.values(v.activities||{}))if(a.type!=='attack'||!neutral(a.attack?.bonus)||a.attack?.flat||a.attack?.ability||a.attack?.critical?.threshold&&a.attack.critical.threshold!==20||!neutral(a.damage?.critical?.bonus)||a.damage?.parts?.length||a.damage?.includeBase===false||a.effects?.length||a.consumption?.targets?.length||a.activation?.override)throw arenaError(`Atividade modificada: ${i.name}.`);
    if(spec[3].includes('ranged')&&(Number(v.range?.value)!==spec[5]||Number(v.range?.long)!==spec[6]||!['ft',''].includes(v.range?.units||'')))throw arenaError('Alcance diverge do SRD.');
    return key;
  };
  const armor=selection.armorItemId?armorKey(item(selection.armorItemId,'equipment')):'none';
  if(!Object.hasOwn(ARMOR,armor))throw arenaError('Armadura não suportada.');
  if(selection.armorItemId){const v=item(selection.armorItemId,'equipment').system;if(v.armor?.value!==ARMOR[armor][0]||v.armor.dex!==undefined&&v.armor.dex!==ARMOR[armor][1])throw arenaError('Armadura modificada.');bonuses.armor=magic(v.armor?.magicalBonus ?? v.magicalBonus);}
  if(selection.shieldItemId){const i=item(selection.shieldItemId,'equipment');if(identity(i)!=='shield'||i.system.armor?.value!==2)throw arenaError('Escudo modificado.');bonuses.shield=magic(i.system.armor?.magicalBonus??i.system.magicalBonus);}
  for(const i of items.filter(i=>i.system?.equipped&&['equipment','weapon'].includes(i.type)))if(!ids.includes(i._id)&&selection.focusItemId!==i._id)unsupported.push(`equipamento não mapeado: ${i.name}`);
  const traits=key=>{const t=sys.traits?.[key],nativeFiend=key==='dr'&&classId==='warlock'&&level>=10&&String(t?.custom||'').trim()==='Fiendish Resilience'&&nativeChanges.some(c=>c.key==='system.traits.dr.custom');if(t?.custom&&!nativeFiend||t?.bypasses?.length)unsupported.push(`traço condicional: ${key}`);return t?.value||[];};
  const expectedSpeed=30+(classId==='monk'?(level>=18?30:level>=14?25:level>=10?20:level>=6?15:level>=2?10:0):classId==='barbarian'&&level>=5?10:0);
  if(sys.attributes?.movement?.walk!==expectedSpeed||sys.attributes.movement.units!=='ft')unsupported.push('deslocamento fora do Humano/classe 2014 em pés');
  for(const mode of ['fly','swim','burrow','climb'])if(sys.attributes?.movement?.[mode]&&!(classId==='sorcerer'&&level>=14&&mode==='fly'&&sys.attributes.movement.fly===30))unsupported.push(`deslocamento ${mode} sem capacidade correspondente`);
  const main=items.find(i=>i._id===selection.weaponItemId),key=main?identity(main):'',spec=WEAPONS[key];
  const ammunitionId=key.includes('crossbow')?'crossbow-bolts':key==='sling'?'sling-bullets':'arrows';
  const ammunition=spec?.[3].includes('ammunition')?items.filter(i=>i.type==='consumable'&&identity(i)===ammunitionId).reduce((n,i)=>n+(Number.isInteger(i.system?.quantity)?i.system.quantity:0),0):spec?.[3].includes('thrown')?main?.system?.quantity:0;
  const p=validateProfile({format:2,rules:RULES_VERSION,class:classId,subclass,level,name:character.name,
    abilities:Object.fromEntries(['str','dex','con','int','wis','cha'].map(k=>[k,sys.abilities?.[k]?.value])),maxHp:sys.attributes?.hp?.max,
    weapon:weapon(selection.weaponItemId,'weapon'),offhand:selection.offhandItemId?weapon(selection.offhandItemId,'offhand'):null,armor,shield:!!selection.shieldItemId,twoHanded:selection.twoHanded,
    styles:classId==='fighter'?[selection.style,...(selection.secondaryStyle?[selection.secondaryStyle]:[])]:['paladin','ranger'].includes(classId)&&level>=2?[selection.style]:[],resistances:traits('dr'),vulnerabilities:traits('dv'),immunities:traits('di'),conditions:s.statuses||[],unsupported,magic:bonuses,speed:30,ammunition:ammunition??0,skills,
    ...(caster?{spells:activeSpells(s,choices),choices,...castingEquipment(s,selection)}:{})});
  if(!Number.isFinite(sys.attributes?.ac?.value))throw arenaError('CA preparada ausente: ressincronize a ficha.');
  if(sys.attributes.ac.value!==armorClass(p))throw arenaError('CA sincronizada diverge do equipamento e dos estilos selecionados.');
  return p;
}
