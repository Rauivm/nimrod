import {useNotifications} from '../../contexts/NotificationContext.jsx';
import {Link} from 'react-router-dom';
import '../../styles/arena-community.css';
export const reportPath = id => '/arena?view=lutas&scope=mine&report=' + id;
export function arenaMessage(a) {
  if (a.reminderAt && a.outcome === 'loss') return a.character + ' perdeu para ' + a.opponent + ' na Arena Livre. Quer tentar uma revanche gratuita?';
  if (a.outcome === 'loss') return a.opponent + ' desafiou ' + a.character + ' na Arena e venceu.';
  if (a.outcome === 'win') return 'Você ganhou uma luta contra ' + a.opponent + '.';
  return 'Você empatou uma luta contra ' + a.opponent + '.';
}

export default function ArenaHomeResults(){
  const { arena, open, markRead, pending, actionError: error } = useNotifications();
  const alerts = arena.items.filter(item => !item.seen).slice(0, 2);
  if(!alerts.length)return null;
  return <section className="arena-home-results" aria-label="Resultados da Arena">
    <h2>Resultados da Arena</h2>
    {error&&<p role="alert">{error}</p>}
    <ul>{alerts.map(a=><li key={a.id}><strong>{arenaMessage(a)}</strong>
      <small>{a.character} · Nível {a.level}</small>
      <div className="arena-actions"><Link to={reportPath(a.id)} onClick={() => markRead('arena', a)}>Ver relatório no histórico</Link>
      <Link to="/arena?view=torneios">Ver torneios</Link>
      {a.canRematch&&<Link to={'/arena?rematch='+a.id} onClick={() => markRead('arena', a)}>Preparar revanche</Link>}
      <button type="button" disabled={pending.includes('arena'+a.id)} onClick={()=>markRead('arena', a)}>Marcar como visto</button></div></li>)}</ul>
    {arena.unread > alerts.length && <button onClick={() => open('arena')}>Ver todos os resultados ({arena.unread})</button>}
  </section>;
}
