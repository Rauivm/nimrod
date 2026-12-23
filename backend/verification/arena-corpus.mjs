import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
// Explicit local export only. Never send private character exports to a remote
// service or commit book descriptions, biographies, document owners or URLs.
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const input=process.argv[2];if(!input)throw Error('Provide the private synchronized-character JSON path explicitly.');
const records=JSON.parse(await readFile(resolve(input),'utf8'));
if(!Array.isArray(records)||records.length!==39||new Set(records.map(r=>r.id)).size!==39)throw Error('Expected 39 distinct reviewed characters.');
const omit=new Set(['description','biography','chat','flavor','hint','notes','tooltip','chatFlavor','_stats','ownership','folder','img','icon','texture','portrait','portrait_img','token_img','exportSource']);
const corpus=records.map((r,index)=>{
  const ids=new Map(),users=new Map();
  const collect=v=>{if(Array.isArray(v))v.forEach(collect);else if(v&&typeof v==='object'){
    if(typeof v._id==='string'&&!ids.has(v._id))ids.set(v._id,`document-${index+1}-${String(ids.size+1).padStart(3,'0')}`);
    for(const id of [...Object.keys(v.ownership||{}),v._stats?.lastModifiedBy].filter(id=>id&&id!=='default'))if(!users.has(id))users.set(id,`redacted-user-${index+1}-${users.size+1}`);
    Object.values(v).forEach(collect);
  }};
  collect(r.arena_source);
  const text=v=>{
    if(/^https?:\/\//i.test(v))return '[external-reference-omitted]';
    let next=v.replace(/Actor\.[A-Za-z0-9]+/g,`Actor.regression${index+1}`);
    if(r.name)next=next.replaceAll(r.name,`Regression Character ${index+1}`);
    for(const[from,to]of ids)next=next.replaceAll(from,to);
    for(const[from,to]of users)next=next.replaceAll(from,to);
    return next;
  };
  const clean=v=>Array.isArray(v)?v.map(clean):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).filter(([k])=>!omit.has(k)).map(([k,x])=>[ids.get(k)||users.get(k)||k,clean(x)])):typeof v==='string'?text(v):v;
  return {id:`00000000-0000-4000-8000-${String(index+1).padStart(12,'0')}`,name:`Regression Character ${index+1}`,level:r.level,active:true,dead:false,retired:false,arena_source:clean(r.arena_source)};
});
const output=resolve(root,'backend/tests/fixtures/arena-corpus-20261030.json');await mkdir(dirname(output),{recursive:true});await writeFile(output,JSON.stringify({version:1,capturedDate:'2026-10-30',characters:corpus}));
console.log(JSON.stringify({characters:corpus.length,output,bytes:(await readFile(output)).length,privateTextRemoved:true}));
