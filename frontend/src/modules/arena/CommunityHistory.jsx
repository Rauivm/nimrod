import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {Button,StatePanel} from '../../components/ui.jsx';
import {api} from '../../lib/api.js';
const common=[['all','Todos os resultados'],['draw','Empates'],['cancelled','Cancelados']];
const modes={competitive:'Competitiva',tournament:'Torneio','free-regulation':'Arena Livre',official:'Regras oficiais'};
const states={queued:'Na fila',running:'Em processamento',cancelled:'Cancelada'};
export function matchLabel(match,mine){
  if(match.status!=='completed')return states[match.status]||'Sem resultado';
  if(match.winner==null)return 'Empate';
  if(mine&&match.own_slot!=null)return match.own_slot===match.winner?'Vitória':'Derrota';
  return (match.winner===0?match.first:match.second)+' venceu · '+(match.winner===0?match.second:match.first)+' perdeu';
}
const date=value=>value ? new Date(value).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'}) : '—';
export default function CommunityHistory({onReport,initialScope}){
  const [scope,setScope]=useState(initialScope==='mine'?'mine':'all'),[result,setResult]=useState('all'),[q,setQ]=useState(''),[page,setPage]=useState(1),[payload,setPayload]=useState(null),[error,setError]=useState(''),[id,setId]=useState(null),[level,setLevel]=useState(0),[opponentType,setOpponentType]=useState('all');
  useEffect(()=>{
    let active=true;
    const timeout=setTimeout(()=>{
      api.get('/arena/community/history?'+new URLSearchParams({scope,result,q,page,level,opponentType})).then(value=>{
        if(!active)return;
        setPayload(value);setId(x=>value.rows.some(r=>r.id===x)?x:value.rows[0]?.id||null);
      }).catch(e=>{if(active)setError(e.message);});
    },q?220:0);
    return ()=>{active=false;clearTimeout(timeout);};
  },[scope,result,q,page,level,opponentType]);
  const refresh=fn=>{setPayload(null);setError('');fn();};
  const match=payload?.rows.find(x=>x.id===id);
  const filters=scope==='mine'?[common[0],['victory','Vitórias'],['defeat','Derrotas'],...common.slice(1)]:[common[0],['decided','Com vencedor'],...common.slice(1)];
  return <section className="arena-journal" aria-labelledby="arena-journal-title">
    <h2 id="arena-journal-title">Registro de lutas</h2>
    <p>Duelos da comunidade contra jogadores ou NPCs. O relatório completo é visível aos participantes.</p>
    <div className="arena-view-tabs" role="group" aria-label="Histórico">
      {[['all','Todos os jogadores'],['mine','Meus duelos']].map(([k,label])=><button key={k} type="button" aria-pressed={scope===k} onClick={()=>scope!==k&&refresh(()=>{setScope(k);setResult('all');setPage(1);})}>{label}</button>)}
    </div>
    <div className="arena-fields"><label>Buscar participante<input type="search" maxLength={80} value={q} onChange={e=>refresh(()=>{setQ(e.target.value);setPage(1);})}/></label>
    <label>Nível<select value={level} onChange={e=>refresh(()=>{setLevel(Number(e.target.value));setPage(1);})}><option value={0}>Todos os níveis</option>{Array.from({length:20},(_,i)=><option key={i+1} value={i+1}>Nível {i+1}</option>)}</select></label>
    <label>Adversário<select value={opponentType} onChange={e=>refresh(()=>{setOpponentType(e.target.value);setPage(1);})}><option value='all'>Jogadores e NPCs</option><option value='pvp'>Entre jogadores</option><option value='npc'>Contra NPC</option></select></label>
    <label>Resultado<select value={result} onChange={e=>refresh(()=>{setResult(e.target.value);setPage(1);})}>{filters.map(([k,label])=><option key={k} value={k}>{label}</option>)}</select></label></div>
    {error?<StatePanel kind="error" title={error}/>:!payload?<p role="status">Carregando lutas…</p>:payload.rows.length===0?<><StatePanel title="Nenhuma luta encontrada"/>{page>1&&<Button onClick={()=>refresh(()=>setPage(p=>p-1))}>Página anterior</Button>}</>:<div className="arena-journal-grid">
      <div className="arena-journal-list">
        {payload.rows.map(r=><button key={r.id} type="button" aria-pressed={r.id===id} onClick={()=>setId(r.id)}><strong>{r.first} (nível {r.first_level}) × {r.second} (nível {r.second_level})</strong><small>{date(r.created_at)} · {r.has_npc?'Contra NPC':'Entre jogadores'} · {r.daily?'Desafio diário':modes[r.mode]}</small><span className="arena-result">{matchLabel(r,scope==='mine')}</span></button>)}
        <div className="arena-actions"><Button disabled={page<=1} onClick={()=>refresh(()=>setPage(p=>p-1))}>Anterior</Button><span>Página {page}</span><Button disabled={!payload.hasMore} onClick={()=>refresh(()=>setPage(p=>p+1))}>Próxima</Button></div>
      </div>
      {match&&<article className="arena-journal-detail" aria-label="Resumo da luta"><p className="ui-eyebrow">{match.daily?'Desafio diário':modes[match.mode]} · Nível {match.level}</p><h3>{match.first} × {match.second}</h3><p className="arena-result">{matchLabel(match,false)}</p><p>{date(match.finished_at||match.created_at)}</p>{match.own_slot!=null&&<div className="arena-actions">
        <Button onClick={()=>onReport(match.id)}>Ver relatório completo</Button>
        {match.mode==='free-regulation' && match.status==='completed' && match.winner===1-match.own_slot && <Link to={'/arena?rematch='+match.id}>Preparar revanche</Link>}
      </div>}</article>}
    </div>}
  </section>;
}
