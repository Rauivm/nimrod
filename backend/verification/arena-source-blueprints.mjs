import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {sourceItemSignature} from '../src/services/arena/rules2024/sourceSignature.js';
const corpus=JSON.parse(readFileSync(new URL('../tests/fixtures/arena-corpus-20261030.json',import.meta.url),'utf8')).characters;
const templates=[];
for(const index of [6,37]){
  const items=corpus[index].arena_source.items;
  for(const item of items){
    const key=item.system?.identifier;if(!key)continue;
    const template={type:item.type,key,rules:item.system.source?.rules||null,book:item.system.source?.book||null,signature:sourceItemSignature(item,items)};
    if(!templates.some(t=>JSON.stringify(t)===JSON.stringify(template)))templates.push(template);
  }
}
const directory=new URL('../src/services/arena/rules2024/data/',import.meta.url);mkdirSync(directory,{recursive:true});
writeFileSync(new URL('sourceBlueprints.json',directory),JSON.stringify({schema:1,description:'Mechanical structures from the sanitized regression corpus; no descriptions, owners, original Actor IDs or personal documents. Handlers and edition checks remain mandatory.',templates},null,2)+'\n');
console.log(JSON.stringify({templates:templates.length}));
