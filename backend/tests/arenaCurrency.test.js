import { describe,it,expect,vi } from 'vitest';
import { normalizeCurrency } from '../src/services/arena/currencyService.js';
import { applyCurrencyOperation } from '../../foundry-module/nimrod-sync/currency.js';
const operation={id:'9a029eac-454a-4a10-91c9-8bdc52656dc1',sequence:1,actorId:'actor',deltaGp:-1,lease:'lease'};
function fixture() {
  const actor={type:'character',system:{currency:{gp:5,cp:32,sp:7,ep:2,pp:3}},flags:{}};
  actor.update=vi.fn(async changes=> {
    actor.system.currency.gp=changes['system.currency.gp'];
    actor.flags['nimrod-sync']={arenaCurrency:changes['flags.nimrod-sync.arenaCurrency']};
    return actor;
  });
  const request=vi.fn(async path=>path.endsWith('/prepare')?{...operation,beforeGp:5,afterGp:4}:{status:'applied'});
  return {actor,request,clientId:'client'};
}
describe('Foundry PO delivery',()=> {
  it('updates gp and its receipt together, preserving every other denomination',async()=> {
    const f=fixture();await applyCurrencyOperation(operation,f);
    expect(f.actor.system.currency).toEqual({gp:4,cp:32,sp:7,ep:2,pp:3});
    expect(f.actor.update).toHaveBeenCalledTimes(1);
    expect(f.request.mock.lastCall[1]).toMatchObject({result:'applied',marker:{beforeGp:5,afterGp:4,sequence:1}});
  });
  it('recovers an acknowledgement lost after the write without charging twice',async()=> {
    const f=fixture();f.request.mockImplementation(async path=> {
      if(path.endsWith('/prepare'))return {...operation,beforeGp:5,afterGp:4};
      throw new Error('connection lost');
    });
    await expect(applyCurrencyOperation(operation,f)).rejects.toThrow('connection lost');
    f.request.mockResolvedValue({status:'applied'});await applyCurrencyOperation(operation,f);
    expect(f.actor.update).toHaveBeenCalledTimes(1);expect(f.actor.system.currency.gp).toBe(4);
    expect(f.request.mock.calls.filter(([,data])=>data.result==='rejected')).toHaveLength(0);
  });
  it('preserves a written receipt when authorization expires before acknowledgement',async()=>{
    const f=fixture();
    f.request.mockImplementation(async path=>{
      if(path.endsWith('/prepare'))return {...operation,beforeGp:5,afterGp:4};
      throw Object.assign(new Error('Expired token'),{status:401});
    });
    await expect(applyCurrencyOperation(operation,f)).rejects.toMatchObject({status:401});
    expect(f.actor.update).toHaveBeenCalledTimes(1);
    expect(f.actor.system.currency.gp).toBe(4);
    // After re-association the same claim is reconciled from the existing receipt.
    f.request.mockResolvedValue({status:'applied'});
    await applyCurrencyOperation(operation,f);
    expect(f.actor.update).toHaveBeenCalledTimes(1);
    expect(f.actor.system.currency.gp).toBe(4);
    expect(f.request.mock.lastCall[1]).toMatchObject({result:'applied',marker:{id:operation.id}});
  });
  it('recovers a document write with a lost response by reading the persisted receipt',async()=> {
    const f=fixture(),update=f.actor.update.getMockImplementation();
    f.actor.update.mockImplementation(async data=> {await update(data);throw new Error('write response lost');});
    await expect(applyCurrencyOperation(operation,f)).rejects.toThrow('write response lost');
    await applyCurrencyOperation(operation,f);expect(f.actor.update).toHaveBeenCalledTimes(1);
  });
  it('rejects a concurrent change before the native write instead of overwriting it',async()=> {
    const f=fixture();f.request.mockImplementation(async path=> {
      if(path.endsWith('/prepare')){f.actor.system.currency.gp=3;return {...operation,beforeGp:5,afterGp:4};}
      return {status:'rejected'};
    });
    await applyCurrencyOperation(operation,f);expect(f.actor.update).not.toHaveBeenCalled();
    expect(f.actor.system.currency.gp).toBe(3);expect(f.request.mock.lastCall[1].result).toBe('rejected');
  });
  it('never writes after GM authority is lost or supersedes a newer receipt',async()=> {
    const f=fixture();await expect(applyCurrencyOperation(operation,{...f,canWrite:()=>false})).rejects.toThrow('substituído');
    expect(f.actor.update).not.toHaveBeenCalled();
    f.actor.flags={'nimrod-sync':{arenaCurrency:{id:'newer',sequence:2}}};
    await applyCurrencyOperation(operation,f);expect(f.actor.update).not.toHaveBeenCalled();
  });
  it('rejects missing actors and insufficient PO without making a document write',async()=> {
    const f=fixture();await applyCurrencyOperation(operation,{...f,actor:null});
    expect(f.request.mock.lastCall[1].result).toBe('rejected');
    f.request.mockImplementation(async path=> {
      if(path.endsWith('/prepare'))throw Object.assign(new Error('Saldo de PO insuficiente'),{status:409});
      return {status:'rejected'};
    });
    await applyCurrencyOperation(operation,f);expect(f.actor.update).not.toHaveBeenCalled();
  });
  it('normalizes coins without accepting negative, fractional or unsafe balances',()=> {
    expect(normalizeCurrency({gp:5})).toEqual({cp:0,sp:0,ep:0,gp:5,pp:0});
    for(const gp of [-1,1.5,Infinity,'5',1_000_000_001])expect(normalizeCurrency({gp})).toBeNull();
  });
  it('a replacement client only reconciles receipts and never races an earlier uncertain write',async()=> {
    const f=fixture();await expect(applyCurrencyOperation({...operation,reconcileOnly:true},f)).rejects.toThrow('sem comprovante');
    expect(f.actor.update).not.toHaveBeenCalled();
    f.actor.flags={'nimrod-sync':{arenaCurrency:{id:operation.id,sequence:1,beforeGp:5,afterGp:4}}};f.actor.system.currency.gp=4;
    await applyCurrencyOperation({...operation,reconcileOnly:true},f);
    expect(f.request.mock.lastCall[1].result).toBe('applied');expect(f.actor.update).not.toHaveBeenCalled();
  });
});
