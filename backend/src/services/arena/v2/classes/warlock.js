import {canReact} from '../combat.js';
import {modifier} from '../rules.js';
import {has,incapacitated,distance,rollDamage,damageGroup,moveActor} from '../combat.js';
import {addEffect,temporaryHp} from '../effects.js';
import {casterAction,casterRange,casterBeforeAction} from '../spellAi.js';
import {spellPayment} from '../spellState.js';
import {castSpell} from '../spells.js';
import {invocationSpells} from '../invocations.js';
import {canSee} from '../visibility.js';
export function eldritchMaster(actor,context){
  if(actor.level!==20||!actor.action||incapacitated(actor)||!actor.resources['eldritch-master']&&!actor.eldritchMasterTurns)return false;
  if(!actor.eldritchMasterTurns)actor.eldritchMasterTurns=10;
  actor.action--;actor.eldritchMasterTurns--;
  if(!actor.eldritchMasterTurns){actor.spellcasting.pact.uses=4;actor.resources['eldritch-master']--;}
  context.emit({type:'eldritch-master',actor:actor.slot,turnsRemaining:actor.eldritchMasterTurns,pactUses:actor.spellcasting.pact.uses});return true;
}
export function warlock(p){
  const level=p.level,invoked=id=>(p.choices.invocations||[]).includes(id),blade=p.choices.pact==='blade';
  const luck=({actor,total,dc,...context})=>{
    if(actor.resources['dark-ones-own-luck']>0&&total<dc&&total+10>=dc){actor.resources['dark-ones-own-luck']--;const roll=context.dice.roll(10);context.emit({type:'dark-ones-own-luck',actor:actor.slot,roll});return roll;}return 0;
  };
  return {attacks:a=>invoked('thirsting-blade')&&(!a.weaponStowed||a.objectInteraction>0)?2:1,critical:20,initiative:0,turnStart:[],
    resources:{'dark-ones-own-luck':level>=6?1:0,'hurl-through-hell':level>=14?1:0,'eldritch-master':level===20?1:0},
    devilSight:invoked('devils-sight'),readAllWriting:invoked('eyes-of-the-rune-keeper'),
    configureActor:actor=>{if(invoked('beguiling-influence'))actor.skills={...actor.skills,dec:Math.max(1,actor.skills?.dec||0),per:Math.max(1,actor.skills?.per||0)};},
    onIncapacitated:({actor})=>{actor.eldritchMasterTurns=0;},
    spellRange:(_actor,spec)=>spec.id==='eldritch-blast'&&invoked('eldritch-spear')?300:null,
    configureCasting:actor=>{for(const id of invocationSpells(actor.choices))actor.spellcasting.free[id]={uses:null};},
    castingOptions:({spec})=>({spec:spec.id==='eldritch-blast'&&invoked('eldritch-spear')?{range:300}:{}}),
    magicalWeapon:(_actor,weapon)=>blade&&p.choices.pactWeapon===weapon,
    checkAdjustment:luck,saveAdjustment:luck,
    resistance:(actor,type,{magical,weapon})=>level>=10&&actor.choices.fiendishResistance===type&&!(weapon&&weapon!=='unarmed'&&magical),
    spellDamageBonus:({actor,spec})=>spec.id==='eldritch-blast'&&invoked('agonizing-blast')?modifier(actor.abilities.cha):0,
    extraDamagePackets:({actor,weapon})=>blade&&invoked('lifedrinker')&&weapon===actor.choices.pactWeapon?[{raw:Math.max(1,modifier(actor.abilities.cha)),type:'necrotic'}]:[],
    onKnockoutTarget:({actor,...context})=>temporaryHp(actor,Math.max(0,level+modifier(actor.abilities.cha)),{id:'dark-ones-blessing'},context),
    afterSuccessfulAttack:({actor,target,spec,...context})=>{
      if(spec?.id==='eldritch-blast'&&invoked('repelling-blast'))moveActor(target,target.position+Math.sign(target.position-actor.position||1)*10,context,{forced:true});
      if(level>=14&&actor.resources['hurl-through-hell']>0&&target.hp>0&&!target.absent){
        actor.resources['hurl-through-hell']--;target.absent={owner:actor.slot,returnTurn:actor.turns+1,position:target.position,elevation:target.elevation||0};context.emit({type:'hurl-through-hell',actor:actor.slot,target:target.slot,returnTurn:actor.turns+1});
      }
    },
    turnEnd:[({actor,...context})=>{
      for(const target of context.actors)if(target.absent?.owner===actor.slot&&target.absent.returnTurn<=actor.turns){
        const original=target.absent;target.absent=null;target.position=original.position;target.elevation=original.elevation;
        if(distance(actor,target)<5)target.position=actor.position+Math.sign(original.position-actor.position||1)*5;
        context.emit({type:'hurl-through-hell-return',actor:actor.slot,target:target.slot,position:target.position,elevation:target.elevation});
        if(target.creatureType!=='fiend'){const rolls=rollDamage(context.dice,10,10);damageGroup(target,[{raw:rolls.reduce((n,r)=>n+r.value,0),type:'psychic'}],context,{source:actor.slot,magical:true});context.emit({type:'hurl-through-hell-dice',actor:actor.slot,target:target.slot,rolls:rolls.map(r=>r.value)});}
      }
    }],
    afterDamage:({actor,source,amount,...context})=>{
      if(amount>0&&actor.hp>0&&source&&canReact(actor)&&actor.spellcasting.known.includes('hellish-rebuke')&&spellPayment(actor,'hellish-rebuke')&&distance(actor,source)<=60&&canSee(actor,source,context)){
        try{castSpell(actor,'hellish-rebuke',source,context,{reaction:true,incoming:{kind:'damaged',source:source.slot}});}catch(error){if(!error.statusCode)throw error;}
      }
    },
    beforeAction:casterBeforeAction,preferredRange:(actor,target,context)=>blade?5:casterRange(actor,target,context),
    action:({actor,target,...context})=>{
      if(invoked('devils-sight')&&actor.bonusSpellTurn!==context.turnId&&!actor.concentration&&actor.spellcasting.known.includes('darkness')&&spellPayment(actor,'darkness')){castSpell(actor,'darkness',actor,context);return true;}
      if(actor.eldritchMasterTurns>0)return eldritchMaster(actor,context);
      if(blade&&distance(actor,target)<=5)return false;
      return casterAction({actor,target,...context});
    },
  };
}
