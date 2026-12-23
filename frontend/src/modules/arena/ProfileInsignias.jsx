import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {Swords,Trophy,Shield,Flame,Crown,Heart,Star} from 'lucide-react';
import {api} from '../../lib/api.js';
import '../../styles/arena-community.css';
const art={
 swords:[Swords,'#546a79','#d5e8ed','50,3 84,20 96,55 68,94 32,94 4,55 16,20'],
 trophy:[Trophy,'#975c26','#ffe0a0','50,4 91,26 85,70 50,96 15,70 9,26'],
 shield:[Shield,'#475e80','#dce8ff','50,3 94,17 89,61 74,79 50,96 26,79 11,61 6,17'],
 flame:[Flame,'#9c3c29','#ffd189','50,3 77,24 86,13 93,56 80,79 50,96 21,80 7,57 19,21'],
 crown:[Crown,'#295e79','#b9edee','50,4 90,24 96,55 50,96 4,55 10,24'],
 heart:[Heart,'#326347','#ccf1b6','50,16 70,4 90,15 97,42 83,65 50,95 17,65 3,42 10,15 30,4'],
 star:[Star,'#66427a','#eed8fd','50,2 66,23 94,20 86,47 99,66 72,72 64,94 50,84 32,96 27,73 3,66 13,48 6,20 34,24']
};
export function Medal({badge}){
  const [Icon,edge,fill,shape]=art[badge.icon]||art.star;
  return <span className="arena-crest" aria-hidden="true"><svg viewBox="0 0 100 100" focusable="false"><polygon points={shape} fill={fill} stroke={edge} strokeWidth="4"/><polygon points={shape} transform="translate(8 8) scale(.84)" fill="none" stroke={edge} strokeWidth="1.7"/><circle cx="50" cy="26" r="2.6" fill={edge}/></svg><Icon size="44%" color={edge} strokeWidth={2.4}/></span>;
}
export default function ProfileInsignias({userId,editable}){
  const [data,setData]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  useEffect(()=>{let active=true;setData(null);setError('');setBusy(false);api.get('/arena/community/profile/'+userId).then(x=>active&&setData({...x,userId})).catch(e=>active&&setError(e.message));return()=>{active=false;};},[userId]);
  const toggle=async id=>{
    const saved=data.featured; if(busy||(!saved.includes(id)&&saved.length>=3))return;
    const ids=saved.includes(id)?saved.filter(x=>x!==id):[...saved,id];
    setBusy(true);setError('');
    try{const update=await api.patch('/arena/community/showcase',{ids});setData(current=>current?.userId===userId?{...current,featured:update.featured}:current);}catch(e){setError(e.message);}finally{setBusy(false);}
  };
  return <section className="arena-insignias" aria-labelledby="arena-insignias-title"><p className="ui-eyebrow">Conquistas da Arena</p><h2 id="arena-insignias-title">Vitrine de insígnias</h2>
    {error&&<p role="alert">{error}</p>}{data?.userId===userId?<><div className="arena-insignia-slots">
      {[0,1,2].map(index=>{const badge=data.badges.find(b=>b.id===data.featured[index]);return <div key={index} className="arena-insignia-slot">{badge?<><Medal badge={badge}/><strong>{badge.name}</strong></>:<span>Espaço livre</span>}</div>;})}
    </div><h3>Coleção <small>({data.badges.length})</small></h3>
    {!data.badges.length?<p>Nenhuma insígnia conquistada ainda.</p>:<><p>{editable?'Escolha até três insígnias para destacar no seu perfil.':'Insígnias conquistadas pelos personagens deste jogador.'}</p>
    <ul className="arena-insignia-list">{data.badges.map(b=><li key={b.id}><Medal badge={b}/><div><strong>{b.name}</strong><small>{b.character}{b.earnedAt?' · '+new Date(b.earnedAt).toLocaleDateString('pt-BR'):''}</small><p>{b.description}</p>
      {b.tournamentId&&<Link to={'/arena?view=torneios&phase=closed&tournament='+b.tournamentId}>Ver torneio</Link>}
      {editable&&<button type="button" className="ui-button" aria-pressed={data.featured.includes(b.id)} disabled={busy||!data.featured.includes(b.id)&&data.featured.length>=3} onClick={()=>toggle(b.id)}>{data.featured.includes(b.id)?'Remover destaque':'Destacar no perfil'}</button>}</div></li>)}</ul></>}</>:!error&&<p role="status">Carregando insígnias…</p>}
  </section>;
}
