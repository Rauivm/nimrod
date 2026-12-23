import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import Fastify from 'fastify';

vi.mock('../src/db/index.js', () => ({ query: vi.fn(), pool: {} }));
vi.mock('../src/ws/broadcast.js', () => ({ broadcast: vi.fn() }));
import { query } from '../src/db/index.js';
import { broadcast } from '../src/ws/broadcast.js';
import { foundryRoutes } from '../src/routes/foundry.js';

let app;
beforeEach(async () => {
  vi.stubEnv('FOUNDRY_API_KEY', 'synthetic-transport-key');
  query.mockReset().mockResolvedValue({ rowCount: 1, rows: [{ id: 'synthetic', user_id: 'synthetic-owner' }] });
  broadcast.mockReset();
  app = Fastify({ logger: false });
  await app.register(foundryRoutes);
});
afterEach(async () => { await app.close(); vi.unstubAllEnvs(); });

it('persists a large authenticated combat projection through the real push route', async () => {
  const arenaSource = { systemId: 'dnd5e', systemVersion: '5.3.2', items: [{ system: { description: 'a'.repeat(1_100_000) } }] };
  const response = await app.inject({
    method: 'POST', url: '/foundry/push-actors', headers: { 'x-nimrod-key': 'synthetic-transport-key' },
    payload: { actors: [{ id: 'transport', name: 'Synthetic Transport', xpNext: 300, arenaSource }] },
  });
  expect(response.statusCode).toBe(200);
  expect(response.json()).toMatchObject({ ok: true, upserted: 1, skipped: 0 });
  expect(JSON.parse(query.mock.calls[0][1][14])).toEqual(arenaSource);
  expect(broadcast).toHaveBeenCalledTimes(1);
    expect(broadcast).toHaveBeenCalledWith('CHARACTER_UPDATED', { userId: 'synthetic-owner' });
});

it('keeps authentication required on actor pushes', async () => {
  const response = await app.inject({ method: 'POST', url: '/foundry/push-actors', payload: { actors: [{ id: 'x', name: 'Synthetic' }] } });
  expect(response.statusCode).toBe(401);
  expect(query).not.toHaveBeenCalled();
  expect(broadcast).not.toHaveBeenCalled();
});

it('persists the Foundry wallet independently without writing the legacy Gold column',async()=> {
  const currency={cp:20,sp:3,ep:1,gp:5,pp:2};
  const response=await app.inject({method:'POST',url:'/foundry/push-actors',headers:{'x-nimrod-key':'synthetic-transport-key'},
    payload:{actors:[{id:'coin-actor',name:'Synthetic Coins',worldId:'nimrod',currency,modifiedAt:1_793_000_000_000}]}});
  expect(response.statusCode).toBe(200);
  expect(JSON.parse(query.mock.calls[0][1][15])).toEqual(currency);expect(query.mock.calls[0][1][16]).toBe('nimrod');
  expect(query.mock.calls[0][1][12]).toBe(1_793_000_000_000);
  expect(query.mock.calls[0][0]).not.toMatch(/\bgold\s*=/i);
});

it('notifies the linked profile for both a level increase and a later correction to level 3', async () => {
  for (const level of [20, 3]) {
    broadcast.mockClear();
    const response = await app.inject({
      method: 'POST', url: '/foundry/push-actors', headers: { 'x-nimrod-key': 'synthetic-transport-key' },
      payload: { actors: [{ id: 'arthur-synthetic', name: 'Synthetic Arthur', level }] },
    });
    expect(response.statusCode).toBe(200);
    expect(query.mock.lastCall[1][2]).toBe(level);
    expect(broadcast).toHaveBeenCalledTimes(1);
    expect(broadcast).toHaveBeenCalledWith('CHARACTER_UPDATED', { userId: 'synthetic-owner' });
  }
});

it('coalesces owner notifications within a batch and does not notify for skipped or unlinked rows', async () => {
  query.mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'one', user_id: 'synthetic-owner' }] })
    .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'two', user_id: 'synthetic-owner' }] })
    .mockResolvedValueOnce({ rowCount: 0, rows: [] })
    .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'unlinked', user_id: null }] });
  const response = await app.inject({
    method: 'POST', url: '/foundry/push-actors', headers: { 'x-nimrod-key': 'synthetic-transport-key' },
    payload: { actors: ['one', 'two', 'stale', 'unlinked'].map(id => ({ id, name: 'Synthetic ' + id })) },
  });
  expect(response.json()).toMatchObject({ upserted: 3, skipped: 1 });
  expect(broadcast).toHaveBeenCalledTimes(1);
    expect(broadcast).toHaveBeenCalledWith('CHARACTER_UPDATED', { userId: 'synthetic-owner' });
});

