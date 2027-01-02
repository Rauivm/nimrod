// Experimental isolated renderer using the PIXI runtime shipped with Foundry v14.
// No live Canvas/Scene/TokenDocument methods, global texture cache or gameplay hooks.
export function nativeMovementDuration(event,speed=1){
 const duration=event?.durationMs==null?NaN:Number(event.durationMs);
 return Math.max(60,Math.min(30000,Number.isFinite(duration)&&duration>=0?duration:1000)/Math.max(.5,Number(speed)||1));
}
function imageURL(src){
 try{const u=new URL(src,location.origin+'/');return typeof src==='string'&&u.origin===location.origin&&/\.(png|jpe?g|webp|avif)$/i.test(u.pathname)?u.href:null;}catch{return null;}
}
export function pointAlong(path,t){
 if(!path?.length)return null;
 const lengths=path.slice(1).map((p,i)=>Math.hypot(p.x-path[i].x,p.y-path[i].y));
 const total=lengths.reduce((a,b)=>a+b,0);
 let remaining=Math.max(0,Math.min(1,t))*total;
 for(let i=0;i<lengths.length;i++){
  if(remaining<=lengths[i]&&lengths[i]>0){const a=path[i],b=path[i+1],f=remaining/lengths[i];return {x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f};}
  remaining-=lengths[i];
 }
 return path.at(-1);
}
export function createNativeReplayBoard(container,P=globalThis.PIXI){
 if(!P?.VERSION?.startsWith('7.'))throw Error('Foundry PIXI 7 required');
 const app=new P.Application({width:Math.min(1600,Math.max(1,container.clientWidth)),height:Math.min(1000,Math.max(1,container.clientHeight)),resolution:1,autoStart:false,sharedTicker:false,antialias:false,backgroundColor:0x101317,clearBeforeRender:true,preserveDrawingBuffer:false});
 app.stop();const view=app.view;view.dataset.replayEngine='foundry-pixi';view.style.cssText='width:100%;height:100%;display:block;touch-action:none;cursor:grab';container.append(view);
 const stage=new P.Container(),base=new P.Container(),environment=new P.Container(),actors=new P.Container(),actions=new P.Container();app.stage.addChild(stage);stage.addChild(base,environment,actors,actions);
 const tokens=new Map(),textures=new Map();let effectVideo=null,effectRAF=0;let sceneKey='',bounds=null,zoom=1,panX=0,panY=0,motion=null,raf=0,paused=false,disposed=false,epoch=0,lastFrame=0,frames=0,textureBytes=0,peakTextureBytes=0;
 // Decode only same-origin assets. Own and dispose our textures, not Foundry's shared pool.
 function render(){if(!disposed){app.render();frames++;}}
 function clearLayer(layer){for(const c of layer.removeChildren())c.destroy({children:true,texture:false,baseTexture:false});}
 function dropTextures(){epoch++;for(const entry of textures.values())entry.texture?.destroy(true);textures.clear();textureBytes=0;}
 const resize=()=>{if(disposed)return;app.renderer.resize(Math.min(1600,Math.max(1,container.clientWidth)),Math.min(1000,Math.max(1,container.clientHeight)));fit();render();};
 const observer=new ResizeObserver(resize);observer.observe(container);
 function fit(){if(!bounds)return;const s=Math.min(app.screen.width/bounds.width,app.screen.height/bounds.height)*zoom;stage.scale.set(s);stage.position.set((app.screen.width-bounds.width*s)/2-bounds.x*s+panX,(app.screen.height-bounds.height*s)/2-bounds.y*s+panY);}
 function textLabel(text,size,color=0xffffff){return new P.Text(String(text),{fontFamily:'Arial',fontSize:size,fill:color,stroke:0x101317,strokeThickness:Math.max(2,size*.13),align:'center'});}
 function picture(layer,uri,x,y,w,h,rotation=0,alpha=1){
  const url=imageURL(uri);if(!url)return;
  const sprite=new P.Sprite(P.Texture.EMPTY);sprite.anchor.set(.5);sprite.position.set(x+w/2,y+h/2);sprite.rotation=rotation*Math.PI/180;sprite.alpha=alpha;layer.addChild(sprite);
  const currentEpoch=epoch;
  let entry=textures.get(url);
  if(!entry){
   entry={texture:null};textures.set(url,entry);
   entry.promise=new Promise(resolve=>{
    const img=new Image();img.onload=()=>{
     if(disposed||currentEpoch!==epoch)return resolve(null);
     // Cap decoded GPU memory and dimensions; preserve asset aspect ratio.
     const budget=96*1024*1024-textureBytes,scale=Math.min(1,4096/Math.max(img.naturalWidth,img.naturalHeight),Math.sqrt(Math.max(0,budget)/(4*img.naturalWidth*img.naturalHeight)));
     if(scale<.01)return resolve(null);
     const c=document.createElement('canvas');c.width=Math.max(1,Math.floor(img.naturalWidth*scale));c.height=Math.max(1,Math.floor(img.naturalHeight*scale));c.getContext('2d').drawImage(img,0,0,c.width,c.height);
     entry.texture=new P.Texture(new P.BaseTexture(c));textureBytes+=4*c.width*c.height;peakTextureBytes=Math.max(peakTextureBytes,textureBytes);resolve(entry.texture);
    };img.onerror=()=>resolve(null);img.src=url;
   });
  }
  entry.promise.then(tex=>{if(!disposed&&currentEpoch===epoch&&!sprite.destroyed&&tex){sprite.texture=tex;sprite.width=w;sprite.height=h;render();}});
 }
 function dimensions(board,points){
  const d=board.dimensions;if(d&&[d.x,d.y,d.width,d.height].every(Number.isFinite)&&d.width>0&&d.height>0)return d;
  const x=points.length?Math.min(...points.map(p=>p.x))-100:0,y=points.length?Math.min(...points.map(p=>p.y))-100:0;
  return {x,y,width:points.length?Math.max(...points.map(p=>p.x))-x+150:800,height:points.length?Math.max(...points.map(p=>p.y))-y+150:600};
 }
 function clearEffect(){if(effectRAF)cancelAnimationFrame(effectRAF);effectRAF=0;if(effectVideo){const {video,texture}=effectVideo;effectVideo=null;video.pause();video.removeAttribute('src');video.load();texture?.destroy(true);}}
 function showEffect(event,speed,animate){
  const p=event.position;if(!p||!event.asset||!(event.width>0&&event.height>0))return;
  let url;try{const u=new URL(event.asset,location.origin+'/');if(u.origin!==location.origin)return;url=u.href;}catch{return;}
  const w=Math.min(8192,event.width),h=Math.min(8192,event.height),x=p.x-w/2,y=p.y-h/2;
  if(!/\.webm$/i.test(new URL(url).pathname)){picture(actions,event.asset,x,y,w,h,event.rotation??0);return;}
  const video=document.createElement('video');video.muted=true;video.playsInline=true;video.preload='auto';video.playbackRate=Math.max(.5,Math.min(4,Number(speed)||1));
  const current={video,texture:null};effectVideo=current;video.src=url;
  video.onloadeddata=()=>{if(disposed||effectVideo!==current)return;
   const resource=new P.VideoResource(video,{autoPlay:false,updateFPS:24});resource.autoUpdate=false;const texture=new P.Texture(new P.BaseTexture(resource));current.texture=texture;
   const sprite=new P.Sprite(texture);sprite.anchor.set(.5);sprite.position.set(p.x,p.y);sprite.width=w;sprite.height=h;sprite.angle=event.rotation??0;actions.addChild(sprite);
   let last=0;const tick=now=>{effectRAF=0;if(effectVideo!==current||paused||disposed)return;if(now-last>=40){resource.update();render();last=now;}if(!video.ended)effectRAF=requestAnimationFrame(tick);};
   current.restart=()=>{if(!effectRAF)effectRAF=requestAnimationFrame(tick);};if(animate&&!paused){video.play().catch(()=>{});current.restart();}render();
  };video.onerror=()=>{if(effectVideo===current)clearEffect();};
 }
 function stopMotion(){if(raf)cancelAnimationFrame(raf);raf=0;motion=null;}
 function tick(now){raf=0;if(!motion||paused||disposed)return;if(now-lastFrame>=32||now>=motion.start+motion.duration){
   const t=Math.min(1,(now-motion.start)/motion.duration);const p=pointAlong(motion.path,t);motion.node.position.set(p.x,p.y);render();lastFrame=now;
   if(t>=1){motion=null;return;}
  }raf=requestAnimationFrame(tick);
 }
 function paint(board,event,access,animate,speed){
  stopMotion();clearEffect();paused=false;clearLayer(actions);
  const ts=[...board.tokens.values()].filter(t=>t.position);
  bounds=dimensions(board,ts.map(t=>t.position));
  const {x,y,width:w,height:h}=bounds,background=access==='narrator'?imageURL(board.background):null,tiles=access==='narrator'?board.tiles??[]:[];
  const key=JSON.stringify([board.sceneId,bounds,background,tiles,board.walls,board.lights,board.darkness]);
  if(String(board.sceneId)+'|'+key!==sceneKey){
   const sceneChanged=!sceneKey||sceneKey.split('|')[0]!==String(board.sceneId);sceneKey=String(board.sceneId)+'|'+key;
   clearLayer(base);clearLayer(environment);clearLayer(actors);tokens.clear();dropTextures();if(sceneChanged){zoom=1;panX=panY=0;}fit();
   const g=new P.Graphics();g.beginFill(0x222a32).drawRect(x,y,w,h).endFill();base.addChild(g);
   if(background)picture(base,background,x,y,w,h);
   for(const t of [...tiles].sort((a,b)=>(a.sort??0)-(b.sort??0)))picture(base,t.texture,t.x,t.y,t.width,t.height,t.rotation??0,t.hidden ? .45 : 1);
   if(access==='narrator'){const g=new P.Graphics();
    const darkness=Math.max(0,Math.min(.75,Number(board.darkness)||0));if(darkness)g.beginFill(0x111628,darkness).drawRect(x,y,w,h).endFill();
    for(const l of board.lights??[]){if(l.hidden||!(board.gridSize>0&&board.gridDistance>0))continue;const radius=Math.min(Math.max(w,h),Math.max(0,l.dim??l.bright??0)*board.gridSize/board.gridDistance);const col=/^#[0-9a-f]{6}$/i.test(l.color??'')?parseInt(l.color.slice(1),16):0xffd590;g.beginFill(col,.12).drawCircle(l.x,l.y,radius).endFill();}
    for(const wall of board.walls??[]){const [x1,y1,x2,y2]=wall.c;g.lineStyle(wall.door?4:2,wall.door?(wall.ds===1?0x8acfa0:0xd4ad6f):0x344455,.8);if(wall.door&&wall.ds===1){g.moveTo(x1,y1).lineTo(x1+(x2-x1)*.15,y1+(y2-y1)*.15);g.moveTo(x2-(x2-x1)*.15,y2-(y2-y1)*.15).lineTo(x2,y2);}else g.moveTo(x1,y1).lineTo(x2,y2);}environment.addChild(g);
   }
  }
  const ids=new Set(ts.map(t=>t.id));
  for(const [id,node] of tokens)if(!ids.has(id)){actors.removeChild(node);node.destroy({children:true,texture:false,baseTexture:false});tokens.delete(id);}
  const fallback=Math.max(30,Math.min(w,h)/25);
  for(const t of ts){
   let node=tokens.get(t.id);if(!node){node=new P.Container();tokens.set(t.id,node);actors.addChild(node);}
   const tw=t.width>0?t.width:fallback,th=t.height>0?t.height:fallback,texture=access==='narrator'?imageURL(t.texture):null;
   const k=JSON.stringify([texture,tw,th,t.actorName,t.rotation,t.hidden,t.conditions]);
   if(node.visualKey!==k){node.visualKey=k;clearLayer(node);const body=new P.Container();body.position.set(tw/2,th/2);body.rotation=(t.rotation??0)*Math.PI/180;node.addChild(body);
    const g=new P.Graphics();g.lineStyle(2,0xe4e9ef).beginFill(0xb28a44).drawCircle(0,0,Math.min(tw,th)*.45).endFill();body.addChild(g);if(texture)picture(body,texture,-tw/2,-th/2,tw,th);
    const label=textLabel(t.actorName??'Token',Math.max(12,Math.min(tw,th)*.2));label.anchor.set(.5,0);label.position.set(tw/2,th);node.addChild(label);
    if(t.conditions?.length){const badge=textLabel(t.conditions.join(' · '),Math.max(10,Math.min(tw,th)*.15),0xf6d27b);badge.anchor.set(.5,1);badge.position.set(tw/2,0);node.addChild(badge);}
   }node.alpha=t.hidden ? .55 : 1;node.position.set(t.position.x,t.position.y);
   if(animate&&event.type==='TOKEN_MOVED'&&t.id===(event.tokenId??'own')&&event.from&&event.to){
    const path=Array.isArray(event.path)&&event.path.length>1?event.path:[event.from,event.to];node.position.set(path[0].x,path[0].y);motion={node,path,start:performance.now(),duration:nativeMovementDuration(event,speed)};lastFrame=0;raf=requestAnimationFrame(tick);
   }
  }
  if((event.actorName||event.tokenId)&&(event.itemName||event.rolls?.length||event.kind==='resource'&&!event.snapshot&&event.delta!==0)){
   const matching=ts.filter(t=>event.tokenId?t.id===event.tokenId:t.actorName===event.actorName);if(matching.length===1){const t=matching[0],v=event.rolls?.length?[event.itemName,event.rolls.map(r=>r.total).join(' / ')].filter(Boolean).join(' · '):event.itemName??((event.delta>0?'+':'')+event.delta+' '+event.type);const label=textLabel(v,Math.max(15,(t.width??fallback)*.3),0xffdc86);label.anchor.set(.5,1);label.position.set(t.position.x+(t.width??fallback)/2,t.position.y-5);actions.addChild(label);}
  }if(access==='narrator'&&event.type==='SEQUENCER_EFFECT'&&event.sceneId===board.sceneId)showEffect(event,speed,animate);render();return Boolean(background);
 }
 let drag=null;
 view.addEventListener('wheel',e=>{e.preventDefault();zoom=Math.max(.4,Math.min(6,zoom*(e.deltaY<0?1.12:1/1.12)));fit();render();},{passive:false});
 view.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY};view.setPointerCapture(e.pointerId);view.style.cursor='grabbing';});
 view.addEventListener('pointermove',e=>{if(!drag)return;panX+=e.clientX-drag.x;panY+=e.clientY-drag.y;drag={x:e.clientX,y:e.clientY};fit();render();});
 view.addEventListener('lostpointercapture',()=>{drag=null;view.style.cursor='grab';});
 const reset=()=>{stopMotion();clearEffect();sceneKey='';tokens.clear();clearLayer(base);clearLayer(environment);clearLayer(actors);clearLayer(actions);dropTextures();render();};
 return {paint,view,reset,pause(){if(paused)return;paused=true;if(effectVideo){effectVideo.video.pause();if(effectRAF)cancelAnimationFrame(effectRAF);effectRAF=0;}if(motion){motion.pausedAt=performance.now();if(raf)cancelAnimationFrame(raf);raf=0;}},resume(){if(!paused)return;paused=false;if(effectVideo){effectVideo.video.play().catch(()=>{});effectVideo.restart?.();}if(motion){motion.start+=performance.now()-motion.pausedAt;raf=requestAnimationFrame(tick);}},
 destroy(){if(disposed)return;reset();disposed=true;observer.disconnect();app.destroy(true,{children:true,texture:false,baseTexture:false});},
 metrics(){return {frames,textureBytes,peakTextureBytes,width:app.screen.width,height:app.screen.height,pixi:P.VERSION,effectTime:effectVideo?.video.currentTime??null,positions:Object.fromEntries([...tokens].map(([id,n])=>[id,{x:n.x,y:n.y}]))};}};
}
