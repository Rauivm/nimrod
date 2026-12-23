import { randomUUID } from 'node:crypto';
import { query, transaction } from '../../db/index.js';
import { arenaError } from './catalog.js';

export const usesFoundryCurrency = settings => settings.currencyMode === 'foundry-gp';
export const MAX_COINS = 1_000_000_000;
export function normalizeCurrency(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const result = {};
  for (const key of ['cp','sp','ep','gp','pp']) {
    const amount = value[key] ?? 0;
    if (!Number.isSafeInteger(amount) || amount < 0 || amount > MAX_COINS) return null;
    result[key] = amount;
  }
  return result;
}
export async function currencyState(db, character) {
  const pending = Number((await db.query("SELECT count(*) FROM arena_currency_operations WHERE character_id=$1 AND status IN ('pending','claimed')",[character.id])).rows[0].count);
  const worker = character.foundry_world_id && (await db.query("SELECT 1 FROM arena_currency_workers WHERE world_id=$1 AND seen_at>now()-interval '25 seconds'",[character.foundry_world_id])).rowCount > 0;
  return {currency:normalizeCurrency(character.foundry_currency),pending,connected:!!worker};
}
export async function requireCurrencyReady(db, character, fee) {
  const state=await currencyState(db,character);
  if (!state.currency || !character.foundry_actor_id || !character.foundry_world_id) throw arenaError('Sincronize a moeda da ficha pelo módulo Nimrod Sync atualizado.',409);
  if (state.pending) throw arenaError('Há uma cobrança, prêmio ou estorno aguardando confirmação no Foundry.',409);
  if (fee && !state.connected) throw arenaError('Abra o Foundry com um mestre associado ao Nimrod para confirmar a cobrança em PO.',409);
  if (fee && state.currency.gp < fee) throw arenaError('PO (gp) insuficientes na última sincronização. Confira a ficha e sincronize novamente.',409);
  return state;
}
export async function enqueueCurrency(db, matchId, characterId, kind, deltaGp) {
  if (!deltaGp) return;
  const c=(await db.query('SELECT foundry_actor_id,foundry_world_id FROM player_characters WHERE id=$1',[characterId])).rows[0];
  if (!c?.foundry_actor_id || !c.foundry_world_id) throw arenaError('Ficha sem origem Foundry para a operação em PO.',409);
  await db.query(`INSERT INTO arena_currency_operations(match_id,character_id,actor_id,world_id,kind,delta_gp)
    VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`,[matchId,characterId,c.foundry_actor_id,c.foundry_world_id,kind,deltaGp]);
}
export async function refundPaidEntry(db,matchId,characterId,amount) {
  const paid=(await db.query("SELECT 1 FROM arena_currency_operations WHERE match_id=$1 AND character_id=$2 AND kind='entry' AND status='applied'",[matchId,characterId])).rowCount;
  if (!paid || !amount) return;
  await db.query(`INSERT INTO arena_reward_ledger(match_id,character_id,kind,amount,status,details)
    VALUES($1,$2,'refund',$3,'pending','{"currency":"gp","destination":"foundry"}') ON CONFLICT DO NOTHING`,[matchId,characterId,amount]);
  await enqueueCurrency(db,matchId,characterId,'refund',amount);
}
const lock = db => db.query("SELECT pg_advisory_xact_lock(hashtext('nimrod-arena-currency'))");
export async function claimCurrency(identity,clientId) {
  return transaction(async db=> {
    await lock(db);
    await db.query(`INSERT INTO arena_currency_workers(world_id,user_id,client_id) VALUES($1,$2,$3)
      ON CONFLICT(world_id) DO UPDATE SET user_id=$2,client_id=$3,seen_at=now()`,[identity.worldId,identity.user.id,clientId]);
    const op=(await db.query(`SELECT o.* FROM arena_currency_operations o
      WHERE o.world_id=$1 AND o.status IN ('pending','claimed')
      AND (o.leased_until IS NULL OR o.leased_until<now() OR (o.client_id=$2 AND o.worker_id=$3))
      AND NOT EXISTS(SELECT 1 FROM arena_currency_operations older WHERE older.character_id=o.character_id
        AND older.sequence<o.sequence AND older.status IN ('pending','claimed'))
      ORDER BY o.sequence LIMIT 1 FOR UPDATE`,[identity.worldId,clientId,identity.user.id])).rows[0];
    if (!op) return {operation:null};
    const lease=op.client_id===clientId && op.worker_id===identity.user.id ? op.lease : randomUUID();
    const takeover=op.before_gp!=null && (op.client_id!==clientId || op.worker_id!==identity.user.id);
    const updated=(await db.query(`UPDATE arena_currency_operations SET status='claimed',lease=$2,client_id=$3,worker_id=$4,
      reconcile_only=reconcile_only OR $5,leased_until=now()+interval '45 seconds' WHERE id=$1 RETURNING *`,[op.id,lease || randomUUID(),clientId,identity.user.id,takeover])).rows[0];
    return {operation:publicOperation(updated)};
  });
}
function publicOperation(op) {
  return {id:op.id,sequence:Number(op.sequence),actorId:op.actor_id,worldId:op.world_id,kind:op.kind,
    deltaGp:op.delta_gp,beforeGp:op.before_gp==null?null:Number(op.before_gp),afterGp:op.after_gp==null?null:Number(op.after_gp),lease:op.lease,reconcileOnly:op.reconcile_only};
}
async function leasedOperation(db,identity,id,data) {
  const op=(await db.query('SELECT * FROM arena_currency_operations WHERE id=$1 FOR UPDATE',[id])).rows[0];
  if (!op || op.world_id!==identity.worldId || op.worker_id!==identity.user.id || op.client_id!==data.clientId || op.lease!==data.lease) throw arenaError('Operação ou concessão Foundry inválida.',409);
  return op;
}
export async function prepareCurrency(identity,id,data) {
  return transaction(async db=> {
    await lock(db);
    const op=await leasedOperation(db,identity,id,data);
    if (op.status!=='claimed') throw arenaError('Operação já concluída.',409);
    if (op.before_gp!=null) return publicOperation(op);
    const after=data.gp+op.delta_gp;
    if (after<0 || after>MAX_COINS) throw arenaError('Saldo de PO insuficiente ou fora do limite na ficha Foundry.',409);
    const updated=(await db.query('UPDATE arena_currency_operations SET before_gp=$2,after_gp=$3 WHERE id=$1 RETURNING *',[id,data.gp,after])).rows[0];
    return publicOperation(updated);
  });
}
export async function acknowledgeCurrency(identity,id,data) {
  return transaction(async db=> {
    await lock(db);
    const op=await leasedOperation(db,identity,id,data);
    if (op.status==='applied' || op.status==='rejected') return {status:op.status};
    if (data.result==='applied') {
      const marker=data.marker;
      if (!marker || marker.id!==op.id || marker.sequence!==Number(op.sequence) || op.before_gp==null
        || marker.beforeGp!==Number(op.before_gp) || marker.afterGp!==Number(op.after_gp)) throw arenaError('Comprovante de alteração em PO inválido.',409);
      const currency=normalizeCurrency(data.currency);
      if (!currency) throw arenaError('Moeda Foundry inválida.');
      await db.query("UPDATE arena_currency_operations SET status='applied',applied_at=now(),error=NULL WHERE id=$1",[id]);
      await db.query('UPDATE player_characters SET foundry_currency=$2,currency_synced_at=now() WHERE id=$1',[op.character_id,JSON.stringify(currency)]);
      await db.query("UPDATE arena_reward_ledger SET status='delivered' WHERE match_id=$1 AND character_id=$2 AND kind=$3",[op.match_id,op.character_id,op.kind]);
      const match=(await db.query('SELECT status FROM arena_matches WHERE id=$1',[op.match_id])).rows[0];
      if (op.kind==='entry' && match.status==='cancelled') await refundPaidEntry(db,op.match_id,op.character_id,-op.delta_gp);
    } else {
      await db.query("UPDATE arena_currency_operations SET status='rejected',error=$2 WHERE id=$1",[id,data.error || 'Moeda não alterada no Foundry.']);
      await db.query("UPDATE arena_reward_ledger SET status='failed',details=details || jsonb_build_object('error',$4::text) WHERE match_id=$1 AND character_id=$2 AND kind=$3",[op.match_id,op.character_id,op.kind,data.error || 'Moeda não alterada no Foundry.']);
    }
    return {status:data.result==='applied'?'applied':'rejected'};
  });
}
export async function currencyBlocking(db,matchId) {
  return (await db.query("SELECT 1 FROM arena_currency_operations WHERE match_id=$1 AND kind='entry' AND status<>'applied'",[matchId])).rowCount>0;
}
export async function rejectedPaymentMatches() {
  // Only payments never claimed can expire automatically. A lost response after
  // a Foundry write requires marker reconciliation, never a blind retry/refund.
  return (await query(`SELECT m.id FROM arena_matches m WHERE m.status='queued' AND
    EXISTS(SELECT 1 FROM arena_currency_operations o WHERE o.match_id=m.id AND o.kind='entry'
      AND (o.status='rejected' OR (o.status='pending' AND o.created_at<now()-interval '10 minutes')))
    ORDER BY m.created_at LIMIT 10`)).rows;
}
