import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../../foundry-module/mission-panel.js',import.meta.url),'utf8');
const frontend=readFileSync(new URL('../src/components/TableChooser.jsx',import.meta.url),'utf8');
function makeHarness(source,{missions=[],isGM=true,linked=true,wrongAccount=false}={}) {
  const handlers=new Map(), intervals=[], calls=[], dialogs=[];
  let rows=missions, settings=linked?{token:'test-token',userId:'nimrod-user',worldId:'nimrod',foundryUserId:wrongAccount?'other':'foundry-user'}:{};
  class Element {
    constructor(tag){this.tag=tag;this.children=[];this.attrs={};this.style={};this.value='';this.textContent='';this.open=false;this.events={};}
    appendChild(n){this.children.push(n);if(n.tag==='dialog')dialogs.push(n);return n;}
    replaceChildren(){this.children=[];}
    setAttribute(k,v){this.attrs[k]=v;}
    addEventListener(k,v){this.events[k]=v;}
    showModal(){this.open=true;}
    close(){this.open=false;}
    remove(){this.open=false;}
    querySelector(sel){return this.flat().find(n=>sel==='.nm-content'?n.className==='nm-content':n.attrs.role==='status');}
    flat(){return [this,...this.children.flatMap(c=>c.flat())];}
  }
  const game={world:{id:'nimrod'},user:{id:'foundry-user',isGM},settings:{get:(_m,k)=>k==='missionIdentity'?settings:k==='nimrodUrl'?'https://example.test':k==='bridgeUrl'?'https://bridge.example.test/bridge':'',set:async(_m,k,v)=>{if(k==='missionIdentity')settings=v},register(){}}};
  const hooks={once:(n,fn)=>handlers.set(n,fn),on:(n,fn)=>handlers.set(n,fn),callAll:(n)=>calls.push({hook:n})};
  const doc={createElement:tag=>new Element(tag),body:new Element('body')};
  const fetch=async(url,opt)=>{calls.push({url,method:opt.method,headers:opt.headers});return {ok:true,status:200,json:async()=>rows};};
  const win={addEventListener(){},confirm(){throw Error('No confirmation on discovery')}};
  new Function('Hooks','game','document','window','fetch','setInterval','clearInterval','ui','console',source)(hooks,game,doc,win,fetch,(fn,ms)=>{intervals.push({fn,ms});return intervals.length;},()=>{}, {notifications:{warn(){}}},{warn(){}});
  handlers.get('init')();handlers.get('ready')();
  return {calls,dialogs,doc,poll:()=>intervals.find(i=>i.ms===15000).fn(),setRows:m=>{rows=m},settle:async()=>{for(let i=0;i<30;i++)await Promise.resolve()}};
}
const row=(id,opts={})=>({id,title:'Missão '+id,description:'Teste',status:'RUNNING',active_session_id:'session-'+id,session_number:1,context_id:null,narrator:true,narrator_id:null,canManage:true,display_date:'2026-12-31T12:00:00Z',min_players:1,max_players:4,min_level:1,max_level:10,participants:[],...opts});
test('single eligible narrator session offered once; never implicitly selects it',async()=>{const h=makeHarness(source,{missions:[row('A')]});await h.settle();assert.equal(h.dialogs.length,1);assert.equal(h.dialogs[0].flat().find(n=>n.tag==='select').value,'A');assert.equal(h.calls.some(c=>c.method==='POST'||c.hook==='nimrodTableChanged'),false);h.dialogs[0].close();h.poll();await h.settle();assert.equal(h.dialogs.length,1);h.setRows([row('B')]);h.poll();await h.settle();assert.equal(h.dialogs.length,2);});
test('multiple eligible sessions require explicit choice',async()=>{const h=makeHarness(source,{missions:[row('A'),row('B')]});await h.settle();assert.equal(h.dialogs.length,1);assert.equal(h.dialogs[0].flat().find(n=>n.tag==='select').value,'');assert.equal(h.calls.some(c=>c.method==='POST'),false);});
test('no prompt when no running mission, until a session becomes available',async()=>{const h=makeHarness(source,{missions:[row('A',{status:'OPEN',active_session_id:null})]});await h.settle();assert.equal(h.dialogs.length,0);h.setRows([row('A')]);h.poll();await h.settle();assert.equal(h.dialogs.length,1);});
test('player linked to Nimrod waits for narrator context',async()=>{const h=makeHarness(source,{isGM:false,missions:[row('A',{narrator:false,canManage:false})]});await h.settle();assert.equal(h.dialogs.length,0);h.setRows([row('A',{narrator:false,canManage:false,context_id:'context-A',narrator_id:'other-gm'})]);h.poll();await h.settle();assert.equal(h.dialogs.length,1);assert.equal(h.calls.some(c=>c.method==='POST'),false);});
test('no prompt for narrator signed in as Foundry player or another conducting narrator',async()=>{const a=makeHarness(source,{isGM:false,missions:[row('A')]});const b=makeHarness(source,{missions:[row('A',{context_id:'ctx',narrator_id:'other-gm'})]});await a.settle();await b.settle();assert.equal(a.dialogs.length,0);assert.equal(b.dialogs.length,0);});
test('unlinked or wrong foundry account never requests missions',async()=>{const a=makeHarness(source,{linked:false,missions:[row('A')]});const b=makeHarness(source,{wrongAccount:true,missions:[row('A')]});await a.settle();await b.settle();assert.equal(a.calls.length,0);assert.equal(b.calls.length,0);assert.equal(a.dialogs.length,0);assert.equal(b.dialogs.length,0);});
test('discovery uses bridge and never sends service key',async()=>{const h=makeHarness(source,{missions:[row('A')]});await h.settle();assert.equal(h.calls[0].url,'https://bridge.example.test/bridge/mission/nimrod/missions');assert.equal(h.calls[0].headers.Authorization,'Bearer test-token');assert.equal(h.calls[0].headers['X-Nimrod-Key'],undefined);});
test('Foundry entry does not request a launch token',()=>{assert.equal(frontend.includes("api.get('/foundry/launch?"),false);assert.equal(frontend.includes('await openFoundry();'),true);assert.equal(frontend.includes("url.search='';"),true);});
