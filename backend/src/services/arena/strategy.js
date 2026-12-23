// Thresholds are decisions about resource timing, never bonuses to rolls.
export function decideTurn(actor, opponent) {
  const fraction = actor.hp / actor.maxHp;
  const threshold = { aggressive: 0.25, balanced: 0.55, defensive: 0.8 }[actor.strategy];
  const heal = actor.secondWind > 0 && fraction <= threshold;
  const surge = actor.actionSurge > 0 && (actor.strategy === 'aggressive' || actor.strategy === 'balanced' && (fraction <= 0.65 || opponent.hp <= opponent.maxHp / 2) || actor.strategy === 'defensive' && (heal || fraction < 0.4));
  // Dodge while using Second Wind; do not loop forever behind Dodge.
  return { heal, surge, action: actor.strategy === 'defensive' && heal ? 'dodge' : 'attack' };
}
