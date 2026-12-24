import { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft, ChevronRight, CirclePlus, Crown, Dices, Flame, Footprints, Pause,
  Play, RotateCcw, Shield, Sparkles, Swords, Wind, Zap,
} from 'lucide-react';
import ArenaAvatar from './ArenaAvatar.jsx';
import { buildReplay, eventCue, rollDetails, roundName } from './replayTimeline.js';
import '../../styles/arena-replay.css';

const icons = {
  power: Flame, heal: CirclePlus, strike: Swords, critical: Zap, impact: Flame, spell: Sparkles,
  roll: Dices, guard: Shield, move: Footprints, end: Crown, miss: Wind, effect: Sparkles,
};

function Fighter({ snapshot, name, frame, index, cue, position }) {
  const { event } = frame;
  const hp = frame.hp[index], max = frame.max[index];
  const active = event.actor === index;
  const winner = event.type === 'result' && event.winner === index;
  const side = index === 0 ? 'left' : 'right';
  const self = ['knockout','exhaustion-death','healing','second-wind','regulation-rally'].includes(event.type)
    || cue === 'guard' || (event.target == null && ['power','spell'].includes(cue));
  const affected = self ? active : event.target === index && cue !== 'roll';
  const state = winner ? 'winner' : hp === 0 ? 'down' : active ? 'active' : '';
  const kind = snapshot.npcId ? 'NPC' : snapshot.characterId ? 'Jogador' : 'Combatente ' + (index + 1);
  const known = hp !== null && max > 0 && hp <= max;
  const value = hp === null ? 'PV sem registro' : hp + (known ? ' / ' + max : '') + ' PV';
  const Effect = icons[cue] || Sparkles;
  return <div className={'replay-fighter replay-' + side + ' is-' + state}>
    <div className="replay-token">
      <ArenaAvatar image={snapshot.image} legacy={snapshot.portrait} className="replay-portrait" />
      {affected && <span key={position} className="replay-burst" aria-hidden="true"><Effect /></span>}
      {winner && <Crown className="replay-crown" aria-hidden="true" />}
    </div>
    <div className="replay-kind">{winner && 'Vitória · '}{kind}{frame.forms[index] && ' · ' + frame.forms[index]}</div>
    <strong className="replay-name">{name}</strong>
    <div className="replay-vital">
      {known && <meter aria-label={'Vida de ' + name} min={0} max={max} value={hp} />}
      <span>{value}</span>
    </div>
  </div>;
}

function ArenaBackdrop() {
  return <svg className="replay-hall" viewBox="0 0 720 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <path d="M0 130Q360 65 720 130V240H0Z" fill="#111926" />
    <g stroke="currentColor" fill="none">
      <path d="M0 126Q360 61 720 126M0 134Q360 69 720 134" />
      {Array.from({length: 15}, (_, i) => {
        const x = i * 49, y = 92 + ((x - 350) / 66) ** 2;
        return <path key={i} transform={`translate(${x} ${y})`} d="M0 0v-42a21 21 0 0 1 42 0V0M5 0v-42a16 16 0 0 1 32 0V0" />;
      })}
      {[0, 180].map(deg => <path key={deg} transform={`rotate(${deg} 360 173)`} d="M0 173H720M360 173L540 240M360 173L180 240M360 173V240" />)}
      {[68, 86, 244, 262, 335].map(r => <ellipse key={r} cx="360" cy="173" rx={r} ry={r * .24} />)}
    </g>
  </svg>;
}

// Keep dice in their own line. The full, unabridged account stays in the report.
function captionFor(event, names, describe) {
  const actor = names[event.actor], target = names[event.target];
  const action = event.weapon || event.spell;
  if (actor && target && action && ['attack','spell-attack'].includes(event.type) && typeof event.hit === 'boolean') {
    const applied = event.hit && Number.isFinite(event.damage) ? ' Dano aplicado de ' + event.damage + ' PV.' : '';
    return actor + ' ataca ' + target + ' com ' + action + '.' + applied;
  }
  if (event.type === 'damage' && target && Number.isFinite(event.damage)) {
    const absorbed = event.absorbed > 0 ? ' Os PV temporários absorveram ' + event.absorbed + '.' : '';
    return target + ' recebe ' + event.damage + ' de dano' + (actor ? ' de ' + actor : '') + '.' + absorbed;
  }
  return describe(event, names);
}

