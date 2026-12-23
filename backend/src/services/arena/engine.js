import { ENGINE_VERSION, RULES_VERSION, STRATEGIES, validateProfile } from './catalog.js';
import { DiceRoller } from './dice.js';
import { modifier } from './catalog.js';
import { resolveTurn } from './turnResolver.js';

export function simulate({ snapshots, seed, maxRounds = 50, engineVersion = ENGINE_VERSION }, injectedDice) {
  if (engineVersion !== ENGINE_VERSION) throw new Error('Unsupported engine version');
  if (!Array.isArray(snapshots) || snapshots.length !== 2 || !Number.isInteger(maxRounds) || maxRounds < 1 || maxRounds > 200) throw new Error('Invalid duel limits');
  const actors = snapshots.map((s,slot)=> {
    const p = validateProfile(s.profile);
    if (!STRATEGIES.includes(s.strategy)) throw new Error('Invalid strategy');
    return { ...p, slot, strategy:s.strategy, hp:p.maxHp, secondWind:1, actionSurge:p.level === 2 ? 1 : 0, reaction:1, dodging:false };
  });
  if (actors[0].level !== actors[1].level) throw new Error('Exact level pairing required');
  const dice = injectedDice ?? new DiceRoller(seed), events = [];
  let round = 0;
  const emit = event => events.push({ sequence:events.length, round, ...event });
  const initiatives = actors.map(a=> {
    const roll = dice.roll(20), bonus = modifier(a.abilities.dex);
    emit({ type:'initiative', actor:a.slot, roll, bonus, total:roll+bonus });
    return roll+bonus;
  });
  let first = initiatives[0] >= initiatives[1] ? 0 : 1;
  if (initiatives[0] === initiatives[1]) {
    let a,b, attempts=0;
    do { a=dice.roll(20); b=dice.roll(20); emit({ type:'initiative-tie', rolls:[a,b] }); if (++attempts > 100) throw new Error('Initiative tie budget exceeded'); } while(a===b);
    first = a>b ? 0 : 1;
  }
  const order = [first,1-first]; emit({ type:'order', order });
  let winner = null;
  for (round=1;round<=maxRounds;round++) {
    for (const slot of order) {
      resolveTurn(actors[slot],actors[1-slot],dice,emit);
      if (!actors[1-slot].hp) { winner = slot; break; }
    }
    if (winner !== null) break;
  }
  const rounds = Math.min(round,maxRounds); round = rounds;
  const result = { winner, outcome:winner === null ? 'draw' : 'knockout', rounds, remainingHp:actors.map(a=>a.hp), order, engineVersion:ENGINE_VERSION, rulesVersion:RULES_VERSION };
  emit({ type:'result', ...result });
  return { ...result, events };
}
