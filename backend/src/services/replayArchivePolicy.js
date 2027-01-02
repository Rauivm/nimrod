// Prototype archive policy. Operates only on replay artifacts, never session_events or resource_deltas.
// No persistence/deletion is performed by this module; production integration must use a dedicated artifact store.
import { gzipSync,gunzipSync } from 'node:zlib';
export const ReplayLimits=Object.freeze({maxClosedPerWorld:10,maxBytes:1024*1024*1024,maxChunkEvents:250,maxChunkBytes:8*1024*1024});
export function encodeReplayChunk(events){
 if(!Array.isArray(events)||events.length>ReplayLimits.maxChunkEvents)throw Error('Invalid replay chunk length');
 const raw=Buffer.from(JSON.stringify(events));
 if(raw.byteLength>ReplayLimits.maxChunkBytes)throw Error('Replay chunk too large');
 return gzipSync(raw,{level:3});
}
export function decodeReplayChunk(chunk){
 const raw=gunzipSync(chunk,{maxOutputLength:ReplayLimits.maxChunkBytes});
 const events=JSON.parse(raw.toString('utf8'));
 if(!Array.isArray(events)||events.length>ReplayLimits.maxChunkEvents)throw Error('Invalid replay chunk');
 return events;
}
// Metadata represents immutable, completed replay artifacts only; open/paused sessions are never expired.
export function planReplayRetention(archives,{maxClosedPerWorld=ReplayLimits.maxClosedPerWorld,maxBytes=ReplayLimits.maxBytes}={}){
 if(!Number.isSafeInteger(maxClosedPerWorld)||maxClosedPerWorld<0||!Number.isSafeInteger(maxBytes)||maxBytes<0)throw Error('Invalid replay limits');
 const seen=new Set(),sorted=archives.map(a=>{
  if(!a.id||seen.has(a.id)||!a.worldId||!Number.isSafeInteger(a.bytes)||a.bytes<0||!Number.isFinite(Date.parse(a.closedAt))||!['closed','archived'].includes(a.status))throw Error('Invalid completed replay artifact');
  seen.add(a.id);return a;
 }).sort((a,b)=>Date.parse(b.closedAt)-Date.parse(a.closedAt)||String(a.id).localeCompare(String(b.id)));
 const keep=[],expire=[],counts=new Map();let bytes=0;
 for(const a of sorted){
  if((counts.get(a.worldId)??0)>=maxClosedPerWorld||bytes+a.bytes>maxBytes){expire.push(a.id);continue;}
  counts.set(a.worldId,(counts.get(a.worldId)??0)+1);bytes+=a.bytes;keep.push(a.id);
 }
 return {keep,expire,bytes};
}
