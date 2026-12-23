export const isSlowed=actor=>actor.effects.some(e=>e.slow);
export const oneOption=actor=>actor.effects.some(e=>e.oneOption2024);
export const canUseAction=(actor,context)=>actor.action>0&&(!isSlowed(actor)||actor.spentBonusTurn!==context.turnId)&&(!oneOption(actor)||!actor.movementSpent&&actor.spentBonusTurn!==context.turnId);
export const canUseBonus=(actor,context)=>actor.bonus>0&&(!isSlowed(actor)||actor.spentActionTurn!==context.turnId)&&(!oneOption(actor)||!actor.movementSpent&&actor.spentActionTurn!==context.turnId);
export function spendBudget(actor,key,context){actor[key]--;if(key==='action')actor.spentActionTurn=context.turnId;if(key==='bonus')actor.spentBonusTurn=context.turnId;actor.capabilities.afterBudgetSpent?.({actor,key,...context});}
export function spendAttack(actor,context){
  if(context.activeSlot!=null&&context.activeSlot!==actor.slot)return true;
  if(isSlowed(actor)&&(actor.attacksThisTurn||0)>=1)return false;
  actor.attacksThisTurn=(actor.attacksThisTurn||0)+1;return true;
}
