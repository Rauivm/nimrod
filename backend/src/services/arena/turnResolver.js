import { armorClass, modifier, WEAPONS } from './catalog.js';
import { decideTurn } from './strategy.js';

export function applyDamage(raw, type, target) {
  if (target.immunities.includes(type)) return 0;
  let value = Math.max(0,raw);
  if (target.resistances.includes(type)) value = Math.floor(value / 2);
  if (target.vulnerabilities.includes(type)) value *= 2;
  return value;
}

export function resolveAttack(actor, target, dice, emit, offhand = false) {
  const weapon = offhand ? actor.offhand : actor.weapon;
  const [count,baseSides,type,properties,versatile] = WEAPONS[weapon];
  const ability = properties.includes('finesse') ? Math.max(modifier(actor.abilities.str),modifier(actor.abilities.dex)) : modifier(actor.abilities.str);
  const disadvantage = target.dodging || actor.conditions.includes('poisoned') || actor.conditions.includes('frightened');
  const rolls = [dice.roll(20)]; if (disadvantage) rolls.push(dice.roll(20));
  const natural = Math.min(...rolls), bonus = ability + 2, total = natural + bonus;
  const critical = natural === 20, hit = critical || natural !== 1 && total >= armorClass(target);
  let rawDamage = 0, damage = 0, damageModifier = 0, dueling = 0; const damageRolls = [];
  if (hit) {
    const sides = actor.twoHanded && !offhand && versatile ? versatile : baseSides;
    for (let i = 0; i < count * (critical ? 2 : 1); i++) {
      const initial = dice.roll(sides);
      const reroll = actor.style === 'great-weapon-fighting' && actor.twoHanded && initial <= 2 ? dice.roll(sides) : null;
      damageRolls.push({ sides, initial, reroll, value: reroll ?? initial });
    }
    damageModifier = offhand && actor.style !== 'two-weapon-fighting' ? Math.min(ability,0) : ability;
    dueling = actor.style === 'dueling' && !actor.twoHanded && !actor.offhand ? 2 : 0;
    rawDamage = Math.max(0,damageRolls.reduce((n,r)=>n+r.value,0) + damageModifier + dueling);
    damage = applyDamage(rawDamage,type,target);
    target.hp = Math.max(0,target.hp-damage);
  }
  emit({ type:'attack', actor:actor.slot, target:target.slot, weapon, offhand, rolls, bonus, total,
    ac:armorClass(target), hit, critical, damageRolls, damageModifier, styleModifier:dueling, rawDamage, damage, damageType:type, remainingHp:target.hp });
  if (!target.hp) emit({ type:'knockout', actor:target.slot, condition:'unconscious', remainingHp:0 });
}

export function resolveTurn(actor, target, dice, emit) {
  actor.dodging = false; actor.reaction = 1;
  const decision = decideTurn(actor,target);
  let bonus = 1, attacked = false;
  emit({ type:'turn', actor:actor.slot, remainingHp:actor.hp, decision });
  if (decision.heal) {
    actor.secondWind--; bonus--;
    const roll = dice.roll(10), healed = Math.min(actor.maxHp-actor.hp,roll+actor.level);
    actor.hp += healed;
    emit({ type:'second-wind', actor:actor.slot, roll, modifier:actor.level, healed, remainingHp:actor.hp, usesLeft:actor.secondWind });
  }
  if (decision.action === 'dodge') { actor.dodging = true; emit({ type:'dodge', actor:actor.slot }); }
  else { resolveAttack(actor,target,dice,emit); attacked = true; }
  if (target.hp && decision.surge) {
    actor.actionSurge--;
    emit({ type:'action-surge', actor:actor.slot, usesLeft:actor.actionSurge });
    resolveAttack(actor,target,dice,emit); attacked = true;
  }
  if (target.hp && attacked && bonus && actor.offhand) resolveAttack(actor,target,dice,emit,true);
}
