// Isolated visual/behavior QA: no production API, database or Foundry connection.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.NIMROD_PLAYWRIGHT || 'playwright');
const AxeBuilder = require('@axe-core/playwright').default;
const base = process.env.NIMROD_UI_TEST_URL || 'http://127.0.0.1:5191';
const output = path.resolve(__dirname, '../../node_modules/.cache/nimrod-paper-hub');
const passed = [], failures = [], pageErrors = [], accessibility = [], requests = [];
fs.mkdirSync(output, { recursive: true });

const player = { id: 'paper-fixture-player', displayName: 'Liora · QA', name: 'Liora', role: 'PLAYER', avatarUrl: null };
const character = { id: 'paper-character', name: 'Liora das Estrelas · QA', level: 5, active: true, retired: false, dead: false, xp: 300, xpNext: 1000, classes: [] };
const template = { kind: 'MISSION', title: 'As ruínas de Valdoria · QA', description: 'Uma torre abandonada guarda os mapas de um reino esquecido. Conteúdo isolado de teste.', creator_id: 'paper-gm', creator_name: 'Rafael · QA', gm_id: 'paper-gm', gm_name: 'Rafael · QA', status: 'OPEN', registrations_open: true, min_players: 1, max_players: 4, max_reserves: 2, min_level: 1, max_level: 8, player_count: 2, reserve_count: 0, approval_required: false, participants: [], reactions: [], sessions: [], gmRequests: [], user_joined: false, datetime: '2026-12-15T23:00:00Z', registration_deadline: null, created_at: '2026-12-01T02:00:00Z' };
const calendar = { season: 'SPRING', nextSeason: 'SUMMER', year: 1492, currentSession: 17, weekOfSeason: 5, sessionInYear: 17, sessionsUntilNextSeason: 7, effects: [], updatedAt: '2026-12-01T02:00:00Z' };
const fullText = 'O grupo voltou de Valdoria com novas histórias. Este texto de fixture deve aparecer inteiro, inclusive esta última frase sobre o mapa recuperado.';
const post = (index = 0) => ({ id: `paper-post-${index}`, content: index ? `Publicação de teste ${index}` : fullText, author: player, createdAt: new Date(Date.UTC(2026, 11, 1, 12) - index * 60000).toISOString(), likeCount: 3, likedByMe: false, replyCount: 0 });
const initialMissions = () => [
  { ...template, id: 'paper-mission-1', recommended_character: character.name },
  { ...template, id: 'paper-mission-2', title: 'O último farol · QA', status: 'RUNNING', confirmed: true, user_joined: true, datetime: null, participants: [{ userId: player.id, characterId: character.id, characterName: character.name, level: 5 }] },
  { ...template, id: 'paper-notice', title: 'Combinados da turma · QA', kind: 'NOTICE' },
];

