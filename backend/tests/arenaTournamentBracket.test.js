import {it,expect} from 'vitest';
import {createTournamentBracket,resolveTournamentBracket} from '../src/services/arena/tournamentBracket.js';
it('runs every supported single/double bracket using real winner/loser references with exactly one champion',()=>{
  for(const size of [2,4,8,16])for(const format of ['single','double'])for(const reset of [false,true]){
    const bracket=createTournamentBracket(size,format),seeds=Array.from({length:size},(_,i)=>`entry-${i}`),results={},losses=new Map();let count=0;
    for(let budget=0;budget<100;budget++){
      const state=resolveTournamentBracket(bracket,seeds,results);if(state.complete){expect(seeds).toContain(state.champion);expect(losses.get(state.champion)||0).toBeLessThan(format==='double'?2:1);break;}
      const next=state.games.find(g=>g.status==='ready');expect(next).toBeTruthy();const winnerSlot=next.stage==='final'&&reset?1:0;
      results[next.id]={winnerSlot,entrants:next.entrants};const loser=next.entrants[1-winnerSlot];losses.set(loser,(losses.get(loser)||0)+1);count++;
    }
    const state=resolveTournamentBracket(bracket,seeds,results);expect(state.complete).toBe(true);
    expect(count).toBe(format==='single'?size-1:2*size-2+(reset?1:0));
    for(const id of seeds.filter(id=>id!==state.champion))expect(losses.get(id)).toBe(format==='single'?1:2);
  }
});
it('does not advance draws/cancellations, does not activate an unnecessary reset, and rejects wrong participant IDs',()=>{
  const b=createTournamentBracket(2,'double'),seeds=['left','right'];let state=resolveTournamentBracket(b,seeds,{0:{winnerSlot:null}});expect(state.complete).toBe(false);expect(state.games[1].status).toBe('waiting');
  state=resolveTournamentBracket(b,seeds,{0:{winnerSlot:0},1:{winnerSlot:0}});expect(state.champion).toBe('left');expect(state.games[2].status).toBe('not-needed');
  expect(()=>resolveTournamentBracket(b,seeds,{0:{winnerSlot:0,entrants:['other','right']}})).toThrow('IDs');
  expect(()=>createTournamentBracket(3,'single')).toThrow();expect(()=>resolveTournamentBracket(b,['same','same'])).toThrow();
});
