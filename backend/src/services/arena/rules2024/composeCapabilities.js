// Composition is per operation, not object spread. In particular, Fighter /
// Monk / caster hooks and resources must coexist without granting a second BA.
const sums=new Set(['speed','damageBonus','checkBonus','saveBonus','spellDamageBonus','weaponAttackBonus','checkAdjustment','saveAdjustment','attackAdjustment','damageRollReduction','incomingAttackAdjustment','opposingCheckAdjustment']);
const ors=new Set(['evasion','attackAdvantage','incomingAdvantage','incomingDisadvantage','saveAdvantage','checkAdvantage','conditionSuppressed','conditionImmune','resistance','ignoreConcentrationDamage']);
const arrays=new Set(['hitDice','extraDamagePackets']);
const events=new Set(['onInitiative','beforeAction','beforeAttackAction','onAttackRollResolved','afterSuccessfulAttack','afterAttack','afterDamage','afterEffectAdded','onHit','afterWeaponAttack','onKnockoutTarget','onOtherTurnStart','onIncapacitated','afterCast','alterSpellDice','onForcedSave']);
const first=new Set(['action','bonusAction','closeRange','attackStep','beforeDamage','failedSaveReroll']);
export function composeCapabilities2024(parts){
  const c={};
  for(const key of new Set(parts.flatMap(p=>Object.keys(p)))){
    const values=parts.map(p=>p[key]).filter(v=>v!=null),functions=values.filter(v=>typeof v==='function');
    if(['turnStart','turnEnd','additionalSaves'].includes(key))c[key]=values.flat();
    else if(sums.has(key))c[key]=(...args)=>functions.reduce((n,f)=>n+(f(...args)||0),0);
    else if(ors.has(key))c[key]=(...args)=>values.some(v=>typeof v==='function'?!!v(...args):!!v);
    else if(['initiativeAdvantage','extraFirstTurn','elusive'].includes(key))c[key]=values.some(Boolean);
    else if(arrays.has(key))c[key]=(...args)=>functions.flatMap(f=>f(...args)||[]);
    else if(events.has(key))c[key]=(...args)=>{for(const f of functions)f(...args);};
    else if(first.has(key))c[key]=(...args)=>{for(const f of functions){const result=f(...args);if(result)return result;}return key==='attackStep'?undefined:false;};
    else if(['minimumCheck','minimumCheckTotal'].includes(key))c[key]=(...args)=>Math.max(0,...functions.map(f=>f(...args)||0));
    else if(['beforeD20','beforeIncomingD20'].includes(key))c[key]=(...args)=>Object.assign({},...functions.map(f=>f(...args)||{}));
    else if(key==='afterD20')c[key]=(...args)=>{for(const f of functions){const changed=f(...args);if(changed)return changed;}};
    else c[key]=values.at(-1);
  }
  return c;
}