function fixtureState() { return { replies: new Map(), notifications: [], alerts: [], missions: initialMissions(), posts: [post()], failPath: '', failPost: false, paginated: false, sockets: new Set(), mutations: [] }; }
async function setup(context, state, role = 'PLAYER') {
  const me = role === 'PLAYER' ? player : { ...player, id: 'paper-gm', displayName: 'Rafael · QA', role };
  await context.addInitScript(({ id }) => {
    localStorage.setItem('lgpd_seen', 'true');
    localStorage.setItem(`nimrod:experience:${id}`, 'classic');
  }, { id: me.id });
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    return url.origin === new URL(base).origin ? route.continue() : route.abort();
  });
  await context.route('**/api/**', async route => {
    const req = route.request(), url = new URL(req.url()), p = url.pathname.replace(/^\/api/, ''), method = req.method();
    const body = req.postData() ? req.postDataJSON() : null;
    requests.push({ p, method, body, query: url.search });
    if (state.failPath === p || (p === '/posts' && method === 'POST' && state.failPost)) return route.fulfill({ status: 503, json: { error: 'Falha de leitura simulada · QA' } });
    let json;
    if (p === '/me') json = me;
    else if (p === '/me/characters' || p === '/me/characters/available') json = [character];
    else if (p === '/online-users') json = [me, { id: 'paper-other', displayName: 'Nina · QA', role: 'PLAYER' }];
    else if (p === '/world/calendar') json = calendar;
    else if (p === '/notifications') json = { items: state.notifications };
    else if (p.startsWith('/notifications/') && method === 'PATCH') {
      state.notifications.find(n => n.id === p.split('/')[2]).read_at = new Date().toISOString();
      json = { read: true };
    }
    else if (p.endsWith('/dismiss') && method === 'POST') {
      state.alerts.find(n => n.id === p.split('/')[4]).seen = true;
      json = { dismissed: true };
    }
    else if (p === '/arena') {
      const daily = { day: '2026-12-24', reset: new Date(Date.now()+3600000).toISOString(),
        opponent: 'Sentinela de Bronze', image: {kind:'builtin'}, ...(state.dailyPlayed ?
          {status:'completed',matchId:'daily-duel',outcome:'loss'} : {status:'available',key:'d'.repeat(64)}) };
      const profile = {format:4,name:character.name,level:5,classes:[{id:'fighter',level:5,rules:'2024'}],
        abilities:{str:16,dex:12,con:14,int:10,wis:10,cha:10},maxHp:60,sourceAc:17,weapon:'Espada',
        damageScale:1,healingFraction:0.5,spells:[],adaptations:[]};
      json = {matches:[],categories:['I','II','III'],settings:{},characters:[{...character,
        regulation:{profile,free:{quoteHash:'f'.repeat(64),daily}}}]};
    }
    else if (p === '/arena/community/rematch/daily-duel') json = {characterId:character.id, opponent:'Sentinela de Bronze',isNpc:true};
    else if (p === '/arena/regulation/free/matches' && method === 'POST') {
      state.dailyPlayed = true;
      json = {id:body.rematchMatchId ? 'second-duel' : 'daily-duel'};
    }
    else if (p.startsWith('/arena/matches/')) {
      const daily = p.endsWith('/daily-duel');
      json = {status:'completed',canRematch:daily,request_data:daily?{dailyDay:'2026-12-24'}:{rematchMatchId:'daily-duel'},
        snapshots:[character.name,'Sentinela de Bronze'].map(name=>({strategy:'balanced',profile:{name,maxHp:60,level:5,class:'fighter'}})),
        events:[],rewards:[],settings:{maxRounds:50},result:{winner:daily?1:0,rounds:3,remainingHp:daily?[0,10]:[12,0]}};
    }
    else if (p === '/arena/community/highlights') json = [{ userId: 'paper-other', character: 'Nina', name: 'Primeira vitória', earnedAt: '2026-12-14T16:00:00Z' }];
    else if (p === '/arena/community/alerts') json = state.alerts;
    else if (p === '/posts/paper-post-0/like' && method === 'POST') {
      json = { liked: false, likeCount: 5 };
      for (const socket of state.sockets) {
        for (const change of [{ likeCount: 5, likedByMe: false }, { likeCount: 6 }]) {
          socket.send(JSON.stringify({ type: 'POST_LIKED', data: { postId: post().id, ...change } }));
        }
      }
    }
    else if (p === '/posts' && method === 'POST' && body.parentId) {
      const rows = state.replies.get(body.parentId) || [];
      json = { ...post(), id: 'my-reply', parentId: body.parentId, content: body.content, parentReplyCount: rows.length + 1 };
      state.replies.set(body.parentId, [...rows, json]);
      for (const socket of state.sockets) socket.send(JSON.stringify({ type: 'REPLY_CREATED', data: json }));
    }
    else if (p === '/posts' && method === 'POST') {
      json = { ...post(), id: `created-post-${state.mutations.length}`, content: body.content,
        author: { ...me, ...(body.characterId ? { characterId: character.id, characterName: character.name, characterLevel: character.level } : {}) } };
      state.posts.unshift(json); state.mutations.push({ p, method, body });
    } else if (p === '/posts') {
      json = state.paginated ? (url.searchParams.has('before') ? [post(20)] : Array.from({ length: 20 }, (_, i) => post(i))) : state.posts;
    } else if (/^\/posts\/[^/]+\/replies$/.test(p)) json = state.replies.get(p.split('/')[2]) || [];
    else if (p === '/missions' && method === 'POST') { json = { ...template, ...body, id: 'paper-created-mission' }; state.missions.unshift(json); state.mutations.push({ p, method, body }); }
    else if (p === '/missions') json = url.searchParams.get('view') === 'home'
      ? [...state.missions].sort((a,b) => Number(!!b.confirmed) - Number(!!a.confirmed)) : state.missions;
    else if (/^\/missions\/[^/]+$/.test(p)) json = state.missions.find(m => m.id === p.split('/')[2]) || { ...template, id: p.split('/')[2] };
    else if (/^\/players\/.+\/profile$/.test(p)) json = { user: me, characters: [character], stats: { totalMissions: 8, activeMissions: 2 } };
    else if (p === '/config') json = { foundryUrl: 'http://example.invalid' };
    else if (p === '/foundry/identity-links') json = [];
    else json = [];
    return route.fulfill({ status: 200, json });
  });
  await context.routeWebSocket('**/ws', socket => {
    state.sockets.add(socket);
    socket.send(JSON.stringify({ type: 'CONNECTED', ts: Date.now() }));
    socket.onClose(() => state.sockets.delete(socket));
  });
}
async function go(page, route = '/') {
  await page.goto(base + route);
  const skip = page.getByRole('button', { name: 'Pular abertura' });
  await skip.waitFor({ timeout: 15000 });
  await skip.click();
  await page.locator('.site-main').waitFor();
  await page.locator('.app-loading').waitFor({ state: 'detached' });
  if (route === '/') await page.getByRole('heading', { name: /^Olá, / }).waitFor();
}
async function noOverflow(page, label) {
  const size = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth }));
  assert.ok(size.document <= size.viewport + 1, `${label}: ${JSON.stringify(size)}`);
}
async function audit(page, label) {
  const report = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  accessibility.push({ label, violations: report.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.map(n => ({ target: n.target, summary: n.failureSummary })) })) });
}
async function test(name, fn) {
  if (process.env.NIMROD_PAPER_TEST_FILTER && !new RegExp(process.env.NIMROD_PAPER_TEST_FILTER).test(name)) return;
  try { await fn(); passed.push(name); console.log('PASS ' + name); }
  catch (error) { failures.push({ name, error: error.stack }); console.log('FAIL ' + name + ': ' + error.message); }
}
function listen(page) { page.on('pageerror', e => pageErrors.push(e.message)); }

