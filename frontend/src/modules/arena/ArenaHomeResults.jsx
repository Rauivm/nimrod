import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {api} from '../../lib/api.js';
import '../../styles/arena-community.css';
export default function ArenaHomeResults(){
  const [alerts,setAlerts]=useState([]),[error,setError]=useState('');
  useEffect(()=>{
    let active=true;
    const refresh=()=>api.get('/arena/community/alerts').then(x=>{if(active)setAlerts(x);}).catch(()=>{});
    void refresh();
    const timer=setInterval(()=>{if(document.visibilityState==='visible')void refresh();},30000);
    window.addEventListener('focus',refresh);
    return()=>{active=false;clearInterval(timer);window.removeEventListener('focus',refresh);};
  },[]);
  const dismiss=async id=>{
    try{await api.post('/arena/community/alerts/'+id+'/dismiss',{});setAlerts(items=>items.filter(a=>a.id!==id));setError('');}
    catch{setError('Não foi possível marcar o aviso como visto. Tente de novo.');}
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
