import Fastify from 'fastify';
import multipart from '@fastify/multipart';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const dbUrl=new URL(process.env.ENDPOINT_TEST_DATABASE_URL||'postgresql://invalid@127.0.0.1:1/invalid');
if(dbUrl.hostname!=='127.0.0.1'||dbUrl.port!=='55438'||dbUrl.pathname!=='/endpoint_audit_test')throw new Error('Run only with a disposable endpoint_audit_test database on localhost:55438');
process.env.DATABASE_URL=dbUrl.href;
process.env.NODE_ENV='production';
process.env.DEV_USER_ROLE='GM_PRINCIPAL'; // deliberately ensure dev setting cannot affect production
process.env.FOUNDRY_URL='http://127.0.0.1:1';
process.env.FOUNDRY_PUBLIC_URL='http://127.0.0.1:1';
process.env.FOUNDRY_JWT_SECRET='endpoint-audit-synthetic-secret-only';
process.env.FOUNDRY_API_KEY='endpoint-audit-synthetic-key-only';
process.env.DISCORD_WEBHOOK_URL='';
process.env.UPLOADS_DIR=fs.mkdtempSync(path.join(os.tmpdir(),'nimrod-endpoint-uploads-'));
process.env.FOUNDRY_DATA_PATH=process.env.UPLOADS_DIR;
const db=await import('../src/db/index.js');
const {authenticateHttpRequest}=await import('../src/middleware/httpAuth.js');
const {installHttpDiagnostics}=await import('../src/lib/httpDiagnostics.js');
const app=Fastify({logger:false,requestIdHeader:false,genReqId:()=>randomUUID()});
installHttpDiagnostics(app);
await app.register(multipart,{limits:{fileSize:50*1024*1024}});
const routes=[];
app.addHook('onRoute',r=>routes.push({method:r.method,path:r.url}));
const entry=fs.readFileSync(new URL('../src/index.js',import.meta.url),'utf8');
const imports=new Map();
for(const m of entry.matchAll(/import\s*\{([^}]+)\}\s*from\s*'\.\/routes\/([^']+)'/g)){
 const imp=await import('../src/routes/'+m[2]);for(const n of m[1].split(',').map(x=>x.trim()))imports.set(n,imp[n]);
}
app.get('/health',async()=>({status:'ok'}));
for(const name of ['configRoutes','manaBridgeRoutes'])await app.register(imports.get(name));
app.addHook('onRequest',authenticateHttpRequest);
for(const m of entry.matchAll(/await fastify\.register\((\w+Routes)\)/g)){
 if(['configRoutes','manaBridgeRoutes'].includes(m[1]))continue;
 await app.register(imports.get(m[1]));
}
await app.ready();
const roles=['PLAYER','GM','GM_PRINCIPAL'];
const emails=Object.fromEntries(roles.map(x=>[x,x.toLowerCase()+'-'+randomUUID()+'@example.test']));
const ids={};
const result=[];
const suspicious=[];
async function call(role,method,url,payload,expected){
 const headers=role==='ANON'?{}:{'cf-access-authenticated-user-email':emails[role]};
 const res=await app.inject({method,url,headers,...(payload===undefined?{}:{payload})});
 let body;try{body=res.json()}catch{body={}}
 const row={role,method,url,status:res.statusCode,error:res.statusCode>=400?body.error:undefined,code:body.code,requestId:res.headers['x-request-id']};
 result.push(row);
 if(expected!==undefined&&!expected.includes(res.statusCode))suspicious.push({...row,expected});
 else if(res.statusCode>=500 && !(res.statusCode===502 && url==='/foundry/asset?path=missing.png'))suspicious.push(row);
 return {res,body};
}
try{
 await db.runMigrations();
 for(const role of roles){
  ids[role]=(await db.query('INSERT INTO users(email,name,display_name,role) VALUES($1,$1,$1,$2) RETURNING id',[emails[role],role])).rows[0].id;
 }
 const missing=randomUUID();
 const params={seasonKey:'WINTER',userId:ids.PLAYER,worldId:'test',email:'missing@example.test'};
 const queried={
  '/arena/ranking':'?level=1','/arena/competitive/ranking':'','/foundry/asset':'?path=missing.png',
  '/arena/admin/media/browse':'?root=invalid','/cemetery':'?limit=30&offset=0',
 };
 for(const route of routes.filter(x=>x.method==='GET')){
  const url=route.path.replace(/:([a-zA-Z]+)/g,(_,key)=>params[key]||missing)+(queried[route.path]||'');
  for(const role of ['ANON',...roles]){
   const publicOrMachine=url==='/health'||url==='/config'||url.startsWith('/nimrod/');
   const expected=role==='ANON'&&!publicOrMachine?[401]:undefined;
   await call(role,'GET',url,undefined,expected);
  }
 }
 for(const role of roles){
  await call(role,'PATCH','/me',{displayName:123},[400]);
  await call(role,'PATCH','/me/display-name',{displayName:{invalid:true}},[400]);
 }
 await call('PLAYER','POST','/world/calendar/next',undefined,[403]);
 await call('GM','POST','/world/calendar/next',undefined,[200]);
 await call('GM','POST','/world/calendar/previous',undefined,[200]);
 await call('PLAYER','PATCH','/users/'+ids.GM+'/role',{role:'GM_PRINCIPAL'},[403]);
 await call('GM','PATCH','/users/'+ids.PLAYER+'/role',{role:'GM_PRINCIPAL'},[403]);
 await call('GM_PRINCIPAL','PATCH','/users/'+missing+'/role',{role:'GM'},[404]);
 await call('GM','PATCH','/users/'+ids.GM_PRINCIPAL+'/role',{role:'PLAYER'},[403]);
 await call('ANON','GET','/endpoint-audit-nonexistent',undefined,[401]);
 await call('PLAYER','GET','/endpoint-audit-nonexistent',undefined,[404]);
 await call('GM','GET','/sessions/not-a-uuid',undefined,[400]);
 await call('PLAYER','GET','/posts?before=invalid',undefined,[400]);
 for(const url of ['/posts/not-a-uuid/replies','/patch-notes/not-a-uuid','/players/not-a-uuid/profile','/characters/not-a-uuid/diary','/sessions/not-a-uuid','/sidequests/not-a-uuid','/cemetery?limit=-1','/posts?limit=-1','/missions/not-a-uuid'])await call('PLAYER','GET',url,undefined,[400,404]);
 const newEmail='new-'+randomUUID()+'@example.test';
 const newly=await app.inject({url:'/me',headers:{'cf-access-authenticated-user-email':newEmail}});
 if(newly.statusCode!==200||newly.json().role!=='PLAYER')suspicious.push({check:'production new user role',status:newly.statusCode});
 const counts=Object.fromEntries([...new Set(result.map(r=>r.status))].map(status=>[status,result.filter(r=>r.status===status).length]));
 console.log('AUDIT_JSON='+JSON.stringify({requests:result.length,counts,suspicious,results:result}));
 process.exitCode=suspicious.length?1:0;
}finally{await app.close();await db.pool.end()}
