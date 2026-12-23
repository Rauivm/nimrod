// @ts-check
/** @typedef {{rating:number,deviation:number,volatility:number}} Rating */
export const SCALE=173.7178;
export const clamp=(/** @type {number} */ x,/** @type {number} */ lo,/** @type {number} */ hi)=>Math.max(lo,Math.min(hi,x));
export const logistic=(/** @type {number} */ difference)=>1/(1+Math.exp(-clamp(difference/SCALE,-40,40)));
const g=(/** @type {number} */ phi)=>1/Math.sqrt(1+3*phi*phi/(Math.PI*Math.PI));
/** Symmetric probability for matchmaking; unlike a one-sided update it includes both RDs. */
export const expected=(/** @type {Rating} */ a,/** @type {Rating} */ b)=>logistic(g(Math.hypot(a.deviation,b.deviation)/SCALE)*(a.rating-b.rating));
/** Glickman's 2012 stable Illinois iteration. A single match is one rating period. */
export function glicko2(/** @type {Rating} */ player,/** @type {(Rating & {score:number})[]} */ games, tau=.5){
  const mu=(player.rating-1500)/SCALE,phi=player.deviation/SCALE,sigma=player.volatility;
  if(!games.length)return {...player,deviation:Math.min(350,Math.hypot(phi,sigma)*SCALE)};
  let information=0,improvement=0;
  for(const opponent of games){
    const gj=g(opponent.deviation/SCALE),e=1/(1+Math.exp(-gj*(mu-(opponent.rating-1500)/SCALE)));
    information+=gj*gj*e*(1-e);improvement+=gj*(opponent.score-e);
  }
  const v=1/Math.max(information,1e-12),delta=v*improvement,a=Math.log(sigma*sigma);
  const f=(/** @type {number} */ x)=>{const e=Math.exp(x);return e*(delta*delta-phi*phi-v-e)/(2*(phi*phi+v+e)**2)-(x-a)/(tau*tau);};
  let A=a,B;
  if(delta*delta>phi*phi+v)B=Math.log(delta*delta-phi*phi-v);
  else{let k=1;while(f(a-k*tau)<0&&k<1000)k++;B=a-k*tau;}
  let fA=f(A),fB=f(B),iterations=0;
  while(Math.abs(B-A)>1e-6&&iterations++<100){
    /** @type {number} */ const C=A+(A-B)*fA/(fB-fA);
    const fC=f(C);
    if(fC*fB<=0){A=B;fA=fB;}else fA/=2;
    B=C;fB=fC;
  }
  if(iterations>=100)throw Error('Glicko-2 did not converge');
  const volatility=Math.exp(A/2),prePhi=Math.hypot(phi,volatility),nextPhi=1/Math.sqrt(1/(prePhi*prePhi)+1/v);
  return {rating:1500+SCALE*(mu+nextPhi*nextPhi*improvement),deviation:clamp(nextPhi*SCALE,30,350),volatility};
}
export function inactive(/** @type {Rating} */ rating,days=0){
  return {...rating,deviation:Math.min(350,Math.sqrt(rating.deviation**2+Math.max(0,days)*(SCALE*rating.volatility)**2))};
}

export const TIERS=['Ferro','Bronze','Prata','Ouro','Platina','Diamante','Mestre','Grão-Mestre','Lendário'];
export function league(points=0,completed=0,placements=10,topTier=6){
  if(completed<placements)return {name:'Em posicionamento',tier:'placement',division:null,points:0,placementGames:completed,placementTarget:placements};
  const tier=Math.min(topTier,Math.floor(points/400)),division=tier<6?['IV','III','II','I'][Math.floor(points%400/100)]:null;
  return {name:TIERS[tier]+(division?' '+division:''),tier,division,points:tier<6?points%100:Math.max(0,points-2400),totalPoints:points};
}
export function leagueDelta(/** @type {'win'|'loss'|'draw'} */ outcome,/** @type {number} */ probability,residual=0,points=0){
  if(outcome==='draw')return 0;
  const convergence=clamp(residual/100-points/1000,-5,5);
  return outcome==='win'?Math.round(clamp(20+20*(1-probability)+convergence,15,40)):-Math.round(clamp(20+20*probability-convergence,15,40));
}
export const ALGORITHM='nimrod-competitive-1.0.0';
export function windowFor(/** @type {number} */ seconds){return seconds<30?50:seconds<60?100:seconds<120?150:seconds<180?200:250;}
/** @typedef {{level:number,rating:number,deviation:number,volatility:number,rules:string,engine:string}} Candidate */
export function pairing(/** @type {Candidate} */ a,/** @type {Candidate} */ b,/** @type {number} */ seconds,/** @type {{minWinProbability:number,maxLevelGap:number,absoluteMmrGap:number}} */ config){
  const p=expected(a,b),difference=Math.abs(a.rating-b.rating),gap=Math.abs(a.level-b.level);
  const milestone=[5,11,17].some(at=>Math.min(a.level,b.level)<at&&Math.max(a.level,b.level)>=at);
  const floor=Math.max(config.minWinProbability,milestone ? .35 : .25);
  return {probability:p,difference,allowed:a.rules===b.rules&&a.engine===b.engine&&gap<=config.maxLevelGap&&difference<=Math.min(config.absoluteMmrGap,windowFor(seconds))&&p>=floor&&p<=1-floor,score:Math.abs(.5-p)*1000+difference+gap*10};
}
