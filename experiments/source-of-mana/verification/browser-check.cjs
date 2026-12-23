const fs = require('node:fs/promises');
const path = require('node:path');
const readline = require('node:readline/promises');
const { chromium } = require('playwright');

async function main() {
  const artifacts = path.resolve(__dirname, '../artifacts');
  await fs.mkdir(artifacts, { recursive: true });
  const browser = await chromium.launch({
    channel: process.env.MANA_BROWSER_CHANNEL || 'msedge',
    headless: true,
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const messages = [];
  const sockets = [];
  const errors = [];
  page.on('console', (message) => {
    const line = `${message.type()}: ${message.text()}`;
    messages.push(line);
    if (message.type() === 'error') errors.push(line);
    console.log(line);
  });
  page.on('pageerror', (error) => { errors.push(error.message); console.log(`PAGEERROR: ${error.message}`); });
  page.on('websocket', (socket) => {
    sockets.push(socket.url());
    console.log(`WEBSOCKET: ${socket.url()}`);
    socket.on('socketerror', (error) => console.log(`WS_ERROR: ${error}`));
    socket.on('close', () => console.log('WS_CLOSED'));
  });
  const input = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    await page.goto('http://localhost:5184/');
    await page.waitForTimeout(15000);
    await page.screenshot({ path: path.join(artifacts, 'browser-boot.png') });
    console.log('READY: JSON actions: click/type/press/down/up/wait/shot/status/check/quit');
    for await (const line of input) {
      const command = JSON.parse(line);
      switch (command.action) {
        case 'click': await page.mouse.click(command.x, command.y); break;
        case 'type': await page.keyboard.type(command.text); break;
        case 'press': await page.keyboard.press(command.key); break;
        case 'down': await page.keyboard.down(command.key); break;
        case 'up': await page.keyboard.up(command.key); break;
        case 'wait': await page.waitForTimeout(command.ms); break;
        case 'shot': await page.screenshot({ path: path.join(artifacts, path.basename(command.name)) }); break;
        case 'status':
          console.log(JSON.stringify(await page.evaluate(() => ({
            isolated: window.crossOriginIsolated,
            canvas: [...document.querySelectorAll('canvas')].map((canvas) => ({ width: canvas.width, height: canvas.height })),
          }))));
          break;
        case 'check': {
          const { PNG } = require('pngjs');
          const picture = PNG.sync.read(await page.screenshot());
          const colors = new Set();
          for (let index = 0; index < picture.data.length; index += 64) {
            colors.add(picture.data.readUInt32BE(index));
          }
          const isolated = await page.evaluate(() => window.crossOriginIsolated);
          const inGame = messages.some((message) => message.includes('Entering new FSM state: IN_GAME'));
          const localSocket = sockets.includes('ws://localhost:5184/game-ws');
          const result = { isolated, inGame, localSocket, colors: colors.size, errors };
          await fs.writeFile(path.join(artifacts, 'browser-result.json'), JSON.stringify(result, null, 2));
          if (!isolated || !inGame || !localSocket || colors.size < 64 || errors.length) {
            throw new Error('MANA_WEB_FAIL: ' + JSON.stringify(result));
          }
          console.log('MANA_WEB_PASS: ' + JSON.stringify(result));
          break;
        }
        case 'quit': return;
        default: throw new Error('Unknown action');
      }
      console.log('ACTION_DONE: ' + command.action);
    }
  } finally {
    await fs.writeFile(path.join(artifacts, 'browser-console.log'), messages.join('\n'));
    input.close();
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
