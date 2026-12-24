// After npm run build, use the same isolated PostgreSQL fixture as test:arena:ui.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { startArenaTestServer } from '../../backend/verification/arena-server.mjs';
import { strong, weak } from '../../backend/tests/arenaFixtures.js';
import { simulate } from '../../backend/src/services/arena/engine.js';

const output = fileURLToPath(new URL('../../node_modules/.cache/arena-replay/', import.meta.url));
const server = await startArenaTestServer();
let browser, page;
try {
  // Persist a deterministic old-engine PvP loss in the disposable test schema.
  const db = await import('../../backend/src/db/index.js');
  const rival = (await db.query('SELECT id,user_id,name FROM player_characters WHERE user_id<>$1 AND level=1 LIMIT 1', [server.player.id])).rows[0];
  const id = randomUUID(), seed = 'ae'.repeat(32);
  const snapshots = [rival,server.character].map((c,i) => ({
    profile:{...(i ? weak() : strong()), name:c.name}, strategy:'aggressive', characterId:c.id,
  }));
  const {events, ...result} = simulate({snapshots,seed});
  assert.equal(result.winner, 0);
  await db.query(`INSERT INTO arena_matches(id,requester_id,request_key,request_data,season_id,level,ranked,engine_version,rules_version,seed,snapshots,settings,status,result,finished_at)
    VALUES($1,$2,$3,'{"mode":"official"}','mvp',1,false,$4,$5,$6,$7,'{}','completed',$8,now())`,
    [id,rival.user_id,randomUUID(),result.engineVersion,result.rulesVersion,seed,JSON.stringify(snapshots),JSON.stringify(result)]);
  await db.query(`INSERT INTO arena_participants(match_id,slot,character_id,owner_id,ranked,entry_gold,active)
    VALUES($1,0,$2,$3,false,0,false),($1,1,$4,$5,false,0,false)`,[id,rival.id,rival.user_id,server.character.id,server.player.id]);
  await db.query(`INSERT INTO arena_match_events(match_id,sequence,event)
    SELECT $1,(e->>'sequence')::int,e FROM jsonb_array_elements($2::jsonb) e`,[id,JSON.stringify(events)]);

  browser = await chromium.launch({channel:'msedge',headless:true});
  const context = await browser.newContext({viewport:{width:1366,height:920}});
  page = await context.newPage();
  page.setDefaultTimeout(12000);
  const errors = [], reports = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (r.url().includes('/api/arena/matches/')) reports.push(r.url()); });
  await page.addInitScript(() => localStorage.setItem('lgpd_seen','true'));
  await page.route('**/*', r => r.request().url().startsWith(server.base + '/') ? r.continue() : r.abort());
  const button = name => page.getByRole('button', {name, exact:true});
  const dialog = page.getByRole('dialog', {name:'Relatório de combate'});
  const replay = dialog.getByRole('region', {name:'Replay do combate'});
  const slider = replay.getByRole('slider');
  const open = async pattern => {
    await page.locator('.arena-journal-list button').filter({hasText:pattern}).first().click();
    const response = page.waitForResponse(r => r.url().includes('/api/arena/matches/'));
    await button('Ver relatório completo').click();
    const match = await (await response).json();
    await dialog.getByRole('group',{name:'Combatentes'}).waitFor();
    await button('Assistir replay').click();
    await replay.waitFor();
    assert.equal(await slider.inputValue(), '0');
    assert.equal(await slider.getAttribute('max'), String(match.events.length-1));
    return match;
  };
  const finish = async match => {
    await slider.press('End');
    await button('Repetir').waitFor();
    assert.deepEqual(await replay.locator('.replay-vital span').evaluateAll(list => list.map(n => parseInt(n.innerText))),match.result.remainingHp);
    if (match.result.winner !== null) assert.equal(await replay.locator('.is-winner .replay-name').innerText(), match.snapshots[match.result.winner].profile.name);
    else assert.equal(await replay.locator('.is-winner').count(),0);
    assert.equal(await replay.locator('.replay-warning').count(),0);
  };
  const inspect = async label => {
    await dialog.screenshot({path:output+label+'.png'});
    assert(await dialog.evaluate(d => d.scrollWidth <= d.clientWidth));
    assert(await replay.evaluate(d => [...d.querySelectorAll('button,select,.replay-name,.replay-narration,.replay-vital')].every(n=>n.scrollWidth <= n.clientWidth + 1)));
    const audit = await new AxeBuilder({page}).include('.arena-replay').analyze();
    assert.deepEqual(audit.violations.map(v=>[v.id,v.nodes.map(n=>n.target)]),[]);
    console.log('PASS',label,'layout and axe');
  };
  await page.goto(server.base + '/arena?view=lutas&scope=mine');
  await button('Pular abertura').click();
  const npc = await open(/Gladiador NPC de teste.*Vitória/s);
  assert.equal(npc.snapshots[npc.result.winner].characterId,server.character.id);
  assert.match(await replay.innerText(),/NPC/);
  await replay.getByLabel('Velocidade do replay').selectOption('4');
  await button('Reproduzir').click();
  await page.waitForFunction(() => Number(document.querySelector('.arena-replay input').value)>0);
  await button('Pausar').click();
  const pause = await slider.inputValue();
  await page.waitForTimeout(520);
  assert.equal(await slider.inputValue(), pause);
  await button('Voltar ao início').click();
  assert.match(await replay.locator('.replay-narration').innerText(),new RegExp('d20 · '+npc.events[0].roll));
  await replay.getByLabel('Ir para rodada').selectOption({label:'Rodada 1'});
  assert.equal(Number(await slider.inputValue()),npc.events.findIndex(e=>e.round===1));
  await button('Evento anterior').click();
  await button('Próximo evento').click();
  const attack = npc.events.findIndex(e=>e.type==='attack' && e.hit);
  while (Number(await slider.inputValue())<attack) await slider.press('ArrowRight');
  assert.equal(Number(await slider.inputValue()),attack);
  await inspect('npc');
  await finish(npc);
  assert.equal(reports.length,1);
  await button('Voltar ao relatório').click();
  await dialog.getByText('Dados para reprodução e auditoria').click();
  await dialog.locator('pre').getByText(/sequence/).first().waitFor();
  assert.deepEqual(JSON.parse(await dialog.locator('pre').innerText()).events,npc.events);
  await button('Fechar diálogo').click();
  console.log('PASS NPC win, playback, navigation and original audit');

  const caster = await open(/nível 20/);
  const shape = caster.events.findIndex(e=>e.type==='wild-shape');
  assert(shape>=0);
  for(let n=0;n<shape;n++) await slider.press('ArrowRight');
  assert.match(await replay.innerText(),/assume a forma/);
  assert.equal(await replay.locator('.is-active .replay-burst').count(),1);
  assert.equal(await replay.evaluate(el=>el.classList.contains('cue-spell')),true);
  await inspect('druid');
  await finish(caster);
  await button('Fechar diálogo').click();

  await page.setViewportSize({width:360,height:800});
  await page.emulateMedia({reducedMotion:'reduce'});
  const pvp = await open(/Entre jogadores.*Derrota/s);
  assert.equal(pvp.id,id);
  assert.equal(await replay.locator('.replay-kind').filter({hasText:/Jogador/i}).count(),2);
  await finish(pvp);
  await inspect('pvp-mobile');
  await slider.press('ArrowLeft');
  assert(await replay.locator('.replay-burst').evaluate(el=>getComputedStyle(el).animationName==='none'));
  await button('Reproduzir').click();
  await button('Repetir').waitFor();
  await button('Repetir').click();
  await button('Pausar').waitFor();
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  console.log('PASS PvP loss, reduced motion, auto-stop, restart and Escape');

  const route = '**/api/arena/matches/'+id;
  let record = {...pvp,events:[],settings:null,rewards:null};
  await page.route(route,r => r.fulfill({json:record}));
  await button('Ver relatório completo').click();
  await dialog.getByText(/Sem eventos registrados/).waitFor();
  assert.equal(await button('Assistir replay').count(),0);
  await button('Fechar diálogo').click();
  record = {...pvp,events:[events[0],null,{type:'attack',target:1,hit:true,sequence:2}]};
  await button('Ver relatório completo').click();
  await button('Assistir replay').click();
  await slider.press('End');
  assert.match(await replay.innerText(),/Registro parcial/);
  assert.match(await replay.innerText(),/PV sem registro/);
  assert.doesNotMatch(await replay.innerText(),/undefined|NaN|venceu/);
  await page.setViewportSize({width:320,height:640});
  await inspect('incomplete-mobile');
  assert.deepEqual(errors,[]);
  console.log('PASS missing and incomplete history, no page errors');
} catch (e) {
  if (page) await page.screenshot({path:output+'failure.png'}).catch(()=>{});
  throw e;
} finally {
  await browser?.close();
  await server.close();
}
