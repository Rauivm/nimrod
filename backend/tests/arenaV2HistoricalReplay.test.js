import {it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {buildNpcTemplate} from '../src/services/arena/npcTemplates.js';
import {simulate} from '../src/services/arena/engineDispatcher.js';
const historical=JSON.parse(readFileSync(new URL('./fixtures/arena-v2-fingerprints.json',import.meta.url),'utf8'));
it('preserves all 520 pre-2024 historical event/result fingerprints without rewriting their version',()=>{
  expect(historical.version).toBe('arena-2.0.0');expect(historical.cases).toHaveLength(520);
  for(const c of historical.cases){
    const snapshots=[c.model,c.opponent].map((id,i)=>({profile:buildNpcTemplate(id,c.level).profile,strategy:c.strategies[i]}));
    const before=structuredClone(snapshots),result=simulate({snapshots,seed:c.seed,maxRounds:c.maxRounds,engineVersion:historical.version});
    const actual=createHash('sha256').update(JSON.stringify(result)).digest('hex');
    expect(actual,`${c.model} vs ${c.opponent}, level ${c.level}`).toBe(c.sha256);expect(snapshots).toEqual(before);
  }
},60000);
