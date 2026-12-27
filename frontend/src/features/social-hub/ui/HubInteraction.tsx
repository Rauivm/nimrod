import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { X } from 'lucide-react';
import type { InteractionId } from '../world/tavernMap';
import { hubConfig } from '../config/hubConfig';
import type { HubRoom } from '../multiplayer/HubRoom';

type Place = Exclude<InteractionId,'dice'|'cards'>;
const details: Record<Place, { title: string; description: string }> = {
  bar: { title: 'Balcão', description: 'Nara, a taverneira, abre um sorriso. “Chá de ervas ou suco de maçã? Hoje é por conta da casa!” Escolha um brinde para a roda.' },
  music: { title: 'Recanto dos músicos', description: 'O palco está preparado com instrumentos. Músicos e interações musicais ainda não estão disponíveis.' },
  fire: { title: 'Lareira', description: 'A lareira ilumina o salão. Este é um espaço de convivência, sem combate ou efeitos sobre atributos do personagem.' },
  missions: { title: 'Mural de missões', description: 'Consulte as aventuras no quadro existente do Nimrod. Detalhes, vagas e inscrições continuam seguindo suas regras e permissões atuais.' },
  entrance: { title: 'Portal do Foundry', description: 'A passagem leva à sua mesa no Foundry VTT. O acesso usa a integração e as permissões já existentes da sua conta Nimrod. A seleção na taverna não troca automaticamente o Actor controlado na mesa.' },
};

export function HubInteraction({ id, onClose, foundryAction, room, approach }: {
  id: Place; onClose: () => void; foundryAction: ReactNode; room:HubRoom; approach:(id:InteractionId)=>void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); heading.current?.parentElement?.parentElement?.scrollIntoView({block:'nearest'}); }, [id]);
  const detail = details[id];
  return <section className="social-hub-interaction" aria-labelledby="hub-interaction-title" onKeyDown={event => {
    if (event.key === 'Escape') { event.preventDefault(); onClose(); }
  }}>
    <header><h2 ref={heading} tabIndex={-1} id="hub-interaction-title">{detail.title}</h2>
      <button type="button" aria-label="Fechar interação" onClick={onClose}><X size={20} aria-hidden="true" /></button></header>
    <p>{detail.description}</p>
    {id==='bar' && <div className="tap-actions">
      <button onClick={()=>{room.emote('tea');onClose();}}>Chá de ervas</button>
      <button onClick={()=>{room.emote('juice');onClose();}}>Suco de maçã</button>
    </div>}
    {id==='missions' && <div className="tap-actions">
      <button onClick={()=>approach('dice')}>Desafio de dados</button>
      <button onClick={()=>approach('cards')}>Desafio de cartas</button>
    </div>}
    {id === 'missions' && <Link className="ui-button ui-button-secondary" to={hubConfig.routes.missions}>Abrir missões do Nimrod</Link>}
    {id === 'entrance' && <div className="social-hub-interaction-actions">{foundryAction}
      <Link to={hubConfig.routes.foundryConnection}>Gerenciar conexão com Foundry</Link></div>}
  </section>;
}
