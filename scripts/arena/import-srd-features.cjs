const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const yaml=require('../../frontend/node_modules/js-yaml');
(async()=>{
  const {CLASS_FEATURES}=await import('../../backend/src/services/arena/v2/characterAdapter.js');
  const root=path.resolve(__dirname,'../..'),repo=path.join(root,'node_modules/.cache/dnd5e-5.3.2'),base=path.join(repo,'packs/_source/classfeatures'),commit='8e67021c812a60327731dbb6df8c529484c3a3a9';
  if(cp.execFileSync('git',['-c',`safe.directory=${repo}`,'rev-parse','HEAD'],{cwd:repo,encoding:'utf8'}).trim()!==commit)throw Error('Unexpected source revision');
  const walk=dir=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(dir,e.name)):e.name.endsWith('.yml')?[path.join(dir,e.name)]:[]);
  const features=[];
  for(const file of walk(base)){
    const s=yaml.load(fs.readFileSync(file,'utf8')),classId=path.relative(base,file).split(path.sep)[0],id=s.system?.identifier;
    if(s.type!=='feat'||!s.effects?.some(e=>e.transfer&&!e.disabled)||!Object.values(CLASS_FEATURES).some(f=>f[id]))continue;
    features.push({classId,id,item:{name:s.name,type:s.type,system:{identifier:id,source:s.system.source},effects:s.effects},sourcePath:path.relative(repo,file).replaceAll('\\','/')});
  }
  const output=path.join(root,'backend/tests/fixtures/arenaNativeFeatures.json');fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,JSON.stringify({commit,features},null,2)+'\n');console.log(`${features.length} canonical transferred features written`);
})();
