import { recordRanking } from './rankingService.js';
import { usesFoundryCurrency, enqueueCurrency, refundPaidEntry } from './currencyService.js';
import {REGULATION_RULES} from './regulation/constants.js';

export async function ledger(client, matchId, characterId, kind, amount, status='delivered', details={}) {
  return client.query(`INSERT INTO arena_reward_ledger(match_id,character_id,kind,amount,status,details)
    VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING id`,[matchId,characterId,kind,amount,status,JSON.stringify(details)]);
}

export async function settleParticipant(client, match, p, result, cancelled=false) {
  if(match.request_data?.mode==='competitive')return;
  if(match.rules_version===REGULATION_RULES)return;
  if (!p.character_id) return; // NPCs never own an economy or a public ranking.
  const outcome=cancelled ? 'cancelled' : result.winner===null ? 'draw' : result.winner===p.slot ? 'win' : 'loss';
  if (outcome==='draw' || cancelled) {
    if(usesFoundryCurrency(match.settings)) await refundPaidEntry(client,match.id,p.character_id,p.entry_gold);
    else {
      const entry=await ledger(client,match.id,p.character_id,'refund',p.entry_gold);
      if (entry.rowCount) await client.query('UPDATE player_characters SET gold=gold+$1 WHERE id=$2',[p.entry_gold,p.character_id]);
    }
  }
  if (cancelled || !p.ranked || !match.ranked) return;
  const config=match.settings;
  if (outcome==='win') {
    const foundry=usesFoundryCurrency(config);
    const entry=await ledger(client,match.id,p.character_id,'win-gold',config.winGold,foundry && config.winGold?'pending':'delivered',foundry?{currency:'gp',destination:'foundry'}:{});
    if (entry.rowCount) {
      if(foundry) await enqueueCurrency(client,match.id,p.character_id,'win-gold',config.winGold);
      else await client.query('UPDATE player_characters SET gold=gold+$1 WHERE id=$2',[config.winGold,p.character_id]);
    }
    if (config.winXp) await ledger(client,match.id,p.character_id,'win-xp',config.winXp,'pending',{reason:'Entrega idempotente ao Foundry indisponível.'});
    for (const [index,item] of config.items.entries()) await ledger(client,match.id,p.character_id,`item-${index}`,item.quantity,'pending',{...item,reason:'Entrega ao inventário Foundry pendente.'});
  }
  const reputation=outcome==='win' ? config.winReputation : outcome==='loss' ? -config.lossReputation : 0;
  const entry=await ledger(client,match.id,p.character_id,'reputation',reputation);
  if (entry.rowCount) await client.query('UPDATE arena_combatants SET reputation=reputation+$1 WHERE character_id=$2',[reputation,p.character_id]);
  await recordRanking(client,match,p,outcome);
}
