const {execFileSync}=require('node:child_process');
const {writeFileSync}=require('node:fs');
const path=require('node:path');
const yaml=require('../../frontend/node_modules/js-yaml');
const root=path.resolve(__dirname,'../..'),repository=path.join(root,'node_modules/.cache/dnd5e-5.3.2');
const commit='8e67021c812a60327731dbb6df8c529484c3a3a9';
const git=(...args)=>execFileSync('git',['-c',`safe.directory=${repository}`,...args],{cwd:repository,encoding:'utf8',maxBuffer:8000000});
if(git('rev-parse','HEAD').trim()!==commit)throw Error('Unexpected reference revision');
const mod=n=>Math.floor((n-10)/2),literal=v=>v==null||v===''?0:/^[+-]?\d+$/.test(String(v))?Number(v):NaN;
const forms={};
for(const id of ['wolf','crocodile','brown-bear','giant-eagle']){
  const sourcePath=`packs/_source/monsters/beast/${id}.yml`,source=yaml.load(git('show',`${commit}:${sourcePath}`)),s=source.system;
  if(s.details.type.value!=='beast'||s.details.cr>1)throw Error('Unreviewed creature type/CR');
  const abilities=Object.fromEntries(Object.entries(s.abilities).map(([k,v])=>[k,v.value]));
  const attacks=source.items.filter(i=>i.type==='weapon').map(item=>{
    const a=Object.values(item.system.activities).find(a=>a.type==='attack'),d=item.system.damage.base;
    const ability=a.attack.ability||((item.system.properties||[]).includes('fin')&&abilities.dex>abilities.str?'dex':'str'),bonus=literal(d.bonus),attackBonus=literal(a.attack.bonus);
    if(a.attack.flat||!Number.isFinite(bonus)||!Number.isFinite(attackBonus)||d.custom.enabled||d.types.length!==1)throw Error('Unreviewed attack formula');
    const save=Object.values(item.system.activities).find(a=>a.type==='save');
    return {id:item.system.identifier,number:d.number,sides:d.denomination,type:d.types[0],ability,bonus:mod(abilities[ability])+bonus,toHit:2+mod(abilities[ability])+attackBonus,...(id==='wolf'?{rider:{condition:'prone',save:save.save.ability,dc:Number(save.save.dc.formula)}}:id==='crocodile'?{rider:{grappleDc:Number(item.system.description.value.match(/escape DC (\d+)/)[1])}}:{})};
  });
  forms[id]={id,name:source.name,cr:s.details.cr,size:s.traits.size,ac:s.attributes.ac.flat,maxHp:s.attributes.hp.max,abilities,movement:s.attributes.movement,skills:Object.fromEntries(Object.entries(s.skills).filter(([,v])=>v.value>0).map(([k,v])=>[k,{ability:v.ability,bonus:mod(abilities[v.ability])+2*v.value}])),attacks,features:source.items.filter(i=>i.type==='feat').map(i=>i.system.identifier),sourcePath};
}
writeFileSync(path.join(root,'backend/src/services/arena/v2/data/srdBeasts.json'),JSON.stringify({provenance:{repository:'https://github.com/foundryvtt/dnd5e',commit,rules:'2014',license:'CC-BY-4.0; Foundry dnd5e data MIT',attribution:'SRD-5.1-ATTRIBUTION.md'},forms},null,2)+'\n');
console.log(Object.values(forms).map(f=>({id:f.id,cr:f.cr,hp:f.maxHp,ac:f.ac,attacks:f.attacks.map(a=>({id:a.id,toHit:a.toHit,bonus:a.bonus,rider:a.rider}))})));
