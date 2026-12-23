import {test} from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import {currencyRoutes} from '../src/currencyRoutes.js';
test('currency proxy requires the GM JWT and never substitutes a service credential',async t=> {
  const calls=[],app=Fastify();t.after(()=>app.close());
  await app.register(currencyRoutes,{upstream:'http://backend:3001/foundry/push-actors',request:async(url,options)=> {
    calls.push({url:String(url),options});return {status:200,text:async()=>'{"operation":null}'};
  }});
  assert.equal((await app.inject({method:'POST',url:'/arena/currency/claim',payload:{clientId:'synthetic'}})).statusCode,401);
  const res=await app.inject({method:'POST',url:'/arena/currency/claim',headers:{authorization:'Bearer synthetic.gm.jwt'},payload:{clientId:'synthetic'}});
  assert.equal(res.statusCode,200);assert.deepEqual(res.json(),{operation:null});
  assert.equal(calls[0].url,'http://backend:3001/nimrod/arena/currency/claim');
  assert.equal(calls[0].options.headers.Authorization,'Bearer synthetic.gm.jwt');
  assert.equal(calls[0].options.headers['X-Nimrod-Key'],undefined);
  assert.equal(calls.length,1);
});
test('currency proxy preserves upstream rejection and handles transport failure without claiming delivery',async t=> {
  const app=Fastify();t.after(()=>app.close());let offline=false;
  await app.register(currencyRoutes,{upstream:'http://backend:3001/foundry/push-actors',request:async()=> {
    if(offline)throw new Error('offline');return {status:403,text:async()=>'{"error":"GM only"}'};
  }});
  const args={method:'POST',url:'/arena/currency/claim',headers:{authorization:'Bearer synthetic.gm.jwt'},payload:{}};
  assert.equal((await app.inject(args)).statusCode,403);offline=true;
  assert.equal((await app.inject(args)).statusCode,503);
});
test('the standalone master association forwards only proof creation/redemption, retaining human approval in Nimrod',async t=> {
  const app=Fastify();t.after(()=>app.close());const calls=[];
  await app.register(currencyRoutes,{upstream:'http://backend:3001/foundry/push-actors',serviceKey:'synthetic-server-key',request:async(url,options)=> {
    calls.push({url:String(url),options});return {status:200,text:async()=>'{"pending":true}'};
  }});
  const create=await app.inject({method:'POST',url:'/arena/identity/proofs',payload:{worldId:'world',foundryUserId:'gm',isGM:true}});
  assert.equal(create.statusCode,200);assert.equal(calls[0].url,'http://backend:3001/nimrod/identity/proofs');
  assert.equal(calls[0].options.headers['X-Nimrod-Key'],'synthetic-server-key');assert(!create.body.includes('synthetic-server-key'));
  const redeem=await app.inject({method:'POST',url:'/arena/identity/00000000-0000-4000-8000-000000000001/redeem',payload:{secret:'a'.repeat(64)}});
  assert.equal(redeem.statusCode,200);assert.deepEqual(redeem.json(),{pending:true});
  assert.equal((await app.inject({method:'POST',url:'/arena/identity/proofs',payload:{worldId:'world',foundryUserId:'player',isGM:false}})).statusCode,400);
  assert.equal((await app.inject({method:'POST',url:'/arena/identity/not-a-uuid/redeem',payload:{secret:'wrong'}})).statusCode,400);
});
