import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let SyncCollector, serializeActor;
const actor = (id = 'one', xpMax = 300) => ({
  id, name: 'Synthetic Champion', system: { details: { level: 1, xp: { value: 20, max: xpMax } } },
  items: [], effects: [], statuses: new Set(),
});

beforeEach(async () => {
  vi.resetModules(); vi.useFakeTimers();
  vi.stubGlobal('game', { settings: { get: () => 'https://synthetic.invalid/bridge/' }, system: { id: 'dnd5e', version: '5.3.2' }, version: '14' });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }));
  ({ SyncCollector, serializeActor } = await import('../../foundry-module/nimrod-sync/collector.js'));
});
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it.each([Infinity, NaN, 'invalid', null, 0])('serializes XP maximum %s as a finite positive value', max => {
  const data = JSON.parse(JSON.stringify(serializeActor(actor('one', max))));
  expect(data.xpNext).toBe(300);
  expect(data.xp).toBe(20);
});

it('splits a full world by UTF-8 bytes and preserves every combat projection', async () => {
  for (let i = 0; i < 8; i++) {
    const champion = actor(String(i));
    champion.system.details.biography = { value: '🐉'.repeat(60_000) };
    SyncCollector.collect(champion);
  }
  expect(await SyncCollector.flush()).toEqual({ ok: true, synced: 8, pending: 0 });
  expect(fetch.mock.calls.length).toBeGreaterThan(1);
  const delivered = fetch.mock.calls.flatMap(([, options]) => {
    expect(new TextEncoder().encode(options.body).length).toBeLessThanOrEqual(512 * 1024);
    return JSON.parse(options.body).actors;
  });
  expect(new Set(delivered.map(a => a.id)).size).toBe(8);
  expect(delivered.every(a => a.arenaSource.systemVersion === '5.3.2')).toBe(true);
  expect(fetch.mock.calls[0][0]).toBe('https://synthetic.invalid/bridge/sync');
});

it('automatically retries a failed request while preserving a newer edit made during the request', async () => {
  let finish;
  fetch.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  SyncCollector.collect(actor());
  const pending = SyncCollector.flush();
  const edited = actor(); edited.system.details.xp.value = 42;
  SyncCollector.collect(edited);
  finish({ ok: false, status: 503, text: async () => 'offline' });
  expect(await pending).toEqual({ ok: false, synced: 0, pending: 1 });
  await vi.advanceTimersByTimeAsync(4_000);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(JSON.parse(fetch.mock.calls[1][1].body).actors[0].xp).toBe(42);
  expect(await SyncCollector.flush()).toEqual({ ok: true, synced: 0, pending: 0 });
});

it('keeps a concurrent edit even when the previous snapshot succeeds', async () => {
  let finish;
  fetch.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  SyncCollector.collect(actor());
  const pending = SyncCollector.flush();
  const edited = actor(); edited.system.details.xp.value = 99;
  SyncCollector.collect(edited);
  finish({ ok: true }); await pending;
  await SyncCollector.flush();
  expect(JSON.parse(fetch.mock.calls[1][1].body).actors[0].xp).toBe(99);
});

it('serializes Foundry coins separately so spending gp does not invalidate combat approval',()=> {
  game.world={id:'synthetic-world'};
  const champion=actor();champion.system.currency={cp:25,sp:3,ep:1,gp:5,pp:2};
  const before=serializeActor(champion);champion.system.currency.gp=4;
  const after=serializeActor(champion);
  expect(after.currency).toEqual({cp:25,sp:3,ep:1,gp:4,pp:2});expect(after.worldId).toBe('synthetic-world');
  expect(after.arenaSource).toEqual(before.arenaSource);
});

it('serializes prepared caster fields, Sets and prototype token independently of scenes without mutating the Actor',()=>{
  const a=actor();a.prototypeToken={texture:{src:'worlds/test/token.webp'}};a.system.skills={arc:{value:1}};a.system.attributes={prof:6,movement:{walk:30,units:'ft'},ac:{value:15},hp:{max:120}};a.system.spells={spell9:{max:1,value:0}};a.system.resources={primary:{max:20,value:2}};a.system.traits={ci:{value:new Set(['poisoned'])}};a.flags={dnd5e:{jackOfAllTrades:true}};const spell={_id:'spell',name:'Light',type:'spell',system:{properties:new Set(['vocal','material']),level:0},effects:[]};a.items=[{type:'spell',toObject:()=>spell}];const data=serializeActor(a);expect(data.tokenImg).toBe('worlds/test/token.webp');expect(data.arenaSource.combatSchema).toBe(2);expect(data.arenaSource.system.traits.ci.value).toEqual(['poisoned']);expect(data.arenaSource.items[0].system.properties).toEqual(['vocal','material']);expect(data.arenaSource.system.spells.spell9).toEqual({max:1,value:0});expect(data.arenaSource.system.resources.primary.max).toBe(20);expect(data.arenaSource.system.skills.arc.value).toBe(1);expect(a.system.traits.ci.value).toBeInstanceOf(Set);
});
