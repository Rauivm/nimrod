import {arenaError} from '../catalog.js';
import {spellRange,spellDuration} from './spellState.js';
import {modifier} from './rules.js';
export const METAMAGIC=['careful-spell','distant-spell','empowered-spell','extended-spell','heightened-spell','quickened-spell','subtle-spell','twinned-spell'];
export function twinEligible(spec,level,actorLevel){
  if(spec.range.units==='self'||spec.target.template.type||spec.kind==='missile'||spec.beams&&(spec.beams!=='cantrip'||actorLevel>=5))return false;
  if(['hold-person','invisibility','longstrider','blindness-deafness'].includes(spec.id)&&level>spec.level)return false;
  return ['attack','control','heal','buff'].includes(spec.kind)&&!['bless','mass-healing-word','mass-cure-wounds','mass-heal','bane'].includes(spec.id);
}
export function metamagicOptions({actor,spec,options}){
  const selected=options.metamagic??(actor.choices.metamagic.includes('heightened-spell')&&actor.resources['sorcery-points']>=3&&['save','control','debuff'].includes(spec.kind)?['heightened-spell']:[]);
  if(!Array.isArray(selected)||new Set(selected).size!==selected.length||selected.some(id=>!actor.choices.metamagic.includes(id))||selected.filter(id=>id!=='empowered-spell').length>1)throw arenaError('Metamagia desconhecida ou combinação inválida.');
  let cost=0;const overrides={},meta={selected:[...selected]},level=options.level??spec.level;
  for(const id of selected){
    switch(id){
      case 'empowered-spell':if(!['attack','save','missile'].includes(spec.kind))throw arenaError('Empowered Spell exige dano de magia.');meta.empoweredRequested=true;break;
      case 'quickened-spell':if(spec.activation.type!=='action'||spec.activation.value>1)throw arenaError('Quickened Spell exige uma magia de uma ação.');overrides.activation={...spec.activation,type:'bonus'};cost+=2;break;
      case 'subtle-spell':overrides.components=spec.components.filter(c=>!['vocal','somatic'].includes(c));meta.subtle=true;cost++;break;
      case 'distant-spell':if(spellRange(spec)<5)throw arenaError('Distant Spell exige alcance de pelo menos 5 pés.');overrides.range=spec.range.units==='touch'?30:spellRange(spec)*2;cost++;break;
      case 'extended-spell':{const rounds=spellDuration(spec);if(rounds<10||rounds==null)throw arenaError('Extended Spell exige duração de pelo menos um minuto.');overrides.rounds=Math.min(14400,rounds*2);cost++;break;}
      case 'heightened-spell':if(!['save','control','debuff'].includes(spec.kind)&&!spec.sleet)throw arenaError('Heightened Spell exige salvaguarda.');meta.heightened=true;cost+=3;break;
      case 'careful-spell':if(!['save','control','debuff'].includes(spec.kind)&&!spec.sleet)throw arenaError('Careful Spell exige salvaguarda.');meta.carefulSlots=options.carefulTargets||[];if(!Array.isArray(meta.carefulSlots)||meta.carefulSlots.length>Math.max(1,modifier(actor.abilities.cha))||new Set(meta.carefulSlots).size!==meta.carefulSlots.length||meta.carefulSlots.some(id=>!Number.isInteger(id)))throw arenaError('Alvos de Careful Spell inválidos.');cost++;break;
      case 'twinned-spell':if(!twinEligible(spec,level,actor.level)||!Array.isArray(options.additionalTargets)||options.additionalTargets.length!==1)throw arenaError('Twinned Spell exige uma magia de alvo único e um alvo adicional diferente.');meta.twinned=true;cost+=Math.max(1,level);break;
    }
  }
  if(actor.resources['sorcery-points']<cost+(meta.empoweredRequested?1:0))throw arenaError('Pontos de feitiçaria insuficientes.');
  return {spec:overrides,meta:{...meta,cost}};
}
export function metamagicSave(actor,target,spec,cast,context){
  if(cast.sculptSlots?.includes(target.slot)){context.emit({type:'saving-throw',actor:target.slot,dc:null,rolls:[],success:true,automatic:true,reason:'sculpt-spells'});return {automatic:true};}
  if(cast.carefulSlots?.includes(target.slot)){context.emit({type:'saving-throw',actor:target.slot,ability:spec.save||'spell',dc:null,rolls:[],success:true,automatic:true,reason:'careful-spell'});return {automatic:true};}
  const disadvantage=cast.heightened&&cast.heightenedTarget===target.slot&&!cast.heightenedUsed;
  if(disadvantage)cast.heightenedUsed=true;
  return {disadvantage};
}
