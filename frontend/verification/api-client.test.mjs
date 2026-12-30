import { test } from 'node:test';
import assert from 'node:assert/strict';
import { api, ApiError } from '../src/lib/api.js';

test('bodyless POST does not send JSON header; JSON and multipart remain correct', async () => {
  const calls=[];const original=globalThis.fetch;
  globalThis.fetch=async (url,opts)=>{calls.push([url,opts]);return Response.json({ok:true})};
  try {
    await api.post('/world/calendar/next');
    await api.post('/sidequests/123/cancel');
    await api.delete('/events/1',{deleteReason:'test'});
    await api.post('/posts',{});
    await api.post('/zero',false);
    const form=new FormData();form.set('name','test');
    await api.upload('/cemetery',form);
    assert.deepEqual(calls[0],['/api/world/calendar/next',{method:'POST'}]);
    assert.deepEqual(calls[1],['/api/sidequests/123/cancel',{method:'POST'}]);
    assert.equal(calls[2][1].body,'{"deleteReason":"test"}');
    assert.equal(calls[3][1].headers['Content-Type'],'application/json');
    assert.equal(calls[4][1].body,'false');
    assert.equal(calls[5][1].body,form);
    assert.equal(calls[5][1].headers,undefined);
  } finally {globalThis.fetch=original}
});
test('HTTP error retains status, code and correlation ID and never resolves a failed upload', async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async()=>Response.json({error:'Já prestou tributo',code:'LIMIT',requestId:'r-1'},{status:429});
  try{await assert.rejects(api.upload('/cemetery',new FormData()),e=>e instanceof ApiError&&e.status===429&&e.code==='LIMIT'&&e.requestId==='r-1'&&e.message==='Já prestou tributo')}finally{globalThis.fetch=original}
});
test('HTML proxy errors, malformed successes, no-content and transport failures are distinguishable',async()=>{
 const original=globalThis.fetch;
 try{
  globalThis.fetch=async()=>new Response('<html>proxy</html>',{status:502,headers:{'content-type':'text/html','x-request-id':'r-2'}});
  await assert.rejects(api.get('/me'),e=>e.status===502&&e.requestId==='r-2');
  globalThis.fetch=async()=>new Response('<html>not JSON</html>',{status:200,headers:{'content-type':'text/html'}});
  await assert.rejects(api.get('/me'),e=>e.status===200&&e.code==='INVALID_RESPONSE');
  globalThis.fetch=async()=>new Response(null,{status:204});
  assert.equal(await api.delete('/x'),null);
  globalThis.fetch=async()=>{throw new TypeError('fetch failed')};
  await assert.rejects(api.get('/me'),e=>e.status===0&&e.code==='NETWORK_ERROR');
 }finally{globalThis.fetch=original}
});
test('does not display internal SQL error details',async()=>{
 const original=globalThis.fetch;globalThis.fetch=async()=>Response.json({error:'SELECT secret FROM users'},{status:500});
 try{await assert.rejects(api.get('/users'),e=>e.status===500&&!e.message.includes('SELECT'))}finally{globalThis.fetch=original}
});
