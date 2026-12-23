import {randomUUID} from 'node:crypto';
import {arenaError} from './catalog.js';
import {secureSeed} from './dice.js';
import {matchEngineVersion,matchRulesVersion} from './profileValidation.js';
import {usedQuota} from './matchmakingService.js';
import {usesFoundryCurrency,requireCurrencyReady,enqueueCurrency} from './currencyService.js';
import {ledger} from './rewardService.js';
import {reserveCharacterImage} from './mediaService.js';
import {competitiveEngineVersion} from './competitive/versions.js';

// Shared submission for Free Arena and tournament brackets. The caller holds
// the transaction and validates consent/ownership/source; all modes use these
// same immutable snapshots, currency operations, participant locks and worker.
export async function submitPreparedMatch(db,{requesterId,requestKey,requestData,participants,ranked,settings}){
  await db.query("SELECT pg_advisory_xact_lock(hashtext('nimrod-arena-matchmaking'))");
  if(participants.length!==2)throw arenaError('Dois participantes obrigatórios.');
  for(const p of participants){
    if(p.character){
      if((await db.query('SELECT 1 FROM arena_participants WHERE character_id=$1 AND active',[p.character.id])).rowCount)throw arenaError('Personagem já possui uma disputa em andamento.',409);
      if(ranked&&await usedQuota(db,p.character.id)>=settings.dailyLimit)throw arenaError('Limite móvel de 24 horas atingido.',409);
      p.snapshot.image=await reserveCharacterImage(db,p.character);
    }
  }
  const snapshots=participants.map(p=>p.snapshot),level=snapshots[0].profile.level;
  const competitive=requestData?.mode==='competitive'&&settings.competitive?.algorithm==='nimrod-competitive-1.0.0';
  if(!competitive&&(await db.query('SELECT 1 FROM arena_competitive_queue WHERE owner_id=$1 AND request_key=$2',[requesterId,requestKey])).rowCount)throw arenaError('Chave reservada por uma busca competitiva.',409);
  if(competitive&&(ranked||snapshots.some(s=>s.profile.rules!==snapshots[0].profile.rules)||Math.abs(snapshots[1].profile.level-level)>5))throw arenaError('Confronto competitivo incompatível.',409);
  const regulation=snapshots.every(s=>s.profile.format===4);
  if(regulation&&(ranked||snapshots.some(s=>s.profile.policyHash!==settings.arenaRegulation?.policyHash)||[settings.entryGold,settings.winGold,settings.winXp,settings.winReputation,settings.lossReputation].some(n=>n!==0)||settings.items.length))throw arenaError('O regulamento padronizado não usa ranking oficial nem operações econômicas.');
  if(!competitive&&!requestData?.allowTierPairing&&snapshots[1].profile.level!==level)throw arenaError('Pareamento exige o mesmo nível exato.',409);
  if(!competitive)for(const p of participants.filter(p=>p.character))if((await db.query("SELECT 1 FROM arena_competitive_queue WHERE character_id=$1 AND status='waiting'",[p.character.id])).rowCount)throw arenaError('Cancele a busca competitiva antes de entrar em outra disputa.',409);
  const id=randomUUID();
  const match=(await db.query(`INSERT INTO arena_matches(id,requester_id,request_key,request_data,season_id,level,ranked,engine_version,rules_version,seed,snapshots,settings)
    VALUES($1,$2,$3,$4,'mvp',$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
    [id,requesterId,requestKey,JSON.stringify(requestData),level,ranked,competitive?competitiveEngineVersion(snapshots):matchEngineVersion(snapshots),matchRulesVersion(snapshots),secureSeed(),JSON.stringify(snapshots),JSON.stringify(settings)])).rows[0];
  for(const [slot,p]of participants.entries()){
    const fee=p.character&&ranked?settings.entryGold:0;
    if(p.character&&!regulation&&!competitive){
      if(usesFoundryCurrency(settings)){
        await requireCurrencyReady(db,p.character,fee);
        await ledger(db,id,p.character.id,'entry',-fee,fee?'pending':'delivered',{currency:'gp',destination:'foundry'});
        await enqueueCurrency(db,id,p.character.id,'entry',-fee);
      }else{
        const debit=await db.query('UPDATE player_characters SET gold=gold-$1 WHERE id=$2 AND gold>=$1 RETURNING id',[fee,p.character.id]);
        if(!debit.rowCount)throw arenaError('Saldo de Gold Nimrod insuficiente.',409);
        await ledger(db,id,p.character.id,'entry',-fee);
      }
    }
    await db.query(`INSERT INTO arena_participants(match_id,slot,character_id,npc_id,owner_id,ranked,entry_gold)
      VALUES($1,$2,$3,$4,$5,$6,$7)`,[id,slot,p.character?.id??null,p.npc?.id??null,p.character?.user_id??null,!!p.character&&ranked,fee]);
  }
  return match;
}
