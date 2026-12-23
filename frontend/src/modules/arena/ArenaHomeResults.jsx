import {useCallback,useEffect,useRef,useState} from 'react';
import {useWs} from '../../contexts/WsContext.jsx';
import {Link} from 'react-router-dom';
import {api} from '../../lib/api.js';
import '../../styles/arena-community.css';
export default function ArenaHomeResults(){
  const [alerts,setAlerts]=useState([]),[error,setError]=useState('');
  const {on, connected} = useWs();
  const request = useRef(null);
  const [retry, setRetry] = useState(false);
  const refresh = useCallback(async () => {
    const current = Symbol();
    request.current = current;
    try {
      const items = await api.get('/arena/community/alerts');
      if (current === request.current) {
        setAlerts(items);
        setRetry(false);
      }
    } catch {
      if (current === request.current) setRetry(true);
    }
  }, []);
  useEffect(() => {
    if (connected && !retry) return;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, 30000);
    return () => clearInterval(timer);
  }, [connected, retry, refresh]);

  useEffect(() => {
    const visible = () => { if (document.visibilityState === 'visible') void refresh(); };
    const off = on('ARENA_ALERTS_CHANGED', refresh);
    void refresh();
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('focus', visible);
    return () => {
      request.current = null;
      off();
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener('focus', visible);
    };
  }, [on, connected, refresh]);
  const dismiss = async id => {
    try {
      await api.post('/arena/community/alerts/' + id + '/dismiss', {});
      setAlerts(items => items.filter(a => a.id !== id));
      setError('');
      void refresh();
    } catch { setError('Não foi possível marcar o aviso como visto. Tente de novo.'); }
  };
  if(!alerts.length)return null;
  return <section className="arena-home-results" aria-label="Resultados da Arena">
    <h2>Resultados da Arena</h2>
    {error&&<p role="alert">{error}</p>}
    <ul>{alerts.map(a=><li key={a.id}><strong>{a.outcome==='loss'?a.opponent+' desafiou '+a.character+' na Arena e venceu.':a.outcome==='win'?'Você ganhou uma luta contra '+a.opponent+'.':'Você empatou uma luta contra '+a.opponent+'.'}</strong>
      <small>{a.character} · Nível {a.level}</small>
      <div className="arena-actions"><Link to={'/arena?view=lutas&scope=mine&report='+a.id}>Ver relatório no histórico</Link>
      <Link to="/arena?view=torneios">Ver torneios</Link>
      {a.canRematch&&<Link to={'/arena?rematch='+a.id}>Preparar revanche</Link>}
      <button type="button" onClick={()=>dismiss(a.id)}>Marcar como visto</button></div></li>)}</ul>
  </section>;
}
