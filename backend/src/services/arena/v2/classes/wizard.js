import {modifier} from '../rules.js';
import {damageGroup,rollDamage} from '../combat.js';
import {casterAction,casterRange,casterBeforeAction} from '../spellAi.js';
import {arenaError} from '../../catalog.js';
export function wizard(p){
  const level=p.level;
  return {attacks:1,critical:20,initiative:0,resources:{'overchannel-uses':0,'arcane-recovery':1},turnStart:[],action:casterAction,preferredRange:casterRange,beforeAction:casterBeforeAction,
    castingOptions:({actor,spec,options})=>{
      const slots=options.sculptTargets||[];
      if(!Array.isArray(slots)||slots.length>1+spec.level||new Set(slots).size!==slots.length||slots.some(slot=>!Number.isInteger(slot)||slot===actor.slot)||slots.length&&(level<2||spec.school!=='evo'||!spec.target.template.type))throw arenaError('Sculpt Spells exige área de evocação e outras criaturas, sem proteger o próprio conjurador.');
      return {meta:{sculptSlots:slots}};
    },
    potentCantrip:level>=6,
    configureCasting:actor=>{
      if(level>=18)for(const id of actor.choices.spellMastery)actor.spellcasting.free[id]={uses:null};
      if(level>=20)for(const id of actor.choices.signatureSpells){actor.spellcasting.free[id]={uses:1};if(!actor.spellcasting.known.includes(id))actor.spellcasting.known.push(id);}
    },
    spellDamageBonus:({actor,spec,cast})=>{
      if(level>=10&&spec.school==='evo'&&!cast.empoweredEvocation){cast.empoweredEvocation=true;return modifier(actor.abilities.int);}return 0;
    },
    prepareSpellDamage:({actor,spec,cast})=>{
      if(cast.overchannelDecided)return;cast.overchannelDecided=true;
      const used=actor.resources['overchannel-uses'],risk=(used+1)*cast.level*6.5;
      if(level>=14&&spec.level>0&&cast.level<=5&&(used===0||actor.strategy==='aggressive'&&actor.hp>risk+20)){
        actor.resources['overchannel-uses']++;cast.overchannel=true;
      }
    },
    maxSpellDamage:(_actor,_spec,_level,cast)=>cast.overchannel===true,
    afterCast:({actor,cast,...context})=>{
      if(cast.overchannel){
        const uses=actor.resources['overchannel-uses'];context.emit({type:'overchannel',actor:actor.slot,spell:cast.spell,uses});
        if(uses>1){const rolls=rollDamage(context.dice,uses*cast.level,12);damageGroup(actor,[{raw:rolls.reduce((n,r)=>n+r.value,0),type:'necrotic'}],context,{source:actor.slot,magical:true,ignoreDefenses:true});context.emit({type:'overchannel-backlash',actor:actor.slot,rolls:rolls.map(r=>r.value),uses});}
      }
    },
  };
}
