import Fastify from 'fastify';
import { describe, it, expect } from 'vitest';
import { randomUUID } from 'node:crypto';
import { installHttpDiagnostics } from '../src/lib/httpDiagnostics.js';

describe('HTTP diagnostics',()=>{
 it('preserves correlation on success, client failure, unknown route and internal errors',async()=>{
  const app=Fastify({requestIdHeader:false,genReqId:()=>randomUUID(),logger:false});
  installHttpDiagnostics(app);
  app.get('/ok',async()=>({ok:true}));
  app.get('/bad',async()=>{throw Object.assign(new Error('Entrada inválida'),{statusCode:400,code:'BAD_INPUT'})});
  app.get('/internal',async()=>{throw new Error('postgres private SQL and credential')});
  try{
   const good=await app.inject({url:'/ok',headers:{'request-id':'forged'}});
   expect(good.statusCode).toBe(200);expect(good.headers['x-request-id']).not.toBe('forged');
   for(const [url,status,error,code] of [
    ['/bad',400,'Entrada inválida','BAD_INPUT'],
    ['/missing?token=secret',404,'Endpoint não encontrado.','ROUTE_NOT_FOUND'],
    ['/internal',500,'Erro interno do servidor.',undefined],
   ]){
    const response=await app.inject({url});const body=response.json();
    expect(response.statusCode).toBe(status);expect(body.error).toBe(error);
    expect(body.requestId).toBe(response.headers['x-request-id']);expect(body.code).toBe(code);
    expect(response.body).not.toContain('postgres private SQL');
   }
  }finally{await app.close()}
 });
 it('reproduces Fastify empty JSON POST as 400 and allows correct bodyless action',async()=>{
  const app=Fastify();installHttpDiagnostics(app);app.post('/action',async()=>({ok:true}));
  try{
   const invalid=await app.inject({method:'POST',url:'/action',headers:{'content-type':'application/json'}});
   expect(invalid.statusCode).toBe(400);expect(invalid.json().code).toBe('FST_ERR_CTP_EMPTY_JSON_BODY');
   expect((await app.inject({method:'POST',url:'/action'})).statusCode).toBe(200);
  }finally{await app.close()}
 });
});
