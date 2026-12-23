import {canReact,canHarm,endConcentration} from '../combat.js';
import {modifier,proficiency,WEAPONS} from '../rules.js';
import {has,incapacitated,distance,save,weaponAttack,rollDamage,damage,heal,approach,dash,speed} from '../combat.js';

const die=level=>level>=17?10:level>=11?8:level>=5?6:4;
const monkWeapon=id=>id==='unarmed'||id==='shortsword'||['club','dagger','greatclub','handaxe','javelin','light-hammer','mace','quarterstaff','sickle','spear'].includes(id)&&!WEAPONS[id][3].includes('twoHanded');
function condition(target,actor,id){target.effects=target.effects.filter(e=>!(e.condition===id&&e.source===actor.slot));target.effects.push({id,condition:id,source:actor.slot,...(id==='prone'?{}:{untilSourceEnd:actor.slot,expires:actor.turns+1})});}
export function monk(p){
  const level=p.level,dc=a=>8+proficiency(level)+modifier(a.abilities.wis);
  return {
    attacks:level>=5?2:1,critical:20,initiative:0,resources:{ki:level>=2?level:0,'wholeness-of-body':level>=6?1:0},
    initial:{sanctuary:level>=11,vibrationTarget:null},turnStart:[],saveProficiencies:level>=14?['str','dex','con','int','wis','cha']:['str','dex'],
    saveRerollResource:level>=14?'ki':null,evasion:level>=7,magicalUnarmed:level>=6,diseaseImmune:level>=10,
    speed:()=>level>=18?30:level>=14?25:level>=10?20:level>=6?15:level>=2?10:0,
    useDex:(_a,id)=>monkWeapon(id),
    weaponSpec:(_a,id)=>id==='unarmed'?[1,die(level),'bludgeoning',[],null,null,null,0]:monkWeapon(id)&&WEAPONS[id][1]<die(level)?[1,die(level),WEAPONS[id][2],WEAPONS[id][3],WEAPONS[id][4]?Math.max(WEAPONS[id][4],die(level)):null,...WEAPONS[id].slice(5)]:null,
    conditionSuppressed:(_a,id)=>level>=10&&id==='poisoned',
    resistance:(a,type)=>a.effects.some(e=>e.id==='empty-body')&&type!=='force',
    damageImmunity:(_a,type)=>level>=10&&type==='poison',
    onInitiative:({actor,emit})=>{if(level===20&&actor.resources.ki===0){actor.resources.ki=4;emit({type:'perfect-self',actor:actor.slot,ki:4});}},
    sanctuaryDc:dc,
    beforeAction:({actor,emit})=>{
      if(level>=2&&actor.bonus&&actor.resources.ki>0&&actor.strategy==='defensive'&&actor.hp<actor.maxHp/2){actor.bonus--;actor.resources.ki--;actor.dodging=true;emit({type:'patient-defense',actor:actor.slot,ki:actor.resources.ki});}
    },
    closeRange:({actor,target,...context})=>{
      if(level>=2&&actor.bonus&&actor.resources.ki>0&&!has(actor,'frightened')){actor.bonus--;actor.resources.ki--;dash(actor,context,{bonusAction:true});return approach(actor,target,context);}return false;
    },
    action:({actor,target,...context})=>{
      if(level>=7&&(has(actor,'frightened')||has(actor,'charmed'))){
        const id=has(actor,'frightened')?'frightened':'charmed';actor.conditions=actor.conditions.filter(c=>c!==id);actor.effects=actor.effects.filter(e=>e.condition!==id);context.emit({type:'stillness-of-mind',actor:actor.slot,condition:id});return true;
      }
      const threshold={aggressive:.25,balanced:.55,defensive:.8}[actor.strategy];
      if(actor.resources['wholeness-of-body']>0&&actor.hp/actor.maxHp<=threshold){actor.resources['wholeness-of-body']--;heal(actor,3*level,'wholeness-of-body',context.emit);return true;}
      if(level>=18&&actor.resources.ki>=4&&!actor.effects.some(e=>e.id==='empty-body')){
        actor.resources.ki-=4;actor.effects.push({id:'empty-body',condition:'invisible',untilSourceStart:actor.slot,expires:actor.turns+10});context.emit({type:'empty-body',actor:actor.slot,ki:actor.resources.ki});return true;
      }
      if(actor.vibrationTarget===target.slot&&target.hp&&canHarm(actor,target)){
        actor.vibrationTarget=null;const survived=save(target,'con',dc(actor),context,{reason:'quivering-palm'});
        context.emit({type:'quivering-palm-ended',actor:actor.slot,target:target.slot,saved:survived});
        if(survived){const rolls=rollDamage(context.dice,10,10);damage(target,rolls.reduce((n,r)=>n+r.value,0),'necrotic',context,{source:actor.slot,magical:true});context.emit({type:'quivering-palm-dice',actor:actor.slot,rolls:rolls.map(r=>r.value)});}
        else {const previousHp=target.hp;target.hp=0;target.capabilities.preventKnockout?.({actor:target,previousHp,rawLoss:previousHp,...context});if(!target.hp){endConcentration(target,context,'unconscious');context.emit({type:'knockout',actor:target.slot,condition:'unconscious',remainingHp:0});}}
        return true;
      }
      return false;
    },
    onHit:({actor,target,weapon,attack,tag,rawDamage,...context})=>{
      if(level>=17&&weapon==='unarmed'&&actor.vibrationTarget!==target.slot&&actor.resources.ki>=3&&target.hp>rawDamage){actor.resources.ki-=3;actor.vibrationTarget=target.slot;context.emit({type:'quivering-palm',actor:actor.slot,target:target.slot,ki:actor.resources.ki});}
      if(tag==='flurry'&&level>=3){
        if(!has(target,'prone')&&actor.strategy==='aggressive'){if(!save(target,'dex',dc(actor),context,{reason:'open-hand-technique'}))condition(target,actor,'prone');}
        else {condition(target,actor,'no-reactions');}
        context.emit({type:'open-hand-technique',actor:actor.slot,target:target.slot});
      }
      if(level>=5&&!attack.ranged&&!has(target,'stunned')&&actor.resources.ki>0&&target.hp>rawDamage){actor.resources.ki--;if(!save(target,'con',dc(actor),context,{reason:'stunning-strike'}))condition(target,actor,'stunned');context.emit({type:'stunning-strike',actor:actor.slot,target:target.slot,ki:actor.resources.ki});}
    },
    bonusAction:({actor,target,attacked,...context})=>{
      if(!actor.bonus||!attacked||!target.hp||!monkWeapon(actor.weapon))return;
      const flurry=level>=2&&actor.resources.ki>0&&(actor.strategy==='aggressive'||actor.strategy==='balanced'&&actor.resources.ki>2);
      actor.bonus--;if(flurry){actor.resources.ki--;context.emit({type:'flurry-of-blows',actor:actor.slot,ki:actor.resources.ki});}
      for(let i=0;i<(flurry?2:1)&&actor.hp&&target.hp;i++)weaponAttack(actor,target,context,{weaponId:'unarmed',tag:flurry?'flurry':'martial-arts'});
    },
    beforeDamage:({actor,source,amount,ranged,attack,weaponSpec,cause,...context})=>{
      if(level>=4&&cause==='fall'&&canReact(actor)&&!incapacitated(actor)){actor.reaction--;context.emit({type:'slow-fall',actor:actor.slot,reduction:5*level});return {reduction:5*level};}
      if(level<3||!ranged||!attack||!weaponSpec||!canReact(actor)||amount<=0)return null;
      actor.reaction--;const roll=context.dice.roll(10),reduction=roll+modifier(actor.abilities.dex)+level,remaining=Math.max(0,amount-reduction);
      context.emit({type:'deflect-missiles',actor:actor.slot,roll,reduction,remaining});
      if(!remaining&&actor.resources.ki>0&&source?.hp>0&&distance(actor,source)<=60&&!actor.offhand&&!actor.shield){
        actor.resources.ki--;const sides=Math.max(weaponSpec?.[1]||4,die(level));context.emit({type:'return-missile',actor:actor.slot,target:source.slot,ki:actor.resources.ki});
        weaponAttack(actor,source,context,{weaponId:'deflected-missile',spec:[1,sides,weaponSpec?.[2]||'piercing',['ranged'],null,20,60],abilityOverride:Math.max(modifier(actor.abilities.str),modifier(actor.abilities.dex)),reaction:true});
      }
      return {reduction};
    },
  };
}
