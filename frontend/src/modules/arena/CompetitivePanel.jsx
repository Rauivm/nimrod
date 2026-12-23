import {useCallback,useEffect,useRef,useState} from 'react';
import {api} from '../../lib/api.js';
import {Button,StatePanel} from '../../components/ui.jsx';
import LeagueBadge from './LeagueBadge.jsx';
export default function CompetitivePanel({character,rulesMode,strategy,onReport,onChanged}){
  const [data,setData]=useState(null),[error,setError]=useState(''),[accepted,setAccepted]=useState(false),[npc,setNpc]=useState(false),[busy,setBusy]=useState(false),[now,setNow]=useState(Date.now());
  const submitting=useRef(false),noticed=useRef(new Set());
  const load=useCallback(async()=>{const value=await api.get('/arena/competitive');setData(value);return value;},[]);
  useEffect(()=>{let active=true;api.get('/arena/competitive').then(d=>{if(active)setData(d);}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[character.id]);
  useEffect(()=>{setAccepted(false);setNpc(false);},[character.id,rulesMode]);
  const current=data?.queues.find(q=>q.characterId===character.id),waiting=data?.queues.some(q=>q.status==='waiting');
  useEffect(()=>{if(!waiting)return;const timer=setInterval(()=>{setNow(Date.now());void load().catch(e=>setError(e.message));},2000);return()=>clearInterval(timer);},[waiting,load]);
  useEffect(()=>{if(current?.status==='matched'&&!noticed.current.has(current.id)){noticed.current.add(current.id);void onChanged();}},[current?.id,current?.status,onChanged]);
  const action=async work=>{if(submitting.current)return;submitting.current=true;setBusy(true);setError('');try{await work();await load();}catch(e){setError(e.message);}finally{setBusy(false);submitting.current=false;}};
  const rating=data?.characters.find(c=>c.characterId===character.id&&(rulesMode==='regulation'?c.rules==='NIMROD-ARENA-1':c.rules!=='NIMROD-ARENA-1'));
  return <section className="arena-entry arena-competitive" aria-labelledby="competitive-title"><h2 id="competitive-title">Arena competitiva</h2>
    {error&&<StatePanel kind="error" title={error} action={<Button onClick={()=>action(load)}>Atualizar busca</Button>}/>}
    {!data?<p>Carregando competição…</p>:!data.enabled||!data.season?<p>A próxima temporada competitiva está em preparação. Os duelos da Arena Livre continuam disponíveis.</p>:<>
      <p>{data.season.name} · Adversários de força semelhante, inclusive de níveis diferentes.</p>
      <LeagueBadge league={rating?.league||{name:'Em posicionamento',tier:'placement',placementGames:0,placementTarget:data.placements}}/>
      {rating&&<p>{rating.wins} vitórias · {rating.losses} derrotas · {rating.draws} empates · Melhor patente: {rating.peak.name}</p>}
      <p>A busca acompanha alterações da sua ficha até confirmar o duelo. Depois disso, a ficha da partida fica congelada. Esta modalidade não cobra inscrição nem altera ouro, XP ou reputação.</p>
      {current?.status==='waiting'?<div role="status"><strong>{current.phase==='calibrating'?'Avaliando sua ficha…':'Buscando adversário compatível…'}</strong><p>Tempo de busca: {Math.max(0,Math.floor((now-new Date(current.createdAt).getTime())/1000))} segundos. A sessão pode ser fechada; a busca continuará.</p><Button disabled={busy} onClick={()=>action(()=>api.delete(`/arena/competitive/queue/${current.id}`))}>Cancelar busca</Button></div>:<>
        <label className="arena-check"><input type="checkbox" checked={accepted} disabled={busy} onChange={e=>setAccepted(e.target.checked)}/>Aceito as regras competitivas e {rulesMode==='regulation'?'o pacote adaptado deste personagem':'a ficha oficial aprovada'} para esta busca.</label>
        {data.npcEnabled&&<label className="arena-check"><input type="checkbox" checked={npc} disabled={busy} onChange={e=>setNpc(e.target.checked)}/>Aceito enfrentar um NPC se a espera se prolongar. Esse confronto não altera MMR, PdL nem posicionamento.</label>}
        <Button variant="primary" disabled={busy||!accepted||!character[rulesMode==='regulation'?'regulation':'profile']||(rulesMode==='regulation'&&!character.regulation?.profile)} onClick={()=>action(()=>api.post('/arena/competitive/queue',{characterId:character.id,requestKey:window.crypto.randomUUID(),strategy,rulesMode,acceptRules:true,acceptPackage:rulesMode==='regulation',acceptNpc:npc}))}>{busy?'Inscrevendo…':'Buscar partida competitiva'}</Button>
        {current?.reason&&<p role="status">{current.reason}</p>}
      </>}
      {current?.matchId&&<Button onClick={()=>onReport(current.matchId)}>Ver partida competitiva</Button>}
    </>}
  </section>;
}
