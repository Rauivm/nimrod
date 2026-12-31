import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright';
const server=await createServer({server:{host:'127.0.0.1',port:5199,strictPort:true},plugins:[{name:'table-entry-fixture',configureServer(s){s.middlewares.use(async(req,res,next)=>{
 if(req.url==='/__entry-test'){res.setHeader('content-type','text/html; charset=utf-8');res.end(await s.transformIndexHtml(req.url,'<!doctype html><html><head></head><body><div id="root"></div><script type="module" src="/__entry-script"></script></body></html>'));return;}
 if(req.url==='/test-foundry/'){res.setHeader('content-type','text/html');res.end('<h1>Foundry normal login</h1>');return;}next();
});},resolveId(id){if(id==='/__entry-script')return '\0entry-script';},load(id){if(id==='\0entry-script')return "import React from 'react';import {createRoot} from 'react-dom/client';import {TableChooser} from '/src/components/TableChooser.jsx';createRoot(document.getElementById('root')).render(React.createElement(React.Fragment,null,React.createElement('button',{onClick:()=>window.dispatchEvent(new CustomEvent('nimrod:choose-table',{detail:{}}))},'Entrar na mesa'),React.createElement(TableChooser)));";}}]});
await server.listen();
let browser;
try {
 browser=await chromium.launch({channel:process.env.NIMROD_BROWSER_CHANNEL || (process.platform==='win32'?'msedge':undefined),headless:true});
 for(const status of [409,200]){
  const ctx=await browser.newContext(), page=await ctx.newPage(), requests=[],errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});page.on('console',m=>{if(m.type()==='error')console.error(m.text())});ctx.on('request',r=>{if(r.url().includes('/api/'))requests.push({method:r.method(),url:r.url()})});
  await ctx.route('**/api/foundry/choices',route=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(status===409?{error:'Confira o mundo associado à conta em Gerenciar associações.'}:[])}));
  await ctx.route('**/api/config',route=>route.fulfill({contentType:'application/json',body:JSON.stringify({foundryUrl:'http://127.0.0.1:5199/test-foundry/game?t=never-forward'})}));
  await page.goto('http://127.0.0.1:5199/__entry-test');
  await page.getByRole('button',{name:'Entrar na mesa'}).click();
  await page.getByText(status===409?'Confira o mundo associado à conta em Gerenciar associações.':'Nenhuma mesa disponível.',{exact:false}).waitFor();
  const opened=ctx.waitForEvent('page');
  await page.getByRole('button',{name:'Abrir Foundry sem iniciar missão'}).click();
  const foundry=await opened;
  await foundry.getByRole('heading',{name:'Foundry normal login'}).waitFor();
  assert.equal(foundry.url(),'http://127.0.0.1:5199/test-foundry/');
  assert.equal(await foundry.evaluate(()=>window.opener),null);
  await page.getByRole('dialog').waitFor({state:'hidden'});
  assert.equal(requests.filter(r=>r.method!=='GET').length,0);
  assert.equal(requests.filter(r=>r.url.includes('/foundry/launch')).length,0);
  assert.deepEqual(errors,[]);
  console.log('PASS: recovery from choices HTTP '+status+' without session or token');
  await ctx.close();
 }
 const ctx=await browser.newContext(), page=await ctx.newPage(), requests=[];
  const mission={id:'test-mission',title:'Teste',status:'RUNNING',active_session_id:'test-session',session_number:1,display_date:'2026-12-31T12:00:00Z',narrator:true,participants:[]};
  ctx.on('request',r=>{if(r.url().includes('/api/'))requests.push({method:r.method(),url:r.url()})});
  await ctx.route('**/api/foundry/choices',route=>route.fulfill({contentType:'application/json',body:JSON.stringify([mission])}));
  await ctx.route('**/api/config',route=>route.fulfill({contentType:'application/json',body:JSON.stringify({foundryUrl:'http://127.0.0.1:5199/test-foundry/game?t=never-forward'})}));
  await page.goto('http://127.0.0.1:5199/__entry-test');
  await page.getByRole('button',{name:'Entrar na mesa'}).click();
  await page.getByLabel('Aventura e sessão').selectOption(mission.id);
  const opened=ctx.waitForEvent('page');
  await page.getByRole('button',{name:'Continuar sessão 1'}).click();
  const foundry=await opened;
  await foundry.getByRole('heading',{name:'Foundry normal login'}).waitFor();
  assert.equal(foundry.url(),'http://127.0.0.1:5199/test-foundry/');
  assert.equal(await foundry.evaluate(()=>window.opener),null);
  assert.equal(requests.filter(r=>r.url.includes('/foundry/launch')).length,0);
  assert.equal(requests.filter(r=>r.method!=='GET').length,0);
  console.log('PASS: active session opens normal login without creating another session or launch JWT');
  await ctx.close();
} finally {await browser?.close();await server.close();}
