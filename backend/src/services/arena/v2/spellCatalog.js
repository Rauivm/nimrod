import {readFileSync} from 'node:fs';
import {arenaError} from '../catalog.js';
const data=JSON.parse(readFileSync(new URL('./data/srdSpells.json',import.meta.url),'utf8'));
export const SRD_SPELLS=Object.freeze(data.spells);
export const SPELL_PROVENANCE=Object.freeze(data.provenance);
// Every entry here has a concrete resolver. The source compendium is reference
// data only: activities alone omit important prose (e.g. Flame Strike scaling).
const implemented={
  'fire-bolt':{kind:'attack'},'chill-touch':{kind:'attack',rider:'no-healing'},'ray-of-frost':{kind:'attack',rider:'slow-10'},'shocking-grasp':{kind:'attack',rider:'no-reactions',metalAdvantage:true},
  'produce-flame':{kind:'attack',range:30},'eldritch-blast':{kind:'attack',beams:'cantrip'},
  'acid-splash':{kind:'save'},'poison-spray':{kind:'save'},'sacred-flame':{kind:'save'},'vicious-mockery':{kind:'save',rider:'mockery'},
  'inflict-wounds':{kind:'attack'},'guiding-bolt':{kind:'attack',rider:'guiding-bolt'},'scorching-ray':{kind:'attack',beams:'slot-plus-one'},
  'burning-hands':{kind:'save',range:15},thunderwave:{kind:'save',range:15,rider:'push-10'},shatter:{kind:'save'},fireball:{kind:'save'},'lightning-bolt':{kind:'save',range:100},
  'ice-storm':{kind:'save',scaling:[1,0],terrain:{radius:20,magical:true}},blight:{kind:'save'},'cone-of-cold':{kind:'save',range:60},'flame-strike':{kind:'save',scaling:[0,1]},
  'chain-lightning':{kind:'save'},harm:{kind:'save',minimumHp:1,rider:'harm-max-hp'},'finger-of-death':{kind:'save'},'fire-storm':{kind:'save'},sunburst:{kind:'save',rider:'blindness'},'meteor-swarm':{kind:'save'},
  'magic-missile':{kind:'missile'},
  'cure-wounds':{kind:'heal'},'healing-word':{kind:'heal'},'mass-healing-word':{kind:'heal'},'mass-cure-wounds':{kind:'heal'},heal:{kind:'heal',fixed:70,perSlot:10},'mass-heal':{kind:'heal',fixed:700},
  shield:{kind:'buff',ac:5,until:'start',rounds:1},'mage-armor':{kind:'buff',baseAc:13,rounds:4800},'shield-of-faith':{kind:'buff',ac:2,rounds:100},
  bless:{kind:'buff',rollBonus:{die:4,sign:1,kinds:['attack','save']},rounds:10},bane:{kind:'debuff',save:'cha',rollBonus:{die:4,sign:-1,kinds:['attack','save']},rounds:10},
  guidance:{kind:'buff',rollBonus:{die:4,sign:1,kinds:['check'],singleUse:true},rounds:10},resistance:{kind:'buff',rollBonus:{die:4,sign:1,kinds:['save'],singleUse:true},rounds:10},
  'false-life':{kind:'temporary-hp'},blur:{kind:'buff',incomingDisadvantage:true,rounds:10},'greater-invisibility':{kind:'buff',condition:'invisible',rounds:10},invisibility:{kind:'buff',condition:'invisible',endsOnHostile:true,rounds:600},
  heroism:{kind:'buff',fearImmunity:true,temporaryHpEachTurn:true,rounds:10},'protection-from-poison':{kind:'buff',resistance:'poison',saveAdvantage:'poison',rounds:600},
  'protection-from-energy':{kind:'buff',chooseResistance:['acid','cold','fire','lightning','thunder'],rounds:600},
  'lesser-restoration':{kind:'restoration',conditions:['blinded','deafened','paralyzed','poisoned']},'greater-restoration':{kind:'restoration',conditions:['charmed','petrified'],restoreMaxHp:true},
  'blindness-deafness':{kind:'control',condition:'blinded',save:'con',repeat:'con',rounds:10},'hold-person':{kind:'control',condition:'paralyzed',save:'wis',repeat:'wis',humanoid:true,rounds:10},'hold-monster':{kind:'control',condition:'paralyzed',save:'wis',repeat:'wis',rounds:10},
  'faerie-fire':{kind:'control',save:'dex',highlight:true,rounds:10},'hideous-laughter':{kind:'control',save:'wis',repeat:'wis',condition:'incapacitated',prone:true,breakOnDamage:'wis',rounds:10},
  'power-word-stun':{kind:'control',condition:'stunned',repeat:'con',hpLimit:150,rounds:null},
  slow:{kind:'control',save:'wis',repeat:'wis',slow:true,noReactions:true,speedFactor:.5,ac:-2,savePenalty:{dex:2},rounds:10},
  'spike-growth':{kind:'zone',terrain:{radius:20,magical:true},spikes:true},
  'sleet-storm':{kind:'zone',save:'dex',terrain:{radius:40,magical:true},obscurity:{radius:40,height:20},sleet:true},
  'commune-with-nature':{kind:'ritual-question'},
  'true-strike':{kind:'buff',trueStrike:true,rounds:1,until:'end'},'longstrider':{kind:'buff',speed:10,rounds:600},
  'counterspell':{kind:'counterspell'},'dispel-magic':{kind:'dispel'},'misty-step':{kind:'teleport',range:30},'dimension-door':{kind:'teleport',range:500},
  'circle-of-death':{kind:'save'},'power-word-kill':{kind:'instant-death',hpLimit:100},darkness:{kind:'zone',darkness:{radius:15}},'hellish-rebuke':{kind:'save'},
  sanctuary:{kind:'buff',ward:true,rounds:10},
  light:{kind:'utility',illumination:true},'mage-hand':{kind:'utility',hand:true},thaumaturgy:{kind:'utility'},'spare-the-dying':{kind:'utility',stabilize:true},
  revivify:{kind:'revive',deathRounds:10,restoredHp:1},'raise-dead':{kind:'revive',deathRounds:144000,restoredHp:1},
  'beacon-of-hope':{kind:'buff',maxHealingDice:true,saveAdvantageAbilities:['wis'],rounds:10},
  'spiritual-weapon':{kind:'spiritual-weapon',rounds:10},'guardian-of-faith':{kind:'guardian',rounds:4800},
  'divine-favor':{kind:'buff',weaponExtra:{count:1,sides:4,type:'radiant'},rounds:10},
  'hunters-mark':{kind:'mark',weaponMark:{count:1,sides:6},rounds:600},
  'death-ward':{kind:'buff',deathWard:true,rounds:4800},
  'protection-from-evil-and-good':{kind:'buff',protectionCreatureTypes:['aberration','celestial','elemental','fey','fiend','undead'],rounds:100},
  'freedom-of-movement':{kind:'buff',freedomOfMovement:true,rounds:600},
  'zone-of-truth':{kind:'truth-zone',rounds:100},commune:{kind:'ritual-question'},
};
const sightRequired=new Set(['poison-spray','sacred-flame','vicious-mockery','magic-missile','healing-word','mass-healing-word','heal','mass-heal','harm','blindness-deafness','hold-person','hold-monster','hideous-laughter','power-word-stun','power-word-kill','hellish-rebuke','hunters-mark','misty-step']);
export const IMPLEMENTED_SPELLS=Object.freeze(implemented);
for(const id of Object.keys(implemented))if(!SRD_SPELLS[id])throw Error(`Resolver without SRD 2014 data: ${id}`);
export function spellSpec(id){
  if(!Object.hasOwn(implemented,id))throw arenaError(`Magia ${SRD_SPELLS[id]?.name||id} ainda não possui um efeito validado no motor.`);
  return {...SRD_SPELLS[id],...implemented[id],requiresSight:sightRequired.has(id)};
}
export function spellCatalog(){return Object.keys(implemented).map(id=>{const s=spellSpec(id);return {id,name:s.name,level:s.level,classes:s.classes,kind:s.kind,materials:s.materials,components:s.components};});}
export function spellParts(spec,slot,level,abilityModifier=0){
  if(spec.fixed!=null)return [{count:0,sides:0,type:'healing',bonus:spec.fixed+(spec.perSlot||0)*Math.max(0,slot-spec.level)}];
  if(!['attack','save','heal','missile'].includes(spec.kind))return [];
  const activity=Object.values(spec.activities).find(a=>a.damage?.parts?.length||a.healing);
  if(!activity)return [];
  const parts=activity.healing?[activity.healing]:activity.damage.parts;
  return parts.map((p,i)=>{
    if(p.custom?.enabled||!Number.isInteger(p.number)||!Number.isInteger(p.denomination)||p.types?.length!==1)throw Error(`Unreviewed SRD damage formula: ${spec.id}`);
    const steps=spec.level===0?Number(level>=5)+Number(level>=11)+Number(level>=17):Math.max(0,slot-spec.level);
    const perStep=spec.scaling?.[i]??(p.scaling?.mode==='whole'?p.scaling.number||0:0);
    const bonus=p.bonus==='@mod'?abilityModifier:/^[+-]?\d+$/.test(String(p.bonus))?Number(p.bonus):p.bonus==null||p.bonus===''?0:NaN;
    if(!Number.isFinite(bonus))throw Error('Unsupported bonus formula');
    return {count:p.number+steps*perStep,sides:p.denomination,type:p.types[0],bonus};
  });
}
