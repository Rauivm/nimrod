import {profileFromCharacter} from './characterAdapter.js';
import {arenaError,RULES_VERSION} from './catalog.js';
import {ARMOR,WEAPONS,CLASS_RULES} from './v2/rules.js';
import {castingEquipment} from './v2/spellAdapter.js';
import {CASTERS} from './v2/spellProgression.js';
import {INVOCATIONS} from './v2/invocations.js';
import {ENGINE_2024,RULES_2024} from './rules2024/progression.js';

const slug=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const identity=i=>slug(i.system?.identifier||i.name);
const styles=['defense','dueling','great-weapon-fighting','two-weapon-fighting','archery','protection'];
const classId=i=>({guerreiro:'fighter',barbaro:'barbarian',ladino:'rogue',monge:'monk',mago:'wizard'}[identity(i)]||identity(i));
const armorId=i=>({'padded-armor':'padded','leather-armor':'leather','studded-leather-armor':'studded-leather','hide-armor':'hide','half-plate-armor':'half-plate','splint-armor':'splint','plate-armor':'plate'}[identity(i)]||identity(i));
const needsReview=message=>arenaError(`Revisão do mestre necessária: ${message}`);
const one=(items,label)=>{if(items.length>1)throw needsReview(`${label} ambíguo na ficha.`);return items[0]||null;};

