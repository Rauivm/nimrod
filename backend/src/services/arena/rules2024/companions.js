import {modifier} from '../catalog.js';
import {incapacitated,distance,approach,speed,moveActor,weaponAttack,rollDamage,damageGroup,save,heal,checkFall} from './combat.js';
import {addEffect,removeEffects,expireEffects,startEffects,endEffects} from './effects.js';
import {canSee} from '../v2/visibility.js';
import {spellModifier2024,spellDc2024} from './casting.js';
import {auraPolicies2024} from './auras.js';
const sum=rolls=>rolls.reduce((n,r)=>n+r.value,0);
const damageTypes=['acid','cold','fire','lightning','poison'];
// Only an Owl is currently offered for Wild Companion. It is an actual SRD
// stat block, with its own HP, position, initiative and non-attack actions.
export function summonCompanion2024(owner,kind,c,{slot=1,element='fire',classId=null,concentrationKey=null,nonConcentration=false}={}){
  if(!['familiar','steed','dragon'].includes(kind)||!damageTypes.includes(element))throw Error('Unknown reviewed companion.');
  const old=c.actors.filter(a=>a.companionOwner===owner.slot&&a.companionKind===kind);for(const pet of old){pet.hp=0;pet.dismissed=true;}
  classId=classId||(kind==='familiar'?'druid':kind==='steed'?'paladin':'wizard');
  const ac=kind==='familiar'?11:kind==='steed'?10+slot:14+slot,hp=kind==='familiar'?1:kind==='steed'?5+10*slot:50+10*(slot-5);
  const abilities=kind==='familiar'?{str:3,dex:13,con:8,int:2,wis:12,cha:7}:kind==='steed'?{str:18,dex:12,con:14,int:6,wis:12,cha:8}:{str:19,dex:14,con:17,int:10,wis:14,cha:14};
  const attackBonus=owner.progression.proficiency+spellModifier2024(owner,classId),attack=kind==='dragon'?[1,6,'piercing',['reach'],null,null,null,0]:[1,8,'radiant',[],null,null,null,0];
  const aura=auraPolicies2024(),enemy=c.actors.find(a=>a.slot<2&&a.team!==owner.team),direction=Math.sign(owner.position-(enemy?.position??owner.position+1))||-1;
  let spawn=owner.position+5*direction;while(c.actors.some(a=>a.hp>0&&a.position===spawn&&!(a.elevation||0))&&Math.abs(spawn-owner.position)<30)spawn+=5*direction;
  const pet={name:kind==='familiar'?'Coruja familiar':kind==='steed'?'Montaria celestial':'Espírito dracônico',slot:c.actors.reduce((n,a)=>Math.max(n,a.slot),1)+1,team:owner.team,class:'fighter',level:owner.level,abilities,maxHp:hp,hp,temporaryHp:0,
    companionOwner:owner.slot,companionKind:kind,companionClass:classId,spellLevel:slot,element,concentrationKey,expires:kind==='dragon'?owner.turns+(nonConcentration?10:600):null,deathEndsDuel:false,
    creatureType:kind==='dragon'?'dragon':kind==='steed'?'celestial':'fey',size:kind==='familiar'?'tiny':'lg',speed:kind==='familiar'?5:kind==='steed'?60:30,
    weapon:`companion:${kind}`,armor:'none',magic:{},styles:[],feats:[],conditions:[],effects:[],exhaustion:0,resistances:kind==='dragon'?[...damageTypes]:[],immunities:[],vulnerabilities:[],skills:{},
    action:1,bonus:1,reaction:1,objectInteraction:0,position:spawn,elevation:owner.elevation||0,turns:0,resources:{'healing-touch':kind==='steed'?1:0},resourceDefinitions:{},
    capabilities:{...aura,initiative:modifier(abilities.dex),critical:20,saves:[],turnStart:[],turnEnd:[],armorClass:()=>ac,currentWeaponSpec:()=>attack,weaponSpec:()=>attack,canWieldWeapon:()=>kind!=='familiar',noAttack:kind==='familiar',flyby:kind==='familiar',
      flySpeed:()=>kind==='familiar'||kind==='dragon'||slot>=4?60:0,blindsightRange:kind==='dragon'?30:0,
      conditionSuppressed:(a,id)=>kind==='dragon'&&['charmed','frightened','poisoned'].includes(id)||aura.conditionSuppressed(a,id),weaponAbility:()=>kind==='familiar'?'dex':'str',weaponProficient:()=>true,weaponDamageModifier:()=>kind==='dragon'?4+slot:slot,weaponAttackBonus:()=>attackBonus-modifier(abilities.str)-owner.progression.proficiency},
  };
  if(kind==='familiar'){
    const natural=c.dice.roll(20);pet.initiative=natural+modifier(abilities.dex);pet.eligibleRound=pet.initiative<=(c.currentInitiative??c.mainInitiatives?.[owner.slot]??Infinity)?c.round:c.round+1;
    c.emit({type:'companion-initiative',actor:pet.slot,owner:owner.slot,roll:natural,total:pet.initiative});
  }
  c.actors.push(pet);pet.combatRoster=c.actors;owner.combatRoster=c.actors;
  checkFall(pet,c);
  c.emit({type:'companion-summoned',actor:owner.slot,companion:pet.slot,kind,name:pet.name,ac,maxHp:hp,spellLevel:slot});return pet;
}
export function cleanupCompanions2024(c){
  for(const pet of c.actors.filter(a=>a.companionKind)){
    const owner=c.actors.find(a=>a.slot===pet.companionOwner);
    if(!owner||owner.hp<=0||pet.concentrationKey&&owner.concentration?.key!==pet.concentrationKey||pet.expires!=null&&owner.turns>=pet.expires){if(!pet.dismissed)c.emit({type:'companion-dismissed',actor:pet.companionOwner,companion:pet.slot,kind:pet.companionKind});pet.dismissed=true;pet.hp=0;}
  }
}
function companionTurn(pet,c){
  pet.turns++;expireEffects(pet,'untilSourceStart',c);pet.reaction=1;pet.action=1;pet.bonus=1;pet.dodging=false;pet.movementSpent=0;pet.attacksThisTurn=0;pet.dashCount=0;pet.movementRemaining=speed(pet);pet.movementSpeedAtBudget=speed(pet);
  if(!pet.hp||pet.dismissed)return;
  const owner=c.actors.find(a=>a.slot===pet.companionOwner),target=c.actors.find(a=>a.slot<2&&a.team!==pet.team);
  if(!owner||!target?.hp)return;
  c.turnId++;const previous=c.activeSlot;c.activeSlot=pet.slot;c.emit({type:'companion-turn',actor:pet.slot,owner:owner.slot,kind:pet.companionKind,remainingHp:pet.hp});startEffects(pet,c);
  for(const provider of c.actors)if(provider!==pet&&provider.hp>0)provider.capabilities.onOtherTurnStart?.({actor:provider,target:pet,...c});
  if(!incapacitated(pet)){
    if(pet.companionKind==='familiar'){
      if(!pet.elevation)moveActor(pet,pet.position,c,{elevation:5});
      approach(pet,target,c,5);
      if(distance(pet,target)<=5+1e-8&&canSee(pet,target,c)){
        removeEffects(owner,e=>e.helped2024,c);addEffect(owner,{id:'familiar-help',helped2024:true,target:target.slot,source:pet.slot,untilSourceStart:pet.slot,expires:pet.turns+1},c);c.emit({type:'help',actor:pet.slot,target:target.slot,ally:owner.slot});
        moveActor(pet,owner.position,c,{elevation:5});
      }else pet.dodging=true;
    }else if(pet.companionKind==='steed'&&pet.resources['healing-touch']&&owner.hp<owner.maxHp&&distance(pet,owner)<=5){
      pet.resources['healing-touch']--;const rolls=rollDamage(c.dice,2,8);heal(owner,sum(rolls)+pet.spellLevel,'healing-touch',c.emit);c.emit({type:'healing-touch',actor:pet.slot,target:owner.slot});
    }else {
      const reach=pet.companionKind==='dragon'?10:5;approach(pet,target,c,reach);
      for(let n=0;n<(pet.companionKind==='dragon'?Math.floor(pet.spellLevel/2):1)&&pet.hp&&target.hp;n++)weaponAttack(pet,target,c,{weaponId:pet.weapon,spec:pet.capabilities.weaponSpec(),attackBonusOverride:owner.progression.proficiency+spellModifier2024(owner,pet.companionClass),damageModifierOverride:pet.companionKind==='dragon'?4+pet.spellLevel:pet.spellLevel});
      if(pet.companionKind==='dragon'&&pet.hp&&target.hp&&distance(pet,target)<=30){
        const dx=target.position-pet.position,dy=(target.elevation||0)-(pet.elevation||0),dist=Math.hypot(dx,dy)||1;
        const inside=a=>{const x=a.position-pet.position,z=(a.elevation||0)-(pet.elevation||0),along=(x*dx+z*dy)/dist,lateral=Math.abs(x*dy-z*dx)/dist;return along>0&&along<=30&&lateral<=along/2;};
        const recipients=c.actors.filter(a=>a.hp>0&&a!==pet&&inside(a));
        const safe=recipients.every(a=>a.team!==pet.team);
        if(safe){const raw=sum(rollDamage(c.dice,2,6));for(const recipient of recipients){const saved=save(recipient,'dex',spellDc2024(owner,pet.companionClass),c,{reason:'dragon-breath',source:pet});damageGroup(recipient,[{raw,type:pet.element}],c,{source:pet.slot,saved,saveHalf:true,saveAbility:'dex'});}}
        c.emit({type:'dragon-breath',actor:pet.slot,target:safe?target.slot:null,damageType:pet.element,aimedAwayFromAllies:!safe});
      }
    }
  }
  endEffects(pet,c);expireEffects(pet,'untilSourceEnd',c);c.activeSlot=previous;
}
export function beforeTurnCompanions2024(actor,_target,c){
  cleanupCompanions2024(c);
  c.currentInitiative=c.mainInitiatives[actor.slot]-(c.round===1&&actor.turns>=1&&actor.capabilities.extraFirstTurn?10:0);
  for(const pet of c.actors.filter(a=>a.companionKind==='familiar'&&a.eligibleRound<=c.round&&a.actedRound!==c.round&&a.initiative>c.currentInitiative).sort((a,b)=>b.initiative-a.initiative||a.slot-b.slot)){pet.actedRound=c.round;companionTurn(pet,c);}
}
export function afterTurnCompanions2024(actor,c){
  cleanupCompanions2024(c);
  for(const pet of c.actors.filter(a=>a.companionOwner===actor.slot&&a.companionKind!=='familiar'&&a.ownerTurn!==actor.turns)){pet.ownerTurn=actor.turns;companionTurn(pet,c);}
  const remaining=c.round===1?c.roundOrder?.slice(c.orderIndex+1):c.order?.slice(c.orderIndex+1),nextSlot=remaining?.[0];
  if(nextSlot==null)for(const pet of c.actors.filter(a=>a.companionKind==='familiar'&&a.eligibleRound<=c.round&&a.actedRound!==c.round).sort((a,b)=>b.initiative-a.initiative||a.slot-b.slot)){pet.actedRound=c.round;companionTurn(pet,c);}
}
