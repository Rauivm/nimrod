import {useEffect,useRef,useState} from 'react';
import {api} from '../../lib/api.js';
import {Button,StatePanel} from '../../components/ui.jsx';

export function tokenCrop(width,height,{centerX=.5,centerY=.5,zoom=1}) {
  const size=Math.max(1,Math.floor(Math.min(width,height)/zoom));
  return {left:Math.max(0,Math.min(width-size,Math.round(centerX*width-size/2))),top:Math.max(0,Math.min(height-size,Math.round(centerY*height-size/2))),size};
}
const initial={centerX:.5,centerY:.5,zoom:1,shape:'circle',frame:'gold'};
export default function TokenEditor({value,onChange}) {
  const [library,setLibrary]=useState(null),[source,setSource]=useState(null),[options,setOptions]=useState(initial),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[browse,setBrowse]=useState(null);
  const selectedSource=source?.id===value?source:library?.images.find(image=>image.id===value);
  const canvas=useRef(null),mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  const load=async()=>{const data=await api.get('/arena/admin/media/library');setLibrary(data);return data;};
  useEffect(()=>{let active=true;api.get('/arena/admin/media/library').then(data=>{if(active)setLibrary(data);}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[]);
  const work=async(action)=>{setBusy(true);setError('');try{await action();}catch(e){setError(e.message);}finally{setBusy(false);}};
  const choose=image=>{if(!mounted.current)return;setSource(image);setOptions(initial);setNotice('');onChange(image.id);};
  useEffect(()=> {
    if(!selectedSource || !canvas.current)return;
    let active=true;const image=new Image();
    image.onload=()=> {
      if(!active || !canvas.current)return;
      const context=canvas.current.getContext('2d'),crop=tokenCrop(image.naturalWidth,image.naturalHeight,options);
      context.clearRect(0,0,256,256);context.save();
      if(options.shape==='circle'){context.beginPath();context.arc(128,128,127,0,Math.PI*2);context.clip();}
      context.drawImage(image,crop.left,crop.top,crop.size,crop.size,0,0,256,256);context.restore();
      if(options.frame==='gold'){
        context.strokeStyle='#d8b766';context.lineWidth=6;context.beginPath();
        if(options.shape==='circle')context.arc(128,128,123.5,0,Math.PI*2);else context.rect(3,3,250,250);
        context.stroke();
      }
    };
    image.onerror=()=>{if(active)setError('Não foi possível carregar a imagem de prévia.');};image.src=selectedSource.url;
    return()=>{active=false;};
  },[selectedSource,options]);
  const upload=async file=> {
    if(!file)return;
    if(!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size>(library?.maxBytes || 8*1024*1024))throw new Error('Selecione PNG, JPEG ou WebP dentro do limite informado.');
    const form=new FormData();form.append('image',file);
    const response=await fetch('/api/arena/admin/media',{method:'POST',body:form});const data=await response.json();if(!response.ok)throw new Error(data.error || 'Falha no envio.');
    await load();choose(data);
  };
  const importImage=async body=> {const image=await api.post('/arena/admin/media/import',body);await load();choose(image);};
  const openDirectory=async(root,path='')=>setBrowse(await api.get(`/arena/admin/media/browse?root=${encodeURIComponent(root)}&path=${encodeURIComponent(path)}`));
  return <fieldset className="arena-token-editor"><legend>Imagem e token do gladiador</legend>
    {error && <StatePanel kind="error" title={error}/>}
    {notice && <p role="status">{notice}</p>}
    <label>Enviar retrato ou token<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e=>{const file=e.target.files?.[0];void work(()=>upload(file));e.target.value='';}}/></label>
    <p className="arena-muted">PNG, JPEG ou WebP · até {Math.round((library?.maxBytes || 8*1024*1024)/1024/1024)} MB. A imagem é validada e normalizada no servidor.</p>
    <label>Biblioteca do Nimrod<select disabled={busy || !library} value={value || ''} onChange={e=>{const image=library.images.find(i=>i.id===e.target.value);if(image)choose(image);else{setSource(null);onChange(null);}}}><option value="">Gladiador padrão</option>{library?.images.map(image=><option key={image.id} value={image.id}>{image.label} · {image.width}×{image.height}</option>)}</select></label>
    {!!library?.foundry.length && <label>Imagens das fichas sincronizadas<select disabled={busy} defaultValue="" onChange={e=>{const image=library.foundry.find(i=>i.path===e.target.value);if(image)void work(()=>importImage({path:image.path,label:image.label}));e.target.value='';}}><option value="">Selecione token ou retrato do Foundry</option>{library.foundry.map((image,i)=><option key={i} value={image.path}>{image.label} · {decodeURIComponent(image.path.split('/').at(-1))}</option>)}</select></label>}
    {!!library?.roots.length && <div className="arena-actions">{library.roots.map(root=><Button key={root} disabled={busy} onClick={()=>work(()=>openDirectory(root))}>Abrir diretório {root}</Button>)}</div>}
    {browse && <div className="arena-image-browser"><p>Diretório: {browse.root}/{browse.path}</p><div className="arena-actions">{browse.path && <Button disabled={busy} onClick={()=>work(()=>openDirectory(browse.root,browse.path.split('/').slice(0,-1).join('/')))}>Pasta anterior</Button>}{browse.entries.map(entry=><Button key={entry.path} disabled={busy} onClick={()=>work(()=>entry.directory?openDirectory(browse.root,entry.path):importImage({root:browse.root,relative:entry.path,label:entry.name}))}>{entry.directory?'Pasta: ':''}{entry.name}</Button>)}</div></div>}
    {selectedSource && <div className="arena-token-crop"><canvas ref={canvas} width={256} height={256} role="img" aria-label="Prévia do token recortado"/>
      <div className="arena-fields">{[['centerX','Posição horizontal',0,1,.01],['centerY','Posição vertical',0,1,.01],['zoom','Aproximação',1,8,.1]].map(([key,label,min,max,step])=><label key={key}>{label}<input type="range" min={min} max={max} step={step} value={options[key]} onChange={e=>setOptions({...options,[key]:Number(e.target.value)})}/></label>)}
      <label>Formato<select value={options.shape} onChange={e=>setOptions({...options,shape:e.target.value})}><option value="circle">Circular</option><option value="square">Quadrado</option></select></label><label>Moldura<select value={options.frame} onChange={e=>setOptions({...options,frame:e.target.value})}><option value="gold">Dourada</option><option value="none">Sem moldura</option></select></label></div>
      <Button disabled={busy} onClick={()=>work(async()=>{const token=await api.post(`/arena/admin/media/${selectedSource.id}/token`,options);await load();if(!mounted.current)return;setSource(token);setOptions({centerX:.5,centerY:.5,zoom:1,shape:'square',frame:'none'});onChange(token.id);setNotice('Token salvo. Confirme o cadastro do gladiador para aplicar a imagem.');})}>Salvar token da prévia</Button>
      <p className="arena-muted">O recorte usa somente a imagem selecionada. Confirme o cadastro do gladiador para associar o token.</p>
    </div>}
  </fieldset>;
}
