export const elevation=a=>a.elevation||0;
export const distance=(a,b)=>Math.hypot(a.position-b.position,elevation(a)-elevation(b));
export const canFly=a=>!!a.capabilities.flySpeed?.(a)||a.effects.some(e=>e.flySpeed>0);
export function segmentCircle(a,b,center,radius){
  const dx=b.position-a.position,dy=elevation(b)-elevation(a),x=a.position-center.position,y=elevation(a)-elevation(center),length=dx*dx+dy*dy;
  if(!length)return x*x+y*y<=radius*radius?[0,1]:null;
  const dot=x*dx+y*dy,disc=dot*dot-length*(x*x+y*y-radius*radius);if(disc<0)return null;
  const start=Math.max(0,(-dot-Math.sqrt(disc))/length),end=Math.min(1,(-dot+Math.sqrt(disc))/length);return end>start?[start,end]:null;
}
export function segmentBox(a,b,center,radius,height){
  let start=0,end=1;
  for(const [from,to,lo,hi] of [[a.position,b.position,center.position-radius,center.position+radius],[elevation(a),elevation(b),elevation(center),elevation(center)+height]]){
    const delta=to-from;if(!delta){if(from<lo||from>hi)return null;continue;}
    const first=(lo-from)/delta,last=(hi-from)/delta;start=Math.max(start,Math.min(first,last));end=Math.min(end,Math.max(first,last));if(end<start)return null;
  }
  return end>=start?[start,end]:null;
}
function ignoredTerrain(actor,terrain){return actor.effects.some(e=>e.freedomOfMovement)||!terrain.magical&&actor.capabilities.ignoreNaturalDifficultTerrain;}
export function movementCost(actor,position,height,context){
  const feet=Math.hypot(position-actor.position,height-elevation(actor));
  if(!feet)return 0;
  const crawling=actor.conditions.includes('prone')||actor.effects.some(e=>e.condition==='prone');
  const carried=actor.capabilities.additionalMovementCost?.(actor,feet,context)||0;
  if(elevation(actor)>0||height>0)return feet*(crawling?2:1)+carried;
  const start=Math.min(actor.position,position),end=Math.max(actor.position,position),intervals=[];
  for(const owner of context.actors||[])for(const e of owner.effects)if(e.terrain&&Boolean(e.plane)===Boolean(actor.absent)&&!ignoredTerrain(actor,e.terrain)){
    const lo=Math.max(start,e.position-e.terrain.radius),hi=Math.min(end,e.position+e.terrain.radius);
    if(hi>lo)intervals.push([lo,hi]);
  }
  intervals.sort((a,b)=>a[0]-b[0]);let extra=0,until=-Infinity;
  for(const [lo,hi] of intervals){extra+=Math.max(0,hi-Math.max(lo,until));until=Math.max(until,hi);}
  return feet*(crawling?2:1)+extra+carried;
}
export function affordableStep(actor,position,height,budget,context){
  if(movementCost(actor,position,height,context)<=budget)return {position,elevation:height};
  const dx=position-actor.position,dy=height-elevation(actor);let low=0,high=1;
  for(let i=0;i<40;i++){const mid=(low+high)/2;if(movementCost(actor,actor.position+dx*mid,elevation(actor)+dy*mid,context)<=budget)low=mid;else high=mid;}
  return {position:actor.position+dx*low,elevation:elevation(actor)+dy*low};
}