(async () => {
  const browser = await chromium.launch({ channel: process.env.NIMROD_BROWSER_CHANNEL || 'msedge', headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  const state = fixtureState(); await setup(context, state);
  const page = await context.newPage(); listen(page);
  page.setDefaultTimeout(12000);
  try {
    await test('desktop home renders API-backed content, complete posts and original identity', async () => {
      await go(page);
      await page.getByRole('heading', { name: 'Próximas aventuras' }).waitFor();
      await page.getByRole('heading', { name: 'O que rolou por aqui' }).waitFor();
      await page.getByText(fullText, { exact: true }).waitFor();
      await page.getByText('Nina · QA', { exact: true }).waitFor();
      await page.getByText('Níveis 1–8', { exact: true }).first().waitFor();
      assert.equal(await page.getByText('Níveis 1–8', { exact: true }).count(), 2);
      assert.equal(await page.locator('.post-content').first().innerText(), fullText);
      assert.equal(await page.locator('.app-brand .brand-seal').count(), 1);
      await page.locator('.home-root a[href="/calendar"]').first().waitFor();
      await noOverflow(page, 'desktop home');
      await audit(page, 'home desktop');
      await page.screenshot({ path: path.join(output, 'home-desktop.png'), animations: 'disabled' });
    });
    await test('primary navigation is concise and all previous secondary routes remain reachable', async () => {
      const nav = page.getByRole('navigation', { name: 'Menu principal' });
      for (const href of ['/', '/missions', '/arena', '/calendar', '/profile', '/lobby/html5']) assert.equal(await nav.locator(`a[href="${href}"]`).isVisible(), true, href);
      const details = nav.locator('details');
      assert.equal(await details.getAttribute('open'), null);
      await details.locator('summary').click();
      for (const href of ['/lobby', '/arena/ranking', '/sidequests', '/maps', '/cemetery', '/patch-notes', '/foundry-connect']) assert.equal(await nav.locator(`a[href="${href}"]`).isVisible(), true, href);
      assert.equal(await nav.locator('a[href="/gm/sessions"]').count(), 0);
      await details.locator('summary').click();
    });
    await test('expanded home summaries retain notice access and can be collapsed', async () => {
      await page.getByRole('button', { name: /^Mostrar mais/ }).click();
      await page.locator('.home-root a[href="/missions#mission-paper-notice"]').first().waitFor();
      const notice = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Combinados da turma · QA' }) });
      assert.equal(await notice.getByText('Níveis 1–8', { exact: true }).count(), 0);
      await page.getByRole('button', { name: 'Recolher resumo' }).click();
      assert.equal(await page.locator('.home-root a[href="/missions#mission-paper-notice"]').count(), 0);
    });
    await test('global table entry keeps the Foundry launch contract and reports failures', async () => {
      state.failPath = '/foundry/launch';
      await page.getByRole('button', { name: /^Entrar na mesa/ }).click();
      await page.locator('.ui-toast-error').getByText('Falha de leitura simulada · QA', { exact: true }).waitFor();
      assert.ok(requests.some(r => r.p === '/foundry/launch' && r.method === 'GET'));
      state.failPath = '';
    });
    await test('live post and mission events still update the home without duplicate content', async () => {
      const live = { ...post(99), id: 'paper-live-post', content: 'Conversa recebida pelo evento de teste.' };
      const updated = { ...state.missions[0], title: 'Valdoria atualizada pelo evento · QA' };
      state.posts.unshift(live); state.missions[0] = updated;
      for (const socket of state.sockets) {
        socket.send(JSON.stringify({ type: 'POST_CREATED', data: live }));
        socket.send(JSON.stringify({ type: 'POST_CREATED', data: live }));
        socket.send(JSON.stringify({ type: 'MISSION_UPDATED', data: { id: updated.id } }));
      }
      await page.getByText(live.content, { exact: true }).waitFor();
      await page.getByRole('heading', { name: updated.title }).waitFor();
      assert.equal(await page.getByText(live.content, { exact: true }).count(), 1);
      state.missions = initialMissions();
    });
    await test('mission summaries retain deep links and real board details', async () => {
      const link = page.locator('.home-root a[href="/missions#mission-paper-mission-1"]').first();
      await link.click();
      await page.locator('#mission-paper-mission-1').getByRole('heading', { name: template.title }).waitFor();
      assert.equal(new URL(page.url()).hash, '#mission-paper-mission-1');
      await noOverflow(page, 'legacy mission board with paper navigation');
      await go(page);
    });
    await test('post submission keeps its character payload and creates one final post', async () => {
      const input = page.getByRole('textbox', { name: 'Escrever uma publicação' });
      await page.getByRole('combobox', { name: 'Publicar como jogador ou personagem' }).selectOption(character.id);
      await input.fill('  Mensagem enviada na fixture, sem servidor real.  ');
      await page.locator('.composer').getByRole('button', { name: 'Publicar', exact: true }).click();
      await page.getByText('Mensagem enviada na fixture, sem servidor real.', { exact: true }).waitFor();
      await page.locator('.composer').getByRole('button', { name: 'Publicar', exact: true }).waitFor();
      assert.equal(await page.getByText('Mensagem enviada na fixture, sem servidor real.', { exact: true }).count(), 1);
      assert.deepEqual(state.mutations.at(-1), { p: '/posts', method: 'POST', body: { content: 'Mensagem enviada na fixture, sem servidor real.', characterId: character.id } });
    });
    await test('failed post rolls back optimistic entry and restores the draft', async () => {
      state.failPost = true;
      const input = page.getByRole('textbox', { name: 'Escrever uma publicação' });
      await input.fill('Rascunho que deve permanecer após a falha.');
      await page.locator('.composer').getByRole('button', { name: 'Publicar', exact: true }).click();
      await page.locator('.ui-toast-error').waitFor();
      assert.equal(await input.inputValue(), 'Rascunho que deve permanecer após a falha.');
      assert.equal(await page.locator('.post-content').filter({ hasText: 'Rascunho que deve permanecer após a falha.' }).count(), 0);
      state.failPost = false;
    });
    await test('mission creation remains available through its existing modal', async () => {
      await page.getByRole('button', { name: /^Nova missão$/i }).click();
      await page.getByRole('dialog', { name: 'Publicar no Quadro de Avisos' }).waitFor();
      await page.keyboard.press('Escape');
      await page.getByRole('dialog', { name: 'Publicar no Quadro de Avisos' }).waitFor({ state: 'detached' });
    });
    await test('posts and missions expose their independent error/retry states', async () => {
      for (const endpoint of ['/posts', '/missions']) {
        state.failPath = endpoint; await go(page);
        const alert = page.locator('.home-root').getByRole('alert').filter({ hasText: 'Falha de leitura simulada' });
        await alert.waitFor();
        state.failPath = '';
        await alert.getByRole('button', { name: 'Tentar novamente' }).click();
        await alert.waitFor({ state: 'detached' });
        if (endpoint === '/posts') await page.getByText(fullText, { exact: true }).waitFor();
        else await page.locator('.home-root a[href="/missions#mission-paper-mission-1"]').first().waitFor();
      }
    });
    await test('empty responses produce honest empty states without invented missions or players', async () => {
      state.posts = []; state.missions = []; await go(page);
      await page.getByRole('textbox', { name: 'Escrever uma publicação' }).waitFor();
      await page.waitForFunction(() => document.querySelectorAll('.home-root .skeleton').length === 0);
      assert.equal(await page.locator('.home-root .post-content').count(), 0);
      assert.equal(await page.locator('.home-root a[href^="/missions#mission-"]').count(), 0);
      assert.equal(await page.locator('.home-root').getByRole('alert').count(), 0);
      await audit(page, 'home empty');
      await page.screenshot({ path: path.join(output, 'home-empty.png'), fullPage: true });
      state.posts = [post()]; state.missions = initialMissions();
    });
    await test('feed pagination appends older posts using its existing cursor', async () => {
      state.paginated = true; await go(page);
      await page.locator('.post-content').nth(19).waitFor();
      await page.getByRole('button', { name: 'Ver conversas anteriores' }).click();
      await page.getByText('Publicação de teste 20', { exact: true }).waitFor();
      assert.equal(await page.locator('.post-content').count(), 21);
      assert.ok(requests.some(r => r.p === '/posts' && r.query.includes('before=')));
      state.paginated = false; await go(page);
    });
    await test('live feed keeps likes personal, reconciles replies and receives private Arena updates', async () => {
      await go(page);
      const send = (type, data) => {
        assert.ok(state.sockets.size);
        for (const socket of state.sockets) socket.send(JSON.stringify({ type, data }));
      };
      const id = post().id;
      const like = page.locator('.home-posts .like-btn').first();
      await like.waitFor();
      send('POST_LIKED', { postId: id, likeCount: 4, liked: true });
      await like.getByText('4').waitFor();
      assert.equal(await like.getAttribute('aria-pressed'), 'false');
      send('POST_LIKED', { postId: id, likeCount: 5, likedByMe: true });
      send('POST_LIKED', { postId: id, likeCount: 6 });
      await like.getByText('6').waitFor();
      assert.equal(await like.getAttribute('aria-pressed'), 'true');
      await like.click();
      await page.locator('.like-btn[aria-pressed="false"]:enabled').getByText('6').waitFor();
      const remote = { ...post(2), parentId: id, parentReplyCount: 1 };
      state.replies.set(id, [remote]);
      send('REPLY_CREATED', remote);
      send('REPLY_CREATED', remote);
      await page.getByRole('button', { name: '1 resposta', exact: true }).click();
      await page.getByText(remote.content, { exact: true }).waitFor();
      const nested = { ...post(3), parentId: remote.id, parentReplyCount: 1 };
      state.replies.set(remote.id, [nested]);
      send('REPLY_CREATED', nested);
      await page.getByRole('button', { name: '1 resposta', exact: true }).click();
      await page.getByText(nested.content, { exact: true }).waitFor();
      send('POST_LIKED', { postId: nested.id, likeCount: 9 });
      await page.locator('.post-indented .post-indented .like-btn').getByText('9').waitFor();
      state.replies.delete(remote.id);
      send('POST_DELETED', { postId: nested.id, parentId: remote.id, parentReplyCount: 0 });
      await page.getByText(nested.content, { exact: true }).waitFor({ state: 'detached' });
      await page.getByRole('button', { name: 'Responder', exact: true }).first().click();
      const draft = page.getByLabel('Escrever uma resposta');
      await draft.fill('Resposta ao vivo');
      state.failPost = true;
      await page.getByRole('button', { name: 'Enviar', exact: true }).click();
      await page.locator('.ui-toast-error').waitFor();
      assert.equal(await draft.inputValue(), 'Resposta ao vivo');
      state.failPost = false;
      await page.getByRole('button', { name: 'Enviar', exact: true }).click();
      await page.getByText('Resposta ao vivo', { exact: true }).waitFor();
      await draft.waitFor({ state: 'detached' });
      await page.getByRole('button', { name: 'Ocultar', exact: true }).click();
      await page.getByRole('button', { name: '2 respostas' }).waitFor();
      state.alerts = [{ id: 'duel', opponent: 'Rival QA', character: 'Liora', level: 5, outcome: 'loss' }];
      send('ARENA_ALERTS_CHANGED', {});
      const result = page.getByText('Rival QA desafiou Liora na Arena e venceu.');
      await result.waitFor();
      state.alerts = [];
      send('ARENA_ALERTS_CHANGED', {});
      await result.waitFor({ state: 'detached' });
      state.replies.clear();
    });
    await test('personal home and notification center share private read state across pages', async () => {
      await go(page);
      await page.getByRole('heading', { name: 'Olá, Liora · QA!' }).waitFor();
      await page.locator('.home-intro').getByText('O último farol · QA').waitFor();
      await page.locator('.home-match').getByText('Para ' + character.name).waitFor();
      assert.ok(requests.some(r => r.p === '/missions' && r.query.includes('view=home')));
      state.notifications = [{ id: 'msg', mission_id: 'paper-mission-1', mission_title: template.title,
        message: 'Sua inscrição foi aprovada.', created_at: '2026-12-14T15:00:00Z', read_at: null }];
      state.alerts = [{ id: 'duel', opponent: 'Rival QA', character: 'Liora', level: 5, outcome: 'win', finishedAt: '2026-12-14T16:00:00Z' }];
      const notify = type => { for (const socket of state.sockets) socket.send(JSON.stringify({ type, data: {} })); };
      notify('NOTIFICATIONS_CHANGED'); notify('ARENA_ALERTS_CHANGED');
      const dialog = page.getByRole('dialog', { name: 'Notificações' });
      await page.getByRole('button', { name: '2 avisos não lidos' }).waitFor();
      assert.equal(await page.locator('.home-honors a').getAttribute('href'), '/profile/paper-other');
      await page.getByRole('button', { name: 'Notificações, 2 não lidas' }).click();
      await dialog.getByText('Sua inscrição foi aprovada.').waitFor();
      assert.match(await dialog.locator('li').first().innerText(), /Liora · Arena/);
      await audit(page, 'notification center');
      await page.screenshot({ path: path.join(output, 'inbox.png') });
      await page.setViewportSize({ width: 360, height: 800 });
      await page.screenshot({ path: path.join(output, 'inbox-mobile.png'), animations: 'disabled' });
      await noOverflow(page, 'mobile notification center');
      await audit(page, 'mobile notification center');
      await dialog.getByRole('button', { name: 'Arena', exact: true }).click();
      assert.equal(await dialog.locator('li').count(), 1);
      await dialog.getByRole('button', { name: 'Marcar como lida' }).click();
      await dialog.getByText('Lida', { exact: true }).waitFor();
      await dialog.getByRole('button', { name: 'Não lidas (1)' }).click();
      await dialog.getByRole('link', { name: 'Ver missão' }).click();
      await dialog.waitFor({ state: 'detached' });
      await page.getByRole('button', { name: 'Notificações, 0 não lidas' }).waitFor();
      await page.getByRole('button', { name: /Notificações do quadro/ }).click();
      await dialog.getByText('Lida', { exact: true }).waitFor();
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'detached' });
      await page.setViewportSize({ width: 1440, height: 1000 });
      state.notifications = []; state.alerts = [];
      await go(page);
    });
    await test('rematch notice points to the same defeat on the home page and in the inbox', async () => {
      state.alerts = [{ id: 'lost-duel', opponent: 'Rival QA', character: 'Liora', level: 5,
        outcome: 'loss', canRematch: true, reminderAt: '2026-12-23T17:00:00Z' }];
      await go(page);
      const text = 'Liora perdeu para Rival QA na Arena Livre. Quer tentar uma revanche gratuita?';
      await page.getByText(text, { exact: true }).waitFor();
      const link = { name: 'Preparar revanche' };
      assert.equal(await page.getByRole('link', link).getAttribute('href'), '/arena?rematch=lost-duel');
      await page.getByRole('button', { name: 'Notificações, 1 não lida' }).click();
      const dialog = page.getByRole('dialog', { name: 'Notificações' });
      await dialog.getByText(text, { exact: true }).waitFor();
      assert.equal(await dialog.getByRole('link', link).getAttribute('href'), '/arena?rematch=lost-duel');
      await dialog.getByRole('button', { name: 'Marcar como lida' }).click();
      await dialog.getByText('Lida', { exact: true }).waitFor();
      await page.keyboard.press('Escape');
      state.alerts = [];
      await go(page);
    });
    await test('daily challenge and exact NPC rematch require separate confirmations', async () => {
      await go(page);
      await page.getByRole('link', {name:'Desafio diário da Arena'}).click();
      const challenge = page.getByRole('region', {name:'Desafio diário'});
      await challenge.getByText('Sentinela de Bronze').waitFor();
      const submit = page.getByRole('button', {name:'Confirmar desafio gratuito'});
      assert.ok(await submit.isDisabled());
      await page.screenshot({path:path.join(output,'daily.png'),fullPage:true});
      await page.setViewportSize({width:360,height:800});
      await go(page,'/arena?daily=1');
      await challenge.getByText('Sentinela de Bronze').waitFor();
      await noOverflow(page,'daily challenge');
      await page.screenshot({path:path.join(output,'daily-mobile.png'),fullPage:true});
      await page.getByRole('checkbox',{name:/Conferi e aceito/}).check();
      await submit.click();
      const dialog = page.getByRole('dialog',{name:'Relatório de combate'});
      await dialog.getByText('Sentinela de Bronze venceu').waitFor();
      const posts = () => requests.filter(r=>r.p==='/arena/regulation/free/matches' && r.method==='POST');
      assert.equal(posts().at(-1).body.dailyKey, 'd'.repeat(64));
      await dialog.getByRole('link',{name:'Preparar revanche'}).click();
      await dialog.waitFor({state:'detached'});
      await page.getByText('Revanche contra Sentinela de Bronze').waitFor();
      const rematch = page.getByRole('button',{name:'Confirmar revanche gratuita'});
      assert.ok(await rematch.isDisabled());
      assert.ok(await page.getByLabel('Personagem',{exact:true}).isDisabled());
      await noOverflow(page,'NPC rematch');
      await page.getByRole('checkbox',{name:/Conferi e aceito/}).check();
      await rematch.click();
      await dialog.getByText(character.name+' venceu').waitFor();
      assert.equal(posts().at(-1).body.rematchMatchId, 'daily-duel');
      assert.equal(posts().at(-1).body.dailyKey, undefined);
      await page.keyboard.press('Escape');
      await go(page,'/arena?daily=1');
      await challenge.getByText('Desafio diário concluído').waitFor();
      assert.equal(await submit.count(),0);
      await page.setViewportSize({width:1440,height:1000});
      state.dailyPlayed = false;
      await go(page);
    });
    await test('upcoming session, recommendation fallback, and independent inbox errors', async () => {
      const [suggested, session] = initialMissions();
      state.missions = [suggested, { ...session, status: 'OPEN', datetime: '2099-08-11T23:00:00Z' }];
      state.failPath = '/notifications';
      await go(page);
      const intro = page.locator('.home-intro');
      await intro.getByText(/20:00 .*Brasília/).waitFor();
      assert.match(await intro.innerText(), /Sua próxima mesa/);
      state.missions = [suggested];
      for (const socket of state.sockets) socket.send(JSON.stringify({ type: 'MISSION_UPDATED', data: { id: session.id } }));
      await intro.getByText(suggested.title, { exact: true }).waitFor();
      assert.match(await intro.innerText(), /Há uma vaga para Liora/);
      await page.getByRole('button', { name: /^Notificações,/ }).click();
      const dialog = page.getByRole('dialog', { name: 'Notificações' });
      const retry = dialog.getByRole('button', { name: 'Tentar novamente' });
      await retry.waitFor();
      state.failPath = '';
      await retry.click();
      await dialog.getByText('Nenhuma notificação por aqui.').waitFor();
      await page.keyboard.press('Escape');
      state.missions = initialMissions();
      await go(page);
    });
    await test('all seven affinity preferences remain usable on the light home', async () => {
      for (const [id, name] of [['nimrod', 'NIMROD'], ['fire', 'Fogo'], ['water', 'Água'], ['earth', 'Terra'], ['air', 'Ar'], ['light', 'Luz'], ['shadow', 'Sombra']]) {
        await page.getByRole('button', { name: 'Escolher tema elemental' }).click();
        const picker = page.getByRole('dialog', { name: 'Sua afinidade elemental' });
        await picker.getByRole('radio', { name, exact: true }).check();
        await page.keyboard.press('Escape'); await picker.waitFor({ state: 'detached' });
        assert.equal(await page.locator('html').getAttribute('data-element'), id);
        assert.equal(await page.evaluate(id => localStorage.getItem(`nimrod:element:${id}`) || 'nimrod', player.id), id);
        await audit(page, `home affinity ${id}`);
      }
    });
    await test('mobile home has no horizontal overflow and preserves readable content', async () => {
      await page.setViewportSize({ width: 390, height: 844 }); await go(page);
      await page.getByText(fullText, { exact: true }).waitFor();
      await noOverflow(page, 'mobile home'); await audit(page, 'home mobile');
      await page.screenshot({ path: path.join(output, 'home-mobile.png'), fullPage: true });
    });
    await test('mobile drawer contains focus in visible controls when secondary links are collapsed', async () => {
      const trigger = page.getByRole('button', { name: 'Abrir navegação' });
      await trigger.click();
      const drawer = page.getByRole('dialog', { name: 'Navegação principal' });
      await drawer.waitFor();
      await page.waitForFunction(() => document.getElementById('app-navigation').contains(document.activeElement), null, { timeout: 4000 });
      const details = drawer.locator('details');
      if (await details.getAttribute('open') !== null) await details.locator('summary').click();
      for (let i = 0; i < 35; i++) {
        await page.keyboard.press('Tab');
        const focused = await drawer.evaluate(el => ({ inside: el.contains(document.activeElement), visible: document.activeElement.getClientRects().length > 0,
          tag: document.activeElement.tagName, label: document.activeElement.getAttribute('aria-label'), text: document.activeElement.innerText?.slice(0,80), className: document.activeElement.className }));
        if (!focused.inside || !focused.visible) await page.screenshot({ path: path.join(output, 'navigation-focus-failure.png'), fullPage: true });
        assert.ok(focused.inside && focused.visible, `Tab ${i}: ${JSON.stringify(focused)}`);
      }
      await details.locator('summary').click();
      await drawer.locator('a[href="/lobby"]').waitFor();
      await audit(page, 'mobile navigation expanded');
      await page.screenshot({ path: path.join(output, 'navigation-mobile.png') });
      await page.keyboard.press('Escape'); await drawer.waitFor({ state: 'hidden' });
      await page.waitForFunction(() => document.querySelector('[aria-label="Abrir navegação"]') === document.activeElement);
      assert.equal(await trigger.evaluate(el => el === document.activeElement), true);
    });
    await test('drawer closes on backdrop and desktop resize restores scrolling', async () => {
      if (await page.getByRole('dialog', { name: 'Navegação principal' }).isVisible()) await page.keyboard.press('Escape');
      await page.getByRole('button', { name: 'Abrir navegação' }).click();
      await page.locator('.app-menu-backdrop').click({ position: { x: 386, y: 240 } });
      await page.getByRole('dialog', { name: 'Navegação principal' }).waitFor({ state: 'hidden' });
      await page.getByRole('button', { name: 'Abrir navegação' }).click();
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.locator('.app-menu-backdrop').waitFor({ state: 'detached' });
      assert.notEqual(await page.evaluate(() => document.body.style.overflow), 'hidden');
    });
    await test('account editor retains native modal focus above the mobile drawer', async () => {
      await page.setViewportSize({ width: 390, height: 844 });
      const trigger = page.getByRole('button', { name: 'Abrir navegação' });
      await trigger.click();
      const drawer = page.getByRole('dialog', { name: 'Navegação principal' });
      await drawer.getByRole('button', { name: 'Editar nome de exibição', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Editar nome de exibição', exact: true });
      await dialog.waitFor();
      let previousChromeBoundary = false;
      for (let i = 0; i < 16; i++) {
        await page.keyboard.press('Tab');
        const focused = await dialog.evaluate(el => ({ inside: el.contains(document.activeElement), tag: document.activeElement.tagName,
          label: document.activeElement.getAttribute('aria-label'), text: document.activeElement.innerText?.slice(0,80), modal: el.matches(':modal') }));
        // Native Chromium dialogs briefly expose BODY when Tab passes browser chrome.
        // No application background control may receive focus, and the next Tab must
        // return to the native dialog rather than being captured by the drawer trap.
        const chromeBoundary = !focused.inside && focused.tag === 'BODY' && focused.modal;
        assert.ok(focused.inside || chromeBoundary, `Editor Tab ${i}: ${JSON.stringify(focused)}`);
        assert.ok(!chromeBoundary || !previousChromeBoundary, `Editor focus stuck outside native dialog: ${JSON.stringify(focused)}`);
        previousChromeBoundary = chromeBoundary;
      }
      await audit(page, 'account editor above navigation');
      await dialog.getByLabel('Nome de exibição', { exact: true }).focus();
      await page.keyboard.press('Escape'); await dialog.waitFor({ state: 'detached' });
      assert.equal(await drawer.isVisible(), true);
      await page.waitForFunction(() => document.getElementById('app-navigation').contains(document.activeElement));
      await page.keyboard.press('Escape'); await drawer.waitFor({ state: 'hidden' });
      await page.waitForFunction(() => document.querySelector('[aria-label="Abrir navegação"]') === document.activeElement);
    });
    await test('GM-only sessions link remains permission-gated in the secondary navigation', async () => {
      const gmContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
      try {
        await setup(gmContext, fixtureState(), 'GM_PRINCIPAL');
        const gmPage = await gmContext.newPage(); gmPage.setDefaultTimeout(12000); listen(gmPage); await go(gmPage);
        const nav = gmPage.getByRole('navigation', { name: 'Menu principal' });
        await nav.locator('details summary').click();
        assert.equal(await nav.locator('a[href="/gm/sessions"]').isVisible(), true);
        await audit(gmPage, 'GM home and navigation'); await noOverflow(gmPage, 'GM home');
      } finally { await gmContext.close(); }
    });
    await test('automated WCAG audits have no violations', async () => assert.deepEqual(accessibility.filter(r => r.violations.length), []));
    await test('no uncaught browser runtime errors', async () => assert.deepEqual(pageErrors, []));
  } finally {
    await browser.close();
    fs.writeFileSync(path.join(output, process.env.NIMROD_PAPER_TEST_FILTER ? 'report-filtered.json' : 'report.json'), JSON.stringify({ passed, failures, accessibility, pageErrors, requests, fixtureOnly: true, filter: process.env.NIMROD_PAPER_TEST_FILTER || null }, null, 2));
  }
  if (failures.length) { console.error(JSON.stringify(failures, null, 2)); process.exitCode = 1; }
  else console.log(`PAPER_HUB_PASS ${passed.length} groups. Artifacts: ${output}`);
})().catch(error => { console.error(error); process.exitCode = 1; });
