// Record committed movement and public, evaluated dice. Never read chat HTML.
import { SessionSync } from './SessionSync.js';
const position = p => Number.isFinite(p?.x) && Number.isFinite(p?.y)
  ? { x:p.x, y:p.y, elevation:Number.isFinite(p.elevation)?p.elevation:0 } : null;
export function movementEvent(token, movement, userId, worldId) {
  const from=position(movement?.origin), to=position(token);
  if(!from || !to || !movement?.id || !token?.id || !token.parent?.id ||
     (from.x===to.x && from.y===to.y && from.elevation===to.elevation)) return null;
  const passed=Array.from(movement.passed?.waypoints??[]).map(position).filter(Boolean);
  // Do not record the pending/planned path. Retain endpoints when truncating.
  const path=[from,...passed.slice(0,62),to].filter((p,i,all)=>i===0||p.x!==all[i-1].x||p.y!==all[i-1].y||p.elevation!==all[i-1].elevation);
  const duration_ms=Number.isFinite(movement.animation?.duration)?Math.max(0,Math.min(30000,movement.animation.duration)):null;
  return {eventType:'TOKEN_MOVED',actorId:token.actor?.id??null,actorName:token.actor?.name??token.name??null,
    foundryEventId:`${worldId}-move-${token.parent.id}-${token.id}-${movement.id}-${from.x},${from.y},${from.elevation}-${to.x},${to.y},${to.elevation}`,
    payload:{token_id:token.id,scene_id:token.parent.id,scene_name:token.parent.name,
      from,to,path,duration_ms,path_partial:passed.length>62,hidden:token.hidden!==false,...tokenVisual(token),foundry_user_id:userId}};
}
export function publicRollEvent(message,worldId) {
  // Fail closed: self/GM/blind whispers, unevaluated rolls and non-roll chat are excluded.
  if(!message?.id || !message.isRoll || message.blind!==false ||
     !Array.isArray(message.whisper) || message.whisper.length!==0 || message.isContentVisible!==true) return null;
  const rolls=Array.from(message.rolls??[]).filter(r=>Number.isFinite(r.total))
    .slice(0,20).map(r=>({formula:String(r.formula??'').slice(0,160),total:r.total}));
  if(!rolls.length)return null;
  const actor=message.speakerActor;
  const rawType=message.flags?.dnd5e?.roll?.type??message.type;
  const action=['attack','damage','heal','healing','save','check','skill','usage'].includes(rawType)?rawType:null;
  const item=message.item??message.getAssociatedActivity?.()?.item;
  return {eventType:'DICE_ROLLED',actorId:actor?.id??message.speaker?.actor??null,
    actorName:actor?.name??null,foundryEventId:`${worldId}-chat-roll-${message.id}`,
    payload:{visibility:'public',rolls,action,item_name:typeof item?.name==='string'?item.name.slice(0,100):null,scene_id:message.speaker?.scene??null,token_id:message.speaker?.token??null}};
}
export function localImage(source) {
  try{const u=new URL(source,globalThis.location.origin+'/');return u.origin===globalThis.location.origin&&/\.(png|jpe?g|webp|avif)$/i.test(u.pathname)?u.pathname.slice(0,500):null;}catch{return null;}
}
export function tokenVisual(token){
 const grid=Number(token.parent?.grid?.size??token.parent?.dimensions?.size);
 const n=v=>typeof v==='number'&&Number.isFinite(v)?v:null;
 return {texture:localImage(token.texture?.src),width:grid>0&&n(token.width)>0?grid*token.width:null,height:grid>0&&n(token.height)>0?grid*token.height:null,rotation:n(token.rotation)};
}
export function captureSceneSnapshot(scene=game.scenes?.active) {
  if(!game.user.isGM || !SessionSync.isNarrator || !SessionSync.activeSessionId || !scene?.id)return;
  const all=Array.from(scene.tokens??[]), tokens=all.slice(0,100).map(t=>({
    token_id:t.id,actor_name:String(t.actor?.name??t.name??'Token').slice(0,100),position:position(t),hidden:t.hidden!==false,conditions:Array.from(t.actor?.statuses??[]).filter(v=>typeof v==='string').slice(0,20),...tokenVisual(t)
  })).filter(t=>t.token_id&&t.position);
  const sourceTiles=Array.from(scene.tiles??[]);
  const tiles=sourceTiles.slice(0,40).map(t=>({id:t.id,texture:localImage(t.texture?.src),x:t.x,y:t.y,width:t.width,height:t.height,rotation:t.rotation,sort:t.sort,hidden:t.hidden!==false})).filter(t=>t.id&&t.texture&&[t.x,t.y,t.width,t.height].every(Number.isFinite));
  const walls=Array.from(scene.walls??[]).slice(0,120).filter(w=>Array.isArray(w.c)&&w.c.length===4&&w.c.every(Number.isFinite)).map(w=>({id:w.id,c:w.c,door:w.door,ds:w.ds}));
  const lights=Array.from(scene.lights??[]).slice(0,32).filter(l=>Number.isFinite(l.x)&&Number.isFinite(l.y)).map(l=>({id:l.id,x:l.x,y:l.y,hidden:l.hidden!==false,bright:l.config?.bright,dim:l.config?.dim,color:l.config?.color,alpha:l.config?.alpha}));
  const payload={walls,lights,grid_size:scene.grid?.size,grid_distance:scene.grid?.distance,darkness:scene.environment?.darknessLevel??scene.darkness,scene_id:scene.id,scene_name:scene.name,tokens,tiles,partial:all.length>100||sourceTiles.length>40||(scene.walls?.size??walls.length)>120||(scene.lights?.size??lights.length)>32,background:localImage(scene.background?.src),dimensions:{x:scene.dimensions?.sceneX,y:scene.dimensions?.sceneY,width:scene.dimensions?.sceneWidth,height:scene.dimensions?.sceneHeight}};
  // Stay below the existing bridge payload ceiling, retaining token positions first.
  while(JSON.stringify(payload).length>24000&&(walls.length||lights.length||tiles.length||tokens.length)){(walls.length?walls:lights.length?lights:tiles.length?tiles:tokens).pop();payload.partial=true;}
  return SessionSync.sendSessionEvent({eventType:'SCENE_SNAPSHOT',payload});
}
export function publicUsageEvent(message,worldId){
 if(!message?.id||message.blind!==false||!Array.isArray(message.whisper)||message.whisper.length||message.isContentVisible!==true||message.type!=='usage')return null;
 const activity=message.getAssociatedActivity?.(),item=message.item??activity?.item;
 if(!item||typeof item.name!=='string')return null;
 return {eventType:'COMBAT_ACTION',actorId:message.speakerActor?.id??message.speaker?.actor??null,actorName:message.speakerActor?.name??null,
  foundryEventId:worldId+'-usage-'+message.id,payload:{visibility:'public',action:item.type==='spell'?'spell':'usage',item_name:item.name.slice(0,100),scene_id:message.speaker?.scene??null,token_id:message.speaker?.token??null}};
}
// Sequencer 4.2.2 emits the CanvasEffect on create/ended. Capture only simple observed sprites.
// No sequence scripts, macros, sound, external files, masks or dynamic attachments are replayed.
export function sequencerMediaEvent(effect,started,worldId){
 const d=effect?.data,sprite=effect?.sprite;
 if(!d?._id||!d.sceneId||d.private||d.local||d.persist||d.attachTo?.active||d.stretchTo||d.moveTowards||d.masks?.length||(Array.isArray(d.users)&&d.users.length))return null;
 try{
  const src=sprite?.texture?.baseTexture?.resource?.source;
  const raw=src?.currentSrc||src?.src||d.file;const u=new URL(raw,location.origin+'/');
  if(typeof raw!=='string'||u.origin!==location.origin||!/\.(webm|png|jpe?g|webp|avif)$/i.test(u.pathname))return null;
  const p=position(effect.sourcePosition);
  if(!p||![sprite?.width,sprite?.height].every(v=>Number.isFinite(v)&&v>0&&v<=8192))return null;
  const duration_ms=Math.max(60,Math.min(30000,Date.now()-started));
  return {eventType:'SEQUENCER_EFFECT',foundryEventId:worldId+'-fx-'+d._id,occurredAt:new Date(started).toISOString(),
   payload:{scene_id:d.sceneId,effect_id:d._id,asset:u.pathname.slice(0,500),position:p,width:sprite.width,height:sprite.height,rotation:Number.isFinite(sprite.angle)?sprite.angle:0,duration_ms}};
 }catch{return null;}
}
export function registerReplayHandlers() {
 let timer=null,pending=null;const effects=new WeakMap();
 // Only the selected authenticated narrator records replicas of committed player actions.
 const canRecord=()=>game.user.isGM&&SessionSync.isNarrator&&SessionSync.activeSessionId;
 function queueSnapshot(scene){
  if(!canRecord()||!scene?.id||scene.id!==game.scenes?.active?.id)return;
  const context=SessionSync.replayContextId;if(!context)return;
  clearTimeout(timer);pending={scene,context};
  timer=setTimeout(()=>{const p=pending;pending=null;timer=null;if(p&&canRecord()&&SessionSync.replayContextId===p.context)void captureSceneSnapshot(p.scene);},350);
 }
 Hooks.on('nimrodTableChanged',()=>{clearTimeout(timer);timer=null;pending=null;});
 Hooks.on('updateScene',(scene,changes)=>{
  if(!canRecord())return;
  if(changes.active===true)void captureSceneSnapshot(scene);
  else if(['background','environment','darkness','grid'].some(k=>k in changes))queueSnapshot(scene);
 });
 Hooks.on('moveToken',(token,movement,_operation,user)=>{
  if(!canRecord())return;
  const event=movementEvent(token,movement,user?.id??null,game.world.id);
  if(event)void SessionSync.sendSessionEvent(event);
 });
 Hooks.on('createChatMessage',message=>{
  if(!canRecord())return;
  const event=publicRollEvent(message,game.world.id)??publicUsageEvent(message,game.world.id);
  if(event)void SessionSync.sendSessionEvent(event);
 });
 Hooks.on('createSequencerEffect',effect=>{if(canRecord()&&effect&&typeof effect==='object')effects.set(effect,{context:SessionSync.replayContextId,started:Date.now()});});
 Hooks.on('endedSequencerEffect',effect=>{const start=effects.get(effect);effects.delete(effect);if(!start||!canRecord()||start.context!==SessionSync.replayContextId)return;const event=sequencerMediaEvent(effect,start.started,game.world.id);if(event)void SessionSync.sendSessionEvent(event);});
 for(const doc of ['Wall','AmbientLight','Tile','Token'])for(const op of ['create','update','delete']){
  Hooks.on(op+doc,(document,changes)=>{
   if(op==='update'&&doc==='Token'&&!['rotation','texture','width','height','hidden','name','alpha'].some(k=>k in (changes??{})))return;
   queueSnapshot(document.parent);
  });
 }
 for(const op of ['create','update','delete'])Hooks.on(op+'ActiveEffect',()=>queueSnapshot(game.scenes?.active));
}
