import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { useWs } from './WsContext.jsx';

const Notifications = createContext(null);
export const useNotifications = () => useContext(Notifications);

const sources = {
  missions: {
    event: 'NOTIFICATIONS_CHANGED',
    load: async () => (await api.get('/notifications')).items,
    read: id => api.patch('/notifications/' + id, {}),
    seen: item => !!item.read_at,
  },
  arena: {
    event: 'ARENA_ALERTS_CHANGED',
    load: () => api.get('/arena/community/alerts?view=inbox'),
    read: id => api.post('/arena/community/alerts/' + id + '/dismiss', {}),
    seen: item => !!item.seen,
  },
};

// One request stream per account and source, shared by the header, home and board.
function useSource(source) {
  const { on, connected } = useWs();
  const [items, setItems] = useState([]);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const ticket = useRef(null);
  const refresh = useCallback(async () => {
    const current = Symbol();
    ticket.current = current;
    try {
      const rows = await source.load();
      if (!Array.isArray(rows)) throw Error('Lista indisponível');
      if (ticket.current === current) {
        setItems(rows);
        setError(false);
      }
    } catch {
      if (ticket.current === current) setError(true);
    } finally {
      if (ticket.current === current) setLoading(false);
    }
  }, [source]);

  useEffect(() => {
    let timer;
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(refresh, 100);
    };
    const visible = () => { if (document.visibilityState === 'visible') schedule(); };
    const off = on(source.event, schedule);
    const reconnect = on('CONNECTED', schedule);
    window.addEventListener('focus', visible);
    document.addEventListener('visibilitychange', visible);
    void refresh();
    return () => {
      ticket.current = null;
      clearTimeout(timer);
      off();
      reconnect();
      window.removeEventListener('focus', visible);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [on, refresh, source]);

  useEffect(() => {
    if (connected && !error) return;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, 30000);
    return () => clearInterval(timer);
  }, [connected, error, refresh]);

  // Counters cover all matches, including older entries beyond the preview.
  const unread = items[0]?.unread_count ?? items.filter(item => !source.seen(item)).length;
  return { items, unread, loading, error, refresh };
}

export function NotificationProvider({ children }) {
  const missions = useSource(sources.missions);
  const arena = useSource(sources.arena);
  const [filter, open] = useState(null);
  const [pending, setPending] = useState([]);
  const [actionError, setActionError] = useState('');
  const markRead = async (source, item) => {
    const key = source + item.id;
    if (pending.includes(key) || sources[source].seen(item)) return;
    setActionError('');
    setPending(prev => [...prev, key]);
    try {
      await sources[source].read(item.id);
      await (source === 'missions' ? missions : arena).refresh();
    } catch {
      setActionError('Não foi possível marcar o aviso como lido. Tente novamente.');
    } finally {
      setPending(prev => prev.filter(k => k !== key));
    }
  };
  return <Notifications.Provider value={{
    missions, arena, filter, open, pending, markRead, actionError,
    unread: missions.unread + arena.unread,
  }}>{children}</Notifications.Provider>;
}
