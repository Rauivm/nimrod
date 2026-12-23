// A hook's event arguments are not the combat context. Passing them into a
// second operation could turn saving-throw damage into an attack, replace its
// target, or leak the previous hit into a new roll. Keep runtime extensions
// (dice, turn IDs, spell cast IDs, geometry, callbacks), not event descriptors.
const eventKeys=new Set(['actor','target','attacker','creature','attack','weapon','weaponSpec','critical','hit','natural','ability','bonus','offhand','damage','amount','source','packets','resolved','ranged','entry','spec','tag','healing','condition','reason','dc','total','advantage','disadvantage','rolls','rolled','previousHp','rawLoss','getDc']);
export const combatContext2024=context=>Object.fromEntries(Object.entries(context).filter(([key])=>!eventKeys.has(key)));
