// Record committed movement and public, evaluated dice. Never read chat HTML.
import { SessionSync } from './SessionSync.js';
const position = p => Number.isFinite(p?.x) && Number.isFinite(p?.y)
  ? { x:p.x, y:p.y, elevation:Number.isFinite(p.elevation)?p.elevation:0 } : null;
export function movementEvent(token, movement, userId, worldId) {
  const from=position(movement?.origin), to=position(token);
  if(!from || !to || !movement?.id || !token?.id || !token.parent?.id ||
     (from.x===to.x && from.y===to.y && from.elevation===to.elevation)) return null;
  return {eventType:'TOKEN_MOVED',actorId:token.actor?.id??null,actorName:token.actor?.name??token.name??null,
    foundryEventId:`${worldId}-move-${token.parent.id}-${token.id}-${movement.id}-${from.x},${from.y},${from.elevation}-${to.x},${to.y},${to.elevation}`,
    payload:{token_id:token.id,scene_id:token.parent.id,scene_name:token.parent.name,
      from,to,hidden:token.hidden!==false,...tokenVisual(token),foundry_user_id:userId}};
}
export function publicRollEvent(message,worldId) {
  // Fail closed: self/GM/blind whispers, unevaluated rolls and non-roll chat are excluded.
  if(!message?.id || !message.isRoll || message.blind!==false ||
     !Array.isArray(message.whisper) || message.whisper.length!==0 || message.isContentVisible!==true) return null;
  const rolls=Array.from(message.rolls??[]).filter(r=>Number.isFinite(r.total))
    .slice(0,20).map(r=>({formula:String(r.formula??'').slice(0,160),total:r.total}));
  if(!rolls.length)return null;
  const actor=message.speakerActor;
  return {eventType:'DICE_ROLLED',actorId:actor?.id??message.speaker?.actor??null,
    actorName:actor?.name??null,foundryEventId:`${worldId}-chat-roll-${message.id}`,
    payload:{visibility:'public',rolls}};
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
  if(!game.user.isGM || !SessionSync.activeSessionId || !scene?.id)return;
  const all=Array.from(scene.tokens??[]), tokens=all.slice(0,100).map(t=>({
    token_id:t.id,actor_name:String(t.actor?.name??t.name??'Token').slice(0,100),position:position(t),hidden:t.hidden!==false,...tokenVisual(t)
  })).filter(t=>t.token_id&&t.position);
  const sourceTiles=Array.from(scene.tiles??[]);
  const tiles=sourceTiles.slice(0,40).map(t=>({id:t.id,texture:localImage(t.texture?.src),x:t.x,y:t.y,width:t.width,height:t.height,rotation:t.rotation,sort:t.sort,hidden:t.hidden!==false})).filter(t=>t.id&&t.texture&&[t.x,t.y,t.width,t.height].every(Number.isFinite));
  const payload={scene_id:scene.id,scene_name:scene.name,tokens,tiles,partial:all.length>100||sourceTiles.length>40,background:localImage(scene.background?.src),dimensions:{x:scene.dimensions?.sceneX,y:scene.dimensions?.sceneY,width:scene.dimensions?.sceneWidth,height:scene.dimensions?.sceneHeight}};
  // Stay below the existing bridge payload ceiling, retaining token positions first.
  while(JSON.stringify(payload).length>24000&&(tiles.length||tokens.length)){(tiles.length?tiles:tokens).pop();payload.partial=true;}
  return SessionSync.sendSessionEvent({eventType:'SCENE_SNAPSHOT',payload});
}
export function registerReplayHandlers() {
  Hooks.on('updateScene',(scene,changes,_options,userId)=>{
    if(userId===game.user.id&&changes.active===true)void captureSceneSnapshot(scene);
  });
  // v13/v14 moveToken fires after the update, on all clients; only origin submits.
  Hooks.on('moveToken',(token,movement,_operation,user)=>{
    if(user?.id!==game.user.id || !SessionSync.activeSessionId)return;
    const event=movementEvent(token,movement,user.id,game.world.id);
    if(event)void SessionSync.sendSessionEvent(event);
  });
  Hooks.on('createChatMessage',(message,_options,userId)=>{
    if(userId!==game.user.id || !SessionSync.activeSessionId)return;
    const event=publicRollEvent(message,game.world.id);
    if(event)void SessionSync.sendSessionEvent(event);
  });
}
