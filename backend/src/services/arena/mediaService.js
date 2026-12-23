import sharp from 'sharp';
import {createHash,randomUUID} from 'node:crypto';
import {mkdir,writeFile,readFile,lstat,realpath,readdir} from 'node:fs/promises';
import path from 'node:path';
import {query} from '../../db/index.js';
import {arenaError} from './catalog.js';
import {isGM} from '../../lib/roles.js';

export const DEFAULT_IMAGE={kind:'builtin',key:'gladiator-v1'};
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const MAX_PIXELS=24_000_000;
const FORMATS=new Set(['png','jpeg','webp']);
const sha=data=>createHash('sha256').update(data).digest('hex');
export const mediaLimit=()=>Math.max(64*1024,Math.min(20*1024*1024,Number(process.env.ARENA_MEDIA_MAX_BYTES)||8*1024*1024));
const directory=()=> {
  const uploads=path.resolve(process.env.UPLOADS_DIR || 'uploads');
  const root=path.resolve(process.env.ARENA_MEDIA_DIR || path.join(uploads,'.arena-private'));
  if((root===uploads || root.startsWith(uploads+path.sep)) && root!==path.join(uploads,'.arena-private'))throw new Error('ARENA_MEDIA_DIR must be private, outside public uploads or exactly .arena-private');
  return root;
};
const mediaReference=id=>({kind:'media',id});
export function mediaView(row) {
  return {id:row.id,label:row.label,width:row.width,height:row.height,status:row.status,
    source:row.source_kind,image:mediaReference(row.id),url:`/api/arena/media/${row.id}`};
}

export async function normalizeImage(data) {
  if(!Buffer.isBuffer(data) || !data.length || data.length>mediaLimit())throw arenaError('Imagem vazia ou maior que o limite permitido.',413);
  try {
    const image=sharp(data,{failOn:'warning',limitInputPixels:MAX_PIXELS,limitInputChannels:4});
    const metadata=await image.metadata();
    if(!FORMATS.has(metadata.format) || (metadata.pages || 1)!==1)throw arenaError('Use uma imagem PNG, JPEG ou WebP estática.');
    // Decode and encode again: discard EXIF, filenames, embedded payloads and SVG.
    const {data:normalized,info}=await image.autoOrient().resize({width:2048,height:2048,fit:'inside',withoutEnlargement:true}).webp({quality:90}).toBuffer({resolveWithObject:true});
    return {data:normalized,width:info.width,height:info.height};
  } catch(error) {if(error.statusCode)throw error;throw arenaError('Imagem inválida ou dimensões acima do limite.');}
}
async function storeImage(image) {
  const root=directory();await mkdir(root,{recursive:true,mode:0o700});
  const digest=sha(image.data),name=`${digest}.webp`,file=path.join(root,name);
  try {await writeFile(file,image.data,{flag:'wx',mode:0o600});}
  catch(error) {
    if(error.code!=='EEXIST')throw error;
    const stat=await lstat(file);
    if(!stat.isFile() || stat.isSymbolicLink() || sha(await readFile(file))!==digest)throw new Error('Arena image storage integrity failure');
  }
  return {name,digest,width:image.width,height:image.height,size:image.data.length};
}
async function insertReady(image,{userId,label,source='upload',sourceMediaId=null}) {
  const saved=await storeImage(image);
  return (await query(`INSERT INTO arena_media(created_by,label,source_kind,source_media_id,status,storage_name,sha256,width,height,byte_size)
    VALUES($1,$2,$3,$4,'ready',$5,$6,$7,$8,$9) RETURNING *`,[userId,label.slice(0,160),source,sourceMediaId,saved.name,saved.digest,saved.width,saved.height,saved.size])).rows[0];
}
export async function uploadImage(data,context) {return mediaView(await insertReady(await normalizeImage(data),context));}

