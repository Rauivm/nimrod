const {chromium}=require('playwright');
const AxeBuilder=require('@axe-core/playwright').default;
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const fs=require('node:fs');
const assert=require('node:assert/strict');
(async()=>{
  const {startArenaTestServer}=await import(pathToFileURL(path.resolve(__dirname,'../../backend/verification/arena-server.mjs')).href);
  const server=await startArenaTestServer(),output=path.resolve(__dirname,'../../node_modules/.cache/arena-character-status-20261127/ui');fs.mkdirSync(output,{recursive:true});
  let browser,page;const errors=[],audits=[];
  try{
    browser=await chromium.launch({headless:true,channel:'msedge'});
    const context=await browser.newContext({viewport:{width:1440,height:1100},reducedMotion:'reduce'});await context.addInitScript(()=>localStorage.setItem('lgpd_seen','true'));
    page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
    await page.goto(server.base+'/arena');const skip=page.getByRole('button',{name:/Pular/});if(await skip.isVisible().catch(()=>false))await skip.click();
    await page.getByRole('heading',{name:'Arena Livre',exact:true}).waitFor();const mode=page.getByLabel('Regras do duelo',{exact:true});assert.equal(await mode.inputValue(),'regulation');
    const character=page.getByLabel('Personagem',{exact:true});await character.selectOption(server.regulationCharacter.id);
    const start=page.getByRole('button',{name:'Confirmar duelo adaptado · gratuito',exact:true}),accept=page.getByLabel('Conferi e aceito o pacote adaptado deste personagem para a Arena Livre.',{exact:true});
    assert(await start.isDisabled());assert.equal(await accept.isChecked(),false);await page.getByText(`Pacote padronizado de ${server.regulationCharacter.name}`,{exact:true}).click();await page.getByText('Capacidades adaptadas por classe:',{exact:true}).waitFor();
    await accept.check();assert(await start.isEnabled());
    await page.getByRole('button',{name:'Autorizar como adversário no regulamento',exact:true}).click();await page.getByRole('button',{name:'Retirar autorização no regulamento',exact:true}).waitFor();await accept.uncheck();
    await page.getByRole('button',{name:'Retirar autorização no regulamento',exact:true}).click();await page.getByRole('button',{name:'Autorizar como adversário no regulamento',exact:true}).waitFor();assert(await start.isDisabled());
    await accept.check();await mode.selectOption('official');await page.getByRole('status').filter({hasText:'Ficha ainda indisponível'}).waitFor();await mode.selectOption('regulation');assert.equal(await accept.isChecked(),false);
    await accept.check();await character.selectOption(server.modern[2].id);await page.getByText('Pacote adaptado indisponível',{exact:true}).waitFor();assert(await start.isDisabled());
    await character.selectOption(server.regulationCharacter.id);assert.equal(await accept.isChecked(),false);await accept.check();
    for(const viewport of [{width:1440,height:1100},{width:390,height:844}]){
      await page.setViewportSize(viewport);await page.waitForFunction(width=>innerWidth===width&&document.documentElement.scrollWidth<=innerWidth,viewport.width,{timeout:5000});const result=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();assert.deepEqual(result.violations.map(v=>v.id),[]);audits.push({screen:'adapted-entry',viewport,violations:[]});await page.screenshot({path:path.join(output,`free-${viewport.width}.png`),fullPage:true});
    }
    await start.click();const dialog=page.getByRole('dialog');await dialog.getByText(/Pacote padronizado de/).first().waitFor();await dialog.getByText('Partida casual: sem alteração no ranking.',{exact:true}).waitFor({timeout:30000});await dialog.getByText('Nenhum lançamento registrado.',{exact:true}).waitFor();await page.screenshot({path:path.join(output,'free-report.png'),fullPage:true});await page.getByRole('button',{name:'Fechar diálogo',exact:true}).click();
    await page.locator('.arena-match').filter({hasText:'Regulamento Arena v1'}).first().waitFor();
    await context.addCookies([{name:'arena_ui',value:'gm',url:server.base}]);await page.reload();await page.getByRole('button',{name:'Painel do mestre',exact:true}).click();await page.getByRole('heading',{name:'Compatibilidade dos personagens',exact:true}).waitFor();
    const table=page.getByRole('table',{name:'Compatibilidade por modo de combate dos personagens sincronizados',exact:true});const rows=table.locator('tbody tr');assert((await rows.count())>3);
    for(const row of await rows.all()){
      const cells=row.getByRole('cell');assert.equal(await cells.count(),6);assert.match(await cells.nth(3).innerText(),/Suportado com pacote adaptado|Pacote indisponível/);assert(!await cells.nth(3).innerText().then(t=>t.includes('Mecânicas oficiais pendentes')));
    }
    const adapted=rows.filter({hasText:server.regulationCharacter.name});await adapted.getByRole('cell').nth(3).getByText('Suportado com pacote adaptado',{exact:true}).waitFor();await adapted.getByRole('cell').nth(4).getByText('Mecânicas oficiais pendentes',{exact:true}).waitFor();
    for(const viewport of [{width:1440,height:1100},{width:390,height:844}]){
      await page.setViewportSize(viewport);await page.waitForFunction(width=>innerWidth===width&&document.documentElement.scrollWidth<=innerWidth,viewport.width,{timeout:5000});const result=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();assert.deepEqual(result.violations.map(v=>v.id),[]);audits.push({screen:'compatibility',viewport,violations:[]});await page.screenshot({path:path.join(output,`compatibility-${viewport.width}.png`),fullPage:true});
    }
    assert.deepEqual(errors,[]);fs.writeFileSync(path.join(output,'results.json'),JSON.stringify({actualApiAndWorker:true,explicitConsent:true,consentResetOnModeAndCharacter:true,invalidIdentityBlocked:true,independentOfficialStatusForEveryRow:true,reportPersistedWithoutRewards:true,audits},null,2));console.log('PASS: adapted Free Arena, consent, source blocking, actual worker/report, all-character status columns, desktop/mobile accessibility');
  }catch(error){if(page){fs.writeFileSync(path.join(output,'failure.html'),await page.content());await page.screenshot({path:path.join(output,'failure.png'),fullPage:true});console.error({pageErrors:errors,layout:await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth}))});}throw error;}
  finally{await browser?.close();await server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