// Derive only choices evidenced by the synchronized Actor or a previous GM
// review. Validation below is the same adapter used for manual approval; it
// cannot certify an incomplete projection or invent a class/loadout choice.
export function automaticCharacterProfile(character,approval=null,review=null){
  if(!character.active||character.dead||character.retired)throw arenaError('Personagem inativo, morto ou aposentado.');
  if(character.arena_projection_status==='awaiting-sync')throw arenaError('Aguardando projeção completa do Foundry: a última atualização recebida não contém os dados de combate atuais.');
  const source=character.arena_source;
  if(source?.combatSchema!==2)throw arenaError('Abra o mundo Foundry com o Nimrod Sync atualizado e sincronize a ficha: a projeção de combate v2 ainda não chegou.');
  const items=source.items||[],classes=items.filter(i=>i.type==='class');
  if(!classes.length)throw needsReview('a projeção sincronizada ainda não contém uma classe de personagem.');
  if(classes.every(i=>i.system?.source?.rules==='2024')){
    const saved=review?.selection||(approval?.profile?.format===3?approval.selection:null);
    const selection={...saved,rules:RULES_2024,engineVersion:ENGINE_2024};
    return {...profileFromCharacter(character,selection),selection};
  }
  if(items.some(i=>i.system?.source?.rules==='2024'))throw arenaError('Esta ficha contém regras D&D 2024 em uma combinação de edições ainda sem resolver validado. A ficha oficial do Foundry será preservada; ressincronizar ou confirmar regras 2014 não resolve essa incompatibilidade.');
  if(classes.length>1)throw arenaError('Multiclasse ainda não implementada para esta combinação de classes 2014. A ficha oficial do Foundry será preservada.');
  const id=classId(classes[0]),level=classes[0].system?.levels;
  if(!CLASS_RULES[id]?.validated)throw needsReview('classe ainda sem capacidades validadas.');
  const previous=approval?.profile?.class===id?approval:null;
  if(classes[0].system?.source?.rules!=='2014'&&!(previous?.approval_mode!=='automatic'&&previous?.approved_by&&previous.profile.rules===RULES_VERSION))throw needsReview('a origem das regras 2014 não está identificada na classe.');
  const saved=previous?.selection||{};
  const equipped=items.filter(i=>i.system?.equipped);
  const armor=one(equipped.filter(i=>i.type==='equipment'&&armorId(i)!=='none'&&Object.hasOwn(ARMOR,armorId(i))),'Armadura');
  const shield=one(equipped.filter(i=>i.type==='equipment'&&identity(i)==='shield'),'Escudo');
  const weapons=equipped.filter(i=>i.type==='weapon');
  if(weapons.length>2)throw needsReview('mais de duas armas equipadas.');
  let main=weapons[0]||null,offhand=null;
  if(weapons.length===2){
    main=weapons.find(i=>i._id===saved.weaponItemId)||one(weapons.filter(i=>identity(i)===previous?.profile?.weapon),'Arma principal');
    offhand=weapons.find(i=>i._id===saved.offhandItemId)||one(weapons.filter(i=>identity(i)===previous?.profile?.offhand),'Segunda arma');
    if(!main||!offhand||main===offhand)throw needsReview('identifique a arma principal e a segunda arma.');
  }
  const key=main?identity(main):'unarmed',spec=WEAPONS[key];
  const properties=main?.system?.properties;
  const hasTwoHands=Array.isArray(properties)?properties.includes('two'):!!properties?.two;
  let twoHanded=hasTwoHands;
  if(spec?.[4]&&!shield&&!offhand){
    if(saved.weaponItemId===main._id&&typeof saved.twoHanded==='boolean')twoHanded=saved.twoHanded;
    else if(previous?.profile?.weapon===key&&typeof previous.profile.twoHanded==='boolean')twoHanded=previous.profile.twoHanded;
    else throw needsReview('defina uma ou duas mãos para a arma versátil.');
  }
  let chosenStyles=[];
  if(id==='fighter'||['paladin','ranger'].includes(id)&&level>=2){
    chosenStyles=items.filter(i=>i.type==='feat').map(identity).map(s=>s.replace(/^fighting-style-/,'')).filter(s=>styles.includes(s));
    if(!chosenStyles.length&&previous)chosenStyles=previous.profile.styles||[previous.profile.style].filter(Boolean);
    const count=id==='fighter'&&level>=10?2:1;
    if(chosenStyles.length!==count||new Set(chosenStyles).size!==count)throw needsReview('estilo de luta não identificado de forma única.');
    // Feature order is not meaningful. Preserve the previous explicit order.
    if(saved.style&&chosenStyles.includes(saved.style))chosenStyles=[saved.style,...chosenStyles.filter(s=>s!==saved.style)];
  }
  const choices=structuredClone(previous?.profile?.choices||{});
  if(id==='warlock'){
    const feats=items.filter(i=>i.type==='feat').map(identity);
    choices.invocations=feats.filter(f=>Object.hasOwn(INVOCATIONS,f));
    if(level>=3){const pacts=feats.filter(f=>['pact-of-the-blade','pact-of-the-tome'].includes(f));if(pacts.length!==1)throw needsReview('pacto não identificado de forma única.');choices.pact=pacts[0].replace('pact-of-the-','');if(choices.pact==='blade')choices.pactWeapon=key;}
  }
  if(id==='druid'&&level<2)choices.wildShapeForms=[];
  const selection={rules:RULES_VERSION,engineVersion:'arena-2.0.0',weaponItemId:main?main._id:'unarmed',offhandItemId:offhand?offhand._id:null,
    armorItemId:armor?armor._id:null,shieldItemId:shield?shield._id:null,style:chosenStyles[0]||'defense',secondaryStyle:chosenStyles[1]||null,twoHanded};
  if(Object.hasOwn(CASTERS,id)){
    selection.classChoices=choices;
    const validFocus=items.filter(i=>{try{return castingEquipment(source,{focusItemId:i._id}).hasFocus;}catch{return false;}});
    const focus=validFocus.find(i=>i._id===saved.focusItemId)||one(validFocus.filter(i=>i.system?.equipped),'Foco equipado')||one(validFocus,'Foco de conjuração');
    selection.focusItemId=focus?focus._id:null;
    if(saved.focusOnShield&&saved.focusItemId===focus?._id&&saved.shieldItemId===shield?._id)selection.focusOnShield=true;
    if(saved.materialItems)selection.materialItems=structuredClone(saved.materialItems);
  }
  return {...profileFromCharacter(character,selection),selection};
}
