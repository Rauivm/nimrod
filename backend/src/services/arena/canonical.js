import {createHash} from 'node:crypto';
export const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value;
export const canonicalJson=value=>JSON.stringify(canonical(value));
export const sourceHash=value=>createHash('sha256').update(canonicalJson(value)).digest('hex');
