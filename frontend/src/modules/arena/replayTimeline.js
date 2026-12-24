// Pure playback of the persisted event stream. Never reroll dice or reapply
// damage: one attack can emit several damage packets followed by its summary.
const update = (pair, index, value) => index === 0 ? [value, pair[1]] : [pair[0], value];
const number = Number.isFinite;
const slot = value => value === 0 || value === 1;
const hpValue = value => number(value) && value >= 0 ? value : null;
const actorHp = new Set(['turn', 'second-wind', 'healing', 'knockout', 'relentless-rage',
  'death-ward', 'regulation-rally', 'wild-shape', 'wild-shape-ended', 'exhaustion-death']);
const targetHp = new Set(['attack', 'damage', 'revived', 'spell-attack', 'instant-death']);
const checks = new Set(['initiative', 'initiative-tie', 'companion-initiative', 'saving-throw',
  'indomitable', 'diamond-soul', 'ability-check', 'attack', 'spell-attack']);

export function roundName(round) {
  return round === 0 ? 'Iniciativa' : Number.isInteger(round) && round > 0 ? 'Rodada ' + round : 'Rodada sem registro';
}

export function rollDetails(event) {
  const values = Array.isArray(event.rolls) && event.rolls.every(number) ? event.rolls : [];
  const rolls = values.length ? values : number(event.roll) ? [event.roll] : [];
  const sides = event.sides ?? (checks.has(event.type) ? 20 : event.type === 'second-wind' ? 10 : null);
  const parts = [];
  if (rolls.length) parts.push((number(sides) ? 'd' + sides : 'Dados') + ' · ' + rolls.join(', '));
  const before = event.before ?? event.initial, after = event.after ?? event.value;
  if (number(before) && number(after)) parts.push((number(sides) ? 'd' + sides + ' · ' : '') + before + ' → ' + after);
  if (number(event.total)) parts.push('Total ' + event.total);
  if (number(event.ac)) parts.push('CA ' + event.ac);
  if (number(event.dc)) parts.push('CD ' + event.dc);
  if (Array.isArray(event.damageRolls)) {
    const dice = event.damageRolls.flatMap(d => {
      if (number(d)) return [String(d)];
      if (!number(d?.initial)) return [];
      const changed = d.reroll ?? d.value;
      return [(number(d.sides) ? 'd' + d.sides + ' ' : '') + d.initial +
        (number(changed) && changed !== d.initial ? ' → ' + changed : '')];
    });
    if (dice.length) parts.push('Dano · ' + dice.join(' + '));
  }
  return parts;
}

export function eventCue(e) {
  if (e.type === 'result') return ['end', 'Resultado'];
  if (e.type === 'knockout') return ['impact', 'Nocaute'];
  if (e.type === 'regulation-damage') return ['roll', 'Ajuste de dano'];
  if (e.type === 'damage' || e.type === 'instant-death' || e.type === 'exhaustion-death') return ['impact', 'Dano'];
  if (e.type === 'attack' || e.type === 'spell-attack') {
    if (e.hit === false) return ['miss', 'Errou'];
    return [e.critical ? 'critical' : 'strike', e.critical ? 'Acerto crítico' : e.hit ? 'Acerto' : 'Ataque'];
  }
  if (['healing','second-wind','regulation-rally','revived','healing-touch'].includes(e.type)) return ['heal','Recuperação'];
  if (e.type.startsWith('spell-') || ['empowered-spell','empowered-spell-reroll','metamagic','divine-smite'].includes(e.type)) return ['spell','Magia'];
  if (['dodge','temporary-hp','death-ward','shield','uncanny-dodge','deflect-attacks'].includes(e.type)) return ['guard','Proteção'];
  if (e.type.startsWith('wild-shape')) return ['spell', 'Forma Selvagem'];
  if (['rage','action-surge','frenzy','reckless-attack'].includes(e.type)) return ['power','Habilidade'];
  if (e.type === 'mastery') return ['power','Maestria'];
  if (e.type === 'effect') return ['effect','Efeito'];
  if (['lucky','heroic-inspiration','heroic-warrior'].includes(e.type)) return ['roll','Habilidade'];
  if (checks.has(e.type)) return ['roll','Rolagem'];
  if (e.type === 'turn' || e.type === 'companion-turn') return ['turn','Início do turno'];
  if (e.type === 'order' || e.type === 'order-first-round') return ['order','Ordem de ação'];
  if (e.type === 'move' || e.type === 'dash') return ['move','Movimento'];
  if (e.type === 'effect-ended') return ['effect','Fim de efeito'];
  return ['effect', 'Evento'];
}

export function buildReplay(snapshots, events) {
  const frames = [], rounds = new Map(), warnings = new Set();
  const initial = [0, 1].map(i => hpValue(snapshots?.[i]?.profile?.maxHp));
  let hp = initial.slice(), max = initial.slice(), forms = [null, null];
  if (initial.some(x => x === null)) warnings.add('Faltam PV iniciais.');
  const stream = Array.isArray(events) ? events : [];
  let previous = -1;
  for (const event of stream) {
    if (!event || typeof event.type !== 'string') {
      warnings.add('Há eventos ilegíveis.');
      hp = [null, null];
      forms = [null, null];
      continue;
    }
    if (!Number.isInteger(event.sequence)) warnings.add('Ordem recebida, sem numeração completa.');
    else if (event.sequence !== previous + 1) {
      warnings.add('Há lacunas na sequência.');
      hp = [null, null];
      forms = [null, null];
    }
    previous = event.sequence;
    const round = Number.isInteger(event.round) && event.round >= 0 ? event.round : null;
    if (round === null) warnings.add('Faltam números de rodada.');
    if (!rounds.has(round)) rounds.set(round, frames.length);
    const index = targetHp.has(event.type) ? event.target : actorHp.has(event.type) ? event.actor : null;
    if (event.type === 'result') {
      if (Array.isArray(event.remainingHp)) hp = [0,1].map(i => hpValue(event.remainingHp[i]));
      else hp = [null, null];
      if (hp.includes(null)) warnings.add('Faltam PV finais.');
      if (![0,1,null].includes(event.winner)) warnings.add('Falta o resultado.');
      for (const i of [0,1]) {
        const form = event.hpStates?.[i]?.form;
        if (form && number(form.maxHp)) max = update(max, i, form.maxHp);
      }
    } else if ((actorHp.has(event.type) || targetHp.has(event.type)) && index == null) {
      warnings.add('Faltam referências aos combatentes.');
      if (event.type !== 'spell-attack') hp = [null, null];
    } else if (slot(index)) {
      if (event.type === 'wild-shape') {
        forms = update(forms, index, typeof event.form === 'string' ? event.form : 'Forma Selvagem');
        // Older wild shapes replace the body. 2024 forms grant temporary HP.
        if (number(event.originalHp)) max = update(max, index, hpValue(event.maxHp));
      } else if (event.type === 'wild-shape-ended') {
        forms = update(forms, index, null);
        max = update(max, index, initial[index]);
      }
      if (number(event.remainingHp)) hp = update(hp, index, hpValue(event.remainingHp));
      else if (!['turn','spell-attack'].includes(event.type) && event.hit !== false) {
        hp = update(hp, index, null);
        warnings.add('Faltam PV em parte da luta.');
      }
    }
    frames.push({ event, round, hp, max, forms });
  }
  if (frames.length && frames.at(-1).event.type !== 'result') warnings.add('O registro não inclui o evento final.');
  return { frames, rounds: [...rounds], warning: [...warnings].join(' ') };
}
