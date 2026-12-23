import {modifier,WEAPONS} from './v2/rules.js';
import {STRATEGIES} from './catalog.js';
import {DiceRoller} from './dice.js';
import {approach,weaponAttack,incapacitated,heal,rollD20Test,speed,dash,has,endConcentration,moveActor,checkFall,escapeGrapple,currentWeaponSpec} from './v2/combat.js';
import {expireEffects,startEffects,endEffects} from './v2/effects.js';
import {attemptShield,applyMovementZones,applyStartZones,completePendingSpell,discardPendingSpell,pendingSpellRange} from './v2/spells.js';
import {canUseAction,canUseBonus,isSlowed,spendBudget,oneOption} from './v2/actions.js';

export function simulateDuel(input,injectedDice,driver) {
  const {snapshots,seed,maxRounds=50,engineVersion=driver.engineVersion}=input;
  const {engineVersion:ENGINE_VERSION,rulesVersion:RULES_VERSION}=driver;
  if(engineVersion!==ENGINE_VERSION||!Array.isArray(snapshots)||snapshots.length!==2||!Number.isInteger(maxRounds)||maxRounds<1||maxRounds>200)throw Error(driver.inputError || 'Invalid duel inputs');
  const actors=snapshots.map((s,i)=>{
    if(!STRATEGIES.includes(s.strategy))throw Error('Invalid strategy');
    return driver.createActor(driver.validateProfile(s.profile),i,s.strategy);
  });
  if(!driver.crossLevel&&actors[0].level!==actors[1].level)throw Error('Exact level pairing required');
  const dice=injectedDice || new DiceRoller(seed),events=[];let round=0;
  const emit=event=>{if(events.length>=50000)throw Error('Event budget exceeded');events.push({sequence:events.length,round,...event});};
  const context={dice,emit,actors:driver.companions?[...actors]:actors,round:0,turnId:0,reactToAttack:driver.reactToAttack||attemptShield,onMove:driver.onMove?(actor,from,to,c)=>{applyMovementZones(actor,from,to,c);driver.onMove(actor,from,to,c);}:applyMovementZones};
  driver.linkActors?.(actors,context);
  for(const actor of actors)actor.capabilities.onInitiative?.({actor,...context});
  const initiatives=actors.map(actor=>{const {rolls,natural}=rollD20Test(actor,context,{kind:'initiative',advantage:!!actor.capabilities.initiativeAdvantage,disadvantage:!!actor.capabilities.initiativeDisadvantage}),bonus=modifier(actor.abilities.dex)+actor.capabilities.initiative-(actor.capabilities.d20Penalty?.(actor)||0);emit({type:'initiative',actor:actor.slot,roll:natural,rolls,bonus,total:natural+bonus});return natural+bonus;});
  let first=initiatives[0]>=initiatives[1]?0:1;
  if(initiatives[0]===initiatives[1]){let a,b,attempts=0;do{a=dice.roll(20);b=dice.roll(20);emit({type:'initiative-tie',rolls:[a,b]});if(++attempts>100)throw Error('Initiative tie budget exceeded');}while(a===b);first=a>b?0:1;}
  const order=[first,1-first];emit({type:'order',order});let winner=null,ended=false;
  if(driver.companions){context.mainInitiatives=initiatives;context.order=order;}
  const firstRound=actors.flatMap(a=>[{slot:a.slot,total:initiatives[a.slot]},...(a.capabilities.extraFirstTurn?[{slot:a.slot,total:initiatives[a.slot]-10}]:[])]).sort((a,b)=>b.total-a.total||order.indexOf(a.slot)-order.indexOf(b.slot)).map(a=>a.slot);
  if(firstRound.length>2)emit({type:'order-first-round',order:firstRound});
  if(driver.companions)context.roundOrder=firstRound;
  for(round=1;round<=maxRounds;round++){
    for(const [orderIndex,slot] of (round===1?firstRound:order).entries()){
      context.round=round;context.orderIndex=orderIndex;const actor=actors[slot],target=actors[1-slot];driver.beforeTurn?.(actor,target,context);context.turnId++;context.activeSlot=slot;actor.turns++;
      const expire=kind=>expireEffects(actor,kind,context);
      expire('untilSourceStart');actor.dodging=false;actor.reaction=1;actor.action=1;actor.bonus=1;actor.attacksThisTurn=0;actor.movementSpent=0;actor.dashCount=0;actor.flying=!!actor.elevation;actor.objectInteraction=1;actor.disengaged=false;actor.movementRemaining=speed(actor);actor.movementSpeedAtBudget=speed(actor);
      emit({type:'turn',actor:slot,remainingHp:actor.hp,resources:{...actor.resources}});
      for(const hook of actor.capabilities.turnStart)hook({actor,target,...context,heal:(a,n,source)=>heal(a,n,source,emit)});
      startEffects(actor,context);
      applyStartZones(actor,context);
      for(const owner of actors)if(owner.slot!==actor.slot&&owner.hp>0)owner.capabilities.onOtherTurnStart?.({actor:owner,target:actor,...context});
      const endTurn=()=>{for(const hook of actor.capabilities.turnEnd||[])hook({actor,target,...context});endEffects(actor,context);driver.onTurnEnd?.(actor,context);expire('untilSourceEnd');checkFall(actor,context);if(actor.exhaustion>=6){actor.hp=0;emit({type:'exhaustion-death',actor:slot});}driver.afterTurn?.(actor,context);};
      if(!target.hp||!actor.hp){winner=target.hp?1-slot:actor.hp?slot:null;ended=true;break;}
      if(incapacitated(actor)){discardPendingSpell(actor,context,'incapacitated');endConcentration(actor,context,'incapacitated');actor.capabilities.onIncapacitated?.({actor,target,...context});emit({type:'incapacitated',actor:slot});endTurn();continue;}
      const turned=actor.effects.find(e=>e.turnedBy!=null);
      if(turned){discardPendingSpell(actor,context,'turned');dash(actor,context);moveActor(actor,actor.position+Math.sign(actor.position-target.position||1)*actor.movementRemaining,context);emit({type:'turned-flee',actor:slot,source:turned.turnedBy});endTurn();if(!actor.hp||!target.hp){winner=target.hp?1-slot:actor.hp?slot:null;ended=true;break;}continue;}
      const beforeBonus=actor.bonus;if(!actor.pendingSpell)actor.capabilities.beforeAction?.({actor,target,...context});if(actor.bonus<beforeBonus)actor.spentBonusTurn=context.turnId;
      if(!target.hp||!actor.hp){winner=target.hp?1-slot:actor.hp?slot:null;ended=true;break;}
      const threshold={aggressive:.25,balanced:.55,defensive:.8}[actor.strategy];
      const recover=canUseBonus(actor,context)&&actor.resources['second-wind']>0&&actor.hp/actor.maxHp<=threshold;
      if(recover){spendBudget(actor,'bonus',context);actor.resources['second-wind']--;const roll=dice.roll(10),healingModifier=actor.capabilities.secondWindModifier?.(actor)??actor.level,healed=driver.heal?driver.heal(actor,roll+healingModifier,'second-wind',emit):Math.min(actor.maxHp-actor.hp,roll+healingModifier);if(!driver.heal)actor.hp+=healed;emit({type:'second-wind',actor:slot,roll,modifier:healingModifier,healed,remainingHp:actor.hp,usesLeft:actor.resources['second-wind']});actor.capabilities.afterSecondWind?.({actor,target,...context});}
      const preferredRange=actor.pendingSpell?pendingSpellRange(actor):actor.capabilities.preferredRange?.(actor,target,context);
      let inRange=approach(actor,target,context,preferredRange);const defend=actor.strategy==='defensive'&&recover;
      if(!inRange)inRange=actor.capabilities.closeRange?.({actor,target,...context})||false;
      if(!target.hp||!actor.hp){winner=target.hp?1-slot:actor.hp?slot:null;ended=true;break;}
      const attackAction=()=>{
        let attackTarget=actor.capabilities.attackActionTarget?.({actor,target,...context})||target;
        actor.capabilities.beforeAttackAction?.({actor,target:attackTarget,...context});
        // Loading restricts attacks with that weapon per action, not per turn.
        const specification=driver.weaponSpecification?.(actor)||WEAPONS[actor.weapon];
        const count=specification[3].includes('loading')?1:typeof actor.capabilities.attacks==='function'?actor.capabilities.attacks(actor):actor.capabilities.attacks;
        let attacked=false;for(let n=0;n<count&&target.hp&&actor.hp;n++){if(!attackTarget.hp)attackTarget=target;attacked=(actor.capabilities.attackStep?.({actor,target:attackTarget,index:n,...context,attackAction:true})??weaponAttack(actor,attackTarget,{...context,attackAction:true}))||attacked;}
        actor.capabilities.afterAttackAction?.({actor,target:attackTarget,attacked,...context});return attacked;
      };
      let attacked=false;
      const actionBefore=actor.action;
      if(canUseAction(actor,context)&&(actor.pendingSpell?completePendingSpell(actor,context):actor.capabilities.action?.({actor,target,...context})||(currentWeaponSpec(actor)[3].includes('ranged')||actor.strategy==='defensive')&&escapeGrapple(actor,context))){if(actor.action===actionBefore)actor.action--;actor.spentActionTurn=context.turnId;}
      else if(canUseAction(actor,context)){spendBudget(actor,'action',context);if(defend){actor.dodging=true;emit({type:'dodge',actor:slot});}else if(inRange)attacked=attackAction();else {dash(actor,context);inRange=approach(actor,target,context);}}
      const surge=!oneOption(actor)&&(!isSlowed(actor)||actor.spentBonusTurn!==context.turnId&&actor.attacksThisTurn<1)&&actor.resources['action-surge']>0&&target.hp&&inRange&&(actor.strategy==='aggressive'||actor.strategy==='balanced'&&(actor.hp/actor.maxHp<=.65||target.hp/target.maxHp<=.5)||actor.strategy==='defensive'&&(recover||actor.hp/actor.maxHp<.4));
      if(surge){actor.resources['action-surge']--;emit({type:'action-surge',actor:slot,usesLeft:actor.resources['action-surge']});attacked=attackAction()||attacked;}
      if(actor.hp&&canUseBonus(actor,context)){const before=actor.bonus;actor.capabilities.bonusAction?.({actor,target,attacked,...context});if(actor.bonus<before)actor.spentBonusTurn=context.turnId;}
      if(attacked&&!actor.capabilities.managesLightAttacks&&canUseBonus(actor,context)&&actor.offhand&&!actor.weaponStowed&&target.hp&&actor.hp){spendBudget(actor,'bonus',context);weaponAttack(actor,target,context,{offhand:true});}
      endTurn();
      if(!target.hp||!actor.hp){winner=target.hp?1-slot:actor.hp?slot:null;ended=true;break;}
    }
    if(ended)break;
  }
  round=Math.min(round,maxRounds);const result={winner,outcome:winner===null?'draw':'knockout',rounds:round,remainingHp:actors.map(a=>a.hp),hpStates:actors.map(a=>({bodyHp:a.originalBody?.hp??a.hp,bodyMaxHp:a.originalBody?.maxHp??a.maxHp,form:a.form?{id:a.form.id,hp:a.hp,maxHp:a.maxHp}:null})),order,engineVersion:ENGINE_VERSION,rulesVersion:RULES_VERSION};
  emit({type:'result',...result});return {...result,events};
}

