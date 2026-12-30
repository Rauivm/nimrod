import ts from 'typescript';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import os from 'node:os';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const verbs = new Set(['get','post','put','patch','delete','head','options']);
const walkFiles = dir => fs.readdirSync(dir,{withFileTypes:true}).flatMap(e => e.isDirectory()?walkFiles(path.join(dir,e.name)):/\.[jt]sx?$/.test(e.name)?[path.join(dir,e.name)]:[]);
const parse = file => ts.createSourceFile(file,fs.readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true);
const entries=[];
const dynamic=[];
const loc=(sf,n)=>path.relative(root,sf.fileName).replaceAll('\\','/')+':'+(sf.getLineAndCharacterOfPosition(n.getStart(sf)).line+1);
function strings(n,vars,depth=0) {
 if(!n || depth>6)return ['__VAR__'];
 if(ts.isStringLiteralLike(n))return [n.text];
 if(ts.isTemplateExpression(n))return [n.head.text+ n.templateSpans.map(s=>'__VAR__'+s.literal.text).join('')];
 if(ts.isParenthesizedExpression(n))return strings(n.expression,vars,depth+1);
 if(ts.isConditionalExpression(n))return [...strings(n.whenTrue,vars,depth+1),...strings(n.whenFalse,vars,depth+1)];
 if(ts.isBinaryExpression(n)&&n.operatorToken.kind===ts.SyntaxKind.PlusToken) return strings(n.left,vars,depth+1).flatMap(l=>strings(n.right,vars,depth+1).map(r=>l+r)).slice(0,24);
 if(ts.isIdentifier(n)&&vars.has(n.text))return strings(vars.get(n.text),vars,depth+1);
 return ['__VAR__'];
}
function each(sf,fn){const visit=n=>{fn(n);ts.forEachChild(n,visit)};visit(sf);}
const routes=[];
// Register the exact route plugins used by the production entry point without starting jobs or listening.
// Prevent access to the project's database or Foundry in this verification process.
process.env.DATABASE_URL='postgresql://unused@127.0.0.1:1/endpoint_audit';
process.env.FOUNDRY_URL='http://127.0.0.1:1';
process.env.FOUNDRY_PUBLIC_URL='http://127.0.0.1:1';
process.env.UPLOADS_DIR=fs.mkdtempSync(path.join(os.tmpdir(),'nimrod-endpoint-contract-'));
process.env.NODE_ENV='test';
const backend=path.join(root,'backend');
const require=createRequire(path.join(backend,'package.json'));
const Fastify=require('fastify');
const app=Fastify({logger:false});
const entry=fs.readFileSync(path.join(backend,'src/index.js'),'utf8');
app.addHook('onRoute',r=>routes.push({method:r.method,path:r.url}));
try{
 for(const m of entry.matchAll(/import\s*\{([^}]+)\}\s*from\s*'\.\/routes\/([^']+)'/g)){
   const imported=await import(pathToFileURL(path.join(backend,'src/routes',m[2])).href);
   for(const name of m[1].split(',').map(x=>x.trim())){
     if(entry.includes('fastify.register('+name+')'))await app.register(imported[name]);
   }
 }
 await app.ready();
}finally{await app.close()}
for(let i=routes.length-1;i>=0;i--)if(routes[i].method==='HEAD')routes.splice(i,1);
// Direct entry-point routes, not route plugins.
for(const m of entry.matchAll(/fastify\.(get|post|patch|delete|put)\(\s*['"]([^'"]+)['"]/g))routes.push({method:m[1].toUpperCase(),path:m[2]});
for(const file of walkFiles(path.join(root,'frontend/src'))){
 const sf=parse(file),vars=new Map();
 each(sf,n=>{if(ts.isVariableDeclaration(n)&&ts.isIdentifier(n.name)&&n.initializer&&!vars.has(n.name.text))vars.set(n.name.text,n.initializer)});
 each(sf,n=>{
  if(!ts.isCallExpression(n))return;
  let method,paths;
  if(ts.isPropertyAccessExpression(n.expression)&&n.expression.expression.getText(sf)==='api'&&(verbs.has(n.expression.name.text)||n.expression.name.text==='upload'||n.expression.name.text==='uploadMap')){
   const op=n.expression.name.text;
   method=op==='uploadMap'?'POST':op==='upload'?(n.arguments[2]?strings(n.arguments[2],vars)[0]:'POST'):op.toUpperCase();
   paths=op==='uploadMap'?['/maps']:strings(n.arguments[0],vars);
  } else if(n.expression.getText(sf)==='fetch'){
   paths=strings(n.arguments[0],vars);
   const opt=n.arguments[1];
   const prop=opt&&ts.isObjectLiteralExpression(opt)?opt.properties.find(p=>ts.isPropertyAssignment(p)&&p.name.getText(sf)==='method'):null;
   method=prop?strings(prop.initializer,vars)[0].toUpperCase():'GET';
   paths=paths.filter(p=>p.startsWith('/api/')).map(p=>p.slice(4));
  } else return;
  for(let p of paths){
   if(!p.startsWith('/')){dynamic.push({type:'frontend',method,source:loc(sf,n),expression:n.arguments[0]?.getText(sf)});continue;}
   p=p.split('?')[0];
   // Unknown interpolation markers contain '?' themselves; use a marker that cannot be split as query.
   const source=loc(sf,n);
   if(source.includes('MissionActions.jsx:')&&p==='/missions/__VAR__/__VAR__'){
     for(const action of ['start','pause','finish','cancel','reopen','reactivate','close-registrations','open-registrations'])entries.push({method,path:'/missions/__VAR__/'+action,source});
   }else if(source.includes('SessionsPage.jsx:')&&p==='/sessions/__VAR__/__VAR__'){
     for(const action of ['events','session-events'])entries.push({method,path:'/sessions/__VAR__/'+action,source});
   }else entries.push({method,path:p,source});
  }
 });
}

function fits(call,r){
 const c=call.split('/'),b=r.split('/');
 if(c.length!==b.length)return false;
 return c.every((v,i)=>v===b[i]||b[i].startsWith(':')&&v!==''||v.includes('__VAR__'));
}

// The Foundry mission/bridge modules use their own request helpers. Resolve these
// calls too; the queued event dispatcher uses two explicit suffixes.
const foundryCalls=[];
for(const rel of ['foundry-module/mission-panel.js','foundry-module/nimrod-bridge.js','foundry-module/nimrod-session/scripts/PlayerMap.js','foundry-module/nimrod-session/scripts/SessionSync.js']){
 const sf=parse(path.join(root,rel)),vars=new Map();
 each(sf,n=>{if(ts.isVariableDeclaration(n)&&ts.isIdentifier(n.name)&&n.initializer&&!vars.has(n.name.text))vars.set(n.name.text,n.initializer)});
 each(sf,n=>{
  if(!ts.isCallExpression(n))return;
  const name=n.expression.getText(sf);
  if(['request','nPost','nGet'].includes(name)){
   const method=name==='nPost'||name==='request'&&n.arguments.length>1?'POST':'GET';
   for(const raw of strings(n.arguments[0],vars)){
    const p=raw.split('?')[0];
    if(p.startsWith('/'))foundryCalls.push({method,path:p,source:loc(sf,n)});
    else dynamic.push({type:'foundry',source:loc(sf,n),expression:n.arguments[0]?.getText(sf)});
   }
  }else if(name==='fetch'){
   for(const raw of strings(n.arguments[0],vars)){
    const p=raw.replace(/^__VAR__/,'').split('?')[0];
    if(p==='/health'||p.startsWith('/nimrod/'))foundryCalls.push({method:'GET',path:p,source:loc(sf,n)});
   }
  }else if(name.endsWith('.#send')&&ts.isStringLiteralLike(n.arguments[0])){
   foundryCalls.push({method:'POST',path:'/sessions/__VAR__/'+n.arguments[0].text,source:loc(sf,n)});
  }
 });
}
entries.push(...foundryCalls);

const matched=[],missing=[],ambiguous=[];
// Conditional query expressions can create repeated paths; keep one call/path pair.
const seen=new Set();for(let i=entries.length-1;i>=0;i--){const k=JSON.stringify(entries[i]);if(seen.has(k))entries.splice(i,1);else seen.add(k)}
for(const e of entries){
 const candidates=routes.filter(r=>r.method===e.method&&fits(e.path,r.path));
 if(!candidates.length)missing.push(e);
 else if(e.path.split('/').some(v=>v==='__VAR__') && candidates.length>1)ambiguous.push({...e,candidates:candidates.map(r=>r.path)});
 else matched.push({...e,route:candidates[0].path});
}
const key=r=>r.method+' '+r.path.replace(/:[^/]+/g,':param');
const grouped=routes.reduce((acc,r)=>{(acc[key(r)]??=[]).push(r);return acc},Object.create(null));
const duplicate=Object.entries(grouped).filter(([,v])=>v.length>1);
const report={summary:{backendRoutes:routes.length,frontendCalls:entries.filter(e=>e.source.startsWith('frontend/')).length,foundryCalls:entries.filter(e=>e.source.startsWith('foundry-module/')).length,matched:matched.length,missing:missing.length,ambiguous:ambiguous.length,dynamic:dynamic.length,duplicate:duplicate.length},missing,ambiguous,dynamic,duplicate,matched,routes};
console.log(JSON.stringify(process.argv.includes('--full')?report:{...report,matched:undefined,routes:undefined},null,2));
if(missing.length||duplicate.length||dynamic.length||ambiguous.length)process.exitCode=1;
