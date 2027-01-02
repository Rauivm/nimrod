// A selection exists only after authenticated confirmation in this client.
// Pending entries contain no tokens, never go to disk and never change destination.
const MODULE_ID='nimrod-session';
const TTL=15*60*1000;
const MAX=80;
function setting(key) {
  for (const module of [MODULE_ID,'nimrod-bridge']) {
    try { const value=game.settings.get(module,key); if(value)return value; } catch { /* optional module */ }
  }
}

export class SessionSync {
  static #context=null;
  static #sent=new Set();
  static #pending=new Map();
  static #timer;
  static #problem='';
  static get enabled(){return Boolean(setting('syncEnabled'));}
  static get baseUrl(){
    try{const url=String(game.settings.get('nimrod-sync','bridgeUrl')||'').trim().replace(/\/$/,'');return url?url+'/mission':'';}catch{return '';}
  }
  static get apiKey(){return setting('nimrodApiKey');}
  static get activeSessionId(){return this.#context?.sessionId || '';}
  static get isNarrator(){return this.#context?.narrator===true;}
  static get replayContextId(){return this.#context?.contextId??null;}
  static setContext(context){
    this.#context=context ? Object.freeze({...context}) : null;
    this.#problem='';
    this.retry();
  }
  static clearSentCache(){this.#sent.clear();}
  static status(){
    const here=[...this.#pending.values()].filter(item=>item.contextId===this.#context?.contextId);
    return {enabled:this.enabled,url:this.baseUrl,hasApiKey:!!this.apiKey,activeSessionId:this.activeSessionId,
      sentCount:this.#sent.size,pending:here.length,retryable:here.filter(item=>!item.blocked).length,otherPending:this.#pending.size-here.length,problem:this.#problem};
  }
  static #warn(message){
    if(this.#problem!==message)globalThis.ui?.notifications?.warn?.('Nimrod · '+message);
    this.#problem=message;
  }
  static async ping(){
    if(!this.baseUrl)return false;
    try { const response=await fetch(this.baseUrl+'/health');return response.ok && (await response.json()).status==='ok'; }
    catch{return false;}
  }
  static #schedule(){
    if(!this.#pending.size){
      clearTimeout(this.#timer);
      this.#timer=null;
    } else if(!this.#timer){
      this.#timer=setTimeout(()=>{this.#timer=null;void this.retry();},15000);
    }
  }
  static retry(){
    const jobs=[];
    for(const [id,item] of this.#pending){
      if(Date.now()-item.at>=TTL){
        this.#pending.delete(id);
        this.#warn('Registro pendente expirou. Confira o histórico antes de continuar.');
      }else if(!item.busy && !item.blocked && item.contextId===this.#context?.contextId){
        jobs.push(this.#deliver(id,item));
      }
    }
    this.#schedule();
    return Promise.all(jobs);
  }
  static async #deliver(id,item){
    const context=this.#context;
    if(!this.enabled || !context || item.busy || item.contextId!==context.contextId)return null;
    item.busy=true;
    try {
      let identity=game.settings.get('nimrod-bridge','missionIdentity');
      if(!identity?.token&&game.user.isGM)try{identity=game.settings.get('nimrod-sync','currencyIdentity');}catch{}
      if(!this.baseUrl || !identity?.token || identity.worldId!==game.world.id ||
         identity.foundryUserId!==game.user.id || identity.userId!==item.userId ||
         context.worldId!==game.world.id || item.base!==this.baseUrl) {
        this.#warn('Confira a associação e a URL da ponte de sincronização.');
        return null;
      }
      const res=await fetch(item.url,{method:'POST',headers:{'Content-Type':'application/json',
        Authorization:'Bearer '+identity.token},body:item.json,
        keepalive:item.json.length<16000,signal:AbortSignal.timeout(15000)});
      const data=await res.json().catch(()=>null);
      const duplicate=res.status===409 && data?.duplicate===true && data.code==='EVENT_ALREADY_RECORDED';
      if((res.ok || duplicate) && data?.foundryEventId===id && data.sessionId===item.sessionId){
        this.#pending.delete(id);
        this.#sent.add(id);
        if(this.#sent.size>500)this.#sent.delete(this.#sent.values().next().value);
        if(!this.#pending.size)this.#problem='';
        return data;
      }
      if(res.status===429 || res.status>=500)throw new Error('temporary');
      item.blocked=true;
      if(this.#context?.contextId===item.contextId)this.#warn('Envio recusado ('+res.status+'). Confira a sessão e o vínculo. Nenhum evento foi redirecionado.');
      return null;
    }catch{
      if(this.#context?.contextId===item.contextId)this.#warn('Sem resposta. Nova tentativa em 15 segundos nesta mesa.');
      return null;
    }finally{item.busy=false;this.#schedule();}
  }
  static async #send(kind,payload){
    const c=this.#context;
    if(!this.enabled || !c)return null;
    if(!c.narrator && (!c.actorId || payload.actorId!==c.actorId))return null;
    const id=c.contextId+':'+(payload.foundryEventId || crypto.randomUUID());
    if(this.#sent.has(id) || this.#pending.has(id))return null;
    const {sessionId,worldId,missionId,contextId}=c;
    const json=JSON.stringify({...payload,worldId,missionId,contextId,foundryEventId:id,occurredAt:payload.occurredAt ?? new Date().toISOString()});
    if(this.#pending.size>=MAX || json.length>32768){
      this.#warn('Limite da fila atingido. Registro não enviado. Confira a auditoria.');
      return null;
    }
    const item={sessionId,contextId,userId:c.userId,at:Date.now(),json,base:this.baseUrl,url:this.baseUrl+'/sessions/'+sessionId+'/'+kind};
    this.#pending.set(id,item);
    this.#schedule();
    return this.#deliver(id,item);
  }
  static sendEvent(payload){
    if(!payload.actorId)return null;
    return this.#send('events',{...payload,source:'foundry'});
  }
  static sendSessionEvent(payload){
    if(!payload.eventType)return null;
    return this.#send('session-events',payload);
  }
}
