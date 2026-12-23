// Historical matches use several engine versions. Only display fields we know
// how to interpret. New event payloads stay in the audit section.
const labels = new Map(Object.entries({
  'exhaustion-death': 'Morte por exaustão', 'turned-flee': 'Fuga após expulsão',
  'death-ward': 'Proteção contra a Morte', 'instant-death': 'Morte instantânea',
  'magic-missile': 'Mísseis Mágicos', 'magic-missile-blocked': 'Mísseis Mágicos bloqueados',
  'divine-smite': 'Destruição Divina', 'spell-area': 'Área da magia', 'mark-damage': 'Dano da marca',
  'item-drawn': 'Item em mãos', 'burning-oil': 'Óleo em chamas', 'gear-deployed': 'Equipamento posicionado',
  'oil-ignited': 'Óleo incendiado', 'torch-lit': 'Tocha acesa', 'rope-binding': 'Amarração com corda',
  'rope-escape': 'Tentativa de se soltar', 'fall': 'Queda', 'fall-dice': 'Dano de queda',
  'stroke-of-luck': 'Golpe de Sorte', 'save-rerolled': 'Nova rolagem de salvaguarda',
  'sanctuary': 'Santuário', 'charmed-prevents-attack': 'Ataque impedido por encantamento',
  'weapon-extra-dice': 'Dados adicionais da arma', 'opportunity-attack': 'Ataque de oportunidade',
  'condition-immune': 'Imunidade à condição', 'temporary-hp': 'Pontos de vida temporários',
  'effect-roll': 'Rolagem do efeito', 'inspiration-roll': 'Dado de inspiração',
  'truth-zone-bound': 'Sob efeito da Zona da Verdade', 'spell-damage-dice': 'Dano da magia',
  'spell-healing-dice': 'Cura da magia', 'restoration': 'Restauração',
  'spiritual-weapon-move': 'Movimento da Arma Espiritual',
  'spike-growth-recognition': 'Percepção dos espinhos', 'spike-growth-dice': 'Dano dos espinhos',
  'spell-dispelled': 'Magia dissipada', 'utility-spell': 'Magia de utilidade', 'revived': 'Retorno à vida',
  'slow-spell-check': 'Teste de conjuração sob Lentidão', 'spell-twinned': 'Magia Duplicada',
  'flexible-casting': 'Conjuração Flexível', 'seeking-spell': 'Magia Teleguiada',
  'empowered-spell': 'Magia Potencializada', 'empowered-spell-reroll': 'Nova rolagem de Magia Potencializada',
  'magical-cunning': 'Astúcia Mágica', 'dark-ones-own-luck': 'Sorte do Obscuro',
  'repelling-blast': 'Rajada Repulsiva', 'hurl-through-hell-recovered': 'Recuperação de Arremessar pelos Infernos',
  'hurl-through-hell-dice': 'Dano dos Planos Inferiores', 'overchannel': 'Sobrecarga',
  'overchannel-backlash': 'Reação da sobrecarga', 'persistent-rage': 'Fúria Persistente',
  'brutal-strike-chosen': 'Golpe Brutal escolhido', frenzy: 'Frenesi', 'frenzy-attack': 'Ataque de Frenesi',
  'rage-extended': 'Fúria prolongada', 'relentless-rage': 'Fúria Implacável', retaliation: 'Retaliação',
  'lay-on-hands': 'Imposição das Mãos', 'radiant-strikes': 'Golpes Radiantes', 'divine-spark': 'Centelha Divina',
  'turn-undead': 'Expulsar Mortos-Vivos', 'cutting-words': 'Palavras de Interrupção',
  'peerless-skill': 'Perícia Inigualável', countercharm: 'Contraencanto',
  'natures-sanctuary': 'Santuário da Natureza', 'lands-aid': 'Auxílio da Terra',
  'perfect-focus': 'Foco Perfeito', 'uncanny-metabolism': 'Metabolismo Incomum',
  'fleet-step': 'Passo Veloz', 'patient-defense': 'Defesa Paciente', 'step-of-the-wind': 'Passo do Vento',
  'deflect-attacks': 'Desviar Ataques', 'quivering-palm-set': 'Palma Vibrante preparada',
  'quivering-palm': 'Palma Vibrante', 'quivering-palm-ended': 'Fim da Palma Vibrante',
  'quivering-palm-dice': 'Dano da Palma Vibrante', 'self-restoration': 'Autorrestauração',
  'steady-aim': 'Mira Firme', 'uncanny-dodge': 'Esquiva Sobrenatural',
  'intimidating-presence-extended': 'Presença Intimidadora prolongada',
  'intimidating-presence': 'Presença Intimidadora', 'superior-inspiration': 'Inspiração Superior',
  'destroy-undead': 'Destruir Mortos-Vivos', 'divine-strike': 'Golpe Divino',
  'preserve-life': 'Preservar a Vida', 'divine-intervention': 'Intervenção Divina',
  'perfect-self': 'Perfeição Interior', 'stillness-of-mind': 'Quietude Mental', 'empty-body': 'Corpo Vazio',
  'open-hand-technique': 'Técnica da Mão Aberta', 'stunning-strike': 'Golpe Atordoante',
  'flurry-of-blows': 'Rajada de Golpes', 'slow-fall': 'Queda Lenta', 'deflect-missiles': 'Desviar Projéteis',
  'return-missile': 'Projétil devolvido', 'divine-sense': 'Sentido Divino', 'turn-the-unholy': 'Expulsar o Profano',
  'cleansing-touch': 'Toque Purificador', 'hunter-multiattack': 'Ataques múltiplos do caçador',
  'primeval-awareness': 'Consciência Primitiva', 'foe-slayer': 'Matador de Inimigos',
  'colossus-slayer': 'Matador de Colossos', 'giant-killer': 'Matador de Gigantes',
  'stand-against-the-tide': 'Contra a Maré', 'horde-breaker': 'Destruidor de Hordas',
  'dragon-wings': 'Asas de Dragão', 'eldritch-master': 'Mestre Místico',
}));

