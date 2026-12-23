export const TIER_CONFIG = {
  low: { key: 'low', label: 'Low Level (Nv. 1–4)', minLevel: 1, maxLevel: 4, baseWinPoints: 1 },
  mid: { key: 'mid', label: 'Mid Level (Nv. 5–10)', minLevel: 5, maxLevel: 10, baseWinPoints: 2 },
  high: { key: 'high', label: 'High Level (Nv. 11–20)', minLevel: 11, maxLevel: 20, baseWinPoints: 3 },
};

export function resolveTier(level) {
  if (level <= 4) return 'low';
  if (level <= 10) return 'mid';
  return 'high';
}

export function tierLevelRange(tier) {
  const cfg = TIER_CONFIG[tier];
  if (!cfg) throw new Error(`Invalid tier: ${tier}`);
  return [cfg.minLevel, cfg.maxLevel];
}

export function calculateMatchPoints({ won, level, defeatedLegendaryNpc = false }) {
  if (!won) return 0;
  const base = TIER_CONFIG[resolveTier(level)].baseWinPoints;
  return defeatedLegendaryNpc ? base * 2 : base;
}

/**
 * Máquina de estados com histerese para [★ LENDÁRIO]:
 * - Ganha quando: wins >= 3 e saldo (wins - losses) > 0
 * - Perde quando: já era lendário e saldo (wins - losses) <= -4
 */
export function evaluateNpcLegendaryStatus(currentlyLegendary, wins, losses) {
  const diff = wins - losses;
  if (!currentlyLegendary) {
    return wins >= 3 && diff > 0;
  }
  return diff > -4;
}

export function describeNpcLegendaryProgress(isLegendary, wins, losses) {
  const diff = wins - losses;
  if (isLegendary) {
    const buffer = diff + 4;
    return `Saldo ${diff >= 0 ? `+${diff}` : diff} (${buffer} derrota(s) líquida(s) até perder tag)`;
  }
  if (wins < 3) {
    return `Faltam ${3 - wins} vitória(s) e saldo positivo para ★ Lendário`;
  }
  if (diff <= 0) {
    return `Precisa de saldo positivo (${1 - diff} vitória(s) líquida(s)) para ★ Lendário`;
  }
  return 'Elegível para ★ Lendário';
}

const WEAPON_LABELS = {
  longsword: 'Espada Longa',
  greatsword: 'Espada Grande',
  shortsword: 'Espada Curta',
  rapier: 'Rapieira',
  dagger: 'Adaga',
  greataxe: 'Machado Grande',
  battleaxe: 'Machado de Batalha',
  handaxe: 'Machadinha',
  warhammer: 'Martelo de Guerra',
  maul: 'Malho',
  mace: 'Maça',
  quarterstaff: 'Bordão',
  spear: 'Lança',
  halberd: 'Alabarda',
  glaive: 'Glaive',
  longbow: 'Arco Longo',
  shortbow: 'Arco Curto',
  'light-crossbow': 'Besta Leve',
  'heavy-crossbow': 'Besta Pesada',
  'hand-crossbow': 'Besta de Mão',
  unarmed: 'Golpe Desarmado',
};

