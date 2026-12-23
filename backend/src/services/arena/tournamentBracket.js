import {arenaError} from './catalog.js';

// Bracket references resolve to entry IDs, never display names. Winner/loser
// edges reuse the real match outcome; a draw or cancellation cannot fabricate
// advancement. Double elimination includes the necessary grand-final reset.
export function createTournamentBracket(size,format='single'){
  if(![2,4,8,16].includes(size)||!['single','double'].includes(format))throw arenaError('Torneios exigem 2, 4, 8 ou 16 inscritos e formato válido.');
  const games=[],add=(stage,round,inputs,condition=null)=>{const id=games.length;games.push({id,stage,round,inputs,condition});return id;};
  const w=id=>({game:id,result:'winner'}),l=id=>({game:id,result:'loser'});
  let current=Array.from({length:size},(_,seed)=>({seed})),upper=[];
  for(let round=1;current.length>1;round++){
    const ids=[];for(let n=0;n<current.length;n+=2)ids.push(add('upper',round,[current[n],current[n+1]]));upper.push(ids);current=ids.map(w);
  }
  const upperFinal=upper.at(-1)[0];if(format==='single')return {version:1,size,format,games,final:upperFinal};
  let lower;
  if(size===2)lower=l(upperFinal);
  else{
    let ids=[];for(let n=0;n<upper[0].length;n+=2)ids.push(add('lower',1,[l(upper[0][n]),l(upper[0][n+1])]));
    let lowerRound=2;
    for(let upperRound=1;upperRound<upper.length;upperRound++){
      // Cross the incoming upper losers to avoid immediate same-half rematches.
      const incoming=[...upper[upperRound]].reverse(),next=[];
      for(let n=0;n<ids.length;n++)next.push(add('lower',lowerRound,[w(ids[n]),l(incoming[n])]));
      ids=next;lowerRound++;
      if(ids.length>1){const reduced=[];for(let n=0;n<ids.length;n+=2)reduced.push(add('lower',lowerRound,[w(ids[n]),w(ids[n+1])]));ids=reduced;lowerRound++;}
    }
    lower=w(ids[0]);
  }
  const grandFinal=add('final',1,[w(upperFinal),lower]);
  const reset=add('reset',2,[w(upperFinal),lower],{game:grandFinal,winnerSlot:1});
  return {version:1,size,format,games,final:grandFinal,reset};
}
export function resolveTournamentBracket(bracket,seeds,results={}){
  if(bracket.version!==1||seeds.length!==bracket.size||new Set(seeds).size!==seeds.length)throw arenaError('Inscrições/chave do torneio inválidas.');
  const resolved=new Map(),games=[];
  const input=ref=>ref.seed!=null?seeds[ref.seed]:resolved.get(ref.game)?.[ref.result]??null;
  for(const game of bracket.games){
    const conditional=game.condition?resolved.get(game.condition.game):null;
    const inactive=!!conditional&&conditional.winnerSlot!==game.condition.winnerSlot;
    const waiting=!!game.condition&&!conditional,entrants=game.inputs.map(input),result=results[game.id];
    const ready=!inactive&&!waiting&&entrants.every(Boolean);
    let outcome=null;
    if(ready&&result&&[0,1].includes(result.winnerSlot)){
      if(result.entrants&&result.entrants.some((id,n)=>id!==entrants[n]))throw arenaError('Resultado não corresponde aos IDs inscritos nesta partida.');
      outcome={winner:entrants[result.winnerSlot],loser:entrants[1-result.winnerSlot],winnerSlot:result.winnerSlot};resolved.set(game.id,outcome);
    }
    games.push({...game,entrants,status:inactive?'not-needed':outcome?'completed':ready?'ready':'waiting',outcome});
  }
  const final=resolved.get(bracket.final),reset=bracket.reset!=null?resolved.get(bracket.reset):null;
  const champion=bracket.format==='single'?final?.winner:final?.winnerSlot===0?final.winner:reset?.winner;
  return {games,champion:champion||null,complete:!!champion};
}