export function combatHighlight(event, names) {
  const actor = names[event.actor];
  const target = names[event.target];
  if (event.type === 'unarmed-strike') {
    const action = event.option === 'grapple' ? 'agarrar' : event.shove === 'prone' ? 'derrubar' : 'empurrar';
    return `${actor} tenta ${action} ${target}. ${event.resisted ? 'O alvo resistiu' : 'A manobra funcionou'} (CD ${event.dc}).`;
  }
  if (event.type === 'escape-grapple') return `${actor} ${event.escaped ? 'escapou' : 'não conseguiu escapar'} do agarrão.`;
  const label = labels.get(event.type);
  if (!label) return `Evento adicional${actor ? ' de ' + actor : ''}. Consulte os dados de auditoria.`;
  const details = [label];
  if (actor) details.push(actor);
  if (target && actor !== target) details.push('alvo ' + target);
  if (Number.isFinite(event.feet)) details.push(event.feet + ' pés');
  if (Number.isFinite(event.darts)) details.push(event.darts + ' dardos');
  if (Number.isFinite(event.roll)) details.push('rolagem ' + event.roll);
  if (Array.isArray(event.rolls) && event.rolls.length && event.rolls.every(Number.isFinite)) {
    details.push('dados [' + event.rolls.join(', ') + ']');
  }
  if (Number.isFinite(event.bonus)) details.push('modificador ' + event.bonus);
  if (Number.isFinite(event.reduction)) details.push('redução de ' + event.reduction);
  if (event.type === 'temporary-hp' && Number.isFinite(event.amount)) details.push(event.amount + ' PV temporários');
  if (Number.isFinite(event.remainingHp)) details.push(event.remainingHp + ' PV restantes');
  if (Number.isFinite(event.usesLeft)) details.push('usos restantes ' + event.usesLeft);
  if (typeof event.success === 'boolean') details.push(event.success ? 'sucesso' : 'falha');
  if (typeof event.blocked === 'boolean') details.push(event.blocked ? 'ataque bloqueado' : 'ataque permitido');
  return details.join(' · ') + '.';
}
