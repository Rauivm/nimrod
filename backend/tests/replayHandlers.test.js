import { describe,it,expect,vi } from 'vitest';
import { movementEvent,publicRollEvent,registerReplayHandlers,captureSceneSnapshot } from '../../foundry-module/nimrod-session/scripts/ReplayHandlers.js';
vi.mock('../../foundry-module/nimrod-session/scripts/SessionSync.js',()=>({SessionSync:{activeSessionId:'session',sendSessionEvent:vi.fn()}}));
import { SessionSync } from '../../foundry-module/nimrod-session/scripts/SessionSync.js';
const token={id:'t',parent:{id:'s',name:'Scene'},actor:{id:'a',name:'Fighter'},x:30,y:40,elevation:0,hidden:false};
const move={id:'m',origin:{x:10,y:20,elevation:0},destination:{x:100,y:100}};
const chat={id:'chat',isRoll:true,blind:false,whisper:[],isContentVisible:true,rolls:[{formula:'1d20+3',total:16}],speakerActor:token.actor};
describe('Foundry replay captures',()=>{
 it('records actual post-update coordinates, not planned destination',()=>{
  const event=movementEvent(token,move,'u','world');expect(event.payload.to).toEqual({x:30,y:40,elevation:0});expect(event.foundryEventId).toBe(movementEvent(token,move,'u','world').foundryEventId);
  expect(movementEvent({...token,x:10,y:20},move,'u','world')).toBeNull();
 });
 it('parses only public evaluated structured dice',()=>{
  expect(publicRollEvent(chat,'world').payload.rolls).toEqual([{formula:'1d20+3',total:16}]);
  for(const patch of [{blind:true},{whisper:['gm']},{whisper:undefined},{blind:undefined},{isContentVisible:false},{isRoll:false},{rolls:[{total:null}]}])expect(publicRollEvent({...chat,...patch},'world')).toBeNull();
 });
 it('captures scene tokens only from a GM',()=>{
  globalThis.game={user:{isGM:false},scenes:{active:{id:'s',tokens:[token]}}};
  captureSceneSnapshot();expect(SessionSync.sendSessionEvent).not.toHaveBeenCalled();
  game.user.isGM=true;captureSceneSnapshot();expect(SessionSync.sendSessionEvent).toHaveBeenCalledWith(expect.objectContaining({eventType:'SCENE_SNAPSHOT'}));
  SessionSync.sendSessionEvent.mockClear();
 });
 it('only the initiating client records after update',()=>{
  const callbacks={};globalThis.Hooks={on:(name,fn)=>{callbacks[name]=fn;}};globalThis.game={user:{id:'u'},world:{id:'w'}};
  registerReplayHandlers();callbacks.moveToken(token,move,{}, {id:'other'});callbacks.createChatMessage(chat,{},'other');expect(SessionSync.sendSessionEvent).not.toHaveBeenCalled();
  callbacks.moveToken(token,move,{}, {id:'u'});callbacks.createChatMessage(chat,{},'u');expect(SessionSync.sendSessionEvent).toHaveBeenCalledTimes(2);
 });
});
