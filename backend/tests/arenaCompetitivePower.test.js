import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {referenceProfiles,checkedModel,measurePower,powerKey} from '../src/services/arena/competitive/power.js';
import {competitiveEngineVersion} from '../src/services/arena/competitive/versions.js';
import {matchEngineVersion} from '../src/services/arena/profileValidation.js';
import {simulate} from '../src/services/arena/engineDispatcher.js';
const direct=async m=>simulate({snapshots:m.snapshots,seed:m.seed,maxRounds:m.settings.maxRounds,engineVersion:m.engine_version});
describe('Calibrated power and versioned cross-level simulation',()=>{
  for(const mode of ['2014','2024','regulation'])it(`${mode}: covers levels 1–20, preserves old exact-level behavior, reproduces calibration and does not mutate snapshots`,async()=>{
    const model=JSON.parse(readFileSync(new URL('../verification/competitive-models/'+mode+'.json',import.meta.url)));checkedModel(model);expect(model.definition.games).toBe(1200);expect(model.definition.brier).toBeLessThan(.3);
    const profiles=referenceProfiles(mode);expect(new Set(profiles.map(p=>p.level)).size).toBe(20);
    const snapshots=[profiles[6],profiles[9]].map(profile=>({profile,strategy:'balanced'})),original=structuredClone(snapshots),input={snapshots,seed:'5'.repeat(64),maxRounds:50};
    expect(()=>simulate({...input,engineVersion:matchEngineVersion(snapshots)})).toThrow(/Exact level/);
    const version=competitiveEngineVersion(snapshots),a=simulate({...input,engineVersion:version}),b=simulate({...input,engineVersion:version});expect(a).toEqual(b);expect(a.engineVersion).toBe(version);expect(snapshots).toEqual(original);
    const power=await measurePower(profiles[6],'balanced',model,{simulate:direct});expect(power.samples).toBeGreaterThanOrEqual(12);expect(Number.isFinite(power.power)).toBe(true);expect(power.power).toBeCloseTo(power.basePower+power.sheetPower,10);
    expect(powerKey(profiles[6],'balanced')).not.toBe(powerKey(profiles[6],'defensive'));
    const altered=structuredClone(model);altered.definition.anchors[0].rating+=1000;expect(()=>checkedModel(altered)).toThrow();
  });
});
