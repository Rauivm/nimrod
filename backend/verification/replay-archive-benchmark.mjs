import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { encodeReplayChunk,decodeReplayChunk,planReplayRetention,ReplayLimits } from '../src/services/replayArchivePolicy.js';
const rows=Array.from({length:20000},(_,i)=>({type:'TOKEN_MOVED',sceneId:'qa',tokenId:'token-'+(i%12),actorName:'QA '+i%12,occurredAt:new Date(1798740000000+i*1234).toISOString(),from:{x:i%1000,y:i%890},to:{x:(i+100)%1000,y:(i+110)%890},path:[{x:i%1000,y:i%890},{x:i%1000,y:(i+110)%890},{x:(i+100)%1000,y:(i+110)%890}],durationMs:1200,texture:'/qa/token.webp',width:75,height:75,rotation:0,hidden:false}));
let raw=0,compressed=0,encodeMs=0,decodeMs=0;
for(let i=0;i<rows.length;i+=ReplayLimits.maxChunkEvents){const batch=rows.slice(i,i+ReplayLimits.maxChunkEvents);raw+=Buffer.byteLength(JSON.stringify(batch));let t=performance.now();const data=encodeReplayChunk(batch);encodeMs+=performance.now()-t;compressed+=data.length;t=performance.now();const decoded=decodeReplayChunk(data);decodeMs+=performance.now()-t;assert.deepEqual(decoded,batch);}
const artifacts=Array.from({length:13},(_,i)=>({id:'qa'+i,worldId:'nimrod',status:'closed',closedAt:new Date(1798740000000+i*60000).toISOString(),bytes:compressed}));
const plan=planReplayRetention(artifacts);assert.equal(plan.keep.length,10);assert.deepEqual(plan.expire,['qa2','qa1','qa0']);assert.equal(plan.bytes,compressed*10);
assert.equal(planReplayRetention(artifacts,{maxBytes:compressed*3}).keep.length,3);
assert.throws(()=>planReplayRetention([{...artifacts[0],status:'paused'}]));assert.throws(()=>planReplayRetention([artifacts[0],artifacts[0]]));
assert.throws(()=>encodeReplayChunk(rows));assert.deepEqual(decodeReplayChunk(encodeReplayChunk([])),[]);
console.log(JSON.stringify({syntheticEvents:rows.length,chunks:80,rawBytes:raw,compressedBytes:compressed,compressionRatio:raw/compressed,encodeMs:Math.round(encodeMs),decodeMs:Math.round(decodeMs),retainedSessions:plan.keep.length,storageForTen:plan.bytes,expiredArtifacts:plan.expire,productionWrites:0}));
