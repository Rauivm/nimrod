import {useState} from 'react';
import {Button} from '../../components/ui.jsx';

const initial={name:'',level:1,edition:'2024',size:8,format:'single',badge:''};
const labels=['Identidade e nível','Chave e vagas','Insígnia','Revisão'];
export default function CreateTournamentModal({onClose,onSubmit}){
  const [step,setStep]=useState(0),[form,setForm]=useState(initial),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const update=(name,value)=>setForm(f=>({...f,[name]:value}));
  const send=async e=>{
    e.preventDefault();
    if(busy)return;
    setError('');
    if(step===0&&!form.name.trim()){setError('Informe o nome do torneio.');return;}
    if(step===2&&form.badge.trim()&&form.badge.trim().length<3){setError('Use pelo menos três caracteres para a insígnia.');return;}
    if(step<3){setStep(n=>n+1);return;}
    setBusy(true);
    try{
      const {badge,...rest}=form;
      await onSubmit({...rest,name:rest.name.trim(),rewards:{championBadgeName:badge.trim()}});
    }catch(e){setError(e.message||'Não foi possível criar o torneio.');setBusy(false);}
  };
  return <div className="arena-v2-modal">
    <p className="ui-eyebrow">Passo {step+1} de 4 · {labels[step]}</p><h2 id="arena-create-tournament-title">Criar torneio</h2>
    {error&&<p role="alert">{error}</p>}
    <form onSubmit={send}>
      {step===0&&<><label>Nome do Torneio<input required maxLength={120} value={form.name} onChange={e=>update('name',e.target.value)}/></label>
      <div className="arena-v2-form-row"><label>Nível exato<input required type="number" min={1} max={20} value={form.level} onChange={e=>update('level',Number(e.target.value))}/></label>
      <label>Edição<select value={form.edition} onChange={e=>update('edition',e.target.value)}><option value="2024">D&amp;D 2024</option><option value="2014">D&amp;D 2014</option><option value="arena">Regulamento Arena v1</option></select></label></div></>}
      {step===1&&<><label>Formato<select value={form.format} onChange={e=>update('format',e.target.value)}><option value="single">Eliminação simples</option><option value="double">Com repescagem</option></select></label>
      <label>Vagas<select value={form.size} onChange={e=>update('size',Number(e.target.value))}>{[2,4,8,16].map(n=><option key={n}>{n}</option>)}</select></label>
      <p>Depois de abrir as inscrições, o mestre pode completar as vagas com NPCs elegíveis.</p></>}
      {step===2&&<><label>Insígnia exclusiva do campeão<input value={form.badge} maxLength={80} onChange={e=>update('badge',e.target.value)}/></label><p>Opcional. Ela aparece no perfil do vencedor quando a chave for concluída.</p></>}
      {step===3&&<section aria-label="Revisão do torneio"><h3>{form.name}</h3><p>Nível {form.level} · {form.edition==='arena'?'Regulamento Arena v1':'D&D '+form.edition}</p>
      <p>{form.size} vagas · {form.format==='double'?'Com repescagem':'Eliminação simples'}</p><p>{form.badge.trim()?'Insígnia: '+form.badge.trim():'Sem insígnia personalizada'}</p></section>}
      <div className="arena-v2-modal-footer"><Button type="button" disabled={busy} onClick={()=>step?setStep(x=>x-1):onClose()}>{step?'Voltar':'Cancelar'}</Button>
      <Button type="submit" variant="primary" disabled={busy}>{step<3?'Próximo':busy?'Criando…':'Abrir Torneio'}</Button></div>
    </form>
  </div>;
}
