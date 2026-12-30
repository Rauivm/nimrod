import { currencyIdentity } from './currencyIdentity.js';
// PO are the existing gp field. Other denominations are never converted or overwritten.
const MAX_COINS=1_000_000_000;
function wallet(actor) {
  const result={};
  for(const key of ['cp','sp','ep','gp','pp']) {
    const value=actor.system?.currency?.[key] ?? 0;
    if(!Number.isSafeInteger(value) || value<0 || value>MAX_COINS) throw new Error('Moeda da ficha fora do formato suportado.');
    result[key]=value;
  }
  return result;
}
function reject(message) { return Object.assign(new Error(message),{definite:true}); }

// One native document update stores the absolute gp target and the receipt.
// A repeated delivery reads the receipt instead of applying the delta again.
export async function applyCurrencyOperation(operation,{actor,request,clientId,canWrite=()=>true}) {
  const context={clientId,lease:operation.lease};
  const acknowledge=receipt=>request(`/${operation.id}/ack`,{...context,...receipt});
  let attempted=false;
  try {
    if(!actor || actor.type!=='character') throw reject('Personagem Foundry não encontrado.');
    let marker=actor.flags?.['nimrod-sync']?.arenaCurrency;
    if(marker?.id===operation.id) {
      return acknowledge({result:'applied',marker,currency:wallet(actor)});
    }
    if(operation.reconcileOnly) throw new Error('Operação interrompida sem comprovante na ficha; o mestre precisa revisar antes de continuar.');
    if(marker?.sequence>=operation.sequence) throw reject('Sequência de moeda divergente; revisão do mestre necessária.');
    const before=wallet(actor);
    let plan;
    try { plan=await request(`/${operation.id}/prepare`,{...context,gp:before.gp}); }
    catch(error) { if((error.status ?? error.statusCode)===409 && /Saldo de PO/.test(error.message)) throw reject(error.message); throw error; }
    if(plan.id!==operation.id || plan.sequence!==operation.sequence || !Number.isSafeInteger(plan.beforeGp)
      || !Number.isSafeInteger(plan.afterGp) || plan.afterGp<0 || plan.afterGp>MAX_COINS || plan.afterGp!==plan.beforeGp+operation.deltaGp) throw reject('Plano de moeda inválido.');
    if(!canWrite()) throw new Error('Mestre desconectado ou substituído antes da confirmação.');
    marker=actor.flags?.['nimrod-sync']?.arenaCurrency;
    if(marker?.id===operation.id) return acknowledge({result:'applied',marker,currency:wallet(actor)});
    if(marker?.sequence>=operation.sequence || wallet(actor).gp!==plan.beforeGp) throw reject('As PO da ficha mudaram durante a cobrança; nenhuma alteração foi aplicada.');
    const receipt={id:operation.id,sequence:operation.sequence,beforeGp:plan.beforeGp,afterGp:plan.afterGp};
    attempted=true;
    await actor.update({'system.currency.gp':plan.afterGp,'flags.nimrod-sync.arenaCurrency':receipt});
    const saved=actor.flags?.['nimrod-sync']?.arenaCurrency;
    if(saved?.id!==operation.id) throw new Error('Confirmação Foundry pendente; aguarde reconciliação.');
    return acknowledge({result:'applied',marker:saved,currency:wallet(actor)});
  } catch(error) {
    // Once a write was attempted its outcome may be unknown. Retry with the
    // persisted receipt, never report rejection or charge a second delta.
    if(!attempted && error.definite) return acknowledge({result:'rejected',error:error.message.slice(0,200)});
    throw error;
  }
}

