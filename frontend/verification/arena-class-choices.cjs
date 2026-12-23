// Isolated component QA. No Foundry/server data or production API is used.
const {createServer}=require('node:http');
const {once}=require('node:events');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {build}=require('esbuild');
const {chromium}=require('playwright');
const AxeBuilder=require('@axe-core/playwright').default;
(async()=>{
  const source=`import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import Choices from './src/modules/arena/ClassChoices2024.jsx';import {eventText} from './src/modules/arena/CombatReport.jsx';
const ids=['barbarian','bard','cleric','druid','fighter','monk','paladin','ranger','rogue','sorcerer','warlock','wizard'],subclasses={druid:'land',ranger:'hunter',sorcerer:'draconic',warlock:'fiend'};
const spells=[['magic-missile',1],['scorching-ray',2],['fireball',3],['lightning-bolt',3],['eldritch-blast',0]].map(([id,level])=>({_id:'item:'+id,type:'spell',name:id,system:{identifier:id,level,activation:{type:'action'}}}));
const character={verification:{classes:ids.map(id=>({id,level:20,subclass:subclasses[id]}))},arena_source:{items:[...spells,{_id:'official-pouch',name:'Bolsa oficial',type:'equipment',system:{identifier:'component-pouch',quantity:1}}]}};
function App(){const [selection,setSelection]=useState({});return <main><h1>Escolhas oficiais da Arena</h1><Choices character={character} selection={selection} update={(key,value)=>setSelection(s=>({...s,[key]:value}))}/><pre aria-label="Prévia das escolhas">{JSON.stringify(selection)}</pre></main>};
window.reportSample=eventText({type:'companion-summoned',actor:0,companion:2,ac:11,maxHp:1},['Mestre','Rival','Coruja familiar de Mestre']);createRoot(document.getElementById('root')).render(<App/>);`;
  const bundle=await build({stdin:{contents:source,resolveDir:path.resolve(__dirname,'..'),loader:'jsx'},bundle:true,write:false,format:'esm',jsx:'automatic',platform:'browser'});
  const server=createServer((req,res)=>{if(req.url==='/app.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.outputFiles[0].text);}else {res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>QA de escolhas da Arena</title><style>label{display:block;margin:8px}fieldset{margin:8px}pre{white-space:pre-wrap;overflow-wrap:anywhere}select{max-width:100%}</style></head><body><div id="root"></div><script type="module" src="/app.js"></script></body></html>');}});
  server.listen(0,'127.0.0.1');await once(server,'listening');let browser;
  const output=path.resolve(__dirname,'../../node_modules/.cache/arena-all-classes-20261126/ui');fs.mkdirSync(output,{recursive:true});
  try{
    browser=await chromium.launch({headless:true,channel:'msedge'});const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
    const origin=`http://127.0.0.1:${server.address().port}`;await page.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.abort());await page.goto(origin);await page.getByRole('heading').waitFor();
    assert.equal(await page.getByRole('checkbox',{checked:true}).count(),0);assert.equal(await page.getByLabel('Prévia das escolhas').innerText(),'{}');
    for(const [label,value]of [['Ordem divina','thaumaturge'],['Golpes abençoados','potent-spellcasting'],['Ordem primal','warden'],['Fúria elemental','primal-strike'],['Terra escolhida','arid'],['Presa do caçador','colossus-slayer'],['Tática defensiva','multiattack-defense'],['Dano desarmado','force'],['Afinidade elemental','fire'],['Resistência do Corruptor','fire']])await page.getByLabel(label,{exact:true}).selectOption(value);
    await page.getByRole('group',{name:'Formas conhecidas utilizadas na Arena'}).getByLabel('Lobo',{exact:true}).check();await page.getByRole('group',{name:'Metamagias oficiais'}).getByLabel('Magia Acelerada',{exact:true}).check();
    const invocations=page.getByRole('group',{name:'Invocações oficiais'});await invocations.getByLabel('Rajada Agonizante',{exact:true}).check();await page.getByRole('group',{name:'Truque escolhido para Rajada Agonizante'}).getByLabel('eldritch-blast',{exact:true}).check();
    await page.getByLabel('Magia de nível 1',{exact:true}).selectOption('magic-missile');await page.getByLabel('Magia de nível 2',{exact:true}).selectOption('scorching-ray');const signature=page.getByRole('group',{name:'Duas magias características'});await signature.getByLabel('fireball',{exact:true}).check();await signature.getByLabel('lightning-bolt',{exact:true}).check();
    await page.getByRole('group',{name:'Focos oficiais disponíveis'}).getByLabel('Mago',{exact:true}).selectOption('official-pouch');await page.getByRole('group',{name:'Classe de origem das magias'}).getByLabel('fireball',{exact:true}).selectOption('wizard');
    const selected=JSON.parse(await page.getByLabel('Prévia das escolhas').innerText());assert.deepEqual(selected.classOptions.wizard,{mastery:['magic-missile','scorching-ray'],signature:['fireball','lightning-bolt']});assert.deepEqual(selected.classOptions.druid,{order:'warden',fury:'primal-strike',land:'arid',forms:['wolf']});assert.deepEqual(selected.focusItems,{wizard:'official-pouch'});assert.deepEqual(selected.spellClasses,{'item:fireball':'wizard'});assert.deepEqual(selected.classOptions.warlock,{resistance:'fire',invocations:['agonizing-blast'],agonizing:['eldritch-blast']});
    assert.match(await page.evaluate(()=>window.reportSample),/Coruja familiar de Mestre: CA 11, 1 PV/);const audits=[];
    for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){await page.setViewportSize(viewport);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));const result=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();assert.deepEqual(result.violations.map(v=>v.id),[]);audits.push({viewport,violations:[]});await page.screenshot({path:path.join(output,`class-choices-${viewport.width}.png`),fullPage:true});}
    assert.deepEqual(errors,[]);fs.writeFileSync(path.join(output,'results.json'),JSON.stringify({component:'ClassChoices2024',classCount:12,explicitSelectionRoundtrip:true,reportNames:true,audits},null,2));console.log('PASS: class choices, official IDs, companion report labels, desktop/mobile accessibility');
  }finally{await browser?.close();server.close();await once(server,'close');}
})().catch(e=>{console.error(e);process.exitCode=1;});
