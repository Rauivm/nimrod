import { eligibleProfile,sourceHash } from './characterAdapter.js';
import { arenaError } from './catalog.js';
import { usesFoundryCurrency, requireCurrencyReady } from './currencyService.js';
import {validateCombatProfile,compatibleEditions} from './profileValidation.js';
import {randomNpcOrder} from './npcSelection.js';

export async function usedQuota(client,id) {
  return Number((await client.query(`SELECT count(*) FROM arena_participants p JOIN arena_matches m ON m.id=p.match_id
    WHERE p.character_id=$1 AND p.ranked AND m.status<>'cancelled' AND m.created_at>now()-interval '24 hours'`,[id])).rows[0].count);
}
export async function findOpponent(client, character, ranked, config,ownProfile={}) {
  // Registration transaction holds the matchmaking advisory lock. All PC locks
  // below are taken only inside that short serialized transaction, never during simulation.
  const candidates=(await client.query(`SELECT pc.*,r.strategy,a.profile,a.source_hash,a.validation,a.selection
    FROM arena_registrations r JOIN player_characters pc ON pc.id=r.character_id
    JOIN arena_combatants a ON a.character_id=pc.id
    WHERE r.active AND r.settings_hash=$3 AND r.owner_id=pc.user_id AND pc.user_id<>$1 AND pc.level=$2
      AND pc.active AND NOT pc.retired AND NOT COALESCE(pc.dead,FALSE)
      AND NOT EXISTS(SELECT 1 FROM arena_participants p WHERE p.character_id=pc.id AND p.active)
    ORDER BY r.updated_at,pc.id FOR UPDATE OF pc,r`,[character.user_id,character.level,sourceHash(config)])).rows;
  for (const c of candidates) {
    try {
      const profile=eligibleProfile(c,c);
      if(!compatibleEditions(profile,ownProfile))continue;
      if (ranked && await usedQuota(client,c.id)>=config.dailyLimit) continue;
      if(usesFoundryCurrency(config)) await requireCurrencyReady(client,c,ranked?config.entryGold:0);
      else if(ranked && c.gold<config.entryGold) continue;
      return { character:c, snapshot:{profile,strategy:c.strategy,characterId:c.id,portrait:c.portrait_img} };
    } catch(error) { if (!error.statusCode) throw error; }
  }
  const npcs=(await client.query(`SELECT * FROM arena_npcs WHERE active AND $2=ANY(categories) AND 'free'=ANY(modes) AND (profile->>'level')::int=$1 ORDER BY updated_at,id`,[character.level,Math.ceil(character.level/2)])).rows;
  for(const npc of await randomNpcOrder(client,character.id,npcs)) {
    try { const profile=validateCombatProfile(npc.profile);if(!compatibleEditions(profile,ownProfile))continue;return {npc, snapshot:{profile,strategy:npc.strategy,npcId:npc.id,isLegendaryNpc:Boolean(npc.is_legendary),image:npc.image_id?{kind:'media',id:npc.image_id}:{kind:'builtin',key:'gladiator-v1'}}}; }
    catch(error) { if(!error.statusCode) throw error; }
  }
  throw arenaError('Nenhum adversário elegível. Aguarde um jogador inscrito ou um NPC aprovado pelo GM.',409);
}
