import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { Play, ScrollText } from 'lucide-react';
import ArenaReplay from './ArenaReplay.jsx';
import { roundName } from './replayTimeline.js';
import { Button, StatePanel } from '../../components/ui.jsx';
import ArenaAvatar from './ArenaAvatar.jsx';
import RegulationPreview from './RegulationPreview.jsx';
import { combatHighlight } from './combatHighlights.js';

const strategies={aggressive:'Agressivo',balanced:'Equilibrado',defensive:'Defensivo'};
const classes={barbarian:'Bárbaro',bard:'Bardo',cleric:'Clérigo',druid:'Druida',fighter:'Guerreiro',monk:'Monge',paladin:'Paladino',ranger:'Patrulheiro',rogue:'Ladino',sorcerer:'Feiticeiro',warlock:'Bruxo',wizard:'Mago',artificer:'Artífice'};
export function eventText(event,names) {
  try {
    const text = recordedText(event, names);
    if (!/\b(undefined|null|NaN)\b|\[object Object\]/.test(text)) return text;
  } catch {
    // An old event may lack a field such as the array of dice.
  }
  return 'Registro incompleto (' + event.type + '). Consulte os dados de auditoria.';
}

function recordedText(event,names) {
  const name=names[event.actor] ?? '';
  if (['saving-throw','ability-check','indomitable','diamond-soul','tactical-mind'].includes(event.type)
      && typeof event.success !== 'boolean') return 'Teste sem resultado registrado.';
  if (['attack','spell-attack'].includes(event.type) && typeof event.hit !== 'boolean') {
    return (name || 'Combatente') + ' realizou um ataque sem resultado registrado.';
  }
  switch(event.type) {
    case 'initiative':return `${name}: iniciativa ${event.roll} + (${event.bonus}) = ${event.total}.`;
    case 'initiative-tie':return `Desempate de iniciativa: ${event.rolls.join(' × ')}.`;
    case 'order':return `Ordem: ${event.order.map(i=>names[i]).join(' → ')}.`;
    case 'order-first-round':return `Primeira rodada (inclui Thief’s Reflexes): ${event.order.map(i=>names[i]).join(' → ')}.`;
    case 'turn':return `${name} inicia o turno com ${event.remainingHp} PV.`;
    case 'companion-summoned':return `${name} invoca ${names[event.companion]}: CA ${event.ac}, ${event.maxHp} PV.`;
    case 'companion-initiative':return `${name}: iniciativa própria ${event.roll} + 1 = ${event.total}.`;
    case 'companion-turn':return `${name} inicia seu turno com ${event.remainingHp} PV.`;
    case 'companion-dismissed':return `${names[event.companion]} deixa a arena.`;
    case 'help':return `${name} ajuda ${names[event.ally]} a atacar ${names[event.target]}.`;
    case 'dragon-breath':return event.aimedAwayFromAllies?`${name} direciona o sopro para longe dos aliados.`:`${name} usa sopro de ${event.damageType} contra ${names[event.target]}.`;
    case 'healing-touch':return `${name} usa Toque Curativo em ${names[event.target]}.`;
    case 'dodge':return `${name} usa Dodge: ataques recebidos têm desvantagem até seu próximo turno.`;
    case 'second-wind':return `${name} usa Second Wind: d10 (${event.roll}) + ${event.modifier}; recupera ${event.healed} PV e fica com ${event.remainingHp} PV.`;
    case 'action-surge':return `${name} usa Action Surge para uma ação adicional. Usos restantes: ${event.usesLeft}.`;
    case 'move':return `${name} ${event.forced?'é deslocado':'se move'} ${event.feet} pés${event.distance!=null?`; distância do adversário: ${event.distance} pés`:''}.`;
    case 'dash':return `${name} usa Dash${event.bonusAction?' como ação bônus':''}.`;
    case 'disengage':return `${name} usa Disengage${event.bonusAction?' como ação bônus':''}.`;
    case 'stand':return `${name} se levanta, gastando metade do deslocamento.`;
    case 'damage':return `${names[event.actor] || 'Efeito'} causa ${event.rawDamage} de dano bruto a ${names[event.target]}; aplicado ${event.damage} (${event.damageType}), ${event.absorbed} absorvido por PV temporários. Alvo: ${event.remainingHp} PV.`;
    case 'healing':return `${name} usa ${event.source}: recupera ${event.healed} PV; fica com ${event.remainingHp} PV.`;
    case 'saving-throw':case 'indomitable':case 'diamond-soul':return `${name}: ${event.type==='indomitable'?'Indomitable · ':event.type==='diamond-soul'?'Diamond Soul · ':''}salvaguarda${event.ability?` de ${event.ability.toUpperCase()}`:''}${event.automatic?' (automática)':` [${event.rolls.join(', ')}] + (${event.bonus}) = ${event.total}`}${event.dc!=null?` contra CD ${event.dc}`:''}: ${event.success?'sucesso':'falha'}${event.reason?` · ${event.reason}`:''}.`;
    case 'spell-cast':return `${name} conjura ${event.spell}${event.level?` no ${event.level}º círculo`:''} em ${names[event.target]||'um ponto da arena'}.`;
    case 'spell-attack':return `${name}: ataque de ${event.spell} contra ${names[event.target]} [${event.rolls.join(', ')}] + (${event.bonus}) = ${event.total}, CA ${event.ac}: ${event.hit?event.critical?'crítico':'acerto':'erro'}.`;
    case 'spell-countered':return `${name}: ${event.spell} foi anulada.`;
    case 'spell-delayed':return `${name}: ${event.spell} exige a ação do próximo turno por Slow.`;
    case 'spell-completed':return `${name} conclui ${event.spell}.`;
    case 'spell-wasted':return `${name} perde a conjuração de ${event.spell}: ${event.reason}.`;
    case 'wild-shape':return `${name} assume a forma ${event.form}, com ${event.remainingHp} PV. ${event.originalHp!=null?`Corpo original com ${event.originalHp} PV.`:event.temporaryHp!=null?`${event.temporaryHp} PV temporários.`:''}`;
    case 'wild-shape-ended':return `${name} retorna da forma ${event.form}: ${event.remainingHp} PV${event.overflow?`; ${event.overflow} de dano excedente`:''}.`;
    case 'metamagic':return `${name} usa ${event.choices.join(', ')} em ${event.spell}. Pontos de feitiçaria restantes: ${event.points}.`;
    case 'hurl-through-hell':return `${name} lança ${names[event.target]} através dos Planos Inferiores até o fim de seu próximo turno.`;
    case 'hurl-through-hell-return':return `${names[event.target]} retorna dos Planos Inferiores.`;
    case 'ability-check':return `${name}: teste de ${event.ability.toUpperCase()}${event.skill?`/${event.skill}`:''} [${event.rolls.join(', ')}], dado efetivo ${event.effective} + (${event.bonus}) = ${event.total}, CD ${event.dc}: ${event.success?'sucesso':'falha'}.`;
    case 'rage':return `${name} entra em Fúria${event.frenzy?' com Frenesi':''}. Usos restantes: ${event.usesLeft??'ilimitados'}.`;
    case 'rage-ended':return `A Fúria de ${name} termina. Exaustão: ${event.exhaustion}.`;
    case 'reckless-attack':return `${name} escolhe Reckless Attack: vantagem em ataques corpo a corpo com Força; adversários ganham vantagem para atacá-lo até seu próximo turno.`;
    case 'sneak-attack':return `${name} aplica Ataque Furtivo: ${event.count}d6${event.critical?' (dados dobrados pelo crítico)':''} [${event.rolls.join(', ')}].`;
    case 'effect-ended':return `${name}: o efeito ${event.effect} terminou.`;
    case 'incapacitated':return `${name} está incapacitado e não pode agir.`;
    case 'concentration-ended':return `${name} perde a concentração em ${event.source}.`;
    case 'ammunition-empty':return `${name} não tem munição para ${event.weapon}.`;
    case 'ammunition-spent':return `${name} usa munição de ${event.weapon}. Quantidade restante: ${event.remaining}.`;
    case 'savage-attacker':return `${name} usa Atacante Selvagem: [${event.first.join(', ')}] ou [${event.second.join(', ')}]; escolhe a rolagem ${event.selected}.`;
    case 'heroic-inspiration':return `${name} gasta Inspiração Heroica: d${event.sides} [${event.before}] → [${event.after}]. O novo dado é obrigatório.`;
    case 'lucky':return `${name} gasta Sorte para ${event.kind==='incoming-attack'?'impor desvantagem ao ataque recebido':'obter vantagem no teste'}. Pontos restantes: ${event.usesLeft}.`;
    case 'tactical-mind':return `${name} usa Mente Tática: +${event.roll} ao teste; ${event.success?'sucesso, com consumo de Segundo Fôlego':'o teste ainda falha e o uso não é consumido'}.`;
    case 'tactical-master':return `${name} substitui a maestria de ${event.weapon} por ${event.mastery} neste ataque.`;
    case 'tactical-shift':case 'remarkable-athlete':return `${name} usa ${event.type==='tactical-shift'?'Deslocamento Tático':'Atleta Excepcional'} e se move ${event.feet} pés sem provocar ataques de oportunidade.`;
    case 'heroic-warrior':return `${name} recebe Inspiração Heroica no início do turno.`;
    case 'effect':return `${names[event.target]||name} recebe o efeito ${event.effect}${event.condition?` (${event.condition})`:''}.`;
    case 'mastery':return `${name} aplica ${event.mastery} em ${names[event.target]}${event.damage!=null?`: ${event.damage} de dano`:''}.`;
    case 'consumable':return `${name} usa ${event.item}${event.rolls?`: dados [${event.rolls.join(', ')}] + ${event.bonus}`:''}. Quantidade restante: ${event.remaining}.`;
    case 'weapon-selected':return `${name} seleciona ${event.weapon}${event.thrown?' para arremesso':''}.`;
    case 'weapon-readied':return `${name} empunha ${event.weapon}${event.asPartOf==='attack-action'?' como parte da ação Atacar':''}.`;
    case 'weapon-stowed':return `${name} guarda ${event.weapon}.`;
    case 'attack':return `${name} ataca ${names[event.target]} com ${event.weapon}${event.offhand?event.tag==='nick'?' (Nick · ataque extra na ação Atacar)':' (ação bônus)':''}: d20 [${event.rolls.join(', ')}] + (${event.bonus}) = ${event.total}, contra CA ${event.ac}. ${event.hit?event.critical?'Acerto crítico!':'Acertou.':'Errou.'}${event.hit?` Dano: ${event.damageRolls.length?event.damageRolls.map(r=>`d${r.sides} [${r.initial}${r.reroll!=null?` → ${r.reroll}`:r.minimum&&r.value!==r.initial?` → ${r.value}, mínimo ${r.minimum}`:''}]`).join(' + '):'fixo'}; total com modificadores ${event.rawDamage}; aplicado ${event.damage} (${event.damageType}). Alvo: ${event.remainingHp} PV.`:''}`;
    case 'martial-arts':return name + ' usa Artes Marciais.';
    case 'knockout':return `${name} foi nocauteado ao atingir 0 PV.`;
    case 'regulation-rally':return `${name} usa a proteção contra nocaute do regulamento e fica com ${event.remainingHp} PV.`;
    case 'regulation-damage':return `${name}: multiplicador do regulamento ${event.multiplier.toLocaleString('pt-BR')}× aplicado ao dano contra ${names[event.target]}.`;
    case 'result':
      if(event.winner===null)return 'Empate.';
      if(![0,1].includes(event.winner))return 'Resultado sem vencedor registrado.';
      return names[event.winner] + (event.outcome==='knockout'?' venceu por nocaute.':' venceu.');
    default:return combatHighlight(event, names);
  }
}
export default function CombatReport({id}) {
  const [showReplay, setShowReplay] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [match,setMatch]=useState(null),[error,setError]=useState('');
  useEffect(()=> {
    let active=true,timer;
    const load=async()=> {
      try {
        const m=await api.get(`/arena/matches/${id}`);
        if(!active)return;
        const rewards = Array.isArray(m.rewards) ? m.rewards : [];
        setMatch({...m, rewards, snapshots:Array.isArray(m.snapshots)?m.snapshots:[]});
        setError('');
        if(['queued','running'].includes(m.status) || rewards.some(r=>r.status==='pending' && r.details?.currency==='gp'))timer=setTimeout(load,3000);
      }
      catch(e) { if(active) {setError(e.message);timer=setTimeout(load,5000);} }
    };
    setMatch(null); setShowReplay(false); setAuditOpen(false); void load(); return ()=> {active=false;clearTimeout(timer);};
  },[id]);
  if(error)return <StatePanel kind="error" title={error}/>;
  if(!match)return <StatePanel title="Carregando relatório…"/>;
  const names = [0,1].map(i => match.snapshots[i]?.profile?.name || 'Combatente ' + (i + 1));
  const events = Array.isArray(match.events) ? match.events.filter(e => typeof e?.type === 'string') : [];
  const rounds = new Map();
  for (const event of events) {
    const round = event.round ?? null;
    if (!rounds.has(round)) rounds.set(round, []);
    rounds.get(round).push(event);
    if (event.type==='companion-summoned' && event.companion != null && event.name) {
      names[event.companion] = event.name + ' de ' + names[event.actor];
    }
  }
  const damageType = events.some(e=>e.type==='damage') ? 'damage' : 'attack';
  const damageEvents = events.filter(e=>e.type===damageType);
  const hasFighters = match.snapshots.length===2 && match.snapshots.every(s=>s?.profile);
  const hasOutcome = [0,1,null].includes(match.result?.winner);
  const playingView = showReplay && hasFighters && events.length > 0;
  return <div className="arena-report">
    {match.status==='completed' && (hasFighters && events.length ?
      <Button className="arena-replay-toggle" onClick={()=>setShowReplay(open=>!open)}>
        {playingView ? <><ScrollText size={17}/>Voltar ao relatório</> : <><Play size={17}/>Assistir replay</>}
      </Button> :
      <p role="status">Replay indisponível. {events.length ? 'Faltam dados dos combatentes.' : 'Sem eventos registrados para esta luta.'}</p>)}
    {playingView ? <ArenaReplay match={match} names={names} describe={eventText}/> : <>
    {hasFighters && <div className="arena-duel" role="group" aria-label="Combatentes">{match.snapshots.map((s,i)=><article key={i} className={`arena-combatant ${hasOutcome?match.result.winner===null?'arena-combatant-draw':match.result.winner===i?'arena-combatant-winner':'arena-combatant-defeated':''}`}>
      <ArenaAvatar key={match.status} image={s.image} legacy={s.portrait} className="arena-combatant-token"/><h3>{names[i]}</h3>
      <p>{s.profile.classes?.length?s.profile.classes.map(c=>`${classes[c.id]||c.id} ${c.level}`).join(' / '):classes[s.profile.class] || s.profile.class} · Nível {s.profile.level} · {strategies[s.strategy]}</p>
      <p><strong>{s.profile.maxHp??'—'} PV iniciais{match.result?` → ${match.result.remainingHp?.[i]??'—'} PV finais`:''}</strong></p>
      {s.profile.format===4&&Array.isArray(s.profile.classes)&&Array.isArray(s.profile.spells)&&Array.isArray(s.profile.adaptations)&&s.profile.abilities&&s.profile.damageScale!=null&&<RegulationPreview profile={s.profile}/>}
      {match.result?.hpStates?.[i]?.form&&<p>Forma Selvagem: {match.result.hpStates[i].form.id} · {match.result.hpStates[i].form.hp}/{match.result.hpStates[i].form.maxHp} PV. Corpo original preservado: {match.result.hpStates[i].bodyHp}/{match.result.hpStates[i].bodyMaxHp} PV.</p>}
      {hasOutcome && <p className="arena-combatant-outcome">{match.result.winner===null?'Empate':match.result.winner===i?'Vencedor':'Derrotado'}</p>}
      {events.length>0 && <p>Dano causado: {damageEvents.filter(e=>e.actor===i && e.target!==i).reduce((n,e)=>n+(e.damage||0),0)} · Dano recebido: {damageEvents.filter(e=>e.target===i).reduce((n,e)=>n+(e.damage||0),0)}</p>}
      {hasOutcome && s.characterId && <p>{match.competitive?match.competitive.eligible?`Partida competitiva: ${match.competitive.changes.find(c=>c.character_id===s.characterId)?.lp_delta??0} PdL.`:'Partida contra NPC: sem MMR, PdL ou posicionamento.':match.ranked?`Ranking do nível ${match.level}: +${match.result.winner===null?1:match.result.winner===i?3:0} pontos nesta partida.`:'Partida casual: sem alteração no ranking.'}</p>}
      {i===0 && <span className="arena-versus" aria-hidden="true">VS</span>}
    </article>)}</div>}
    {['queued','running'].includes(match.status) && <StatePanel title={match.status==='queued'?match.rewards.some(r=>r.kind==='entry' && r.status==='pending')?'Aguardando confirmação da inscrição em PO no Foundry…':'Inscrição confirmada. Aguardando execução…':'Simulando combate…'}/>}
    {match.status==='cancelled' && <StatePanel kind="error" title="Combate cancelado">{match.error || 'Confira o estado do estorno abaixo.'}</StatePanel>}
    {hasOutcome && <StatePanel title={match.result.winner===null?'Empate':`${names[match.result.winner]} venceu`}>{match.result.rounds} rodadas · {match.duration_ms} ms de execução · {match.request_data?.dailyDay?'Desafio diário':match.request_data?.rematchMatchId?'Revanche':match.competitive?'Competitiva':match.ranked?'Ranqueada':'Casual'}</StatePanel>}
    {match.canRematch && <div className="arena-actions"><Link to={'/arena?rematch='+id}>Preparar revanche</Link></div>}
    {[...rounds].map(([round,entries])=><section key={String(round)}><h3>{roundName(round)}</h3><ol>{entries.map((e,index)=><li key={index}>{eventText(e,names)}</li>)}</ol></section>)}
    <h3>Carteira e recompensas</h3>{!match.rewards.length?<p>Nenhum lançamento registrado.</p>:<ul>{match.rewards.map(r=><li key={r.id}>{names[match.snapshots.findIndex(s=>s?.characterId===r.character_id)]}: {r.kind} · {r.amount} {r.details?.currency==='gp'?'PO':r.details?.name || ''} — {r.status==='failed'?'Não aplicado no Foundry':r.status==='pending'?'Pendente de confirmação no Foundry':r.details?.destination==='foundry'?'Confirmado na ficha do Foundry':'Confirmado no Nimrod'}</li>)}</ul>}
    <details onToggle={e => setAuditOpen(e.currentTarget.open)}><summary>Dados para reprodução e auditoria</summary><p>ID: {match.id}<br/>Motor: {match.engine_version}<br/>Regras: {match.rules_version}<br/>Semente: <code>{match.seed}</code><br/>Início: {match.started_at ? new Date(match.started_at).toLocaleString('pt-BR'):'Aguardando'}</p><pre>{auditOpen && JSON.stringify({snapshots:match.snapshots,maxRounds:match.settings?.maxRounds,events:match.events},null,2)}</pre></details>
    </>}
  </div>;
}