export function startCurrencyWorker({collect=()=>{},onStatus=()=>{}}={}) {
  const clientId=crypto.randomUUID();
  let running=false,lastError='',rejected=null,inactive=false;
  let current=null,retryAt=0,failures=0;
  const same=(a,b)=>Boolean(a&&b&&a.token===b.token&&a.worldId===b.worldId
    && a.foundryUserId===b.foundryUserId&&a.base===b.base);
  const credential=()=>{
    const link=currencyIdentity();
    if(!link?.token)return null;
    const base=String(game.settings.get('nimrod-sync','bridgeUrl') || '').replace(/\/$/,'');
    return {...link,base};
  };
  const canWrite=()=>game.user?.isGM && game.user.active && game.socket?.connected!==false
    && (game.users.activeGM?.id ?? game.users.filter(u=>u.isGM && u.active).sort((a,b)=>a.id.localeCompare(b.id))[0]?.id)===game.user.id;
  const tick=async()=> {
    if(running||inactive)return;
    const link=credential();
    if(!link){current=null;rejected=null;retryAt=0;failures=0;onStatus({state:'unlinked',message:'Mestre não associado.'});return;}
    if(!same(current,link)){
      current=link;rejected=null;retryAt=0;failures=0;lastError='';
    }
    // A 401/403 is not a transient failure. Do not keep submitting the
    // same rejected credential; leave all balances and receipts untouched.
    // A fresh association (new token) resumes polling without reloading Foundry.
    if(same(rejected,link))return;
    if(!canWrite()){
      const disconnected=!game.user?.active || game.socket?.connected===false;
      onStatus({state:disconnected?'disconnected':'waiting',message:disconnected?'Foundry desconectado.':'Aguardando o mestre ativo para confirmar a moeda.'});return;
    }
    if(!link.base){onStatus({state:'error',message:'Configure a Bridge URL no Nimrod Sync.'});return;}
    if(Date.now()<retryAt)return;
    running=true;
    const canContinue=()=>!inactive && canWrite() && same(credential(),link);
    const request=async(path,body)=> {
      const response=await fetch(`${link.base}/arena/currency${path}`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${link.token}`},body:JSON.stringify(body),signal:AbortSignal.timeout(20_000)});
      const data=await response.json().catch(()=>null);
      if(!response.ok)throw Object.assign(new Error(data?.error || `HTTP ${response.status}`),{status:response.status});
      if(!data||typeof data!=='object')throw new Error('Resposta inválida da ponte Foundry.');
      return data;
    };
    try {
      for(let i=0;i<10 && canContinue();i++) {
        const {operation}=await request('/claim',{clientId});
        if(!operation||!canContinue())break;
        if(operation.worldId!==game.world.id)throw new Error('Operação destinada a outro mundo.');
        const actor=game.actors.get(operation.actorId);
        await applyCurrencyOperation(operation,{actor,request,clientId,canWrite:canContinue});
        if(actor)collect(actor);
      }
      if(canContinue()){
        lastError='';failures=0;retryAt=0;
        onStatus({state:'connected',message:'Conectado. Cobranças, prêmios e estornos são confirmados neste mundo.'});
      }
    } catch(error) {
      // Do not report a rejection for a token that was replaced while the old request was in flight.
      if(inactive||!same(credential(),link))return;
      if(error.status===401||error.status===403){
        rejected=link;
        lastError='';failures=0;retryAt=0;
        const message=error.status===401
          ? 'Associação expirada ou inválida. No painel da moeda, inicie e conclua uma nova associação.'
          : 'A conta não tem permissão para confirmar moeda. Verifique o perfil de mestre e associe novamente.';
        console.warn('[nimrod-sync] Moeda da Arena pausada por autenticação:',error.status);
        onStatus({state:'unlinked',message});
        return;
      }
      if(error.message!==lastError)console.warn('[nimrod-sync] Moeda da Arena pendente:',error.message);
      lastError=error.message;
      // Space transient retries progressively; no infinite high-frequency flood.
      failures++;
      retryAt=Date.now()+Math.min(60_000,5_000*2**Math.min(failures-1,4));
      onStatus({state:'error',message:`Conexão pendente: ${error.message}`});
    } finally { running=false; }
  };
  const timer=setInterval(tick,5_000);
  void tick();
  return ()=>{inactive=true;clearInterval(timer);};
}
