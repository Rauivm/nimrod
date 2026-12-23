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
  let running=false,lastError='';
  const canWrite=()=>game.user?.isGM && game.user.active && game.socket?.connected!==false
    && (game.users.activeGM?.id ?? game.users.filter(u=>u.isGM && u.active).sort((a,b)=>a.id.localeCompare(b.id))[0]?.id)===game.user.id;
  const tick=async()=> {
    const link=currencyIdentity();
    if(running)return;
    if(!link?.token){onStatus({state:'unlinked',message:'Mestre não associado.'});return;}
    if(!canWrite()){
      const disconnected=!game.user?.active || game.socket?.connected===false;
      onStatus({state:disconnected?'disconnected':'waiting',message:disconnected?'Foundry desconectado.':'Aguardando o mestre ativo para confirmar a moeda.'});return;
    }
    const base=String(game.settings.get('nimrod-sync','bridgeUrl') || '').replace(/\/$/,'');
    if(!base){onStatus({state:'error',message:'Configure a Bridge URL no Nimrod Sync.'});return;}
    running=true;
    const request=async(path,body)=> {
      const response=await fetch(`${base}/arena/currency${path}`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${link.token}`},body:JSON.stringify(body),signal:AbortSignal.timeout(20_000)});
      const data=await response.json();
      if(!response.ok) throw Object.assign(new Error(data.error || `HTTP ${response.status}`),{status:response.status});
      return data;
    };
    try {
      for(let i=0;i<10 && canWrite();i++) {
        const {operation}=await request('/claim',{clientId});
        if(!operation) break;
        if(operation.worldId!==game.world.id) throw new Error('Operação destinada a outro mundo.');
        const actor=game.actors.get(operation.actorId);
        await applyCurrencyOperation(operation,{actor,request,clientId,canWrite});
        if(actor) collect(actor);
      }
      lastError='';
      onStatus({state:'connected',message:'Conectado. Cobranças, prêmios e estornos são confirmados neste mundo.'});
    } catch(error) {
      if(error.message!==lastError) console.warn('[nimrod-sync] Moeda da Arena pendente:',error.message);
      lastError=error.message;
      onStatus({state:'error',message:`Conexão pendente: ${error.message}`});
    } finally { running=false; }
  };
  const timer=setInterval(tick,5_000);
  void tick();
  return ()=>clearInterval(timer);
}
