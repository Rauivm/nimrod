import {useCallback,useEffect,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import CreateTournamentModal from './CreateTournamentModal.jsx';
import {Medal} from './ProfileInsignias.jsx';
import {api} from '../../lib/api.js';
import {Button,StatePanel} from '../../components/ui.jsx';
import RegulationPreview,{arenaClassName} from './RegulationPreview.jsx';
const statuses={registration:'Inscrições abertas',running:'Em andamento',completed:'Concluído',cancelled:'Cancelado'};
const strategies={balanced:'Equilibrado',aggressive:'Agressivo',defensive:'Defensivo'};
const stages={upper:'Chave principal',lower:'Repescagem',final:'Grande final',reset:'Nova final'};
const gameStatuses={waiting:'Aguardando classificação',ready:'Aguardando execução',completed:'Concluído','not-needed':'Dispensado',queued:'Na fila',running:'Em combate',cancelled:'Cancelado'};
function Tournament({t,characters,npcs,isGM,work,busy,onReport}){
  const [characterId,setCharacterId]=useState(''),[strategy,setStrategy]=useState('balanced'),[consent,setConsent]=useState(false),[npcId,setNpcId]=useState('');
  const normalized=t.rules_version==='NIMROD-ARENA-1';
  const inRange=level=>t.levelMode==='tier' ? (t.tier==='low'?level<=4:t.tier==='high'?level>=11:level>=5&&level<=10) : level===t.level;
  const levelLabel=t.levelMode==='tier'?({'low':'Níveis 1–4','mid':'Níveis 5–10','high':'Níveis 11–20'}[t.tier]||'Faixa de níveis'):'Nível '+t.level;
  const eligible=characters.filter(c=>inRange(c.level)&&(normalized?c.regulation?.profile:c.profile)?.rules===t.rules_version);
  const chosen=eligible.find(c=>c.id===characterId),entry=t.entries.find(e=>e.characterId===characterId);
  const available=npcs.filter(n=>inRange(n.level)&&(normalized?n.regulationEligible:n.rules===t.rules_version)&&!t.entries.some(e=>e.npcId===n.id));
  const champion=t.entries.find(e=>e.id===t.champion_id);
  const final=[...t.games].reverse().find(g=>g.outcome?.winner===t.champion_id);
  const award=t.rewards?.championBadgeName?.trim();
  const name=id=>t.entries.find(e=>e.id===id)?.name||'A definir';
  const editable=['registration','running'].includes(t.status),unit=t.settings.currencyMode==='foundry-gp'?'PO':'Gold Nimrod';
  const signup=async()=>{await api.post(`/arena/tournaments/${t.id}/entries`,{characterId,strategy,quoteHash:t.quoteHash});setConsent(false);};
  return <article className="arena-tournament ui-panel">
    <header><div><p className="ui-eyebrow">{statuses[t.status]} · {normalized?'Regulamento Arena v1':t.rules_version==='SRD-5.1-2014'?'2014':'2024'} · {levelLabel}</p><h3>{t.name}</h3></div><strong>{t.entries.length}/{t.size} inscritos</strong></header>
    <p>{t.format==='double'?'Eliminação dupla com repescagem e nova final quando necessária.':'Eliminação simples.'} {normalized?'Classes e níveis oficiais, com pacotes padronizados do mesmo nível.':'Somente fichas e NPCs elegíveis para esta chave e edição.'}</p>
    {normalized?<p>Entrada gratuita e classificação própria desta chave. Sem moeda, XP, itens, reputação ou pontos no ranking oficial.</p>:<p>Por duelo ranqueado: entrada {t.settings.entryGold} {unit} · vitória {t.settings.winGold} {unit}, {t.settings.winXp} XP pendente, +{t.settings.winReputation} reputação · derrota −{t.settings.lossReputation} reputação. Cota de {t.settings.dailyLimit} partidas em 24h.{t.settings.allowCasual?' Sem cota, o duelo é casual e gratuito.':' A chave aguarda quando a cota se esgota.'}</p>}
    {!normalized&&t.settings.items.length>0&&<p>Itens por vitória, com entrega pendente: {t.settings.items.map(i=>`${i.quantity}× ${i.name}`).join(', ')}.</p>}
    {champion&&<div className="arena-prize"><Medal badge={{icon:'crown'}}/><div><strong>Campeão: {champion.name}</strong>{final?.outcome?.loser&&<small>Vice: {name(final.outcome.loser)}</small>}{award?.length>=3&&champion.characterId&&<small>Insígnia conquistada: {award}</small>}{champion.profileId&&<Link className="arena-final-link" to={'/profile/'+champion.profileId}>Ver insígnias do campeão</Link>}</div></div>}
    {!champion&&award?.length>=3&&t.status!=='cancelled'&&<div className="arena-prize"><Medal badge={{icon:'crown'}}/><div><strong>{award}</strong><small>Insígnia anunciada, ainda não conquistada</small></div></div>}
    <p className="arena-muted">A autorização permite executar os próximos duelos automaticamente, nas condições acima e com a estratégia escolhida. Retirá-la suspende duelos futuros; um duelo já inscrito continua. A simulação preserva PV, recursos e equipamentos oficiais.</p>
    {t.blocked_reason&&<StatePanel title="A chave está aguardando">{t.blocked_reason}</StatePanel>}
    <ul className="arena-tournament-roster">{t.entries.map(e=><li key={e.id}><strong>{e.name}</strong> · {e.npcId?'NPC':'Personagem'} · {strategies[e.strategy]}{!e.active?' · autorização retirada':''}{e.id===t.champion_id?' · Campeão':''}{e.own&&editable&&<Button disabled={busy} onClick={()=>work(()=>api.post(`/arena/tournaments/${t.id}/withdraw`,{characterId:e.characterId}))}>{t.status==='registration'?'Retirar inscrição':'Retirar autorização'}</Button>}</li>)}</ul>
    {editable&&<details><summary>Inscrever ou atualizar meu personagem</summary>
      {!eligible.length?<p>Nenhuma ficha sua está apta para este nível e edição. Consulte o diagnóstico da ficha.</p>:<form onSubmit={e=>{e.preventDefault();void work(signup);}}>
        <div className="arena-fields"><label>Personagem no torneio<select aria-label="Personagem no torneio" value={characterId} onChange={e=>{setCharacterId(e.target.value);setConsent(false);}} required><option value="">Selecione</option>{eligible.filter(c=>t.status==='registration'||t.entries.some(e=>e.characterId===c.id)).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label>Estratégia no torneio<select aria-label="Estratégia no torneio" value={strategy} onChange={e=>{setStrategy(e.target.value);setConsent(false);}}>{Object.entries(strategies).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label></div>
        {normalized&&chosen&&<RegulationPreview profile={chosen.regulation.profile}/>}
        <label className="arena-check"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>{normalized?'Aceito o pacote padronizado e autorizo os duelos deste regulamento.':'Autorizo os duelos deste torneio nas condições acima.'}</label>
        <Button type="submit" disabled={busy||!chosen||!consent||t.status==='registration'&&t.entries.length>=t.size&&!entry}>{entry?'Atualizar e autorizar inscrição':'Confirmar inscrição no torneio'}</Button>
      </form>}
    </details>}
    {isGM&&t.status==='registration'&&<div className="arena-tournament-admin"><div className="arena-fields"><label>NPC apto para este torneio<select aria-label="NPC apto para este torneio" value={npcId} onChange={e=>setNpcId(e.target.value)}><option value="">Selecione</option>{available.map(n=><option key={n.id} value={n.id}>{n.name}</option>)}</select></label></div><div className="arena-actions"><Button disabled={busy||!npcId||t.entries.length>=t.size} onClick={()=>work(async()=>{await api.post(`/arena/tournaments/${t.id}/npcs`,{npcId});setNpcId('');})}>Adicionar NPC</Button><Button disabled={busy||t.entries.length!==t.size} onClick={()=>work(()=>api.post(`/arena/tournaments/${t.id}/start`,{}))}>Iniciar torneio</Button></div><p className="arena-muted">NPCs precisam estar ativos e autorizados para torneios. Configure-os no painel do mestre.</p></div>}
    {t.games.length>0&&<div className="arena-tournament-games">{t.games.map(g=><div key={g.id} className="arena-tournament-game"><small>{stages[g.stage]} · rodada {g.round} · duelo {g.id+1}</small><strong>{name(g.entrants[0])} × {name(g.entrants[1])}</strong><span>{g.attempt?.status==='completed'&&!g.outcome?'Empate · aguarda nova tentativa':gameStatuses[g.attempt?.status]||gameStatuses[g.status]}</span>{g.outcome&&<span>Vencedor: {name(g.outcome.winner)}</span>}<div className="arena-actions">{g.attempt?.canView&&<Button onClick={()=>onReport(g.attempt.matchId)}>Ver relatório</Button>}{isGM&&t.status==='running'&&g.status==='ready'&&['completed','cancelled'].includes(g.attempt?.status)&&<Button disabled={busy} onClick={()=>work(()=>api.post(`/arena/tournaments/${t.id}/games/${g.id}/retry`,{}))}>Solicitar nova tentativa</Button>}</div></div>)}</div>}
    {isGM&&editable&&<details className="arena-tournament-cancel"><summary>Encerrar organização</summary><p>O cancelamento encerra esta chave e preserva seus resultados. Aguarde todos os duelos inscritos terminarem.</p><Button disabled={busy} onClick={()=>work(()=>api.post(`/arena/tournaments/${t.id}/cancel`,{}))}>Cancelar torneio</Button></details>}
  </article>;
}
const phases=[['registration','Inscrições abertas'],['running','Em andamento'],['closed','Encerrados']];
const belongs=(t,phase)=>phase==='closed'?['completed','cancelled'].includes(t.status):t.status===phase;
export default function TournamentsPanel({characters,isGM,onReport,requestedId,requestedPhase}){
  const [tournaments,setTournaments]=useState(null),[npcs,setNpcs]=useState([]),[regulation,setRegulation]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [phase,setPhase]=useState(requestedPhase==='closed'?'closed':'registration'),[selection,setSelection]=useState(requestedId);
  const [create,setCreate]=useState(false);
  const createDialog=useRef(null);
  useEffect(()=>{if(create&&!createDialog.current?.open)createDialog.current?.showModal();},[create]);
  useEffect(()=>{if(requestedId){setPhase(requestedPhase==='closed'?'closed':'registration');setSelection(requestedId);}},[requestedId,requestedPhase]);
  const running=useRef(false);
  const reload=useCallback(async()=>{const values=await Promise.all([api.get('/arena/tournaments'),isGM?api.get('/arena/tournaments/npcs'):Promise.resolve([]),api.get('/arena/regulation')]);setTournaments(values[0]);setNpcs(values[1]);setRegulation(values[2]);},[isGM]);
  useEffect(()=>{let mounted=true;const load=()=>reload().catch(e=>{if(mounted)setError(e.message);});void load();const timer=setInterval(load,10000);return()=>{mounted=false;clearInterval(timer);};},[reload]);
  const work=async action=>{if(running.current)return;running.current=true;setBusy(true);setError('');try{await action();await reload();}catch(e){setError(e.message);}finally{running.current=false;setBusy(false);}};
  const filtered=tournaments?.filter(t=>belongs(t,phase))||[];
  const selected=filtered.find(t=>t.id===selection)||filtered[0];
  return <section className="arena-tournaments arena-tournament-desk" aria-labelledby="arena-tournaments-title"><h2 id="arena-tournaments-title">Torneios</h2><p>Acompanhe a chave principal e a repescagem. Empates e falhas aguardam nova tentativa; ninguém avança sem um resultado válido.</p>
    {error&&<StatePanel kind="error" title={error}/>}
    {regulation&&<details><summary>Regras da Arena padronizada v1</summary><ul>{regulation.terms.map(term=><li key={term}>{term}</li>)}</ul><div className="arena-table-wrap"><table className="arena-table"><caption>CA e multiplicadores de dano por classe e nível</caption><thead><tr><th scope="col">Classe</th><th scope="col">CA</th>{['1–4','5–10','11–16','17–20'].map(label=><th scope="col" key={label}>{label}</th>)}</tr></thead><tbody>{regulation.classes.map(id=><tr key={id}><th scope="row">{arenaClassName(id)}</th><td>{regulation.armorClass[id]}</td>{regulation.damageScales[id].map((n,i)=><td key={i}>{n.toLocaleString('pt-BR',{maximumFractionDigits:3})}×</td>)}</tr>)}</tbody></table></div></details>}
    <div className="arena-view-tabs" role="group" aria-label="Fase do torneio">{phases.map(([k,label])=><button key={k} type="button" aria-pressed={k===phase} onClick={()=>{setPhase(k);setSelection(null);}}>{label}{tournaments?' · '+tournaments.filter(t=>belongs(t,k)).length:''}</button>)}</div>
    {isGM&&<Button variant="primary" onClick={()=>setCreate(true)}>Criar torneio</Button>}
    {isGM&&create&&<dialog ref={createDialog} onCancel={()=>setCreate(false)} aria-labelledby="arena-create-tournament-title"><CreateTournamentModal onClose={()=>setCreate(false)} onSubmit={async form=>{const tournament=await api.post('/arena/tournaments',form);setPhase('registration');setSelection(tournament.id);setCreate(false);try{await reload();}catch(e){setError(e.message);}}}/></dialog>}
    {!tournaments?<p role="status">Carregando torneios…</p>:!selected?<StatePanel title="Nenhum torneio nesta fase"/>:<div className="arena-tournament-grid">
      <div className="arena-tournament-list">{filtered.map(t=><button key={t.id} type="button" aria-pressed={selected.id===t.id} onClick={()=>{setSelection(t.id);if(window.matchMedia('(max-width:740px)').matches)document.querySelector('.arena-tournament-grid article')?.scrollIntoView({block:'start'});}}><strong>{t.name}</strong><small>{statuses[t.status]} · {t.entries.length}/{t.size} inscritos</small></button>)}</div>
      <Tournament key={selected.id} t={selected} characters={characters} npcs={npcs} isGM={isGM} work={work} busy={busy} onReport={onReport}/>
    </div>}
  </section>;
}
