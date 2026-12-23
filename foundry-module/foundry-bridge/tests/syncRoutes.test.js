import { test } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { syncRoutes } from '../src/syncRoutes.js';

async function app(t) {
  const server = Fastify({ logger: false });
  const jobs = [];
  await server.register(syncRoutes, { queue: { add: async (...args) => jobs.push(args) } });
  server.post('/ordinary', async () => ({ ok: true }));
  t.after(() => server.close());
  return { server, jobs };
}

const actor = (id, xpNext = 300) => ({
  id, name: `Synthetic ${id}`, xpNext, abilities: { str: 16 },
  arenaSource: {
    systemId: 'dnd5e', systemVersion: '5.3.2', foundryVersion: '14',
    system: { attributes: { hp: { max: 12 } } },
    items: [{ _id: 'item', system: { levels: 1 } }], effects: [], statuses: [],
  },
});

test('queues a legacy world payload over 1 MiB with null XP without losing combat data', async t => {
  const { server, jobs } = await app(t);
  const actors = [actor('one'), actor('two', null)];
  actors[0].biography = 'a'.repeat(1_100_000);
  const response = await server.inject({ method: 'POST', url: '/sync', payload: { actors } });
  assert.equal(response.statusCode, 200);
  assert.equal(response.json().queued, 2);
  assert.equal(jobs[0][1].actors[1].xpNext, 300);
  assert.deepEqual(jobs[0][1].actors[0].arenaSource, actors[0].arenaSource);
  assert.deepEqual(jobs[0][1].actors[0].abilities, { str: 16 });
  assert.equal(jobs[0][2].attempts, 5);
  assert.equal((await server.inject({ method: 'POST', url: '/ordinary', payload: { actors } })).statusCode, 413);
});

test('full sync accepts level cap XP but still rejects malformed identities and attributes', async t => {
  const { server, jobs } = await app(t);
  const response = await server.inject({ method: 'POST', url: '/sync/full', payload: { actors: [actor('cap', 0)] } });
  assert.equal(response.statusCode, 200);
  assert.equal(jobs[0][1].fullSync, true);
  assert.equal(jobs[0][1].actors[0].xpNext, 300);
  for (const invalid of [{ ...actor('ok'), id: '' }, { ...actor('ok'), abilities: { str: 'invalid' } }]) {
    assert.equal((await server.inject({ method: 'POST', url: '/sync', payload: { actors: [invalid] } })).statusCode, 400);
  }
  assert.equal(jobs.length, 1);
});

test('preserves all Foundry coins and world identity, rejecting negative or fractional balances',async t=> {
  const {server,jobs}=await app(t),champion={...actor('coins'),worldId:'nimrod',currency:{cp:21,sp:3,ep:1,gp:5,pp:2}};
  assert.equal((await server.inject({method:'POST',url:'/sync',payload:{actors:[champion]}})).statusCode,200);
  assert.deepEqual(jobs[0][1].actors[0].currency,champion.currency);assert.equal(jobs[0][1].actors[0].worldId,'nimrod');
  for(const gp of [-1,1.5])assert.equal((await server.inject({method:'POST',url:'/sync',payload:{actors:[{...champion,currency:{gp}}]}})).statusCode,400);
});

test('preserves version 2 and prepared combat flags through both real queue routes',async t=> {
  const {server,jobs}=await app(t);
  const champion=actor('v2');
  Object.assign(champion.arenaSource,{combatSchema:2,combatFlags:{weaponCriticalThreshold:19,jackOfAllTrades:true}});
  for(const url of ['/sync','/sync/full']){
    const response=await server.inject({method:'POST',url,payload:{actors:[champion]}});
    assert.equal(response.statusCode,200);
    assert.deepEqual(jobs.at(-1)[1].actors[0].arenaSource,champion.arenaSource);
  }
  assert.equal((await server.inject({method:'POST',url:'/sync',payload:{actors:[{...champion,arenaSource:{...champion.arenaSource,combatSchema:3}}]}})).statusCode,400);
  assert.equal(jobs.length,2);
});