// Absolute image URLs are accepted only for the configured Foundry origin.
// A client can never turn this function into a fetch to an arbitrary host.
export function foundryImagePath(value) {
  if(typeof value!=='string' || !value || value.length>2048)return null;
  try {
    let p=value;
    let cache='';
    const query=p.indexOf('?');
    if(query!==-1){cache=p.slice(query+1);if(!/^\d{1,20}$/.test(cache))return null;p=p.slice(0,query);}
    if(/^[a-z][a-z\d+.-]*:/i.test(p)) {
      const url=new URL(p);
      const origins=[process.env.FOUNDRY_PUBLIC_URL,process.env.FOUNDRY_URL,process.env.FOUNDRY_ASSET_ORIGIN].filter(Boolean).map(v=>new URL(v).origin);
      if(!['http:','https:'].includes(url.protocol) || url.username || url.password || !origins.includes(url.origin) || url.search || url.hash)return null;
      p=url.pathname;
    }
    p=decodeURIComponent(p);
    if(/[\\\x00-\x1f?#]/.test(p) || /%[a-f\d]{2}/i.test(p) || p.startsWith('//'))return null;
    const parts=p.replace(/^\//,'').split('/');
    if(parts.some(s=>!s || s==='.' || s==='..') || !['worlds','systems','modules','assets','icons','tokens','tokenizer','uploads'].includes(parts[0]))return null;
    if(!/\.(png|jpe?g|webp)$/i.test(parts.at(-1)))return null;
    return parts.map(encodeURIComponent).join('/')+(cache?'?'+cache:'');
  } catch {return null;}
}
async function foundryBytes(source) {
  const safe=foundryImagePath(source);
  const base=process.env.FOUNDRY_ASSET_ORIGIN || process.env.FOUNDRY_PUBLIC_URL || process.env.FOUNDRY_URL;
  if(!safe || !base)throw arenaError('Imagem do Foundry fora dos diretórios autorizados.');
  const root=new URL(base);if(!['http:','https:'].includes(root.protocol) || root.username || root.password || root.search || root.hash)throw new Error('Invalid configured Foundry image origin');
  root.pathname=root.pathname.replace(/\/?$/,'/');
  const url=new URL(safe,root);
  const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(5000)});
  if(!response.ok || !response.body)throw arenaError('Imagem não disponível no Foundry.',502);
  if(Number(response.headers.get('content-length'))>mediaLimit())throw arenaError('Imagem do Foundry acima do limite.',413);
  const reader=response.body.getReader(),chunks=[];let length=0;
  try {
    while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>mediaLimit())throw arenaError('Imagem do Foundry acima do limite.',413);chunks.push(value);}
  } finally {await reader.cancel().catch(()=>{});}
  return Buffer.concat(chunks);
}
export async function importFoundryImage(source,context) {
  return mediaView(await insertReady(await normalizeImage(await foundryBytes(source)),{...context,source:'foundry'}));
}

