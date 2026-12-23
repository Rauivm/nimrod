import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { randomBytes, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdir } from 'node:fs/promises';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const require = createRequire(new URL('../../../backend/package.json', import.meta.url));
const Fastify = require('fastify');
process.env.DATABASE_URL = 'postgres://mana_test:local_test_only@localhost:55436/mana_integration_test';
process.env.MANA_BRIDGE_SECRET = randomBytes(32).toString('hex');
process.env.MANA_PUBLIC_URL = 'http://localhost:5184/';
process.env.NODE_ENV = 'test';
const { query, pool } = await import('../../../backend/src/db/index.js');
const { manaBridgeRoutes } = await import('../../../backend/src/routes/mana.js');
const { sideQuestRoutes } = await import('../../../backend/src/routes/sideQuests.js');
const compose = ['compose', '-f', 'docker-compose.mana.yml', '-f', 'docker-compose.mana.verify.yml', '--profile', 'verify'];
function docker(args, env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn('docker', [...compose, ...args], { cwd: root, env: { ...process.env, ...env } });
    let output = '';
    child.stdout.on('data', data => { output += data; });
    child.stderr.on('data', data => { output += data; });
    child.on('error', reject);
    child.on('close', code => code === 0 ? resolve(output) : reject(new Error(output)));
  });
}
const gm = { id: randomUUID(), name: 'Test GM', role: 'GM' };
const player = { id: randomUUID(), name: 'Test Player', role: 'PLAYER' };
const other = { id: randomUUID(), name: 'Other', role: 'PLAYER' };
const characterId = randomUUID();
const app = Fastify();
app.addHook('onResponse', async (req, reply) => {
  if (req.url.startsWith('/mana/')) console.log(`NIMROD_API: ${req.url} ${reply.statusCode}`);
});
let quest;
try {
  await docker(['up', '-d', '--wait', 'mana-test-db']);
  console.log('NIMROD_INTEGRATION_STEP: isolated database ready');
  // Deliberately minimal fixture schema, only in the ephemeral verification database.
  await query(`CREATE TABLE IF NOT EXISTS users (id UUID PRIMARY KEY, name TEXT, display_name TEXT, role TEXT);
    CREATE TABLE IF NOT EXISTS player_characters (id UUID PRIMARY KEY, user_id UUID REFERENCES users(id), name TEXT,
    active BOOLEAN DEFAULT TRUE, retired BOOLEAN DEFAULT FALSE, dead BOOLEAN DEFAULT FALSE)`);
  for (const filename of ['031_side_quests_mvp.sql', '032_mana_launch_tickets.sql']) {
    await query(await readFile(new URL('../../../backend/migrations/' + filename, import.meta.url), 'utf8'));
  }
  for (const user of [gm, player, other]) {
    await query('INSERT INTO users (id, name, role) VALUES ($1, $2, $3)', [user.id, user.name, user.role]);
  }
  await query('INSERT INTO player_characters (id, user_id, name) VALUES ($1, $2, $3)', [characterId, player.id, 'Nimrod Test Hero']);
  await app.register(manaBridgeRoutes);
  app.addHook('preHandler', async req => {
    req.user = req.headers['x-test-user'] === player.id ? player : req.headers['x-test-user'] === other.id ? other : gm;
  });
  await app.register(sideQuestRoutes);
  await app.listen({ port: 5186, host: '0.0.0.0' });
  const call = async (url, user, payload = {}) => {
    const res = await app.inject({ method: 'POST', url, headers: { 'x-test-user': user.id }, payload });
    return { status: res.statusCode, body: res.json() };
  };
  const result = await call('/sidequests', gm, {
    title: 'Mana integration fixture', description: 'Server-authorized access test', activity_type: 'SIDE_QUEST',
    starts_at: new Date(Date.now() - 60000).toISOString(), ends_at: new Date(Date.now() + 3600000).toISOString(),
    goal: 1, rules: { execution_mode: 'mana' },
  });
  assert.equal(result.status, 201);
  quest = result.body.id;
  assert.equal((await call(`/sidequests/${quest}/launch`, player, { character_id: characterId })).status, 403);
  assert.equal((await call(`/sidequests/${quest}/join`, other, { character_id: characterId })).status, 403);
  const joined = await call(`/sidequests/${quest}/join`, player, { character_id: characterId });
  assert.equal(joined.status, 200);
  assert.equal(joined.body.contribution, 0);
  assert.equal(joined.body.rolls.dice, 0);
  const unchanged = (await query('SELECT gold, resources, version FROM player_characters WHERE id = $1', [characterId])).rows[0];
  assert.equal(unchanged.gold, 0);
  assert.deepEqual(unchanged.resources, {});
  assert.equal(unchanged.version, 1);
  console.log('NIMROD_INTEGRATION_STEP: side quest released and character enrolled');
  await docker(['up', '-d', '--wait', 'mana-integration-server']);
  const launch = async () => {
    const res = await call(`/sidequests/${quest}/launch`, player, { character_id: characterId });
    assert.equal(res.status, 200);
    return new URL(res.body.url).hash.slice(8);
  };
  let gameId;
  for (let attempt = 0; attempt < 2; attempt++) {
    const token = await launch();
    const credentials = attempt === 0 ? ['-e', `MANA_SMOKE_TOKEN=${token}`] : ['-e', `MANA_SPOOF_TICKET=${token}`];
    const output = await docker(['run', '--rm', '--no-deps', '-e', 'MANA_SERVER_ADDRESS=mana-integration-server',
      ...credentials, 'mana-smoke', 'godot', '--headless', '--path', '/opt/mana', 'res://verification/NimrodClient.tscn']);
    assert.match(output, /NIMROD_MANA_PASS/);
    assert.doesNotMatch(output, /SCRIPT ERROR/);
    console.log(output.match(/NIMROD_MANA_PASS:[^\r\n]+/)[0]);
    const id = output.match(/game_id=(\d+)/)[1];
    if (gameId) assert.equal(id, gameId);
    gameId = id;
    const replay = await app.inject({ method: 'POST', url: '/mana/redeem',
      headers: { authorization: `Bearer ${process.env.MANA_BRIDGE_SECRET}` }, payload: { token } });
    assert.equal(replay.statusCode, 401);
  }
  const racingToken = await launch();
  const requests = await Promise.all([1, 2].map(() => app.inject({ method: 'POST', url: '/mana/redeem',
    headers: { authorization: `Bearer ${process.env.MANA_BRIDGE_SECRET}` }, payload: { token: racingToken } })));
  assert.deepEqual(requests.map(r => r.statusCode).sort(), [200, 401]);
  const grant = requests.find(r => r.statusCode === 200).json().grant_id;
  // The optional browser check uses the same real backend and authoritative server.
  if (process.env.MANA_BROWSER_CHECK === 'true') {
    process.env.MANA_PUBLIC_URL = 'http://localhost:5185/';
    await docker(['up', '-d', 'mana-integration-web']);
    const { chromium } = require('playwright');
    const browser = await chromium.launch({ channel: 'msedge', headless: true,
      args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
    try {
      await mkdir(new URL('../artifacts/', import.meta.url), { recursive: true });
      const { verifySideQuestWeb } = await import('./sidequest-web.mjs');
      await verifySideQuestWeb({ browser, app, player, gm, characterId });
    } finally { await browser.close(); }
  }
  assert.equal((await call(`/sidequests/${quest}/finish`, gm)).status, 409);
  assert.equal((await call(`/sidequests/${quest}/cancel`, gm)).status, 200);
  const revoked = await app.inject({ method: 'POST', url: '/mana/authorize',
    headers: { authorization: `Bearer ${process.env.MANA_BRIDGE_SECRET}` }, payload: { grant_id: grant } });
  assert.equal(revoked.statusCode, 403);
  assert.equal((await call(`/sidequests/${quest}/launch`, player, { character_id: characterId })).status, 403);
  const logs = (await query("SELECT * FROM activity_logs WHERE activity_id = $1 AND event_type = 'mana.entry.authorized'", [quest])).rows;
  assert.equal(logs.length, process.env.MANA_BROWSER_CHECK === 'true' ? 4 : 3);
  assert.equal(logs[0].new_state.character_name, 'Nimrod Test Hero');
  console.log('NIMROD_INTEGRATION_PASS: enrollment, identity, movement, reconnect, concurrent replay rejection, cancellation, no automatic D&D rewards');
} finally {
  await app.close();
  await pool.end();
  await docker(['stop', 'mana-test-db', 'mana-integration-server', 'mana-integration-web']);
}