export default function ArenaReplay({ match, names, describe }) {
  const { frames, rounds, warning } = useMemo(() => buildReplay(match.snapshots, match.events), [match]);
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const last = frames.length - 1;
  const current = Math.min(position, last);
  const frame = frames[current];

  useEffect(() => {
    if (!playing || current >= last) return;
    const timer = setTimeout(() => {
      setPosition(current + 1);
      if (current + 1 >= last) setPlaying(false);
    }, 1700 / speed);
    return () => clearTimeout(timer);
  }, [current, last, playing, speed]);
  useEffect(() => {
    const pause = () => { if (document.hidden) setPlaying(false); };
    document.addEventListener('visibilitychange', pause);
    return () => document.removeEventListener('visibilitychange', pause);
  }, []);

  if (!frame) return <p role="status">Sem eventos legíveis para reproduzir.</p>;
  const { event, round } = frame;
  const [cue, title] = eventCue(event);
  const Icon = icons[cue] || Swords;
  const dice = rollDetails(event);
  const caption = captionFor(event, names, describe);
  const seek = index => { setPlaying(false); setPosition(Math.max(0, Math.min(index, last))); };
  const toggle = () => {
    if (current === last) setPosition(0);
    setPlaying(!playing);
  };
  const progress = `Evento ${current + 1} de ${frames.length}`;
  const target = event.actor === 0 && event.target === 1 ? 'right' : event.actor === 1 && event.target === 0 ? 'left' : '';
  return <section className={'arena-replay cue-' + cue} aria-label="Replay do combate" style={{'--tempo': 1 / speed}}>
    <div className="replay-head">
      <strong>{roundName(round)}</strong><span>{progress}</span>
    </div>
    <div className="replay-stage">
      <ArenaBackdrop />
      {[0, 1].map(i => <Fighter key={i} index={i} frame={frame} name={names[i]}
        snapshot={match.snapshots[i]} cue={cue} position={current} />)}
      <span className="replay-emblem" key={current} aria-hidden="true">
        <Icon size={25} />
        {target && ['strike','spell','critical','miss'].includes(cue) && <i className={'toward-' + target} />}
      </span>
    </div>
    <div className="replay-narration" aria-live={playing ? 'off' : 'polite'} aria-atomic="true">
      <div><strong>{title}</strong>{dice.map((detail, i) => <span key={i}>{detail}</span>)}</div>
      <p>{caption}</p>
    </div>
    <div className="replay-controls">
      <input type="range" aria-label="Posição do replay" min="0" max={last} value={current}
        aria-valuetext={roundName(round) + ' · ' + progress} onChange={e => seek(Number(e.target.value))} />
      <div className="replay-transport">
        <button type="button" aria-label="Voltar ao início" title="Voltar ao início" onClick={() => seek(0)}><RotateCcw size={17} /></button>
        <button type="button" aria-label="Evento anterior" title="Evento anterior" disabled={!current} onClick={() => seek(current-1)}><ChevronLeft size={20} /></button>
        <button type="button" className="replay-play" onClick={toggle} disabled={!last}>
          {playing ? <Pause size={16} /> : <Play size={16} />}
          {playing ? 'Pausar' : current === last ? 'Repetir' : 'Reproduzir'}
        </button>
        <button type="button" aria-label="Próximo evento" title="Próximo evento" disabled={current === last} onClick={() => seek(current+1)}><ChevronRight size={20} /></button>
      </div>
      <div className="replay-options">
        <select aria-label="Ir para rodada" value={rounds.find(([r]) => r === round)[1]} onChange={e => seek(Number(e.target.value))}>
          {rounds.map(([r, index]) => <option key={index} value={index}>{roundName(r)}</option>)}
        </select>
        <select aria-label="Velocidade do replay" value={speed} onChange={e => setSpeed(Number(e.target.value))}>
          {[0.5,1,2,4].map(value => <option key={value} value={value}>{value.toLocaleString('pt-BR')}×</option>)}
        </select>
      </div>
    </div>
    {warning && <p className="replay-warning">Registro parcial. {warning}</p>}
  </section>;
}
