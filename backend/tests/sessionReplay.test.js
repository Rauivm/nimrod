import { beforeEach, describe,it,expect,vi } from 'vitest';
import Fastify from 'fastify';
vi.mock('../src/db/index.js',()=>({query:vi.fn()}));
import { query } from '../src/db/index.js';
import { registerReplayRoute, projectReplayRow, loadReplay, listWorldReplays } from '../src/services/sessionReplay.js';
const id='73234d16-680c-4724-a483-ee7b93a623e3', gm={id:'gm',role:'GM'}, player={id:'p1',role:'PLAYER'};
const session={id,title:'QA replay',status:'closed',narrator_ids:['gm'],player_ids:['p1']};
const audit=(type,payload={},player_id='p2')=>({id:'a',kind:'audit',event_type:type,payload,player_id,actor_name:'Segredo',occurred_at:'2027-01-01T21:00:00Z'});
async function request(user,rows=[],status='closed'){
 const app=Fastify();app.addHook('preHandler',async req=>{req.user=user;});registerReplayRoute(app);
 query.mockResolvedValueOnce({rows:[{...session,status}]}).mockResolvedValueOnce({rows});
 const res=await app.inject({url:'/sessions/'+id+'/replay'});await app.close();return res;
}
beforeEach(()=>query.mockReset());
describe('replay access and privacy',()=>{
 it('denies unrelated players and unrelated GMs before reading records',async()=>{
  for(const user of [{id:'outside',role:'PLAYER'},{id:'outside',role:'GM'}]){
   query.mockReset();expect((await request(user)).statusCode).toBe(403);expect(query).toHaveBeenCalledTimes(1);
  }
 });
 it('denies playback of an open session',async()=>expect((await request(gm,[],'open')).statusCode).toBe(409));
 it('allows narrator access and preserves resource zero snapshots',async()=>{
  const rows=[audit('SCENE_CHANGED',{scene_name:'Sala oculta'}),{...audit('hp',{snapshot:true}),kind:'resource',delta:'0',value_after:'7'}];
  const res=await request(gm,rows); expect(res.statusCode).toBe(200);expect(res.json().events[0].sceneName).toBe('Sala oculta');expect(res.json().events[1]).toMatchObject({snapshot:true,after:7});
 });
 it('projects public dice but never hidden details or others resources',async()=>{
  const rows=[audit('DICE_ROLLED',{visibility:'public',rolls:[{formula:'1d20+3',total:16}],secret:'private'}),
   audit('SCENE_CHANGED',{scene_name:'Segredo'}),audit('DICE_ROLLED',{visibility:'blind',rolls:[{total:20}]}),
   audit('TOKEN_MOVED',{hidden:true,from:{x:1,y:2},to:{x:3,y:4}},'p1'),
   {...audit('hp'),kind:'resource',delta:-3},audit('COMBAT_STARTED',{scene_name:'Segredo'})];
  const res=await request(player,rows);expect(res.statusCode).toBe(200);expect(res.json().events.map(e=>e.type)).toEqual(['DICE_ROLLED','COMBAT_STARTED']);
  expect(res.body).not.toContain('Segredo');expect(res.body).not.toContain('private');
 });
 it('projects only own visible movement without scene identity',()=>{
  const row=audit('TOKEN_MOVED',{hidden:false,from:{x:10,y:20},to:{x:30,y:40},scene_id:'secret',scene_name:'secret',token_id:'secret'},'p1');
  expect(projectReplayRow(row,'p1','participant')).toMatchObject({from:{x:10,y:20},to:{x:30,y:40}});
  expect(JSON.stringify(projectReplayRow(row,'p1','participant'))).not.toContain('secret');
  expect(projectReplayRow(row,'p2','participant')).toBeNull();
 });
 it('never exposes GM scene snapshots to participants',()=>{
  const row=audit('SCENE_SNAPSHOT',{scene_id:'secret',scene_name:'secret',tokens:[{token_id:'secret',actor_name:'secret',position:{x:20,y:30},hidden:true}]},'p1');
  expect(projectReplayRow(row,'p1','participant')).toBeNull();
  expect(projectReplayRow(row,'gm','narrator').tokens).toHaveLength(1);
 });
 it('keeps historical visual geometry for narrators, never for participants',()=>{
  const row=audit('SCENE_SNAPSHOT',{scene_id:'s',background:'/map.webp',tiles:[{id:'tile',texture:'/secret-tile.png',x:0,y:0,width:50,height:50,rotation:30,hidden:true}],tokens:[{token_id:'t',actor_name:'QA',position:{x:10,y:20},texture:'/secret-token.webp',width:100,height:200,rotation:45,hidden:false}]},'p1');
  expect(projectReplayRow(row,'gm','narrator')).toMatchObject({background:'/map.webp',tiles:[{texture:'/secret-tile.png',width:50,rotation:30}],tokens:[{width:100,height:200,rotation:45,texture:'/secret-token.webp'}]});
  expect(projectReplayRow(row,'p1','participant')).toBeNull();
  const movement=audit('TOKEN_MOVED',{hidden:false,from:{x:1,y:2},to:{x:3,y:4},texture:'/secret-token.webp',width:150,height:100,rotation:90},'p1');
  expect(projectReplayRow(movement,'gm','narrator')).toMatchObject({width:150,height:100,rotation:90});
  expect(JSON.stringify(projectReplayRow(movement,'p1','participant'))).not.toContain('secret-token');
 });
 it('projects exact recorded path only to the narrator',()=>{
  const row=audit('TOKEN_MOVED',{hidden:false,from:{x:10,y:20},to:{x:30,y:40},path:[{x:10,y:20},{x:30,y:20},{x:30,y:40}],duration_ms:1234},'p1');
  expect(projectReplayRow(row,'gm','narrator')).toMatchObject({path:[{x:10,y:20},{x:30,y:20},{x:30,y:40}],durationMs:1234});
  expect(projectReplayRow(row,'p1','participant')).not.toHaveProperty('path');
 });
 it('rejects a linked Foundry identity from another world',async()=>{
  query.mockResolvedValueOnce({rows:[session]}).mockResolvedValueOnce({rows:[]});
  const reply={code:vi.fn().mockReturnThis(),send:vi.fn()};
  await loadReplay({params:{id},query:{}},reply,gm,'other-world');
  expect(reply.code).toHaveBeenCalledWith(403);expect(query).toHaveBeenCalledTimes(2);
 });
 it('lists only eligible closed sessions and checks membership',async()=>{
  query.mockResolvedValueOnce({rows:[session,{...session,id:'outside',narrator_ids:[],player_ids:[]}]});
  const list=await listWorldReplays(player,'nimrod');expect(list.map(s=>s.id)).toEqual([id]);
  expect(query.mock.calls[0][0]).toContain('session_contexts');
 });
 it('paginates with explicit next page',async()=>{
  const res=await request(gm,Array.from({length:251},(_,i)=>({...audit('COMBAT_STARTED'),id:String(i)})));expect(res.json().events).toHaveLength(250);expect(res.json().next).toBe(1);
 });
});
