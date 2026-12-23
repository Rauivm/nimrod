import {simulateDuel} from '../duelEngine.js';
import {RULES_2024,ENGINE_2024} from './progression.js';
import {validateProfile2024} from './profile.js';
import {createActor2024} from './capabilities.js';
import {weaponSpec2024} from './attackMechanics.js';
import {gearMovement2024,gearTurnEnd2024} from './gear.js';
import {reactionShield2024} from './casting.js';
import {beforeTurnCompanions2024,afterTurnCompanions2024} from './companions.js';
const driver={engineVersion:ENGINE_2024,rulesVersion:RULES_2024,validateProfile:validateProfile2024,createActor:createActor2024,weaponSpecification:weaponSpec2024,onMove:gearMovement2024,onTurnEnd:gearTurnEnd2024,reactToAttack:reactionShield2024,companions:true,beforeTurn:beforeTurnCompanions2024,afterTurn:afterTurnCompanions2024,linkActors:(actors,c)=>{for(const actor of actors)actor.combatRoster=c.actors;},inputError:'Projeções 2024 v3 inválidas para o duelo.'};
export function simulate2024(input,injectedDice){return simulateDuel(input,injectedDice,driver);}
export function simulateCompetitive2024(input,injectedDice){return simulateDuel(input,injectedDice,{...driver,engineVersion:'arena-competitive-2024-1.0.0',crossLevel:true});}
