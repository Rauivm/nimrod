import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import '../styles/mission-controls.css';

export function startBlock(m, count = Number(m.player_count)) {
  if (!m.gm_id) return 'Defina o narrador em Gerenciar missão e aguarde o aceite.';
  if (!m.min_players) return 'Edite a missão para configurar o mínimo de jogadores.';
  if (count < m.min_players) return `Há ${count} de ${m.min_players} jogadores confirmados. Confira as inscrições e aprovações.`;
  return '';
}

const stateName = {OPEN:'Inscrições abertas',CLOSED:'Inscrições encerradas',PAUSED:'Pausada',RUNNING:'Em andamento'};
export function TableChooser() {
  const dialog = useRef(null), lock = useRef(false), sequence = useRef(0);
  const [rows,setRows]=useState([]), [id,setId]=useState('');
  const [busy,setBusy]=useState(false), [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const [openingFoundry,setOpeningFoundry]=useState(false);
  const [accessError,setAccessError]=useState('');
  // Normal Foundry authentication; no launch token or session mutation.
  async function openFoundry() {
    setAccessError('');
    const tab=window.open('about:blank','_blank');
    if(!tab){setAccessError('Permita a abertura da aba do Foundry.');return;}
    tab.opener=null;
    setOpeningFoundry(true);
    try {
      const {foundryUrl}=await api.get('/config');
      if(!foundryUrl)throw new Error('Endereço do Foundry indisponível. Consulte o administrador.');
      const url=new URL(foundryUrl);
      if(!['https:','http:'].includes(url.protocol))throw new Error('Endereço do Foundry inválido.');
      url.pathname=url.pathname.replace(/\/game\/?$/,'/');
      url.search='';
      url.hash='';
      tab.location.replace(url.toString());
      dialog.current?.close();
    } catch(e){tab.close();setAccessError(e.message);}
    finally{setOpeningFoundry(false);}
  }
  async function refresh(hint={}) {
    const n=++sequence.current;
    setRows([]);setId('');setError('');setAccessError('');setMessage('');setBusy(true);
    try {
      const data=await api.get('/foundry/choices');
      if (sequence.current!==n) return;
      setRows(data);
      if(hint.missionId){
        const item=data.find(m=>m.id===hint.missionId && m.active_session_id===hint.sessionId);
        if(item)setId(item.id);
        else setError('A mesa mudou ou ainda não foi liberada. Confira a lista com o narrador.');
      }
    } catch(e){if(sequence.current===n)setError(e.message);}
    finally{if(sequence.current===n)setBusy(false);}
  }
  useEffect(()=>{
    function open(e){
      if(dialog.current.open)return;
      dialog.current.showModal();
      refresh(e.detail);
    }
    window.addEventListener('nimrod:choose-table',open);
    return ()=>window.removeEventListener('nimrod:choose-table',open);
  },[]);
  const m=rows.find(row=>row.id===id);
  const active=m?.active_session_id;
  const count=m?.participants.filter(p=>p.type==='PLAYER' && p.approvalStatus==='APPROVED').length;
  const blocked=m&&!active?startBlock(m,count):'';
  async function confirm() {
    if(!m || lock.current || blocked)return;
    lock.current=true;setBusy(true);setError('');
    try{
      if(!active){
        const result=await api.post('/missions/'+id+'/start',{intent:'create',previousSessionId:m.last_session_id});
        await refresh({missionId:id,sessionId:result.session.id});
        setMessage(result.reused?'Sessão já aberta. Confira antes de entrar.':'Sessão criada. Continue no Foundry para confirmar o mundo.');
      } else {
        const params=new URLSearchParams({missionId:id,sessionId:active});
        const tab=window.open('about:blank','_blank');
        if(!tab)throw new Error('Permita a abertura da aba do Foundry.');
        tab.opener=null;
        try {
          const {url}=await api.get('/foundry/launch?'+params);
          tab.location.replace(url);
          dialog.current.close();
        } catch(e){tab.close();throw e;}
      }
    } catch(e){setError(e.message+' Atualize a lista antes de tentar novamente.');}
    finally{lock.current=false;setBusy(false);}
  }
  return <dialog className="table-choice" ref={dialog} aria-labelledby="choose-title"
    onCancel={e=>{if(lock.current)e.preventDefault();}} onClose={()=>{sequence.current++;}}>
    <header><strong>NIMROD · MESA DE JOGO</strong><button type="button" onClick={()=>dialog.current.close()} disabled={busy}>Fechar</button></header>
    <h2 id="choose-title">Qual aventura vamos jogar?</h2>
    {rows.length>0 && <><label htmlFor="table-select">Aventura e sessão</label>
      <select id="table-select" value={id} disabled={busy} onChange={e=>{setId(e.target.value);setMessage('');setError('');}}>
        <option value="">Escolha uma aventura</option>
        {rows.map(r=><option key={r.id} value={r.id}>{r.title} · {r.active_session_id?'Sessão '+r.session_number:stateName[r.status]} · {new Date(r.display_date).toLocaleDateString('pt-BR')}</option>)}
      </select></>}
    {busy && <p role="status">Conferindo a mesa…</p>}
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
    {!rows.length && !busy && !error && <p>Nenhuma mesa disponível. Confira sua inscrição em Missões ou peça ao narrador para confirmar a mesa no Foundry.</p>}
    {m && <section>
      <h3>{m.title}</h3>
      <p>{stateName[m.status]} · {active?'Início':m.datetime?'Agendamento':m.last_session_id?'Última sessão':'Cadastro'} em {new Date(m.display_date).toLocaleString('pt-BR')}</p>
      <p>{blocked || (active ? (m.narrator?'Confirme esta sessão em Missões e presença no Foundry. Nenhuma sessão nova será criada.':'Entre com a ficha inscrita. Confirme sua presença na mesa.'):`${count} jogadores confirmados. Iniciar fecha as inscrições e cria uma nova sessão desta aventura.`)}</p>
    </section>}
    <aside className="table-access">
      <p>Precisa preparar o mundo, vincular sua conta ou apenas entrar no Foundry? A entrada normal não inicia nem registra uma sessão.</p>
      <button type="button" disabled={openingFoundry} onClick={openFoundry}>{openingFoundry?'Abrindo Foundry…':'Abrir Foundry sem iniciar missão'}</button>
      {accessError && <p role="alert">{accessError}</p>}
    </aside>
    <footer><a href="/missions">Ver missões</a><button type="button" disabled={busy} onClick={()=>refresh()}>Atualizar lista</button>
      {m && <button className="table-primary" type="button" disabled={busy || !!blocked} onClick={confirm}>
        {active?'Continuar sessão '+m.session_number:m.status==='PAUSED'?'Iniciar próxima sessão':'Iniciar sessão'}
      </button>}
    </footer>
  </dialog>;
}
