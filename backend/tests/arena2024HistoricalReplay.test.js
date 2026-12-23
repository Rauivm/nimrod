import {it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {simulate} from '../src/services/arena/engineDispatcher.js';
it('reproduces all 66 original 2024 v3.0 results/event fingerprints from the October release exactly',()=>{
  const reference=JSON.parse(readFileSync(new URL('./fixtures/arena-2024-v3-replays.json',import.meta.url),'utf8'));
  expect(reference.cases).toHaveLength(66);
  for(const {input,digest}of reference.cases){const before=structuredClone(input);expect(createHash('sha256').update(JSON.stringify(simulate(input))).digest('hex')).toBe(digest);expect(input).toEqual(before);}
});
