const {chromium}=require('playwright');
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const root=path.resolve(__dirname,'../../foundry-module/nimrod-session/scripts');
const out=path.resolve(__dirname,'../node_modules/.cache/session-replay');fs.mkdirSync(out,{recursive:true});
const base='http://127.0.0.1:53191',id='00000000-0000-4000-8000-000000000001';
const session={id,title:'QA Native Replay',number:1,startedAt:'2027-01-01T21:00:00Z'};
const stamp='2027-01-01T21:00:00Z';
const token={id:'t1',actorName:'Guerreiro QA',position:{x:100,y:100},hidden:false,width:75,height:75,texture:'/token.png'};
const snapshot={type:'SCENE_SNAPSHOT',sceneId:'s',sceneName:'QA - Taverna',background:'/map.png',dimensions:{x:0,y:0,width:800,height:600},tiles:[{id:'table',texture:'/tile.png',x:350,y:200,width:100,height:100}],tokens:[token,{...token,id:'t2',actorName:'Aliado QA',position:{x:500,y:350}}],occurredAt:stamp};
const move={type:'TOKEN_MOVED',sceneId:'s',tokenId:'t1',actorName:'Guerreiro QA',from:{x:100,y:100},to:{x:350,y:300},path:[{x:100,y:100},{x:350,y:100},{x:350,y:300}],durationMs:1200,occurredAt:'2027-01-01T21:00:01Z'};
const roll={type:'DICE_ROLLED',actorName:'Guerreiro QA',rolls:[{formula:'1d20+3',total:16}],occurredAt:'2027-01-01T21:00:03Z'};
const map='<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="#625746"/><rect x="30" y="30" width="740" height="540" fill="#a49173" stroke="#3f3125" stroke-width="20"/><path d="M30 150H770 M30 300H770 M30 450H770 M200 30V570 M400 30V570 M600 30V570" stroke="#6d5c46" stroke-width="2"/><rect x="600" y="35" width="155" height="95" fill="#4e3b29" stroke="#c5a568" stroke-width="4"/></svg>';
const picture='<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><circle cx="50" cy="50" r="46" fill="#ba643a" stroke="#eecfa4" stroke-width="5"/><path d="M50 12 75 35 66 75 50 88 32 76 25 35Z" fill="#d5d4c9"/><path d="M50 18V73M33 43H67" stroke="#47433d" stroke-width="5"/></svg>';
(async()=>{
 const r=await fetch('http://192.168.0.160:30001/scripts/pixi.min.js');assert.equal(r.status,200);const pixi=await r.text();assert.match(pixi,/pixi\.js - v7\.4\.3/);
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
 try{
 const page=await browser.newPage({viewport:{width:1200,height:850}});page.setDefaultTimeout(15000);let fxClip=null;const reqs=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',r=>{
 const u=new URL(r.request().url());if(u.origin!==base)return r.abort();
 if(u.pathname==='/game')return r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><body style="background:#20252a;color:white"><button id="open">Replay Nimrod</button><div id="world">Live world untouched</div><script src="/pixi.js"></script></body>'});
 if(u.pathname==='/pixi.js')return r.fulfill({body:pixi,contentType:'text/javascript'});
 if(u.pathname==='/effect.webm')return r.fulfill({body:fxClip,contentType:'video/webm'});
 if(u.pathname.endsWith('.png'))return r.fulfill({body:u.pathname==='/map.png'?map:picture,contentType:'image/svg+xml'});
 if(/^\/[A-Za-z]+\.js$/.test(u.pathname))return r.fulfill({path:path.join(root,u.pathname),contentType:'text/javascript'});
 if(u.pathname.endsWith('/replays')){reqs.push(r.request().method());return r.fulfill({json:[session]});}
 if(u.pathname.endsWith('/replay')){reqs.push(r.request().method());return r.fulfill({json:{session,access:'narrator',events:u.searchParams.get('page')==='0'?[snapshot,move]:[roll],next:u.searchParams.get('page')==='0'?1:null}});}
 return r.abort();
 });
 await page.goto(base+'/game?nimrodReplayNative=1');
 await page.evaluate(async()=>{window.game={user:{id:'gm',isGM:true},world:{id:'world'},settings:{get:(_,k)=>k==='bridgeUrl'?location.origin+'/bridge':k==='missionIdentity'?{token:'fixture',worldId:'world',foundryUserId:'gm'}:null}};window.Hooks={on(){}};const {openFoundryReplay}=await import('/FoundryReplay.js');document.getElementById('open').onclick=openFoundryReplay;});
 await page.getByRole('button',{name:'Replay Nimrod'}).click();
 const dlg=page.getByRole('dialog',{name:'Replay Nimrod'});await dlg.locator('option',{hasText:'QA Native Replay'}).waitFor({state:'attached'});
 await dlg.getByRole('button',{name:'Abrir replay'}).click();await dlg.locator('[data-replay-engine="foundry-pixi"]').waitFor();
 await dlg.getByRole('heading',{name:'Posições iniciais'}).waitFor();await page.waitForTimeout(600);
 await dlg.getByRole('button',{name:'Reproduzir'}).click();await dlg.getByRole('heading',{name:'Token se moveu'}).waitFor();await page.waitForTimeout(350);
 await dlg.screenshot({path:path.join(out,'native-replay-prototype.png')});await dlg.getByRole('button',{name:'Pausar'}).click();await dlg.getByRole('button',{name:'Reproduzir'}).click();await dlg.getByText('1d20+3 = 16',{exact:true}).waitFor();await dlg.screenshot({path:path.join(out,'native-replay-roll.png')});
 await dlg.getByRole('combobox',{name:'Modo de replay'}).selectOption('light');await dlg.locator('[data-replay-board]').waitFor();assert.equal(await dlg.locator('[data-replay-engine]').count(),0);
 await dlg.getByRole('combobox',{name:'Modo de replay'}).selectOption('native');await dlg.locator('[data-replay-engine]').waitFor();
 await dlg.getByRole('button',{name:'Fechar'}).click();assert.equal(await page.locator('#world').innerText(),'Live world untouched');assert.deepEqual(reqs,['GET','GET','GET']);
 // Verify measured positions, path, pause and bounded rendering on the actual runtime.
 await page.evaluate(async({snapshot,move,roll})=>{const {createNativeReplayBoard}=await import('/NativeReplayPrototype.js');const e=document.createElement('div');e.style.cssText='width:1000px;height:700px';document.body.append(e);const probe=createNativeReplayBoard(e);const board={...snapshot,name:snapshot.sceneName,tokens:new Map(snapshot.tokens.map(t=>[t.id,t]))};probe.paint(board,snapshot,'narrator',false,1);window.probe=probe;window.playMove=()=>{board.tokens.set('t1',{...board.tokens.get('t1'),position:move.to});probe.paint(board,move,'narrator',true,1);};window.showRoll=()=>probe.paint(board,roll,'narrator',false,1);window.playFx=()=>probe.paint(board,{type:'SEQUENCER_EFFECT',sceneId:'s',position:{x:350,y:300},asset:'/effect.webm',width:100,height:100,rotation:0,durationMs:1500},'narrator',true,1);},{snapshot,move,roll});
 await page.waitForTimeout(500);const start=await page.evaluate(()=>probe.metrics());assert.equal(start.pixi,'7.4.3');assert.ok(start.textureBytes>0);
 await page.evaluate(()=>playMove());await page.waitForTimeout(300);let mid=await page.evaluate(()=>probe.metrics().positions.t1);assert.ok(mid.x>100&&mid.x<350&&Math.abs(mid.y-100)<1,JSON.stringify(mid));
 await page.evaluate(()=>probe.pause());const paused=await page.evaluate(()=>probe.metrics());await page.waitForTimeout(350);assert.deepEqual(await page.evaluate(()=>probe.metrics().positions.t1),paused.positions.t1);
 await page.evaluate(()=>probe.resume());await page.waitForTimeout(1200);const end=await page.evaluate(()=>probe.metrics());assert.deepEqual(end.positions.t1,{x:350,y:300});assert.ok(end.frames-start.frames<65);await page.evaluate(()=>showRoll());const idle=await page.evaluate(()=>probe.metrics());await page.waitForTimeout(300);assert.equal((await page.evaluate(()=>probe.metrics())).frames,idle.frames);
 fxClip=Buffer.from(await page.evaluate(async()=>{const c=document.createElement('canvas');c.width=c.height=96;const x=c.getContext('2d');const stream=c.captureStream(24);const rec=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8'});const parts=[];rec.ondataavailable=e=>parts.push(e.data);const done=new Promise(r=>rec.onstop=r);rec.start();for(let i=0;i<30;i++){x.clearRect(0,0,96,96);x.fillStyle='#ff9955';x.beginPath();x.arc(10+i*2.5,48,9,0,Math.PI*2);x.fill();await new Promise(r=>setTimeout(r,42));}rec.stop();await done;stream.getTracks().forEach(t=>t.stop());return Array.from(new Uint8Array(await new Blob(parts,{type:'video/webm'}).arrayBuffer()));}));
 assert.ok(fxClip.length>0);await page.evaluate(()=>playFx());await page.waitForFunction(()=>probe.metrics().effectTime>.08);await page.evaluate(()=>probe.pause());const fxPaused=await page.evaluate(()=>probe.metrics().effectTime);await page.waitForTimeout(250);assert.ok(Math.abs((await page.evaluate(()=>probe.metrics().effectTime))-fxPaused)<.06);await page.evaluate(()=>probe.resume());await page.waitForFunction(t=>probe.metrics().effectTime>t+.1,fxPaused);await page.evaluate(()=>probe.destroy());assert.equal(await page.locator('[data-replay-engine]').count(),0);assert.deepEqual(errors,[]);
 console.log(JSON.stringify({engine:start.pixi,textureBytes:start.textureBytes,peakTextureBytes:end.peakTextureBytes,movementFrames:end.frames-start.frames,initial:start.positions.t1,intermediate:mid,final:end.positions.t1,idleFrames:0,readOnly:reqs,errors}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
