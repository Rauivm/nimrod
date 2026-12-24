import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Sword, Shield } from 'lucide-react';
import { api } from '../lib/api.js';
import { useRole } from '../contexts/AuthContext.jsx';
import { Button, PageHeader, StatePanel, LoadingCards, Modal } from '../components/ui.jsx';
import ArenaAdmin from '../modules/arena/ArenaAdmin.jsx';
import CombatReport from '../modules/arena/CombatReport.jsx';
import TournamentsPanel from '../modules/arena/TournamentsPanel.jsx';
import DailyChallenge from '../modules/arena/DailyChallenge.jsx';
import FreeRegulationEntry from '../modules/arena/FreeRegulationEntry.jsx';
import CommunityHistory from '../modules/arena/CommunityHistory.jsx';
import '../styles/arena-community.css';
import CompetitivePanel from '../modules/arena/CompetitivePanel.jsx';
import '../styles/arena.css';

export const strategyNames = {aggressive:'Agressivo',balanced:'Equilibrado',defensive:'Defensivo'};
export default function ArenaPage() {
  const {isGM}=useRole();
  const [params]=useSearchParams();
  const rematchId=params.get('rematch'),requestedReport=params.get('report');
  const dailyMode=!rematchId && params.get('daily')==='1';
  const [rematch,setRematch]=useState(null),[rematchError,setRematchError]=useState('');
  const view=['lutas','torneios'].includes(params.get('view'))?params.get('view'):'jogar';
  const [data,setData]=useState(null),[error,setError]=useState(''),[characterId,setCharacterId]=useState('');
  const [strategy,setStrategy]=useState('balanced'),[busy,setBusy]=useState(false),[admin,setAdmin]=useState(false),[report,setReport]=useState(null),[personal,setPersonal]=useState(null);
  const [preferredMode,setCombatMode]=useState('regulation');
  const combatMode=rematchId || dailyMode ? 'regulation' : preferredMode;
  useEffect(()=>{if(requestedReport)setReport(requestedReport);},[requestedReport]);
  useEffect(()=>{
    let active=true;setRematch(null);setRematchError('');
    if(rematchId){
      setReport(null);
      setCombatMode('regulation');
      api.get('/arena/community/rematch/'+encodeURIComponent(rematchId)).then(r=>{if(active){setRematch({...r,id:rematchId});setCharacterId(r.characterId);}}).catch(e=>active&&setRematchError(e.message));
    }
    return ()=>{active=false;};
  },[rematchId]);
  const submitting=useRef(false);
  const reload=useCallback(async()=> { const value=await api.get('/arena'); setData(value); setError(''); return value; },[]);
  useEffect(()=> { reload().catch(e=>setError(e.message)); },[reload]);
  const pending=data?.matches.some(m=>['queued','running'].includes(m.status));
  const pendingCurrency=data?.characters.some(c=>c.currencyPending>0);
  const foundryMoney=data?.settings.currencyMode==='foundry-gp',unit=foundryMoney?'PO':'Gold Nimrod';
  useEffect(()=> {
    if(!pending && !pendingCurrency) return;
    const timer=setInterval(()=>reload().catch(e=>setError(e.message)),pending?1500:3000); return ()=>clearInterval(timer);
  },[pending,pendingCurrency,reload]);
  const selected=rematchId?data?.characters.find(c=>c.id===rematch?.characterId):data?.characters.find(c=>c.id===characterId) ?? data?.characters.find(c=>combatMode==='regulation'?c.regulation?.profile:c.profile) ?? data?.characters[0];
  const daily=selected?.regulation?.free?.daily;
  useEffect(() => {
    if (!daily?.reset || view !== 'jogar') return;
    const wait = Date.parse(daily.reset) - Date.now();
    const timer = setTimeout(() => reload().catch(e=>setError(e.message)), Math.max(1000, wait+500));
    return () => clearTimeout(timer);
  }, [daily?.reset,view,reload]);
  const showStrategy=!dailyMode || !!daily?.key;
  const selectedId=selected?.id,selectedLevel=selected?.level;
  useEffect(()=> {
    if(combatMode!=='official'||!selectedId||!Number.isInteger(selectedLevel)||selectedLevel<1||selectedLevel>20) return;
    let current=true;
    setPersonal(null);
    api.get(`/arena/ranking?level=${selectedLevel}`).then(r=> { if(current) setPersonal(r.personal.find(p=>p.character_id===selectedId) ?? null); }).catch(e=> { if(current) setError(e.message); });
    return ()=> { current=false; };
  },[selectedId,selectedLevel,data?.matches,combatMode]);
  const action=async work=> {
    if(submitting.current) return;
    submitting.current=true; setBusy(true); setError('');
    try { await work(); await reload(); } catch(e) { setError(e.message); }
    finally { submitting.current=false; setBusy(false); }
  };
  const start=()=>action(async()=> {
    const storageKey=`arena-request:${selected.id}:${strategy}`;
    let requestKey=sessionStorage.getItem(storageKey);
    if(!requestKey) { requestKey=window.crypto.randomUUID(); sessionStorage.setItem(storageKey,requestKey); }
    const match=await api.post('/arena/matches',{characterId:selected.id,strategy,requestKey,quoteHash:data.quoteHash});
    sessionStorage.removeItem(storageKey); setReport(match.id);
  });
  return <div className="arena-page animate-in">
    <PageHeader eyebrow="Duelo automático · regulamento adaptado e regras oficiais" title="Arena" description="Prepare seu duelo, acompanhe as lutas da comunidade e explore os torneios." action={<div className="arena-actions">{isGM && <Button onClick={()=>{setAdmin(!admin);if(admin)void reload().catch(e=>setError(e.message));}}><Shield size={17}/>{admin?'Voltar à Arena':'Painel do mestre'}</Button>}</div>}/>
    {error && <StatePanel kind="error" title={error} action={<Button onClick={()=>reload().catch(e=>setError(e.message))}>Tentar novamente</Button>}/>}
    {!admin&&<nav className="arena-arena-nav" aria-label="Seções da Arena">{[['jogar','Jogar'],['lutas','Registro de lutas'],['torneios','Torneios']].map(([key,label])=><Link key={key} to={key==='jogar'?'/arena':'/arena?view='+key} aria-current={view===key?'page':undefined}>{label}</Link>)}<Link to="/arena/ranking">Classificação</Link></nav>}
    {admin ? <ArenaAdmin/> : view==='lutas' ? <CommunityHistory onReport={setReport} initialScope={params.get('scope')}/> : !data ? <LoadingCards/> : view==='torneios' ? <TournamentsPanel characters={data.characters} isGM={isGM} onReport={setReport} requestedId={params.get('tournament')} requestedPhase={params.get('phase')}/> : <>
      {rematchId&&rematch?.id!==rematchId?<StatePanel title={rematchError||'Carregando revanche…'} action={<Link to='/arena'>Voltar à Arena</Link>}/> : !selected ? <StatePanel title="Vincule um personagem para entrar na Arena" action={<Link to="/profile">Abrir perfil</Link>}/> : <>
        <section className="arena-entry ui-panel" aria-labelledby="arena-entry-title">
          <div><p className="ui-eyebrow">{data.categories[Math.floor((selected.level-1)/2)]} · Nível {selected.level}</p><h2 id="arena-entry-title">{dailyMode?'Desafio diário':rematchId?'Prepare sua revanche':'Prepare seu duelo'}</h2>{!dailyMode&&<p>Níveis 1–20 · pareamento por nível exato.</p>}{combatMode==='official'&&<p>Fichas completas e compatíveis são aprovadas automaticamente nas regras oficiais. Escolhas ambíguas ou regras pendentes precisam de revisão do mestre.</p>}</div>
          {!rematchId && combatMode==='regulation' && <DailyChallenge daily={daily} level={selected.level} preparing={dailyMode} onReport={setReport}/>}
          <div className="arena-fields">{!dailyMode&&<label>Regras do duelo<select aria-label="Regras do duelo" value={combatMode} disabled={busy||!!rematchId} onChange={e=>setCombatMode(e.target.value)}><option value="regulation">Regulamento Arena v1 · todas as classes</option><option value="official">Regras oficiais · 2014 e 2024</option></select></label>}<label>Personagem<select aria-label="Personagem" value={selected.id} onChange={e=>setCharacterId(e.target.value)} disabled={busy||!!rematchId}>{data.characters.map(c=><option key={c.id} value={c.id}>{c.name} · Nível {c.level}</option>)}</select></label>
          {showStrategy&&<label>Estratégia<select value={strategy} onChange={e=>setStrategy(e.target.value)} disabled={busy}>{Object.entries(strategyNames).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>}</div>
          {showStrategy&&<p>{strategy==='aggressive'?'Prioriza dano e usa os recursos ofensivos da classe.':strategy==='defensive'?'Prioriza proteção e recuperação, preservando recursos conforme os PV.':'Equilibra dano, controle e recuperação conforme a situação do duelo.'}</p>}
          {combatMode==='regulation'?<FreeRegulationEntry key={`${selected.id}:${rematchId || (dailyMode ? daily?.key || "daily" : "free")}`} dailyMode={dailyMode} character={selected} strategy={strategy} busy={busy} inMatch={data.matches.some(m=>m.character_id===selected.id&&['queued','running'].includes(m.status))} action={action} onReport={setReport} rematch={rematch}/>:<>
          {selected.reason && <StatePanel title="Ficha ainda indisponível">{selected.reason}</StatePanel>}
          <div className="arena-stats"><div><strong>{selected.remaining}/{data.settings.dailyLimit}</strong><span>Partidas ranqueadas · 24h móveis</span></div><div><strong>{selected.gold ?? '—'}</strong><span>{foundryMoney?'PO na ficha do Foundry':'Gold Nimrod disponível'}</span></div><div><strong>{selected.reputation}</strong><span>Reputação da Arena</span></div><div><strong>{personal ? `#${personal.position}`:'—'}</strong><span>{personal ? `${personal.wins} vitórias · ${personal.losses} derrotas · ${personal.draws} empates`:'Conclua sua primeira partida ranqueada'}</span></div></div>
          {foundryMoney && <div><p>{selected.gold==null?'Sincronize a ficha com o módulo Nimrod Sync atualizado.':selected.currencyPending?'Há valores aguardando confirmação na ficha do Foundry.':!selected.currencyConnected?'Para confirmar cobranças, mantenha o Foundry aberto com um mestre associado ao Nimrod.':'Saldo da ficha sincronizado. Cobranças e prêmios são confirmados no Foundry.'}</p><Button disabled={busy} onClick={()=>action(reload)}>Atualizar saldo</Button></div>}
          <div className="arena-rewards"><strong>Inscrição: {selected.remaining ? data.settings.entryGold:0} {unit}</strong><p>{selected.remaining ? `Vitória: ${data.settings.winGold} ${unit}, ${data.settings.winXp} XP (entrega pendente), +${data.settings.winReputation} reputação. Derrota: −${data.settings.lossReputation} reputação.`:'Cota esgotada. Partidas casuais, quando habilitadas, são gratuitas e não geram pontos ou recompensas.'}</p>{data.settings.items.length>0 && <p>Itens por vitória (pendentes no Foundry): {data.settings.items.map(i=>`${i.quantity}× ${i.name}`).join(', ')}.</p>}<p>{foundryMoney?'A inscrição é descontada das PO (gp) da ficha antes do combate. Prêmios e estornos aguardam confirmação no Foundry. Outras moedas, PV, recursos e equipamentos são preservados.':'Empate devolve a taxa. Falha técnica cancela e estorna. Nenhum PV, recurso ou equipamento real é consumido.'}</p></div>
          <div className="arena-actions"><Button variant="primary" disabled={busy || !!selected.reason || foundryMoney && (selected.gold==null || selected.currencyPending>0 || selected.remaining>0 && data.settings.entryGold>0 && (!selected.currencyConnected || selected.gold<data.settings.entryGold)) || !!pending && data.matches.some(m=>m.character_id===selected.id && ['queued','running'].includes(m.status)) || !selected.remaining && !data.settings.allowCasual} onClick={start}><Sword size={18}/>{busy?'Confirmando inscrição…':`Confirmar ${selected.remaining?'disputa':'partida casual'} · ${selected.remaining ? data.settings.entryGold:0} ${unit}`}</Button>
          <Button disabled={busy || !selected.profile && !selected.registration?.active} onClick={()=>action(()=>api.post('/arena/consent',{characterId:selected.id,strategy,active:!selected.registration?.active,quoteHash:data.quoteHash}))}>{selected.registration?.active?'Retirar autorização de pareamento':'Autorizar participação como adversário'}</Button></div>
          <p className="arena-muted">Ao autorizar, outros jogadores podem enfrentar seu personagem com a estratégia escolhida, usando sua cota, taxa e recompensas. A autorização vale até ser retirada. Estratégia autorizada: {strategyNames[selected.registration?.strategy] || 'nenhuma'}.</p>
          </>}
        </section>
      </>}
      {selected&&!rematchId&&!dailyMode&&<CompetitivePanel key={selected.id} character={selected} rulesMode={combatMode==='regulation'?'regulation':'official'} strategy={strategy} onReport={setReport} onChanged={reload}/>}
    </>}
    {report && <Modal wide title="Relatório de combate" onClose={()=>setReport(null)}><CombatReport id={report}/></Modal>}
  </div>;
}
