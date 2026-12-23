import {afterEach,it,expect,vi} from 'vitest';
import {currencyIdentity} from '../../foundry-module/nimrod-sync/currencyIdentity.js';
import {startCurrencyWorker} from '../../foundry-module/nimrod-sync/currency.js';
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});
const link={token:'synthetic-token',worldId:'world',foundryUserId:'gm'};
function setup(identity=link) {
  const users=[{id:'gm',isGM:true,active:true}];users.activeGM=users[0];
  vi.stubGlobal('game',{world:{id:'world'},user:users[0],users,socket:{connected:true},actors:new Map(),settings:{get:(module,key)=> {
    if(module==='nimrod-sync' && key==='currencyIdentity')return identity;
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
