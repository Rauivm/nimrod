import { Link } from 'react-router-dom';
import { CalendarDays, CheckCircle2 } from 'lucide-react';
import { Button } from '../../components/ui.jsx';
import ArenaAvatar from './ArenaAvatar.jsx';
import '../../styles/arena-daily.css';

const outcomes = { win: 'Vitória', loss: 'Derrota', draw: 'Empate' };

export default function DailyChallenge({ daily, level, preparing, onReport }) {
  if (!daily) return null;
  const done = daily.status === 'completed';
  const available = daily.status === 'available';
  const Icon = done ? CheckCircle2 : CalendarDays;
  return <section className="arena-daily" aria-label="Desafio diário">
    {daily.image && <ArenaAvatar image={daily.image} className="arena-daily-portrait" />}
    <div className="arena-daily-copy">
      <strong><Icon size={16} aria-hidden="true" />{done ? 'Desafio diário concluído' : preparing ? 'Arena Livre' : 'Desafio diário'}</strong>
      {daily.opponent && <h3>{daily.opponent}{available && <small>NPC · Nível {level}</small>}</h3>}
      {daily.status === 'unavailable' ? <p>Não há NPC disponível para o nível {level} hoje.</p>
        : daily.matchId ? <p>{done ? outcomes[daily.outcome] : 'Duelo em andamento'} · Novo desafio à meia-noite de Brasília.</p>
        : <p>Vale qualquer resultado. Um duelo gratuito por personagem até a meia-noite de Brasília.</p>}
    </div>
    <div className="arena-daily-actions">
      {daily.matchId && <Button onClick={() => onReport(daily.matchId)}>{done ? 'Ver resultado' : 'Acompanhar duelo'}</Button>}
      {done && daily.outcome === 'loss' && <Link to={'/arena?rematch=' + daily.matchId}>Preparar revanche</Link>}
      {available && !preparing && <Link to="/arena?daily=1">Preparar desafio</Link>}
      {preparing && <Link to="/arena">Voltar ao duelo livre</Link>}
    </div>
  </section>;
}
