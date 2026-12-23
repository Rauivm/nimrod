import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { Button, PageHeader, StatePanel, LoadingCards } from '../components/ui.jsx';
import '../styles/arena.css';
import ArenaAvatar from '../modules/arena/ArenaAvatar.jsx';
import ArenaBadges from '../modules/arena/ArenaBadges.jsx';
import CompetitiveRanking from '../modules/arena/CompetitiveRanking.jsx';
function Portrait({row}) { return <ArenaAvatar image={row.image} legacy={row.token_img || row.portrait_img}/>; }
export default function ArenaRankingPage() {
  const [level,setLevel]=useState(1),[page,setPage]=useState(1),[data,setData]=useState(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
  useEffect(()=> {
    let active=true;setData(null);setError('');
    api.get(`/arena/ranking?level=${level}&page=${page}`).then(r=>{if(active)setData(r);}).catch(e=>{if(active)setError(e.message);});
    return ()=>{active=false;};
  },[level,page,retry]);
  return <div className="arena-page animate-in"><PageHeader eyebrow="Glória na Arena" title="Ranking da Arena" description="Patentes competitivas e histórico de duelos" action={<Link className="ui-button" to="/arena">Voltar à Arena</Link>}/>
    <CompetitiveRanking/>
    <h2>Classificação histórica por nível</h2>
    <div className="arena-ranking-filters"><label>Nível do ranking<select value={level} onChange={e=>{setLevel(Number(e.target.value));setPage(1);}}>{Array.from({length:20},(_,i)=><option key={i} value={i+1}>Nível {i+1}</option>)}</select></label><p>{data?.period?.name || 'Período inaugural'}{data?.period?.started_at?` · desde ${new Date(data.period.started_at).toLocaleDateString('pt-BR')}`:''}</p></div>
    {error ? <StatePanel kind="error" title={error} action={<Button onClick={()=>setRetry(retry+1)}>Tentar novamente</Button>}/> : !data || data.page!==page || data.level!==level ? <LoadingCards/> : !data.supported ? <StatePanel title="Arena indisponível neste nível">Selecione um nível entre 1 e 20.</StatePanel> : !data.total ? <StatePanel title="Nenhum participante neste nível">Os personagens aparecem após concluir sua primeira partida ranqueada.</StatePanel> : <>
      <div className="arena-podium">{data.podium.map((row,index)=><article key={row.character_id} className={`arena-podium-card medal-${index} ${row.own?'arena-own':''}`}><span className="arena-medal">{['Ouro','Prata','Bronze'][index]} · #{row.position}</span><Portrait row={row}/><ArenaBadges badges={row.badges}/><h2>{row.name}{row.own?' · seu personagem':''}</h2><p>Nível {row.level}</p><strong>{row.points} pontos</strong><span>{row.wins} vitórias</span></article>)}</div>
      <section className="arena-personal" aria-label="Sua posição">{data.personal.length ? data.personal.map(p=><p key={p.character_id}>Seu personagem <strong>{p.name}</strong>: posição <strong>#{p.position}</strong> · {p.points} pontos.</p>):<p>Você ainda não tem personagem classificado neste nível.</p>}</section>
      <div className="arena-table-wrap" role="region" aria-label="Tabela do ranking com rolagem horizontal" tabIndex={0}><table className="arena-table"><caption>Classificação do nível {level} · {data.period.name}</caption><thead><tr>{['Posição','Personagem','Nível','Vitórias','Derrotas','Empates','Aproveitamento','Pontos'].map(t=><th key={t} scope="col">{t}</th>)}</tr></thead><tbody>{data.rows.map(row=><tr key={row.character_id} className={row.own?'arena-own':''}><td>#{row.position}</td><th scope="row"><span className="arena-table-name"><Portrait row={row}/>{row.name}{row.own?' (seu)':''}</span></th><td>{row.level}</td><td>{row.wins}</td><td>{row.losses}</td><td>{row.draws}</td><td>{Number(row.percentage).toLocaleString('pt-BR',{maximumFractionDigits:2})}%</td><td><strong>{row.points}</strong></td></tr>)}</tbody></table></div>
      <nav className="arena-pagination" aria-label="Paginação do ranking"><Button disabled={page===1} onClick={()=>setPage(page-1)}>Anterior</Button><span>Página {page} de {Math.ceil(data.total/data.pageSize)}</span><Button disabled={page*data.pageSize>=data.total} onClick={()=>setPage(page+1)}>Próxima</Button></nav><p className="arena-muted">Vitória +3 · Empate +1 · Derrota 0. Aproveitamento inclui empates no total. Pontos e histórico são independentes em cada nível.</p>
    </>}</div>;
}