function labelWeaponOrSpell(raw) {
  if (!raw) return 'Ataque';
  return WEAPON_LABELS[raw] || String(raw).replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

function summarizeTurnEvents(round, actorSlot, actorName, roundEvents, names, finishingSeq) {
  if (!roundEvents.length) return null;
  const parts = [];
  let damageDealt = 0;
  let healingDone = 0;
  let isCritical = false;
  let isFinishingBlow = false;

  for (const e of roundEvents) {
    if (e.sequence === finishingSeq) isFinishingBlow = true;
    switch (e.type) {
      case 'initiative':
        parts.push(`Iniciativa ${e.total} (d20: ${e.roll})`);
        break;
      case 'attack':
        if (e.critical) isCritical = true;
        if (e.hit) {
          damageDealt += e.damage || 0;
          parts.push(
            `${e.critical ? 'Crítico (Nat 20) com ' : 'Acertou com '}${labelWeaponOrSpell(e.weapon)} (${e.damage} de dano)`
          );
        } else {
          parts.push(`Errou ${labelWeaponOrSpell(e.weapon)} (${e.total} vs CA ${e.ac})`);
        }
        break;
      case 'spell-cast':
        parts.push(`Conjurou ${labelWeaponOrSpell(e.spell)}`);
        break;
      case 'spell-attack':
        if (e.critical) isCritical = true;
        if (e.hit) {
          parts.push(
            `${e.critical ? 'Crítico mágico em ' : 'Acertou '}${labelWeaponOrSpell(e.spell)}`
          );
        } else {
          parts.push(`Errou ${labelWeaponOrSpell(e.spell)}`);
        }
        break;
      case 'damage':
        if (e.actor === actorSlot && e.target !== actorSlot && !roundEvents.some(r => r.type === 'attack' && r.sequence > e.sequence && r.damage === e.damage)) {
          // Only add standalone damage (spells/effects) when not already summarized by an attack event
          const hasAttackInTurn = roundEvents.some(r => r.type === 'attack' && r.hit);
          if (!hasAttackInTurn) damageDealt += e.damage || 0;
        }
        break;
      case 'second-wind':
        healingDone += e.healed || 0;
        parts.push(`Retomar o Fôlego (+${e.healed} PV)`);
        break;
      case 'healing':
        healingDone += e.healed || 0;
        parts.push(`${labelWeaponOrSpell(e.source)} (+${e.healed} PV)`);
        break;
      case 'action-surge':
        parts.push('Usou Surto de Ação');
        break;
      case 'dodge':
        parts.push('Assumiu Esquiva');
        break;
      case 'rage':
        parts.push('Entrou em Fúria');
        break;
      case 'wild-shape':
        parts.push(`Assumiu Forma Selvagem (${e.form})`);
        break;
      case 'knockout':
        parts.push(`${names[e.actor] || 'Alvo'} caiu a 0 PV`);
        break;
      default:
        break;
    }
  }

  if (!parts.length) return null;
  return {
    round,
    actorName,
    actorSlot,
    summary: parts.slice(0, 3).join(' • '),
    ...(damageDealt > 0 ? { damageDealt } : {}),
    ...(healingDone > 0 ? { healingDone } : {}),
    ...(isCritical ? { isCritical } : {}),
    ...(isFinishingBlow ? { isFinishingBlow } : {}),
  };
}

export function buildMatchSummary({ events = [], snapshots = [], result = null }) {
  const names = snapshots.map(s => s.profile?.name || 'Combatente');
  const stats = [0, 1].map(slot => ({
    damageDealt: 0,
    damageMitigated: 0,
    healingDone: 0,
    criticalHits: 0,
    dodgedAttacks: 0,
    remainingHp: result?.remainingHp?.[slot] ?? snapshots[slot]?.profile?.maxHp ?? 0,
    maxHp: snapshots[slot]?.profile?.maxHp ?? 0,
  }));

  const hasDamageEvents = events.some(e => e.type === 'damage');
  for (const e of events) {
    if (e.type === 'damage') {
      if ([0, 1].includes(e.actor) && e.target !== e.actor) {
        stats[e.actor].damageDealt += e.damage || 0;
      }
      if ([0, 1].includes(e.target)) {
        const reduced = Math.max(0, (e.rawDamage ?? e.damage ?? 0) - (e.damage ?? 0));
        stats[e.target].damageMitigated += reduced + (e.absorbed || 0);
      }
    } else if (e.type === 'attack') {
      if (!hasDamageEvents && [0, 1].includes(e.actor) && e.target !== e.actor && e.hit) {
        stats[e.actor].damageDealt += e.damage || 0;
      }
      if (e.critical && [0, 1].includes(e.actor)) {
        stats[e.actor].criticalHits += 1;
      }
      if (!e.hit && [0, 1].includes(e.target)) {
        stats[e.target].dodgedAttacks += 1;
      }
    } else if (e.type === 'spell-attack') {
      if (e.critical && [0, 1].includes(e.actor)) {
        stats[e.actor].criticalHits += 1;
      }
      if (!e.hit && [0, 1].includes(e.target)) {
        stats[e.target].dodgedAttacks += 1;
      }
    } else if ((e.type === 'healing' || e.type === 'second-wind') && [0, 1].includes(e.actor)) {
      stats[e.actor].healingDone += e.healed || 0;
    }
  }

  let finishingBlow = null;
  let finishingSeq = -1;
  if (result && [0, 1].includes(result.winner)) {
    const w = result.winner;
    const l = 1 - w;
    const lethalAttack = [...events]
      .reverse()
      .find(e => (e.type === 'attack' || e.type === 'spell-attack') && e.actor === w && e.target === l && e.hit);
    const lethalDamage = [...events]
      .reverse()
      .find(e => e.type === 'damage' && e.actor === w && e.target === l && (e.damage || 0) > 0);

    let ability = 'Ataque';
    let damage = 0;
    let isCritical = false;

    if (lethalAttack && (!lethalDamage || lethalAttack.sequence >= lethalDamage.sequence - 2)) {
      ability = labelWeaponOrSpell(lethalAttack.weapon || lethalAttack.spell);
      damage = lethalAttack.damage ?? lethalDamage?.damage ?? 0;
      isCritical = Boolean(lethalAttack.critical);
      finishingSeq = lethalAttack.sequence;
    } else if (lethalDamage) {
      const relatedSpell = [...events]
        .reverse()
        .find(e => e.type === 'spell-cast' && e.actor === w && e.round === lethalDamage.round && e.sequence < lethalDamage.sequence);
      ability = labelWeaponOrSpell(relatedSpell?.spell || lethalDamage.source || lethalDamage.damageType);
      damage = lethalDamage.damage || 0;
      finishingSeq = lethalDamage.sequence;
    }

    if (damage > 0 || lethalAttack) {
      finishingBlow = {
        attackerName: names[w],
        abilityOrWeapon: ability,
        damage,
        isCritical,
        formattedLabel: `Finalizado com ${ability} - ${damage} de dano`,
      };
    }
  }

  const combatLog = [];
  const rounds = [...new Set(events.map(e => e.round))].sort((a, b) => a - b);
  for (const r of rounds) {
    if (r === 0) {
      const initEvents = events.filter(e => e.round === 0 && e.type === 'initiative');
      for (const ie of initEvents) {
        if ([0, 1].includes(ie.actor)) {
          const item = summarizeTurnEvents(0, ie.actor, names[ie.actor], [ie], names, finishingSeq);
          if (item) combatLog.push(item);
        }
      }
      continue;
    }
    const roundEvents = events.filter(e => e.round === r);
    let currentSlot = null;
    let bucket = [];
    const flush = () => {
      if (currentSlot !== null && bucket.length) {
        const item = summarizeTurnEvents(r, currentSlot, names[currentSlot], bucket, names, finishingSeq);
        if (item) combatLog.push(item);
      }
      bucket = [];
    };
    for (const e of roundEvents) {
      if (e.type === 'turn' && [0, 1].includes(e.actor)) {
        flush();
        currentSlot = e.actor;
      } else if (currentSlot !== null) {
        bucket.push(e);
      }
    }
    flush();
  }

  return {
    totalTurns: result?.rounds ?? Math.max(0, ...rounds),
    stats,
    finishingBlow,
    combatLog: combatLog.slice(0, 80),
  };
}
