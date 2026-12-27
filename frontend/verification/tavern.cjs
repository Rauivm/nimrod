// Two local browser contexts, real build and WebSocket, synthetic roster only.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium}=require('playwright');
const AxeBuilder=require('@axe-core/playwright').default;
const {startFixture}=require('./social-hub-fixture.cjs');
const out=path.resolve(__dirname,'../node_modules/.cache/tavern');
fs.mkdirSync(out,{recursive:true});
const errors=[];
const click=(p,name)=>p.getByRole('button',{name,exact:true}).click();
const log=p=>p.getByRole('log');
async function enter(browser,f,key,mobile) {
  const ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:1000},
    hasTouch:mobile,isMobile:mobile,reducedMotion:'reduce'});
  await ctx.addCookies([{url:f.base,name:'nimrod_fixture',value:key}]);
  await ctx.addInitScript(()=>localStorage.setItem('lgpd_seen','true'));
  const page=await ctx.newPage();
  page.setDefaultTimeout(90000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(f.base+(mobile?'/lobby/html5':'/?experience=classic'));
  if(!mobile) await page.getByRole('link',{name:'Taverna',exact:true}).click();
  await page.getByLabel('Mensagem para quem está perto').waitFor();
  return page;
}
async function travel(page,title) {
  await page.getByRole('button',{name:new RegExp('^'+title)}).click();
  await page.getByRole('heading',{name:title,exact:true}).waitFor();
}
async function capture(page,file) {
  const mobile=page.viewportSize().width<500;
  const layout=page.locator(mobile?'.tap-panel':'.tap-layout');
  await layout.evaluate(el=>el.scrollIntoView({block:'center'}));
  await page.mouse.move(1,1);
  await layout.screenshot({path:path.join(out,file+'.png')});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow '+file);
}
async function say(page,message) {
  await page.getByLabel('Mensagem para quem está perto').fill(message);
  await click(page,'Enviar mensagem');
  await log(page).getByText(message,{exact:false}).waitFor();
}
async function audit(page) {
  const report=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();
  assert.deepEqual(report.violations.map(v=>[v.id,v.nodes.map(n=>n.target)]),[]);
}
(async()=>{
  const f=await startFixture();
  const browser=await chromium.launch({channel:'msedge',headless:true});
  let a,b;
  try {
    f.accounts[0].character.name='Lira';
    f.accounts[1].character.name='Bento';
    a=await enter(browser,f,'one',false);
    b=await enter(browser,f,'two',true);
    for(const page of [a,b]) await page.locator('canvas[data-remote-avatars="1"]').waitFor();
    await say(a,'Alguém topa uma partida?');
    await log(b).getByText(/Alguém topa/).waitFor();
    await click(b,'Acenar');
    await log(a).getByText(/acena para a turma/).waitFor();
    await say(b,'Te encontro na mesa de dados!');
    await log(a).getByText(/Te encontro/).waitFor();
    await capture(a,'sala');
    console.log('chat + emote OK');
    await travel(a,'Duelo de dados');
    await say(a,'Que os dados tragam sorte!');
    await click(a,'Abrir para a turma');
    await b.getByText('Lira espera companhia').waitFor();
    await a.getByText('Esperando alguém se juntar…').waitFor();
    assert.equal(await log(b).getByText(/Que os dados/).count(),0);
    await travel(b,'Duelo de dados');
    const [left,right]=[...f.room.players.values()].map(p=>p.motion.position);
    assert(Math.hypot(left.x-right.x,left.y-right.y)>1.5,'visitors should be visible at different seats');
    await click(b,'Sentar à mesa');
    await click(a,'Lançar dados');
    await a.getByText('Esperando a outra jogada…').waitFor();
    await click(b,'Lançar dados');
    for(const p of [a,b])await p.locator('.tap-dice').first().waitFor();
    assert.deepEqual(await a.locator('.tap-dice').allTextContents(),await b.locator('.tap-dice').allTextContents());
    await capture(a,'dados');await capture(b,'dados-celular');
    console.log('distance + two-player dice OK');
    await click(a,'Jogar de novo');await click(b,'Aceitar revanche');
    await a.getByRole('button',{name:'Lançar dados'}).waitFor();
    await click(a,'Levantar');
    await b.getByRole('button',{name:'Abrir para a turma'}).waitFor();
    await click(b,'Fechar mesa');
    await Promise.all([travel(a,'Carta alta'),travel(b,'Carta alta')]);
    await click(b,'Abrir para a turma');await click(a,'Sentar à mesa');
    await click(b,'Virar carta');
    assert.equal(await a.locator('.tap-card').count(),0);
    await click(a,'Virar carta');
    for(const p of [a,b])await p.locator('.tap-card').first().waitFor();
    const cards=await a.locator('.tap-card').allTextContents();
    assert.deepEqual(cards,await b.locator('.tap-card').allTextContents());
    assert.equal(new Set(cards).size,2);
    await capture(a,'cartas');await capture(b,'cartas-celular');
    console.log('rematch + multiplayer cards OK');
    await audit(a);await audit(b);
    await click(b,'Levantar');
    await click(a,'Jogar com Nara · NPC');
    await click(a,'Virar carta');
    await a.locator('.tap-card').first().waitFor();
    await a.getByText('Nara · NPC',{exact:true}).waitFor();
    await capture(a,'nara');
    await audit(a);
    await click(a,'Levantar');
    await click(a,'Ir até Balcão');
    await click(a,'Chá de ervas');
    await log(a).getByText(/saboreia o chá/).waitFor();
    assert.equal(f.mutations(),0);
    assert.deepEqual(errors,[]);
    console.log('NPC + WCAG checks + no HTTP writes OK');
  } catch(error) {
    for(const [i,page] of [a,b].entries()) if(page)await page.screenshot({path:path.join(out,'error'+i+'.png'),fullPage:true}).catch(()=>{});
    console.error(errors);throw error;
  } finally {
    await browser.close();await f.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
