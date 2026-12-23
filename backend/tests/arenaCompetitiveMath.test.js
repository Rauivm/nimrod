import {describe,it,expect} from 'vitest';
import {glicko2,expected,inactive,league,leagueDelta,pairing,windowFor} from '../src/services/arena/competitive/math.js';
import {DEFAULT_CONFIG,checkedConfig} from '../src/services/arena/competitive/config.js';
import {rotateNpcs,shuffled} from '../src/services/arena/npcSelection.js';
import {BADGES} from '../src/services/arena/badgeService.js';
describe('Competitive mathematics and NPC rotation',()=>{
  it('reproduces the official Glickman worked example',()=>{
    const next=glicko2({rating:1500,deviation:200,volatility:.06},[{rating:1400,deviation:30,score:1},{rating:1550,deviation:100,score:0},{rating:1700,deviation:300,score:0}],.5);
    // The paper rounds its intermediate values; allow its reported precision.
    expect(Math.abs(next.rating-1464.06)).toBeLessThan(.02);expect(Math.abs(next.deviation-151.52)).toBeLessThan(.01);expect(Math.abs(next.volatility-.05999)).toBeLessThan(.00001);
  });
  it('preserves complementary probabilities and finite uncertainty at extremes',()=>{
    for(let rating=500;rating<=3000;rating+=100){const a={rating,deviation:350,volatility:.06},b={rating:1500,deviation:80,volatility:.06};expect(expected(a,b)+expected(b,a)).toBeCloseTo(1,12);const updated=glicko2(a,[{...b,score:1}]);expect(Number.isFinite(updated.rating)).toBe(true);expect(updated.rating).toBeGreaterThan(rating);expect(updated.deviation).toBeGreaterThanOrEqual(30);}
    expect(inactive({rating:1600,deviation:50,volatility:.06},365)).toMatchObject({rating:1600,volatility:.06});expect(inactive({rating:1600,deviation:50,volatility:.06},365).deviation).toBeGreaterThan(50);
  });
  it('widens by elapsed time, permits justified cross-level play, and enforces absolute boundaries',()=>{
    const a={rating:1500,deviation:100,volatility:.06,level:4,rules:'arena',engine:'v1'},b={...a,rating:1580,level:5};
    expect(pairing(a,b,0,DEFAULT_CONFIG).allowed).toBe(false);expect(pairing(a,b,45,DEFAULT_CONFIG).allowed).toBe(true);
    expect(pairing(a,{...b,level:10},3600,DEFAULT_CONFIG).allowed).toBe(false);expect(pairing(a,{...b,rating:1800},3600,DEFAULT_CONFIG).allowed).toBe(false);expect(pairing(a,{...b,engine:'v2'},3600,DEFAULT_CONFIG).allowed).toBe(false);
    expect([0,30,60,120,180,10000].map(windowFor)).toEqual([50,100,150,200,250,250]);
  });
  it('grants more PdL for an upset and no promotion from a profile alone',()=>{
    expect(leagueDelta('win',.2)).toBeGreaterThan(leagueDelta('win',.8));expect(leagueDelta('loss',.8)).toBeLessThan(leagueDelta('loss',.2));expect(leagueDelta('draw',.5)).toBe(0);
    expect(league(0,9,10).tier).toBe('placement');expect(league(0,10,10).name).toBe('Ferro IV');expect(league(400,10,10).name).toBe('Bronze IV');expect(league(2400,100,10).name).toBe('Mestre');
  });
  it('rejects dangerous settings instead of silently extending the safety envelope',()=>{
    expect(()=>checkedConfig({...DEFAULT_CONFIG,maxLevelGap:20})).toThrow();expect(()=>checkedConfig({...DEFAULT_CONFIG,minWinProbability:.01})).toThrow();expect(()=>checkedConfig({...DEFAULT_CONFIG,extra:true})).toThrow();
  });
  it('shuffles without mutating or losing candidates, avoids recent NPCs and rotates a depleted pool',()=>{
    const pool=['a','b','c','d'].map(id=>({id})),recent=['d','c','b'];const ordered=rotateNpcs(pool,recent,()=>0);
    expect(ordered.map(n=>n.id)).toEqual(['a','b','c','d']);expect(pool.map(n=>n.id)).toEqual(['a','b','c','d']);expect(new Set(shuffled(pool,()=>0).map(n=>n.id)).size).toBe(4);
    const chosen=new Set();for(let i=0;i<60;i++)chosen.add(rotateNpcs(pool,[])[0].id);expect(chosen.size).toBe(4);
    expect(rotateNpcs([{id:'a'}],['a'])).toEqual([{id:'a'}]);
  });
  it('defines independent earned badges and manual distinctions',()=>{expect(new Set(BADGES.map(b=>b.code)).size).toBe(BADGES.length);expect(BADGES.some(b=>!b.automatic)).toBe(true);});
});
