import {useState} from 'react';
import {Button} from '../../components/ui.jsx';
import {api} from '../../lib/api.js';
import ClassChoices2024 from './ClassChoices2024.jsx';
import RegulationPreview from './RegulationPreview.jsx';
const labels={ready:'Apto nas regras oficiais','awaiting-sync':'Aguardando sincronização',incomplete:'Ficha incompleta','unsupported-mechanic':'Mecânicas oficiais pendentes','validation-failed':'Falha de validação oficial'};
const classes={fighter:'Guerreiro',barbarian:'Bárbaro',bard:'Bardo',cleric:'Clérigo',druid:'Druida',monk:'Monge',paladin:'Paladino',ranger:'Patrulheiro',rogue:'Ladino',sorcerer:'Feiticeiro',warlock:'Bruxo',wizard:'Mago'};
const kinds={class:'Classe',subclass:'Subclasse',species:'Espécie',feature:'Característica',spell:'Magia',weapon:'Arma','mastery-property':'Maestria','combat-gear':'Equipamento de combate','transferred-effect':'Efeito permanente','active-effect':'Efeito ativo'};
const contexts={'preselected-inactive':'Subclasse pré-selecionada; ainda não ativa neste nível.','inactive-before-character-level-3':'Ainda não disponível antes do nível 3.','requires-evidenced-training':'Exige uma escolha de maestria comprovada.','stabilization-after-knockout':'Kit de cura: estabilização a 0 PV ocorre após o término deste duelo. Não concede cura nem consome cargas na simulação.'};
function Choices({character,work,busy}){
  const [selection,setSelection]=useState(()=>({weaponItemId:'',twoHanded:false,alternativeItemIds:[],masteries:[],...character.reviewSelection}));
  const items=character.arena_source?.items||[],weapons=items.filter(i=>i.type==='weapon'&&i.system?.equipped&&i.system?.identifier!=='unarmed-strike');
  const training=[...new Set(weapons.filter(i=>i.system?.mastery).map(i=>i.system.identifier))];
  const update=(key,value)=>setSelection(s=>({...s,[key]:value}));
  const toggle=(key,value)=>update(key,selection[key].includes(value)?selection[key].filter(id=>id!==value):[...selection[key],value]);
  const save=()=>work(()=>api.post(`/arena/admin/characters/${character.id}/choices`,{weaponItemId:selection.weaponItemId,twoHanded:selection.twoHanded,alternativeItemIds:selection.alternativeItemIds,masteries:selection.masteries,classOptions:selection.classOptions||{},focusItems:selection.focusItems||{},spellClasses:selection.spellClasses||{}}),'Escolhas registradas no Nimrod e ficha validada.');
  return <fieldset className="arena-validation-choices"><legend>Escolhas oficiais · regras 2024</legend>
    <p>Registre as escolhas oficiais que não estão explícitas na projeção. O Foundry permanece como fonte da ficha.</p>
    <label>Arma inicial<select value={selection.weaponItemId} onChange={e=>update('weaponItemId',e.target.value)}><option value="">Selecione</option><option value="unarmed">Ataque desarmado</option>{weapons.map(i=><option key={i._id} value={i._id}>{i.name}</option>)}</select></label>
    <label className="arena-check"><input type="checkbox" checked={selection.twoHanded} onChange={e=>update('twoHanded',e.target.checked)}/>Empunhar com duas mãos</label>
    <fieldset><legend>Armas alternativas disponíveis no combate</legend>{weapons.filter(i=>i._id!==selection.weaponItemId).map(i=><label className="arena-check" key={i._id}><input type="checkbox" checked={selection.alternativeItemIds.includes(i._id)} onChange={()=>toggle('alternativeItemIds',i._id)}/>{i.name}</label>)}</fieldset>
    {character.verification?.classes.some(c=>['fighter','barbarian','rogue','paladin','ranger'].includes(c.id))&&<fieldset><legend>Maestrias escolhidas pelo personagem</legend><p>A propriedade impressa na arma não confirma treinamento. Confirme todas as escolhas oficiais.</p>{training.map(id=><label className="arena-check" key={id}><input type="checkbox" checked={selection.masteries.includes(id)} onChange={()=>toggle('masteries',id)}/>{weapons.find(i=>i.system.identifier===id)?.name||id}</label>)}</fieldset>}
    <ClassChoices2024 character={character} selection={selection} update={update}/>
    <Button disabled={busy||!selection.weaponItemId} onClick={save}>Validar e registrar escolhas no Nimrod</Button>
  </fieldset>;
}
export default function CharacterValidationPanel({characters,work,busy}){
  const [selectedId,setSelectedId]=useState('');
  const selected=characters.find(c=>c.id===selectedId),report=selected?.verification;
  const counts=characters.reduce((acc,c)=>{const s=c.verification?.status||'awaiting-sync';acc[s]=(acc[s]||0)+1;return acc;},{});
  const adaptedCount=characters.filter(c=>c.regulation?.profile).length;
  return <section className="ui-panel arena-entry" aria-labelledby="arena-validation-title"><h2 id="arena-validation-title">Compatibilidade dos personagens</h2>
    <p>O Regulamento Arena v1 oferece pacotes adaptados para as 12 classes e multiclasses, na Arena Livre e em torneios. Cada jogador confere e aceita seu pacote antes de participar.</p>
    <p>O modo de regras oficiais usa a ficha completa. Suas pendências são mostradas em uma coluna própria e não impedem o uso de um pacote válido no regulamento.</p>
    <p><strong>Regulamento Arena v1: {adaptedCount} com pacote adaptado disponível · {characters.length-adaptedCount} sem pacote disponível.</strong></p>
    <p className="arena-muted">Arena Livre · regras oficiais: {Object.entries(counts).map(([s,n])=>`${labels[s]}: ${n}`).join(' · ')}</p>
    <div className="arena-table-wrap"><table className="arena-table arena-validation-table"><caption>Compatibilidade por modo de combate dos personagens sincronizados</caption><thead><tr><th scope="col">Ficha</th><th scope="col">Classes e nível</th><th scope="col">Edição das classes</th><th scope="col">Regulamento Arena v1</th><th scope="col">Arena Livre · regras oficiais</th><th scope="col">Revisão</th></tr></thead><tbody>{characters.map(c=><tr key={c.id} className={selectedId===c.id?'arena-own':''}><td><strong>{c.name}</strong><small className="arena-validation-id">Actor: {c.foundry_actor_id||'não informado'}</small></td><td>{c.verification?.classes.map(x=>`${classes[x.id]||x.id} ${x.level}`).join(' / ')||'Classe ausente'}<small className="arena-validation-id">Total: {c.level}</small></td><td>{c.verification?.editions.join(' + ')||'Não identificada'}</td><td><span className={`arena-validation-status status-${c.regulation?.profile?'ready':c.regulation?.reason?'validation-failed':'awaiting-sync'}`}>{c.regulation?.profile?'Suportado com pacote adaptado':c.regulation?.reason?'Pacote indisponível':'Aguardando validação do regulamento'}</span><small className="arena-validation-id">{c.regulation?.profile?'Arena Livre e torneios; exige aceite.':c.regulation?.reason}</small></td><td><span className={`arena-validation-status status-${c.verification?.status||'awaiting-sync'}`}>{labels[c.verification?.status]||labels['awaiting-sync']}</span></td><td><Button disabled={busy} onClick={()=>setSelectedId(c.id)}>Ver {c.name}</Button></td></tr>)}</tbody></table></div>
    {selected&&report&&<article className="arena-validation-detail" aria-label={`Revisão de ${selected.name}`}><h3>{selected.name}</h3><p className="arena-muted">Mundo: {selected.foundry_world_id||'não informado'} · Actor: {selected.foundry_actor_id||'não informado'}</p>
      <h4>Regulamento Arena v1</h4>
      {selected.regulation?.profile?<><p><strong>Suportado com pacote adaptado.</strong> Confira as capacidades abaixo. O pacote usa atributos, equipamentos e opções próprios do regulamento; o jogador precisa aceitá-lo antes de participar.</p><RegulationPreview profile={selected.regulation.profile}/></>:<p>{selected.regulation?.reason||'Aguardando validação do regulamento.'}</p>}
      <h4>Arena Livre · regras oficiais · {labels[report.status]}</h4>
      {report.species&&<p>Espécie: {report.species.id} · {report.species.rules||'edição não identificada'} · {report.species.book||'origem não identificada'}</p>}
      {report.problems.map((p,i)=><p key={`${p.code}-${i}`} className="arena-validation-problem"><strong>{p.message}</strong>{p.action&&<span>{p.action}</span>}</p>)}
      {report.simulation&&<p>Verificação determinística: {report.simulation.runs} simulações · {report.profile?.maxHp} PV · CA {report.profile?.sourceAc??'validada'}.</p>}
      {report.profile?.sourceEvidence?.literalSkillProficiencies?.map(s=><p className="arena-muted" key={s.skill}>Perícia {s.skill}: proficiência {s.rank} registrada no campo oficial da ficha; a origem não está indicada nos avanços. O Nimrod preserva esse valor e não atribui um talento.</p>)}
      <details open={report.status==='unsupported-mechanic'}><summary>Capacidades e pendências nas regras oficiais ({report.mechanics.length})</summary><ul className="arena-mechanic-list">{report.mechanics.map((m,i)=><li key={`${m.itemId}-${m.kind}-${i}`}><strong>{m.supported?'Suportado':'Pendente'} · {m.name}</strong><span>{kinds[m.kind]||m.kind} · {m.rules||'edição não identificada'}{m.book?` · ${m.book}`:''}</span>{m.reason&&<span>{m.reason}</span>}{m.context&&<span className="arena-muted">{contexts[m.context]||m.context}</span>}</li>)}</ul></details>
      <p className="arena-muted">Revalidar confere as regras oficiais e simula em memória. Nenhuma partida, recompensa ou alteração de ficha é criada.</p>
      <div className="arena-actions"><Button disabled={busy} onClick={()=>work(()=>api.get(`/arena/admin/characters/${selected.id}/validation`),'Validação oficial refeita sem alterar a ficha.')}>Revalidar regras oficiais de {selected.name}</Button><Button disabled={busy} onClick={()=>setSelectedId('')}>Fechar revisão</Button></div>
      {report.editions.length===1&&report.editions[0]==='2024'&&<Choices key={`${selected.id}-${JSON.stringify(selected.reviewSelection)}`} character={selected} work={work} busy={busy}/>}
    </article>}
  </section>;
}

