import {arenaError} from '../catalog.js';
import {SRD_SPELLS,spellSpec} from './spellCatalog.js';
import {invocationSpells} from './invocations.js';
const neutral=v=>v==null||v===0||v===false||typeof v==='string'&&['','0'].includes(v.trim());
const sorted=value=>value instanceof Set?[...value].sort():Array.isArray(value)?value.map(sorted):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,sorted(value[k])])):value;
const same=(a,b)=>JSON.stringify(sorted(a))===JSON.stringify(sorted(b));
const part=p=>({number:p?.number??0,denomination:p?.denomination??0,bonus:neutral(p?.bonus)?'':String(p.bonus),types:[...(p?.types||[])].sort(),custom:p?.custom?.enabled?{enabled:true,formula:p.custom.formula}:{enabled:false},scaling:{mode:p?.scaling?.mode||'',number:p?.scaling?.number??null,formula:p?.scaling?.formula||''}});
function activity(a){
  return {type:a.type,activation:a.activation?.override?a.activation:null,duration:a.duration?.override?a.duration:null,range:a.range?.override?a.range:null,target:a.target?.override?a.target:null,
    attack:a.attack?{ability:a.attack.ability||'',bonus:neutral(a.attack.bonus)?'':a.attack.bonus,flat:!!a.attack.flat,critical:a.attack.critical?.threshold??20,type:a.attack.type}:null,
    save:a.save?{ability:(Array.isArray(a.save.ability)?a.save.ability:[a.save.ability]).filter(Boolean).sort(),dc:{calculation:a.save.dc?.calculation||'',formula:a.save.dc?.formula||''}}:null,
    damage:a.damage?{onSave:a.damage.onSave||'',parts:(a.damage.parts||[]).map(part),critical:neutral(a.damage.critical?.bonus)?'':a.damage.critical.bonus}:null,
    healing:a.healing?part(a.healing):null,effects:(a.effects||[]).length};
}
const effects=values=>(values||[]).map(e=>({changes:(e.changes||[]).map(c=>({key:c.key,mode:c.mode,value:String(c.value)})),statuses:[...(e.statuses||[])].sort(),transfer:!!e.transfer}));
const identity=item=>String(item.system?.identifier||'').toLowerCase();
export function activeSpells(source,choices={}){
  const spells=[];
  for(const item of source.items||[]){
    if(item.type!=='spell')continue;
    const s=item.system||{},id=identity(item),reference=SRD_SPELLS[id];
    // An unprepared spell is not a combat option. Its metadata is retained in
    // the synchronized source; no unsupported prepared/known spell is skipped.
    if(s.level>0&&s.preparation?.mode==='prepared'&&s.preparation.prepared===false&&!choices.signatureSpells?.includes(id))continue;
    if(!/^5\.3\./.test(source.systemVersion))throw arenaError('Magias exigem os metadados dnd5e 5.3 verificados pelo adapter.');
    const spec=spellSpec(id);
    if(!reference||s.source?.rules!=='2014'||s.level!==spec.level||s.school!==spec.school)throw arenaError(`Regras/nível/escola de ${item.name} divergem do SRD 2014.`);
    const components=Array.isArray(s.properties)?s.properties:Object.keys(s.properties||{}).filter(k=>s.properties[k]);
    const range=v=>({value:Number(v?.value)||0,units:v?.units||''});
    if(!same([...components].sort(),[...spec.components].sort())||!same(range(s.range),range(reference.range))||s.activation?.type!==reference.activation.type)throw arenaError(`Componentes, alcance ou ação de ${item.name} foram alterados.`);
    const actual=Object.values(s.activities||{}).map(activity).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))),expected=Object.values(reference.activities).map(activity).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
    if(!same(actual,expected)||!same(effects(item.effects),effects(reference.effects)))throw arenaError(`Atividades/efeitos de ${item.name} não correspondem à magia canônica.`);
    const free=[...(choices.spellMastery||[]),...(choices.signatureSpells||[]),...invocationSpells(choices),...Object.values(choices.arcanum||{})].includes(id);
    if(Object.values(s.activities||{}).some(a=>a.consumption?.targets?.length)&&!free)throw arenaError(`Consumo customizado em ${item.name}.`);
    if(['atwill','innate'].includes(s.preparation?.mode)&&spec.level>0&&!free)throw arenaError(`Conjuração sem espaço não reconhecida: ${item.name}.`);
    if(!spells.includes(id))spells.push(id);
  }
  return spells;
}
const arcane=['arcane-focus','crystal','orb','rod','staff','wand'],holy=['holy-symbol','amulet','emblem','reliquary'],druidic=['druidic-focus','sprig-of-mistletoe','totem','wooden-staff','yew-wand'],instruments=['lute','flute','horn','drum','lyre','viol','pan-flute','bagpipes','dulcimer','shawm'];
export function castingEquipment(source,selection){
  const items=source.items||[],focus=items.find(i=>i._id===selection.focusItemId),classId=items.find(i=>i.type==='class')?.system?.identifier;
  const focusIds=['component-pouch',...(['wizard','sorcerer','warlock'].includes(classId)?arcane:classId==='bard'?instruments:classId==='druid'?druidic:['cleric','paladin'].includes(classId)?holy:[])];
  if(selection.focusItemId&&(!focus||!focusIds.includes(identity(focus))||!(focus.system?.quantity>0)))throw arenaError('Selecione um foco/bolsa de componentes real e apropriado à classe.');
  const hasHolySymbol=items.some(i=>holy.includes(identity(i))&&i.system?.quantity>0);
  if(selection.focusOnShield&&(!focus||!holy.includes(identity(focus))||!selection.shieldItemId))throw arenaError('Símbolo no escudo exige um símbolo sagrado real e o escudo selecionado.');
  const materials={},ids=[];
  for(const [id,itemId] of Object.entries(selection.materialItems||{})){
    const spec=spellSpec(id),item=items.find(i=>i._id===itemId),quantity=item?.system?.quantity;
    if(!item||!Number.isInteger(quantity)||quantity<1||ids.includes(itemId)||!spec.components.includes('material'))throw arenaError('Componente material inválido ou duplicado.');
    const conversion={gp:1,sp:.1,cp:.01,ep:.5,pp:10},price=(item.system.price?.value||0)*(conversion[item.system.price?.denomination]||0);
    if(spec.materials.cost>0&&price<spec.materials.cost)throw arenaError(`Componente de ${spec.name} abaixo do valor exigido.`);
    materials[id]=Math.min(100,quantity);ids.push(itemId);
  }
  return {hasFocus:!!focus,focusOnShield:!!selection.focusOnShield,hasHolySymbol,materials};
}
