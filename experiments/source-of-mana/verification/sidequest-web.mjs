import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export async function verifySideQuestWeb({ browser, app, player, gm, characterId }) {
  const frontend = fileURLToPath(new URL('../../../frontend/', import.meta.url));
  const preview = spawn(process.execPath, [frontend + '/node_modules/vite/bin/vite.js', 'preview',
    '--host', '127.0.0.1', '--port', '5187', '--strictPort'], { cwd: frontend, stdio: 'ignore' });
  let currentUser = player;
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  try {
    for (let n = 0; n < 40; n++) {
      if (preview.exitCode !== null) throw new Error('Frontend preview did not start (port 5187 occupied?).');
      try { if ((await fetch('http://localhost:5187/')).ok) break; } catch {}
      await new Promise(resolve => setTimeout(resolve, 250));
    }
    await context.addInitScript(() => localStorage.setItem('lgpd_seen', 'true'));
    await context.route('**/api/**', async route => {
      const request = route.request();
      const url = new URL(request.url());
      const endpoint = url.pathname.replace(/^\/api/, '');
      const fixtures = {
        '/me': { id: currentUser.id, role: currentUser.role, displayName: currentUser.name, lgpdConsent: true },
        '/me/characters': [{ id: characterId, name: 'Nimrod Test Hero', active: true, retired: false, dead: false, level: 1 }],
        '/players': [], '/config': {},
      };
      if (endpoint in fixtures) return route.fulfill({ json: fixtures[endpoint] });
      if (endpoint.startsWith('/sidequests')) {
        const response = await app.inject({ method: request.method(), url: endpoint + url.search,
          headers: { 'x-test-user': currentUser.id }, payload: request.postData() ? JSON.parse(request.postData()) : undefined });
        return route.fulfill({ status: response.statusCode, contentType: 'application/json', body: response.body });
      }
      return route.fulfill({ json: [] });
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('http://localhost:5187/sidequests');
    await page.getByRole('button', { name: /Ver Detalhes/ }).first().click();
    const play = page.getByRole('button', { name: 'Jogar com Nimrod Test Hero', exact: true });
    await play.waitFor();
    await page.screenshot({ path: fileURLToPath(new URL('../artifacts/sidequest-player-desktop.png', import.meta.url)) });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: fileURLToPath(new URL('../artifacts/sidequest-player-mobile.png', import.meta.url)) });
    const popupPromise = context.waitForEvent('page');
    await play.click();
    const game = await popupPromise;
    const messages = [];
    game.on('console', msg => messages.push(msg.text()));
    game.on('websocket', socket => {
      messages.push('WS: ' + new URL(socket.url()).pathname);
      socket.on('socketerror', error => messages.push('WS_ERROR: ' + error));
    });
    await game.bringToFront();
    await game.waitForLoadState();
    await game.waitForFunction(() => window.crossOriginIsolated && document.querySelector('canvas'));
    for (let n = 0; n < 40 && !messages.some(m => m.includes('Entering new FSM state: IN_GAME')); n++) {
      await game.waitForTimeout(1000);
    }
    await game.screenshot({ path: fileURLToPath(new URL('../artifacts/nimrod-web-check.png', import.meta.url)) });
    assert.ok(messages.some(m => m.includes('Entering new FSM state: IN_GAME')),
      `ticketRemoved=${new URL(game.url()).hash === ''}\n` + messages.join('\n'));
    assert.equal(new URL(game.url()).hash, '');
    assert.ok(!messages.some(m => m.includes('SCRIPT ERROR')), messages.join('\n'));
    await game.keyboard.press('Escape');
    await game.waitForTimeout(1000);
    await game.screenshot({ path: fileURLToPath(new URL('../artifacts/nimrod-character-web.png', import.meta.url)) });
    await game.close();
    currentUser = gm;
    await page.goto('http://localhost:5187/sidequests');
    await page.getByRole('button', { name: /Nova Atividade/ }).click();
    await page.getByLabel('Modalidade').selectOption('mana');
    assert.equal(await page.getByText('Atributo Testado', { exact: true }).count(), 0);
    await page.waitForTimeout(500);
    await page.screenshot({ path: fileURLToPath(new URL('../artifacts/sidequest-gm-mobile.png', import.meta.url)) });
    assert.deepEqual(errors, []);
    console.log('NIMROD_MANA_WEB_PASS: actual player/GM UI, linked-character launch, web map, clean URL, desktop/mobile screenshots');
  } finally {
    await context.close();
    preview.kill();
    await new Promise(resolve => preview.exitCode !== null ? resolve() : preview.once('close', resolve));
  }
}
