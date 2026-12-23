// Compare the mechanical structure to a reviewed blueprint, independent of
// document IDs, labels, quantity and spent resource counters. Unknown numeric
// changes/activities remain in this structure and therefore cannot disappear.
const ignored=new Set(['_id','name','description','biography','chat','notes','hint','origin','sort','img','icon','folder','texture','portrait','portrait_img','token_img','exportSource','_stats','ownership','chatFlavor','flavor','tooltip','requirements','start']);
export function sourceItemSignature(item,allItems){
  const ids=new Map(allItems.map(i=>[i._id,`item:${i.type}:${i.system?.identifier||''}`]));
  ids.set(item._id,'this-item');
  let count=0;
  function collect(value){
    if(Array.isArray(value)){value.forEach(collect);return;}
    if(!value||typeof value!=='object')return;
    if(value._id&&!ids.has(value._id))ids.set(value._id,`embedded:${count++}`);
    for(const key of ['activities','advancement'])if(value[key]&&typeof value[key]==='object')for(const id of Object.keys(value[key]))if(!ids.has(id))ids.set(id,`embedded:${count++}`);
    for(const v of Object.values(value))collect(v);
  }
  collect(item);
  const replace=s=>{
    if(ids.has(s))return ids.get(s);
    const parts=s.split('.');
    if(parts[0]==='Actor'&&parts[2]==='Item'&&ids.has(parts[3]))parts[1]='official-actor';
    return parts.map(part=>ids.get(part)||part).join('.');
  };
  function canonical(value,path=[]){
    if(Array.isArray(value))return value.map(v=>canonical(v,path));
    if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).filter(k=>!ignored.has(k)&&!(path.length===1&&path[0]==='system'&&['quantity','equipped','container','source','identifier','levels'].includes(k))&&!(path.at(-1)==='uses'&&k==='spent')&&!(k==='value'&&path.includes('advancement')&&['HitPoints','Trait','ItemGrant','AbilityScoreImprovement'].includes(value.type))).map(k=>[replace(k),canonical(value[k],[...path,k])]).sort(([a],[b])=>a<b?-1:a>b?1:0));
    return typeof value==='string'?replace(value):value;
  }
  return canonical({system:item.system,effects:item.effects||[]});
}
