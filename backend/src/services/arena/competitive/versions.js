import {matchEngineVersion} from '../profileValidation.js';
import {arenaError} from '../catalog.js';
const engines={'arena-1.0.0':'arena-competitive-2014-1.0.0','arena-2.0.0':'arena-competitive-2014-1.0.0','arena-3.1.0':'arena-competitive-2024-1.0.0','arena-regulation-1.0.0':'arena-competitive-regulation-1.0.0'};
export function competitiveEngineVersion(snapshots){
  const version=engines[matchEngineVersion(snapshots)];if(!version)throw arenaError('Perfil legado sem versão competitiva calibrada.',409);return version;
}
