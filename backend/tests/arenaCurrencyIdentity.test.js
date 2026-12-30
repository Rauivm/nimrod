import {afterEach,it,expect,vi} from 'vitest';
import {currencyIdentity} from '../../foundry-module/nimrod-sync/currencyIdentity.js';
import {startCurrencyWorker} from '../../foundry-module/nimrod-sync/currency.js';
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});
const link={token:'synthetic-token',worldId:'world',foundryUserId:'gm'};
function setup(identity=link) {
  const users=[{id:'gm',isGM:true,active:true}];users.activeGM=users[0];
  vi.stubGlobal('game',{world:{id:'world'},user:users[0],users,socket:{connected:true},actors:new Map(),settings:{get:(module,key)=> {
    if(module==='nimrod-sync' && key==='currencyIdentity')return typeof identity==='function'?identity():identity;
    if(module==='nimrod-sync' && key==='bridgeUrl')return 'https://synthetic.invalid/bridge';
    throw new Error('Optional Nimrod Bridge not installed');
  }}});
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:true,json:async()=>({operation:null})}));
}
it('works without Nimrod Bridge and binds a saved currency identity to the current world and user',()=> {
  setup();expect(currencyIdentity()).toEqual(link);
  game.world.id='other';expect(currencyIdentity()).toBeNull();game.world.id='world';game.user.id='other';expect(currencyIdentity()).toBeNull();
});
it('only the connected active GM with a matching linked token claims currency operations',async()=> {
  vi.useFakeTimers();setup();const stop=startCurrencyWorker();await vi.advanceTimersByTimeAsync(1);
  expect(fetch).toHaveBeenCalledTimes(1);expect(fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer synthetic-token');
  game.user.isGM=false;await vi.advanceTimersByTimeAsync(5_000);expect(fetch).toHaveBeenCalledTimes(1);stop();
});
it('does not open a payment consumer with a missing or foreign identity',async()=> {
  vi.useFakeTimers();setup({...link,worldId:'foreign'});const stop=startCurrencyWorker();await vi.advanceTimersByTimeAsync(10_000);
  expect(fetch).not.toHaveBeenCalled();stop();
});

it.each([401,403])('pauses rejected HTTP %i credentials and resumes with a newly associated token',async status=>{
  vi.useFakeTimers();
  let identity={...link};
  setup(()=>identity);
  fetch.mockResolvedValueOnce({ok:false,status,json:async()=>({error:'Rejected credential'})});
  const onStatus=vi.fn();
  const stop=startCurrencyWorker({onStatus});
  try{
    await vi.advanceTimersByTimeAsync(65_000);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(onStatus.mock.lastCall[0].state).toBe('unlinked');
    // No secret is included in the status shown to the user.
    expect(JSON.stringify(onStatus.mock.calls)).not.toContain(link.token);
    identity={...link,token:'new-synthetic-token'};
    await vi.advanceTimersByTimeAsync(5_000);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[1][1].headers.Authorization).toBe('Bearer new-synthetic-token');
    expect(onStatus.mock.lastCall[0].state).toBe('connected');
  }finally{stop()}
});
it('uses HTTP status even if the authentication error body is HTML or malformed',async()=>{
  vi.useFakeTimers();setup();
  fetch.mockResolvedValue({ok:false,status:401,json:async()=>{throw new SyntaxError('HTML response')}});
  const onStatus=vi.fn();const stop=startCurrencyWorker({onStatus});
  try{
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(onStatus.mock.lastCall[0].state).toBe('unlinked');
  }finally{stop()}
});
it('continues to retry temporary server errors with bounded backoff',async()=>{
  vi.useFakeTimers();setup();
  fetch.mockResolvedValueOnce({ok:false,status:503,json:async()=>({error:'Temporary'})});
  fetch.mockResolvedValueOnce({ok:false,status:503,json:async()=>({error:'Temporary'})});
  const stop=startCurrencyWorker();
  try{
    await vi.advanceTimersByTimeAsync(5_000);expect(fetch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(5_000);expect(fetch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(5_000);expect(fetch).toHaveBeenCalledTimes(3);
  }finally{stop()}
});
it('does not apply a claim received after the linked identity changes',async()=>{
  vi.useFakeTimers();let identity={...link};setup(()=>identity);
  let finish;
  fetch.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}));
  const update=vi.fn();game.actors.set('actor',{type:'character',update});
  const stop=startCurrencyWorker();
  try{
    await vi.advanceTimersByTimeAsync(1);
    identity={...link,token:'replacement-token'};
    finish({ok:true,json:async()=>({operation:{id:'old-claim',worldId:'world',actorId:'actor'}})});
    await vi.advanceTimersByTimeAsync(1);
    expect(update).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[1][1].headers.Authorization).toBe('Bearer replacement-token');
  }finally{stop()}
});
