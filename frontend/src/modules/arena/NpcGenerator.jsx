import {useState} from 'react';
import {api} from '../../lib/api.js';
import {Button,StatePanel} from '../../components/ui.jsx';

export default function NpcGenerator({templates,onGenerated}) {
  const [ids,setIds]=useState([]),[levels,setLevels]=useState([]),[preview,setPreview]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
  const available=[...new Set(templates.filter(t=>ids.includes(t.id)).flatMap(t=>t.levels))].sort((a,b)=>a-b);
  const request={templateIds:ids,levels};
  const changed=()=>{setPreview(null);setMessage('');setError('');};
  const run=async action=>{setBusy(true);setError('');try{await action();}catch(e){setError(e.message);}finally{setBusy(false);}};
  return <section className="ui-panel arena-entry"><h2>Gerar gladiadores por modelos</h2>
    <p>Os modelos usam progressão legal e o mesmo motor dos jogadores. Somente combinações já validadas estão disponíveis. O lote cria NPCs desativados; repetir preserva os cadastros e suas edições.</p>
    {error && <StatePanel kind="error" title={error}/>}{message && <StatePanel title={message}/>}
    <Button disabled={busy} onClick={()=>{changed();setIds(templates.map(t=>t.id));setLevels(Array.from({length:20},(_,i)=>i+1));}}>Selecionar distribuição inicial completa</Button>
    <fieldset><legend>Modelos de ficha</legend><div className="arena-actions">{templates.map(t=><label className="arena-check" key={t.id}><input type="checkbox" disabled={busy} checked={ids.includes(t.id)} onChange={e=>{changed();setIds(e.target.checked?[...ids,t.id]:ids.filter(id=>id!==t.id));setLevels([]);}}/>{t.name}</label>)}</div></fieldset>
    <fieldset><legend>Níveis do lote</legend>{!ids.length?<p>Selecione ao menos um modelo.</p>:<div className="arena-actions">{available.map(level=><label className="arena-check" key={level}><input type="checkbox" disabled={busy} checked={levels.includes(level)} onChange={e=>{changed();setLevels(e.target.checked?[...levels,level]:levels.filter(l=>l!==level));}}/>Nível {level}</label>)}</div>}</fieldset>
    <Button disabled={busy || !ids.length || !levels.length} onClick={()=>run(async()=>setPreview((await api.post('/arena/admin/npcs/preview',request)).npcs))}>Validar e pré-visualizar lote</Button>
    {preview && <div><p>{preview.length} gladiadores validados. Disponibilidade inicial: Arena Livre, desativados.</p><details><summary>Revisar fichas do lote</summary><ul>{preview.map(n=><li key={n.templateKey}>{n.name} · {n.profile.maxHp} PV · {n.profile.weapon} · {n.strategy}</li>)}</ul></details><Button disabled={busy} onClick={()=>run(async()=>{const result=await api.post('/arena/admin/npcs/generate',request);await onGenerated();setPreview(null);setMessage(`${result.created.length} gladiadores criados; ${result.skipped.length} modelos já existentes preservados.`);})}>Criar lote validado</Button></div>}
  </section>;
}
