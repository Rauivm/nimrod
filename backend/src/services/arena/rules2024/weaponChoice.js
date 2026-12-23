import {WEAPONS_2024,isMelee,ammunitionType} from './equipment.js';
import {distance,speed,canFly} from './combat.js';

// Only the GM-confirmed arsenal is available. Choosing a legal attack during
// combat does not invent character-building choices or weapon mastery training.
export function chooseWeapon2024({actor,target,...context}){
  const dist=distance(actor,target),height=Math.abs((actor.elevation||0)-(target.elevation||0));
  const options=actor.arsenal.map(id=>{
    if(id!=='unarmed'&&!(actor.weaponQuantities[id]>0))return null;
    const spec=WEAPONS_2024[id],thrown=isMelee(id)&&spec[3].includes('thrown')&&(height>5||dist>speed(actor)+5),ranged=!isMelee(id)||thrown;
    if(id==='torch'||actor.shield&&spec[3].includes('twoHanded'))return null;
    if(spec[3].includes('ammunition')&&!(actor.ammunitionPools[ammunitionType(id)]>0)||thrown&&!(actor.ammunitionPools[`weapon:${id}`]>0))return null;
    const reach=spec[3].includes('reach')?10:5,reachable=ranged?dist<=spec[6]+speed(actor):(height<=reach||canFly(actor))&&dist<=speed(actor)+reach;
    if(!reachable)return null;
    const mod=isMelee(id)?Math.floor((actor.abilities.str-10)/2):Math.floor((actor.abilities.dex-10)/2),score=spec[0]*(spec[1]+1)/2+(spec[7]||0)+mod;
    return {id,thrown,score:score-(ranged&&dist>spec[5]?4:0)};
  }).filter(Boolean).sort((a,b)=>b.score-a.score||actor.arsenal.indexOf(a.id)-actor.arsenal.indexOf(b.id));
  const current=options.find(o=>o.id===actor.weapon),best=current||options[0];if(!best)return;
  if(best.id!==actor.weapon){
    if(actor.weapon!=='unarmed'&&!actor.weaponStowed){
      if(actor.objectInteraction<1)return;actor.objectInteraction--;context.emit({type:'weapon-stowed',actor:actor.slot,weapon:actor.weapon});
    }
    actor.weapon=best.id;actor.weaponStowed=best.id!=='unarmed';
    const spec=WEAPONS_2024[best.id];actor.twoHanded=!best.thrown&&(spec[3].includes('twoHanded')||!!spec[4]&&!actor.shield&&!actor.offhand);
    context.emit({type:'weapon-selected',actor:actor.slot,weapon:best.id,thrown:best.thrown});
  }
  actor.thrownMode=best.thrown;if(best.thrown)actor.twoHanded=false;
}
export function readyAttackWeapon2024({actor,attackAction,emit}){
  if(actor.form)return actor.weapon;
  if(actor.weapon!=='unarmed'&&!(actor.weaponQuantities[actor.weapon]>0))return 'unarmed';
  if(!actor.weaponStowed)return actor.weapon;
  if(attackAction){actor.weaponStowed=false;emit({type:'weapon-readied',actor:actor.slot,weapon:actor.weapon,asPartOf:'attack-action'});return actor.weapon;}
  return 'unarmed';
}