// The immutable match snapshot receives its reference immediately. The worker
// copies the chosen image before simulating, outside the matchmaking transaction.
export async function reserveCharacterImage(db,character) {
  const sources=[character.token_img,character.portrait_img].map(foundryImagePath).filter(Boolean);
  if(!sources.length)return {...DEFAULT_IMAGE};
  const id=randomUUID();
  await db.query(`INSERT INTO arena_media(id,created_by,character_id,label,source_kind,source_paths,status)
    VALUES($1,$2,$3,$4,'foundry',$5,'pending')`,[id,character.user_id,character.id,character.name.slice(0,160),JSON.stringify([...new Set(sources)])]);
  return mediaReference(id);
}
export async function finalizeMatchImages(snapshots) {
  for(const snapshot of snapshots) {
    if(snapshot.image?.kind!=='media' || !UUID.test(snapshot.image.id))continue;
    const row=(await query('SELECT * FROM arena_media WHERE id=$1',[snapshot.image.id])).rows[0];
    if(!row || row.status!=='pending')continue;
    let saved;
    for(const source of row.source_paths) {
      try {saved=await storeImage(await normalizeImage(await foundryBytes(source)));break;}
      catch { /* Token → actor portrait → permanent built-in fallback. */ }
    }
    if(saved)await query(`UPDATE arena_media SET status='ready',storage_name=$2,sha256=$3,width=$4,height=$5,byte_size=$6
      WHERE id=$1 AND status='pending'`,[row.id,saved.name,saved.digest,saved.width,saved.height,saved.size]);
    else await query("UPDATE arena_media SET status='fallback',failure='Token e retrato indisponíveis ou não autorizados.' WHERE id=$1 AND status='pending'",[row.id]);
  }
}
export async function requireReadyImage(id) {
  if(!id)return null;
  if(!UUID.test(id) || !(await query("SELECT 1 FROM arena_media WHERE id=$1 AND status='ready'",[id])).rowCount)throw arenaError('Selecione uma imagem válida da biblioteca.');
  return id;
}
export async function readMedia(id,user) {
  if(!UUID.test(id))throw arenaError('Imagem não encontrada.',404);
  const row=(await query(`SELECT a.* FROM arena_media a WHERE a.id=$1 AND ($3 OR a.created_by=$2
    OR EXISTS(SELECT 1 FROM arena_npcs n WHERE n.image_id=a.id)
    OR EXISTS(SELECT 1 FROM arena_rankings r WHERE r.character_id=a.character_id AND r.wins+r.losses+r.draws>0)
    OR EXISTS(SELECT 1 FROM arena_participants p JOIN arena_matches m ON m.id=p.match_id WHERE p.owner_id=$2
      AND m.snapshots @> jsonb_build_array(jsonb_build_object('image',jsonb_build_object('id',a.id)))))`,[id,user.id,isGM(user)])).rows[0];
  if(!row || row.status!=='ready' || !/^[a-f\d]{64}\.webp$/.test(row.storage_name))throw arenaError('Imagem não encontrada.',404);
  const file=path.join(directory(),row.storage_name),stat=await lstat(file).catch(()=>null);
  if(!stat?.isFile() || stat.isSymbolicLink())throw arenaError('Imagem não encontrada.',404);
  return {row,data:await readFile(file)};
}
export function tokenCrop(width,height,{centerX=.5,centerY=.5,zoom=1}={}) {
  if(![centerX,centerY,zoom].every(Number.isFinite) || centerX<0 || centerX>1 || centerY<0 || centerY>1 || zoom<1 || zoom>8)throw arenaError('Recorte inválido.');
  const size=Math.max(1,Math.floor(Math.min(width,height)/zoom));
  return {left:Math.max(0,Math.min(width-size,Math.round(centerX*width-size/2))),top:Math.max(0,Math.min(height-size,Math.round(centerY*height-size/2))),width:size,height:size};
}
export async function createToken(id,options,user) {
  const {row,data}=await readMedia(id,user);
  if(!['square','circle'].includes(options.shape) || !['none','gold'].includes(options.frame))throw arenaError('Formato ou moldura inválidos.');
  const crop=tokenCrop(row.width,row.height,options);
  const image=await sharp(data).extract(crop).resize(512,512).ensureAlpha().toBuffer();
  const layers=[];
  if(options.shape==='circle')layers.push({input:Buffer.from('<svg width="512" height="512"><circle cx="256" cy="256" r="254" fill="white"/></svg>'),blend:'dest-in'});
  if(options.frame==='gold')layers.push({input:Buffer.from(options.shape==='circle'
    ?'<svg width="512" height="512"><circle cx="256" cy="256" r="247" fill="none" stroke="#d8b766" stroke-width="12"/></svg>'
    :'<svg width="512" height="512"><rect x="6" y="6" width="500" height="500" fill="none" stroke="#d8b766" stroke-width="12"/></svg>')});
  const rendered=await sharp(image).composite(layers).webp({quality:95}).toBuffer();
  return mediaView(await insertReady({data:rendered,width:512,height:512},{userId:user.id,label:row.label+' · token',source:'derived',sourceMediaId:id}));
}
function libraryRoots() {
  try {const value=JSON.parse(process.env.ARENA_MEDIA_LIBRARY_ROOTS || '{}');return Object.fromEntries(Object.entries(value).filter(([key,dir])=>/^[a-z0-9-]{1,40}$/.test(key)&&typeof dir==='string'&&path.isAbsolute(dir)));}
  catch {throw new Error('Invalid ARENA_MEDIA_LIBRARY_ROOTS configuration');}
}
async function libraryPath(rootId,relative='') {
  const roots=libraryRoots(),configured=Object.hasOwn(roots,rootId)?roots[rootId]:null;
  if(!configured || typeof relative!=='string' || relative.length>1024 || /[\\\x00-\x1f]/.test(relative) || relative.split('/').some(s=>s==='.'||s==='..') || path.isAbsolute(relative))throw arenaError('Diretório não autorizado.');
  const base=await realpath(configured),file=await realpath(path.resolve(base,relative)).catch(()=>null);
  if(!file || file!==base && !file.startsWith(base+path.sep))throw arenaError('Arquivo fora do diretório autorizado.');
  return file;
}
export async function browseLibrary(rootId,relative='') {
  if(!rootId)return {roots:Object.keys(libraryRoots()),entries:[]};
  const target=await libraryPath(rootId,relative),entries=await readdir(target,{withFileTypes:true}),result=[];
  for(const entry of entries) {
    if(entry.name.startsWith('.') || entry.isSymbolicLink())continue;
    if(entry.isDirectory() || entry.isFile() && /\.(png|jpe?g|webp)$/i.test(entry.name))result.push({name:entry.name,path:relative?`${relative}/${entry.name}`:entry.name,directory:entry.isDirectory()});
    if(result.length>=250)break;
  }
  return {roots:Object.keys(libraryRoots()),root:rootId,path:relative,entries:result};
}
export async function importLibraryImage(root,relative,context) {
  const file=await libraryPath(root,relative),stat=await lstat(file);
  if(!stat.isFile() || stat.size>mediaLimit())throw arenaError('Imagem acima do limite ou inválida.',413);
  return mediaView(await insertReady(await normalizeImage(await readFile(file)),{...context,source:'library'}));
}
export async function listMediaLibrary() {
  const images=(await query("SELECT * FROM arena_media WHERE status='ready' ORDER BY created_at DESC LIMIT 100")).rows.map(mediaView);
  const characters=(await query('SELECT id,name,token_img,portrait_img FROM player_characters WHERE active ORDER BY name')).rows;
  const foundry=characters.flatMap(c=>[...new Set([c.token_img,c.portrait_img].map(foundryImagePath).filter(Boolean))].map(source=>({label:c.name,path:source})));
  return {images,foundry,roots:Object.keys(libraryRoots()),maxBytes:mediaLimit()};
}
