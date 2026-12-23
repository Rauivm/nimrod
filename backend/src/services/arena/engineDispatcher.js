import {simulate as legacy} from './engine.js';
import {simulateV2,simulateCompetitive2014} from './v2/engine.js';
import {ENGINE_VERSION as LEGACY_VERSION} from './catalog.js';
import {ENGINE_VERSION} from './v2/rules.js';
import {simulate2024,simulateCompetitive2024} from './rules2024/engine.js';
import {ENGINE_2024} from './rules2024/progression.js';
import {simulate2024 as simulate2024v3} from './rules2024v3/engine.js';
import {simulateRegulation,simulateCompetitiveRegulation} from './regulation/engine.js';
import {REGULATION_ENGINE} from './regulation/constants.js';
export function simulate(input,dice) {
  if(input.engineVersion==='arena-competitive-2014-1.0.0')return simulateCompetitive2014(input,dice);
  if(input.engineVersion==='arena-competitive-2024-1.0.0')return simulateCompetitive2024(input,dice);
  if(input.engineVersion==='arena-competitive-regulation-1.0.0')return simulateCompetitiveRegulation(input,dice);
  if(input.engineVersion===REGULATION_ENGINE)return simulateRegulation(input,dice);
  if(input.engineVersion==='arena-3.0.0')return simulate2024v3(input,dice);
  if(input.engineVersion===ENGINE_2024)return simulate2024(input,dice);
  if(input.engineVersion===ENGINE_VERSION)return simulateV2(input,dice);
  if(!input.engineVersion||input.engineVersion===LEGACY_VERSION)return legacy(input,dice);
  throw Error('Unsupported engine version');
}
