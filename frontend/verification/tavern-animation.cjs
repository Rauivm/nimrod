// Browser regression with the production bundle, local WebSocket and two synthetic accounts.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { startFixture } = require('./social-hub-fixture.cjs');
const out = path.resolve(__dirname, '../node_modules/.cache/tavern-animation');
const baseline = process.argv.includes('--baseline');
const option = p => p.getByRole('combobox', { name: 'Animação dos personagens' });
const canvas = p => p.locator('.social-hub-canvas canvas');
const errors = [];

async function enter(browser, fixture, mobile) {
  const ctx = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1600, height: 1050 },
    hasTouch: mobile, isMobile: mobile, reducedMotion: 'reduce' });
  await ctx.addCookies([{ url: fixture.base, name: 'nimrod_fixture', value: mobile ? 'two' : 'one' }]);
  await ctx.addInitScript(() => {
    localStorage.setItem('lgpd_seen', 'true');
    // Observe the actual Pixi textures, including the other player's, without a production test hook.
    window.__PIXI_APP_INIT__ = app => { window.mapApp = app; };
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(90000);
  await page.goto(fixture.base + '/lobby/html5');
  await canvas(page).waitFor();
  return page;
}

async function ready(p) {
  await p.locator('canvas[data-remote-avatars="1"]').waitFor();
  assert(await p.evaluate(() => !!window.mapApp));
  assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
}

async function track(page, local, capture) {
  await page.evaluate(({ local, capture }) => {
    const app = window.mapApp;
    const marker = app.stage.getChildByLabel(local ? 'local-explorer-marker' : 'remote-character-marker', true);
    const sprite = marker.getChildByLabel('class-avatar').children[0];
    const frames = [], images = [];
    let last = marker.position.clone(), start;
    const read = () => {
      const distance = Math.hypot(marker.x - last.x, marker.y - last.y);
      last = marker.position.clone();
      if (distance < 0.01) return;
      const frame = sprite.texture.frame.x;
      frames.push(frame);
      // Capture a short sequence directly from the WebGL map immediately after rendering.
      if (!capture) return;
      start ??= performance.now();
      if (images.length >= 4 || performance.now() - start < images.length * 135) return;
      const center = marker.getGlobalPosition(), source = app.canvas;
      const scale = source.width / app.screen.width;
      const tile = document.createElement('canvas');
      tile.width = 240; tile.height = 288;
      tile.getContext('2d').drawImage(source, (center.x - 50) * scale, (center.y - 78) * scale,
        100 * scale, 120 * scale, 0, 0, tile.width, tile.height);
      images.push(tile.toDataURL());
    };
    app.ticker.add(read, undefined, -60);
    window.finishWalk = () => {
      app.ticker.remove(read);
      return { frames: [...new Set(frames)], idle: sprite.texture.frame.x, images };
    };
  }, { local, capture });
}

async function floor(p, x, y, touch) {
  const map = canvas(p);
  await map.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const position = await p.evaluate(([x, y]) => {
    const world = window.mapApp.stage.getChildByLabel('world', true);
    const point = world.toGlobal({ x: (x - y) * 48, y: (x + y) * 24 });
    return { x: point.x, y: point.y };
  }, [x, y]);
  if (touch) await map.tap({position});
  else await map.click({position});
  await p.waitForFunction(([x,y]) => {
    const d = document.querySelector('.social-hub-canvas canvas').dataset;
    return d.walking === 'false' && Math.hypot(+d.explorerX - x, +d.explorerY - y) < 0.16;
  }, [x,y], { timeout: 25000 });
}

async function walk(actor, viewer, move, animated, label, capture = false) {
  await Promise.all([track(actor, true, capture), track(viewer, false, false)]);
  await move();
  await actor.waitForFunction(() => document.querySelector('.social-hub-canvas canvas').dataset.walking === 'false');
  await actor.waitForTimeout(500); // Allow the remote smoothing tail to settle.
  const results = await Promise.all([actor, viewer].map(p => p.evaluate(() => window.finishWalk())));
  console.log(label, results.map(({ frames, idle }) => ({ frames, idle })));
  results.forEach(({frames, idle}, i) => {
    assert(frames.length, 'no movement recorded');
    // Both test atlases have six columns (front and back, three poses per view).
    const pose = x => Math.round((x - 25) / 209) % 3;
    const poses = new Set(frames.map(pose));
    assert.deepEqual([...poses].sort(), animated[i] ? [0, 1, 2] : [1], label + (i ? ' remote' : ' local'));
    assert.equal(pose(idle), 1);
  });
  if (capture) {
    assert.equal(results[0].images.length, 4);
    results[0].images.forEach((image, i) => fs.writeFileSync(path.join(out, label + i + '.png'), Buffer.from(image.split(',')[1], 'base64')));
  }
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const fixture = await startFixture(), browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    fixture.accounts[0].character.name = 'Lira';
    fixture.accounts[1].character.name = 'Bento';
    const a = await enter(browser, fixture, false), b = await enter(browser, fixture, true);
    await Promise.all([ready(a), ready(b)]);
    const click = () => floor(a, 7, 10.8, false);
    if (baseline) {
      await walk(a, b, click, [false, false], 'antes', true);
      return;
    }
    for (const p of [a,b]) {
      assert.equal(await option(p).inputValue(), 'auto');
      await option(p).selectOption('on');
      assert.equal(await canvas(p).getAttribute('data-motion'), 'reduced');
      await p.locator('.tap-animation').screenshot({path:path.join(out, p === a ? 'desktop.png' : 'mobile.png')});
    }
    await walk(a, b, click, [true, true], 'depois', true);
    for (const p of [a,b]) assert(await p.evaluate(() => !window.mapApp.ticker.started), 'idle map should sleep');
    const keys = async () => {
      await canvas(a).focus();
      await a.keyboard.down('d'); await a.keyboard.down('s');
      await a.waitForTimeout(950);
      await a.keyboard.up('d'); await a.keyboard.up('s');
    };
    await option(b).selectOption('auto');
    await walk(a, b, keys, [true, false], 'keyboard, reduced');
    await option(a).selectOption('auto');
    await walk(b, a, () => floor(b, 7, 10.8, true), [false, false], 'touch, auto reduced');
    for (const p of [a,b]) {
      await p.emulateMedia({ reducedMotion: 'no-preference' });
      await p.locator('canvas[data-motion="full"]').waitFor();
    }
    await walk(b, a, () => floor(b, 4.7, 2.3, true), [true, true], 'touch, auto full');
    await option(a).selectOption('off');
    await option(b).selectOption('on');
    assert.equal(fixture.socketCount(), 2, 'setting must not reconnect');
    for (const p of [a,b]) { await p.reload(); await ready(p); }
    assert.equal(await option(a).inputValue(), 'off');
    assert.equal(await option(b).inputValue(), 'on');
    await b.emulateMedia({ reducedMotion: 'reduce' });
    await walk(a, b, click, [false, true], 'persisted overrides');
    assert.equal(fixture.mutations(), 0);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); await fixture.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
