import {createCurrencyPanel,panelPreferenceKey} from './currencyPanel.js';
const MODULE='nimrod-sync';
let currentPanel,currentKey;
export function registerCurrencyIdentity() {
  game.settings.register(MODULE,'currencyIdentity',{scope:'client',config:false,type:Object,default:{}});
  game.settings.register(MODULE,'nimrodUrl',{name:'URL pública do Nimrod (Arena)',hint:'Endereço usado para confirmar a associação da sua conta de mestre.',scope:'world',config:true,type:String,default:'https://nimrod.raui.uk'});
  class CurrencyPanelMenu extends foundry.applications.api.ApplicationV2 {
    render() {startCurrencyIdentity()?.show();return this;}
  }
  game.settings.registerMenu(MODULE,'currencyPanel',{name:'Painel da Moeda da Arena',label:'Mostrar painel da Arena',hint:'Reabre o painel, mesmo quando oculto. Posição e opacidade são salvas somente neste navegador para sua conta.',icon:'fa-solid fa-coins',type:CurrencyPanelMenu,restricted:true});
}
export function currencyIdentity() {
  let link;
  try { link=game.settings.get(MODULE,'currencyIdentity'); } catch { /* Older client. */ }
  if(!link?.token) {
    try { link=game.settings.get('nimrod-bridge','missionIdentity'); } catch { /* Optional legacy module. */ }
  }
  return link?.worldId===game.world.id && link?.foundryUserId===game.user.id ? link : null;
}
export function startCurrencyIdentity() {
  if(!game.user?.isGM){currentPanel?.destroy();currentPanel=null;return;}
  const key=panelPreferenceKey(game.world.id,game.user.id);
  if(currentPanel?.root.isConnected && currentKey===key)return currentPanel;
  currentPanel?.destroy();currentKey=key;
  const panel=currentPanel=createCurrencyPanel({worldId:game.world.id,userId:game.user.id});
  let proof;
  const element=(tag,text,parent)=> {const node=document.createElement(tag);if(text)node.textContent=text;parent?.append(node);return node;};
  const request=async(path,body)=> {
    const base=String(game.settings.get(MODULE,'bridgeUrl') || '').replace(/\/$/,'');
    if(!base)throw new Error('Configure a Bridge URL no Nimrod Sync.');
    const res=await fetch(`${base}/arena/identity${path}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(20_000)});
    const data=await res.json();if(!res.ok)throw new Error(data.error || `HTTP ${res.status}`);return data;
  };
  const content=panel.content;
  element('p','Associe sua conta de mestre do Nimrod para confirmar cobranças, prêmios e estornos em PO nas fichas deste mundo.',content);
  const status=element('p','',content);status.setAttribute('role','status');
  const actions=element('div',null,content);actions.className='nimrod-panel-actions';
  const button=(label,action)=> {
    const node=element('button',label,actions);node.type='button';
    node.addEventListener('click',async()=> {node.disabled=true;try{await action();}catch(error){status.textContent=error.message;}finally{node.disabled=false;}});return node;
  };
  button('Iniciar associação',async()=> {
    proof=await request('/proofs',{worldId:game.world.id,foundryUserId:game.user.id,isGM:true});
    const site=new URL(String(game.settings.get(MODULE,'nimrodUrl') || ''));
    if(!['https:','http:'].includes(site.protocol))throw new Error('URL pública do Nimrod inválida.');
    const url=new URL('/foundry-connect',site);url.searchParams.set('proofId',proof.proofId);
    links.replaceChildren();
    const link=element('a','Abrir Nimrod para confirmar a associação',links);link.href=url.href;link.target='_blank';link.rel='noopener noreferrer';
    status.textContent='Abra o link, confirme sua conta de mestre no Nimrod e depois clique em Concluir associação.';
  });
  button('Concluir associação',async()=> {
    if(!proof)throw new Error('Inicie uma associação primeiro.');
    const result=await request(`/${proof.proofId}/redeem`,{secret:proof.secret});
    if(result.pending)throw new Error('A confirmação da conta no Nimrod ainda está pendente.');
    await game.settings.set(MODULE,'currencyIdentity',{token:result.token,userId:result.userId,worldId:game.world.id,foundryUserId:game.user.id});
    proof=null;links.replaceChildren();status.textContent='Mestre associado. A moeda da Arena será confirmada enquanto este mundo estiver aberto.';
  });
  const links=element('div',null,content);
  panel.setStatus({state:currencyIdentity()?.token?'waiting':'unlinked',message:currencyIdentity()?.token?'Associação salva; conferindo conexão.':'Mestre não associado.'});
  return panel;
}
