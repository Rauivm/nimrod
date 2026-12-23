// Local real API/UI verification only; startArenaTestServer guards the disposable DB.
const {chromium}=require('playwright');
const AxeBuilder=require('@axe-core/playwright').default;
const {pathToFileURL}=require('node:url');
const {randomUUID}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
(async()=>{
  const {startArenaTestServer}=await import(pathToFileURL(path.resolve(__dirname,'../../backend/verification/arena-server.mjs')).href);
  const server=await startArenaTestServer(),db=await import(pathToFileURL(path.resolve(__dirname,'../../backend/src/db/index.js')).href),output=path.resolve(__dirname,'../../node_modules/.cache/arena-regulation-fighter-hp-20261126/ui');
  fs.mkdirSync(output,{recursive:true});let browser;const errors=[],audits=[];
  try{
    const add=async mixed=>{
      // These are explicitly synthetic fixtures, never official Actor writes.
      const source=structuredClone(server.modern[0].source),classes=source.items.filter(i=>i.type==='class');assert.equal(classes.length,1);assert.equal(classes[0].system.identifier,'fighter');
      classes[0].system.levels=mixed?5:6;
      if(mixed)source.items.push({_id:'synthetic-wizard-dip',type:'class',name:'Synthetic Wizard',system:{identifier:'wizard',levels:1,source:{rules:'2024',book:'synthetic UI fixture'}}});
      const id=randomUUID(),name=mixed?'Guerreiro 5 / Mago 1 de teste':'Guerreiro puro 6 de teste';
      await db.query(`INSERT INTO player_characters(id,user_id,name,level,arena_source,foundry_actor_id,foundry_world_id) VALUES($1,$2,$3,6,$4,$5,'arena-ui-test')`,[id,server.player.id,name,JSON.stringify(source),id.slice(0,16)]);
      return {id,name,source};
    };
    const pure=await add(false),mixed=await add(true);
    browser=await chromium.launch({headless:true,channel:'msedge'});const gm=await browser.newContext(),player=await browser.newContext({viewport:{width:1440,height:1100}});
    for(const c of [gm,player])await c.addInitScript(()=>localStorage.setItem('lgpd_seen','true'));await gm.addCookies([{name:'arena_ui',value:'gm',url:server.base}]);
    const g=await gm.newPage(),p=await player.newPage();for(const page of [g,p])page.on('pageerror',e=>errors.push(e.message));
    const ready=async page=>{await page.goto(server.base+'/arena');const skip=page.getByRole('button',{name:/Pular/});if(await skip.isVisible().catch(()=>false))await skip.click();await page.getByRole('heading',{name:'Arena Livre',exact:true}).waitFor();};
    await ready(g);await g.getByText('Criar torneio',{exact:true}).click();const create=g.locator('.arena-tournament-create');await create.getByLabel('Nome do torneio',{exact:true}).fill('PV exclusivo de guerreiro puro');await create.getByLabel('Nível exato',{exact:true}).fill('6');await create.getByLabel('Edição',{exact:true}).selectOption('arena');await create.getByRole('button',{name:'Criar inscrições',exact:true}).click();
    await ready(p);const card=p.locator('.arena-tournament').filter({has:p.getByRole('heading',{name:'PV exclusivo de guerreiro puro',exact:true})});await card.getByText('Inscrever ou atualizar meu personagem',{exact:true}).click();
    const select=card.getByLabel('Personagem no torneio',{exact:true}),consent=card.getByLabel('Aceito o pacote padronizado e autorizo os duelos deste regulamento.',{exact:true});
    await select.selectOption(pure.id);await card.getByText(`Pacote padronizado de ${pure.name}`,{exact:true}).click();await card.getByText(/69 PV · CA 18/).waitFor();await card.getByText(/Bônus de guerreiro puro: \+3 PV sobre os 66 PV base/).waitFor();assert.equal(await consent.isChecked(),false);
    for(const viewport of [{width:1440,height:1100},{width:390,height:844}]){
      await p.setViewportSize(viewport);assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));const audit=await new AxeBuilder({page:p}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();assert.deepEqual(audit.violations.map(v=>v.id),[]);audits.push({viewport,violations:[]});await card.screenshot({path:path.join(output,`pure-${viewport.width}.png`)});
    }
    await consent.check();await select.selectOption(mixed.id);assert.equal(await consent.isChecked(),false);const preview=card.locator('.arena-regulation-preview');if(!await preview.evaluate(el=>el.open))await preview.locator('summary').click();await card.getByText(/66 PV · CA 18/).waitFor();assert.equal(await card.getByText(/Bônus de guerreiro puro:/).count(),0);await card.screenshot({path:path.join(output,'multiclass-390.png')});
    for(const c of [pure,mixed])assert.deepEqual((await db.query('SELECT arena_source FROM player_characters WHERE id=$1',[c.id])).rows[0].arena_source,c.source);
    assert.deepEqual(errors,[]);fs.writeFileSync(path.join(output,'results.json'),JSON.stringify({actualApi:true,pureFighterHp:69,pureFighterBonus:3,multiclassHp:66,multiclassBonusAbsent:true,consentResetsOnCharacterChange:true,sourcesUnchanged:true,audits},null,2));console.log('PASS: real API pure Fighter HP preview, multiclass exclusion, consent reset and desktop/mobile accessibility');
  }finally{await browser?.close();await server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
