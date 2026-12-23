// Development-only importer. Production reads the reviewed JSON, never YAML,
// third-party scripts or remotely fetched mechanics. Requires a clean checkout
// of the official dnd5e 5.3.2 source at the exact audited revision.
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const yaml=require('../../frontend/node_modules/js-yaml');
const root=path.resolve(__dirname,'../..'),source=path.resolve(process.argv[2]||path.join(root,'node_modules/.cache/dnd5e-5.3.2'));
const revision='8e67021c812a60327731dbb6df8c529484c3a3a9';
if(execFileSync('git',['-C',source,'rev-parse','HEAD'],{encoding:'utf8'}).trim()!==revision)throw Error('Unexpected SRD source revision');
if(execFileSync('git',['-C',source,'status','--porcelain','--','packs/_source/spells','packs/_source/rules/chapter-10-spellcasting.yml'],{encoding:'utf8'}).trim())throw Error('Modified source data');
const folder=path.join(source,'packs/_source/spells'),spells={};
for(const directory of fs.readdirSync(folder,{withFileTypes:true}).filter(e=>e.isDirectory()))for(const file of fs.readdirSync(path.join(folder,directory.name)).filter(f=>f.endsWith('.yml')&&!f.startsWith('_'))){
  const raw=fs.readFileSync(path.join(folder,directory.name,file),'utf8'),item=yaml.load(raw),s=item.system;
  if(item.type!=='spell'||s.source.rules!=='2014'||s.source.license!=='CC-BY-4.0')throw Error('Non-SRD-2014 data');
  const id=s.identifier;
  if(!/^[a-z-]+$/.test(id)||spells[id])throw Error('Duplicate/invalid spell identity');
  spells[id]={id,foundryId:item._id,name:item.name,level:s.level,school:s.school,activation:s.activation,duration:s.duration,range:s.range,target:s.target,
    components:s.properties,materials:s.materials,activities:s.activities,effects:item.effects||[],description:s.description.value.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim(),classes:[]};
}
const chapter=yaml.load(fs.readFileSync(path.join(source,'packs/_source/rules/chapter-10-spellcasting.yml'),'utf8'));
for(const page of chapter.pages||[]){
  const name=page.name.match(/^(Bard|Cleric|Druid|Paladin|Ranger|Sorcerer|Warlock|Wizard) Spells$/)?.[1]?.toLowerCase();if(!name)continue;
  const references=[page.text?.content||'',...(page.system?.spells||[])].join(' ');
  for(const match of references.matchAll(/Compendium\.dnd5e\.spells\.(?:Item\.)?([A-Za-z0-9]+)/g)){
    const spell=Object.values(spells).find(s=>s.foundryId===match[1]);if(!spell)throw Error('Unknown spell list entry '+match[1]);
    if(!spell.classes.includes(name))spell.classes.push(name);
  }
}
if(Object.keys(spells).length<300||!spells['fireball'].classes.includes('wizard')||spells['fireball'].classes.includes('cleric'))throw Error('SRD import invariant failed');
const output=path.join(root,'backend/src/services/arena/v2/data/srdSpells.json');fs.mkdirSync(path.dirname(output),{recursive:true});
fs.writeFileSync(output,JSON.stringify({provenance:{repository:'https://github.com/foundryvtt/dnd5e',revision,tag:'release-5.3.2',rules:'SRD-5.1-2014',license:'CC-BY-4.0',attribution:'docs/rules/SRD-5.1-ATTRIBUTION.md'},spells:Object.fromEntries(Object.entries(spells).sort(([a],[b])=>a.localeCompare(b)))},null,2)+'\n');
console.log(JSON.stringify({spells:Object.keys(spells).length,classLists:[...new Set(Object.values(spells).flatMap(s=>s.classes))].sort(),output}));
