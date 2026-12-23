import {useState} from 'react';

export const GLADIATOR_FALLBACK='/arena/gladiator-v1.svg';
const uuid=/^[a-f\d]{8}-[a-f\d]{4}-[1-5][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;
export function arenaImageUrl(image,legacy) {
  if(image?.kind==='media' && uuid.test(image.id))return `/api/arena/media/${image.id}`;
  if(image?.kind==='builtin')return GLADIATOR_FALLBACK;
  if(typeof legacy==='string') {
    try {
      const candidate=legacy.startsWith('https://')?new URL(legacy).pathname:legacy;
      const decoded=decodeURIComponent(candidate).replace(/^\//,'');
      const unsafe=[...decoded].some(char=>char.charCodeAt(0)<32 || '\\?#'.includes(char));
      if(!decoded.split('/').some(s=>s==='..'||s==='.') && /^(worlds|modules|systems|assets|tokens|icons|uploads)\/.+\.(png|jpe?g|webp)$/i.test(decoded) && !unsafe)return `/api/foundry/asset?path=${encodeURIComponent(decoded)}`;
    } catch { /* Historical invalid references use the built-in gladiator. */ }
  }
  return GLADIATOR_FALLBACK;
}
export default function ArenaAvatar({image,legacy,className='arena-portrait'}) {
  const source=arenaImageUrl(image,legacy),[failed,setFailed]=useState(null);
  return <img className={className} src={failed===source?GLADIATOR_FALLBACK:source} alt="" loading="lazy" onError={()=>{if(source!==GLADIATOR_FALLBACK)setFailed(source);}}/>;
}
