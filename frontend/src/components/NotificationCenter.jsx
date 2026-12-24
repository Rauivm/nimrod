import { Bell, Check, ScrollText, Swords } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Modal } from './ui.jsx';
import { useNotifications } from '../contexts/NotificationContext.jsx';
import { arenaMessage, reportPath } from '../modules/arena/ArenaHomeResults.jsx';
import '../styles/notifications.css';

const labels = { all: 'Todas', unread: 'Não lidas', missions: 'Missões', arena: 'Arena' };
const dates = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
});

function notificationRows(missions, arena) {
  const rows = [
    ...missions.items.map(item => ({
      source: 'missions', item, read: !!item.read_at, time: item.created_at,
      title: item.mission_title || 'Quadro de missões', text: item.message,
      to: item.mission_id ? '/missions#mission-' + item.mission_id : '/missions',
    })),
    ...arena.items.map(item => ({
      source: 'arena', item, read: !!item.seen, time: item.reminderAt || item.finishedAt,
      title: item.character + ' · Arena', text: arenaMessage(item), to: reportPath(item.id),
    })),
  ];
  return rows.sort((a, b) => (Date.parse(b.time) || 0) - (Date.parse(a.time) || 0));
}

export default function NotificationCenter() {
  const { missions, arena, unread, filter, open, pending, markRead, actionError } = useNotifications();
  const close = () => open(null);
  const rows = filter ? notificationRows(missions, arena).filter(row =>
    filter === 'all' || row.source === filter || (filter === 'unread' && !row.read)) : [];
  const loading = missions.loading || arena.loading;
  const counter = unread === 1 ? '1 não lida' : unread + ' não lidas';
  return <>
    <button className="inbox-trigger" aria-haspopup="dialog" aria-expanded={!!filter}
      aria-label={'Notificações, ' + counter} title="Notificações" onClick={() => open('all')}>
      <Bell size={20} aria-hidden="true" />
      {unread > 0 && <span>{unread > 99 ? '99+' : unread}</span>}
    </button>
    {filter && <Modal title="Notificações" onClose={close}>
      <div className="inbox-panel">
        <div className="inbox-filters" role="group" aria-label="Filtrar notificações">
          {Object.entries(labels).map(([id, label]) => <button key={id} aria-pressed={filter === id}
            onClick={() => open(id)}>{label}{id === 'unread' ? ' (' + unread + ')' : ''}</button>)}
        </div>
        {loading && <p role="status">Buscando novidades…</p>}
        {actionError && <p role="alert">{actionError}</p>}
        {Object.entries({ missions, arena }).map(([key, feed]) => feed.error &&
          <p key={key} role="alert">Não foi possível atualizar {key === 'missions' ? 'as missões' : 'a Arena'}.{' '}
            <button onClick={feed.refresh}>Tentar novamente</button></p>)}
        {!loading && !rows.length && !missions.error && !arena.error &&
          <p className="inbox-empty">{filter === 'unread' ? 'Você está em dia.' : 'Nenhuma notificação por aqui.'}</p>}
        <ul className="inbox-list">{rows.map(({ source, item, read, time, title, text, to }) => {
          const Icon = source === 'missions' ? ScrollText : Swords;
          const key = source + item.id;
          return <li key={key} className={read ? '' : 'inbox-new'}>
            <Icon size={19} aria-hidden="true" />
            <div>
              <div className="inbox-heading"><strong>{title}</strong>
                {Number.isFinite(Date.parse(time)) && <time dateTime={time}>{dates.format(new Date(time))}</time>}
              </div>
              <p>{text}</p>
              <div className="inbox-actions">
                <Link to={to} onClick={() => { void markRead(source, item); close(); }}>
                  {source === 'missions' ? 'Ver missão' : 'Ver relatório'}
                </Link>
                {item.canRematch && <Link to={'/arena?rematch=' + item.id} onClick={() => { void markRead(source, item); close(); }}>Preparar revanche</Link>}
                {read ? <span>Lida</span> : <button disabled={pending.includes(key)} onClick={() => markRead(source, item)}>
                  <Check size={14} aria-hidden="true" /> Marcar como lida
                </button>}
              </div>
            </div>
          </li>;
        })}</ul>
        {(missions.items.length >= 100 || arena.items.length >= 100) &&
          <small>Até 100 avisos por categoria, com prioridade para os não lidos.</small>}
      </div>
    </Modal>}
  </>;
}
