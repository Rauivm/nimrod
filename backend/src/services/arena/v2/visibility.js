import {distance,elevation} from './geometry.js';
import {has} from './combat.js';
import {segmentBox} from './geometry.js';
export function samePlane(a,b){return Boolean(a.absent)===Boolean(b.absent);}
export function canSeePoint(actor,point,context){return canSee(actor,{position:point.position,elevation:point.elevation||0,absent:point.absent,conditions:[],effects:[],capabilities:{}},context);}
export function canSee(actor,target,context){
  if(samePlane(actor,target)&&actor.capabilities.blindsightRange>0&&distance(actor,target)<=actor.capabilities.blindsightRange)return true;
  if(!samePlane(actor,target)||has(actor,'blinded')||has(target,'invisible')&&!actor.effects.some(e=>e.seeInvisible))return false;
  const dx=target.position-actor.position,dy=elevation(target)-elevation(actor),length=dx*dx+dy*dy;
  for(const owner of context.actors||[])for(const e of owner.effects.filter(e=>(e.darkness||e.obscurity)&&Boolean(e.plane)===Boolean(actor.absent))){
    if(e.obscurity&&segmentBox(actor,target,e,e.obscurity.radius,e.obscurity.height))return false;
    if(!e.darkness||actor.capabilities.devilSight&&distance(actor,target)<=120)continue;
    const t=length?Math.max(0,Math.min(1,((e.position-actor.position)*dx+((e.elevation||0)-elevation(actor))*dy)/length)):0;
    if(Math.hypot(actor.position+dx*t-e.position,elevation(actor)+dy*t-(e.elevation||0))<e.darkness.radius)return false;
  }
  return true;
}
