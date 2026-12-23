import {ENGINE_VERSION,RULES_VERSION,validateProfile,fromLegacy} from './rules.js';
import {validateProfile as validateLegacy} from '../catalog.js';
import {createActor} from './capabilities.js';
import {simulateDuel} from '../duelEngine.js';

// Historical v2 behavior remains the default driver. Shared turn mechanics
// dispatch capabilities; edition-specific rules never relabel a v2 profile.
const driver={
  engineVersion:ENGINE_VERSION,rulesVersion:RULES_VERSION,inputError:'Invalid v2 duel inputs',
  validateProfile:p=>p.format===2?validateProfile(p):fromLegacy(validateLegacy(p)),
  createActor,
};
export function simulateV2(input,injectedDice){return simulateDuel(input,injectedDice,driver);}
export function simulateCompetitive2014(input,injectedDice){return simulateDuel(input,injectedDice,{...driver,engineVersion:'arena-competitive-2014-1.0.0',crossLevel:true});}
