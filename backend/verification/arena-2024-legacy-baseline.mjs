// One-time reference capture from the hash-guarded October release. Never
// regenerate expected output from the evolving implementation.
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
const base=new URL('../../node_modules/.cache/arena-compatibility-20261030/release-r2/',import.meta.url),manifest=JSON.parse(readFileSync(new URL('manifest.json',base),'utf8'));
const destination=new URL('../tests/fixtures/arena-2024-v3-replays.json',import.meta.url);
if(existsSync(destination))throw Error('Historical baseline already exists; do not regenerate.');
const hash=text=>createHash('sha256').update(text).digest('hex');
for(const file of manifest.files.filter(f=>f.file.startsWith('backend/src/services/arena/')))if(hash(readFileSync(new URL('payload/'+file.file,base)))!==file.sha256)throw Error('Original release hash mismatch: '+file.file);
const original=new URL('payload/backend/src/services/arena/',base),{simulate}=await import(new URL('engineDispatcher.js',original)),{buildNpc2024}=await import(new URL('rules2024/npcTemplates.js',original));
const {adapt2024}=await import(new URL('rules2024/characterAdapter.js',original)),corpus=JSON.parse(readFileSync(new URL('../tests/fixtures/arena-corpus-20261030.json',import.meta.url),'utf8')).characters;
const profiles=Array.from({length:20},(_,i)=>buildNpc2024('fighter-champion-2024',i+1).profile);
for(const index of [6,37]){const c=corpus[index],isFighter=index===6;profiles.push(adapt2024(c,{weaponItemId:c.arena_source.items.find(i=>i.system.identifier===(isFighter?'greataxe':'quarterstaff'))._id,twoHanded:true,...isFighter?{masteries:['shortbow','javelin','greataxe']}: {}}));}
const cases=[];
for(let i=0;i<profiles.length;i++)for(let n=0;n<3;n++){
  const input={snapshots:[{profile:profiles[i],strategy:'aggressive'},{profile:profiles[i],strategy:'balanced'}],engineVersion:'arena-3.0.0',seed:hash(`original-2024:${i}:${n}`),maxRounds:35};cases.push({input,digest:hash(JSON.stringify(simulate(input)))});
}
writeFileSync(destination,JSON.stringify({source:'arena-compatibility-20261030 release-r2; hash-verified original modules',engineVersion:'arena-3.0.0',cases})+'\n');
console.log(JSON.stringify({historicalCases:cases.length}));
