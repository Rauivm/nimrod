const PANEL_ID='nimrod-currency-panel';
const STYLE_ID=`${PANEL_ID}-styles`;
const MARGIN=8;

export const panelPreferenceKey=(worldId,userId)=>`nimrod-sync:currency-panel:v1:${encodeURIComponent(worldId)}:${encodeURIComponent(userId)}`;

// Visual preferences stay in this browser, scoped to the world and Foundry user.
export function createCurrencyPanel({worldId,userId}) {
  const previous=document.getElementById(PANEL_ID);
  previous?.dispatchEvent(new Event('nimrod-currency-dispose'));previous?.remove();
  const key=panelPreferenceKey(worldId,userId);
  let saved;
  try { saved=JSON.parse(localStorage.getItem(key)); } catch { /* Storage may be unavailable. */ }
  const preferences={
    mode:['open','minimized','hidden'].includes(saved?.mode)?saved.mode:'minimized',
    opacity:Number.isFinite(saved?.opacity)?Math.max(.2,Math.min(1,saved.opacity)):.9,
    x:Number.isFinite(saved?.x)?saved.x:110,
    y:Number.isFinite(saved?.y)?saved.y:80,
  };
  const persist=()=> {try {localStorage.setItem(key,JSON.stringify(preferences));}catch{/* Keep working without storage. */}};
  const element=(tag,text,parent,className)=> {
    const node=document.createElement(tag);if(text)node.textContent=text;
    if(className)node.className=className;parent?.append(node);return node;
  };
  if(!document.getElementById(STYLE_ID)) {
    const style=element('style',null,document.head);style.id=STYLE_ID;
    style.textContent=`
      #${PANEL_ID}{position:fixed;z-index:90;box-sizing:border-box;width:336px;max-width:calc(100vw - 16px);max-height:calc(100dvh - 16px);overflow:auto;color:#fff2d6;background:rgb(33 25 15 / var(--nimrod-panel-opacity));border:1px solid #b28b42;border-radius:8px;box-shadow:0 2px 10px #0005;font:14px/1.4 sans-serif;text-shadow:0 1px 2px #000;pointer-events:auto;color-scheme:dark}
      #${PANEL_ID}[hidden],#${PANEL_ID} [hidden]{display:none!important}
      #${PANEL_ID}[data-mode=minimized]{width:max-content}
      #${PANEL_ID} *{box-sizing:border-box}
      #${PANEL_ID} .nimrod-panel-header{display:flex;align-items:center;gap:4px;padding:5px;cursor:grab;touch-action:none;user-select:none}
      #${PANEL_ID} button{display:inline-flex;align-items:center;justify-content:center;gap:6px;width:auto;min-height:32px;margin:0;padding:5px 8px;border:1px solid #b28b4266;border-radius:4px;background:transparent;color:inherit;font:inherit;line-height:1.25;text-shadow:inherit;cursor:pointer;box-shadow:none}
      #${PANEL_ID} button:hover{background:#b28b4233}
      #${PANEL_ID} button:focus-visible,#${PANEL_ID} input:focus-visible{outline:2px solid #fff2d6;outline-offset:2px}
      #${PANEL_ID} button:disabled{opacity:.6;cursor:wait}
      #${PANEL_ID} .nimrod-panel-title{flex:1;min-width:0;font-weight:bold}
      #${PANEL_ID} .nimrod-panel-grip{cursor:move;touch-action:none;padding:5px}
      #${PANEL_ID} .nimrod-panel-body{padding:0 12px 12px}
      #${PANEL_ID} p{margin:8px 0;color:inherit}
      #${PANEL_ID} label{display:flex;align-items:center;gap:8px;margin:10px 0;font:inherit;color:inherit}
      #${PANEL_ID} input[type=range]{flex:1;min-width:50px;width:auto;margin:0;accent-color:#edcf8e}
      #${PANEL_ID} a{display:block;margin:10px 0;color:#ffe1a1;overflow-wrap:anywhere;text-decoration:underline}
      #${PANEL_ID} .nimrod-panel-actions{display:flex;gap:8px;flex-wrap:wrap}
      #${PANEL_ID} .nimrod-panel-dot{color:var(--nimrod-status-color,#edcf8e);text-shadow:0 0 2px #000}
      #${PANEL_ID} .nimrod-panel-help{font-size:12px}
      #${PANEL_ID} .nimrod-panel-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
    `;
  }
  const root=element('section',null,document.body);root.id=PANEL_ID;root.setAttribute('aria-label','Moeda da Arena');
  const help=element('span','Arraste pelo cabeçalho. No botão Mover, use as setas ou Home para reposicionar.',root,'nimrod-panel-sr');help.id=`${PANEL_ID}-help`;
  const header=element('div',null,root,'nimrod-panel-header');
  const button=(label,text,parent,action,className)=> {
    const node=element('button',text,parent,className);node.type='button';node.title=label;node.setAttribute('aria-label',label);
    node.addEventListener('click',action);return node;
  };
  const grip=button('Mover painel da Arena','⠿',header,()=>{},'nimrod-panel-grip');grip.setAttribute('aria-describedby',help.id);
  const title=element('span','Moeda da Arena',header,'nimrod-panel-title');
  const compact=button('Abrir painel da Moeda da Arena',null,header,()=>show());
  element('span','NIMROD',compact);
  const dot=element('span','●',compact,'nimrod-panel-dot');dot.setAttribute('aria-hidden','true');
  const compactStatus=element('span','Associar mestre',compact);
  const minimize=button('Minimizar painel da Arena','−',header,()=>setMode('minimized'));
  button('Ocultar painel da Arena','×',header,()=>setMode('hidden'));
  const body=element('div',null,root,'nimrod-panel-body');
  const connection=element('p','Mestre não associado.',body);connection.setAttribute('role','status');
  const content=element('div',null,body);
  const label=element('label','Opacidade do fundo',body);
  const opacity=element('input',null,label);opacity.type='range';opacity.min='20';opacity.max='100';opacity.step='5';
  opacity.setAttribute('aria-label','Opacidade do fundo');
  const percent=element('output',null,label);
  element('p','Para reabrir: Configurações → Nimrod Sync → Painel da Moeda da Arena.',body,'nimrod-panel-help');
  let destroyed=false,drag=null,lastSize={width:336,height:260};
  const position=()=> {
    if(!root.hidden)lastSize=root.getBoundingClientRect();
    preferences.x=Math.max(MARGIN,Math.min(preferences.x,window.innerWidth-lastSize.width-MARGIN));
    preferences.y=Math.max(MARGIN,Math.min(preferences.y,window.innerHeight-lastSize.height-MARGIN));
    root.style.left=`${preferences.x}px`;root.style.top=`${preferences.y}px`;
  };
  const render=()=> {
    root.dataset.mode=preferences.mode;root.hidden=preferences.mode==='hidden';
    const minimized=preferences.mode==='minimized';
    title.hidden=minimized;body.hidden=minimized;compact.hidden=!minimized;minimize.hidden=minimized;
    root.style.setProperty('--nimrod-panel-opacity',preferences.opacity);
    opacity.value=String(Math.round(preferences.opacity*100));percent.value=`${opacity.value}%`;
    position();persist();
  };
  const setMode=mode=> {preferences.mode=mode;if(mode!=='open')root.style.zIndex='';render();};
  const show=()=> {
    setMode('open');
    // A settings window may be in front of the map when this menu is used.
    const windows=Array.from(document.querySelectorAll('.application,.app')).filter(node=>node.getClientRects().length);
    root.style.zIndex=String(Math.max(90,...windows.map(node=>Number.parseInt(getComputedStyle(node).zIndex)||0))+1);
    minimize.focus({preventScroll:true});
  };
  opacity.addEventListener('input',()=> {preferences.opacity=Number(opacity.value)/100;render();});
  const endDrag=event=> {
    if(!drag || event.pointerId!==drag.id)return;
    drag=null;if(header.hasPointerCapture(event.pointerId))header.releasePointerCapture(event.pointerId);persist();
  };
  header.addEventListener('pointerdown',event=> {
    if(event.button!==0 || event.target.closest('button') && !grip.contains(event.target))return;
    event.preventDefault();drag={id:event.pointerId,x:event.clientX,y:event.clientY,left:preferences.x,top:preferences.y};
    header.setPointerCapture(event.pointerId);
  });
  header.addEventListener('pointermove',event=> {
    if(!drag || event.pointerId!==drag.id)return;
    event.preventDefault();preferences.x=drag.left+event.clientX-drag.x;preferences.y=drag.top+event.clientY-drag.y;position();
  });
  header.addEventListener('pointerup',endDrag);header.addEventListener('pointercancel',endDrag);
  header.addEventListener('lostpointercapture',()=> {drag=null;persist();});
  grip.addEventListener('keydown',event=> {
    const step=event.shiftKey?40:10;
    const moves={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]};
    if(event.key==='Home'){preferences.x=110;preferences.y=80;}
    else if(moves[event.key]){preferences.x+=moves[event.key][0];preferences.y+=moves[event.key][1];}
    else return;
    event.preventDefault();position();persist();
  });
  root.addEventListener('keydown',event=> {
    if(event.key==='Escape' && preferences.mode==='open'){event.preventDefault();setMode('minimized');compact.focus();}
  });
  // Foundry's map must not receive gestures or shortcuts handled by this panel.
  for(const name of ['pointerdown','pointerup','pointermove','mousedown','mouseup','click','dblclick','contextmenu','wheel','keydown','keyup'])root.addEventListener(name,event=>event.stopPropagation());
  const resized=()=> {position();persist();};
  window.addEventListener('resize',resized);
  const observer=new ResizeObserver(()=> {if(!destroyed){position();persist();}});observer.observe(root);
  const destroy=()=> {destroyed=true;observer.disconnect();window.removeEventListener('resize',resized);root.remove();};
  root.addEventListener('nimrod-currency-dispose',destroy,{once:true});
  render();
  return {root,content,show,hide:()=>setMode('hidden'),destroy,
    setStatus({state,message}) {
      const labels={connected:'Conectado',unlinked:'Associar mestre',waiting:'Aguardando GM',disconnected:'Desconectado',error:'Verificar conexão'};
      root.dataset.connection=state;compactStatus.textContent=labels[state] || labels.error;
      connection.textContent=message;root.style.setProperty('--nimrod-status-color',state==='connected'?'#a9efbc':state==='error'||state==='disconnected'?'#ffb6a8':'#edcf8e');
    },
  };
}
