import {useState} from 'react';
import {Link} from 'react-router-dom';
import {Sword} from 'lucide-react';
import {Button,StatePanel} from '../../components/ui.jsx';
import {api} from '../../lib/api.js';
import RegulationPreview from './RegulationPreview.jsx';

export default function FreeRegulationEntry({character,strategy,busy,inMatch,action,onReport,rematch,dailyMode}){
  const [acceptedQuote,setAcceptedQuote]=useState(null);
  const regulation=character.regulation,quoteHash=regulation?.free?.quoteHash;
  const daily=regulation?.free?.daily;
  const accepted=!!quoteHash&&acceptedQuote===quoteHash;
  const registration=regulation?.free?.registration;
  const start=()=>action(async()=>{
    const storageKey=`arena-regulation-request:${character.id}:${strategy}:${quoteHash}:${rematch?.id || (dailyMode ? daily.key : 'normal')}`;
    let requestKey=sessionStorage.getItem(storageKey);
    if(!requestKey){requestKey=window.crypto.randomUUID();sessionStorage.setItem(storageKey,requestKey);}
    const match=await api.post('/arena/regulation/free/matches',{characterId:character.id,strategy,requestKey,quoteHash,acceptPackage:true,...(rematch?{rematchMatchId:rematch.id}:{}),...(dailyMode?{dailyKey:daily.key}:{})});
    sessionStorage.removeItem(storageKey);onReport(match.id);
  });
  const consent=()=>action(()=>api.post('/arena/regulation/free/consent',{characterId:character.id,strategy,active:!registration?.active,...(registration?.active?{}:{quoteHash,acceptPackage:true})}));
  if (dailyMode && !daily?.key) return daily ? null : <StatePanel title="Desafio indisponível" action={<Link to="/arena">Voltar à Arena</Link>}>{regulation?.reason || 'Escolha outro personagem.'}</StatePanel>;
  return <div className="arena-free-regulation">
    {rematch&&<p><strong>Revanche contra {rematch.opponent}</strong>. {rematch.isNpc?'Você enfrentará o mesmo NPC, se ele continuar disponível no seu nível.':'O adversário precisa estar autorizado, disponível e no mesmo nível.'} <Link to="/arena">Voltar à Arena</Link></p>}
    <p><strong>Regulamento Arena v1 · duelo adaptado.</strong> As 12 classes e multiclasses usam pacotes próprios, com adversários do mesmo regulamento e nível.</p>
    {regulation?.profile?<>
      <RegulationPreview profile={regulation.profile}/>
      <label className="arena-check"><input type="checkbox" checked={accepted} disabled={busy} onChange={e=>setAcceptedQuote(e.target.checked?quoteHash:null)}/>Conferi e aceito o pacote adaptado deste personagem para a Arena Livre.</label>
    </>:<StatePanel title="Pacote adaptado indisponível">{regulation?.reason||'Atualize a página para conferir o pacote.'}</StatePanel>}
    {dailyMode || rematch?.isNpc
      ? <p>Treino gratuito, sem prêmios ou pontos. Sua ficha, a cota ranqueada, as insígnias e o status lendário do NPC permanecem iguais.</p>
      : <p>Entrada gratuita · sem prêmios, reputação ou pontos no ranking oficial · não consome a cota de partidas ranqueadas. A ficha do Foundry é preservada.</p>}
    <div className="arena-actions">
      <Button variant="primary" disabled={busy||inMatch||!accepted} onClick={start}><Sword size={18}/>{busy?'Confirmando duelo…':rematch?'Confirmar revanche gratuita':dailyMode?'Confirmar desafio gratuito':'Confirmar duelo adaptado · gratuito'}</Button>
      {!dailyMode&&!rematch&&<Button disabled={busy||(!registration?.active&&!accepted)} onClick={consent}>{registration?.active?'Retirar autorização no regulamento':'Autorizar como adversário no regulamento'}</Button>}
    </div>
    {!dailyMode&&!rematch&&<p className="arena-muted">A autorização como adversário vale apenas para este pacote e regulamento. Você pode retirá-la a qualquer momento. Estratégia autorizada: {registration?.active?{aggressive:'Agressivo',balanced:'Equilibrado',defensive:'Defensivo'}[registration.strategy]:'nenhuma'}.</p>}
  </div>;
}
