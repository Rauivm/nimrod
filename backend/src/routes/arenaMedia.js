import {requireAuth,requireGM} from '../lib/roles.js';
import {assertRateLimit} from '../middleware/rateLimit.js';
import {arenaError} from '../services/arena/catalog.js';
import {mediaLimit,uploadImage,importFoundryImage,listMediaLibrary,browseLibrary,importLibraryImage,createToken,readMedia} from '../services/arena/mediaService.js';

const string={type:'string',minLength:1,maxLength:1024};
const uuid={type:'string',format:'uuid'};
const object=(properties,required=Object.keys(properties))=>({type:'object',additionalProperties:false,properties,required});
function options({body,querystring,params,gm=true}={}) {
  return {schema:{...(body?{body}:{}),...(querystring?{querystring}:{}),...(params?{params}:{})},
    preValidation:async req=>{if(body && req.body && Object.keys(req.body).some(k=>!Object.hasOwn(body.properties,k)))throw arenaError('Campo não permitido.');},
    preHandler:async(req,reply)=>{if(!requireAuth(req,reply))return reply;if(gm&&!requireGM(req,reply))return reply;}};
}
export async function arenaMediaRoutes(app) {
  app.get('/arena/admin/media/library',options(),()=>listMediaLibrary());
  app.get('/arena/admin/media/browse',options({querystring:object({root:string,path:{type:'string',maxLength:1024,default:''}},[])}),req=>browseLibrary(req.query.root,req.query.path));
  app.post('/arena/admin/media',options(),async(req,reply)=> {
    if(!assertRateLimit(req,reply,'arena:media-upload',{limit:12,windowMs:60_000}))return reply;
    const file=await req.file({limits:{fileSize:mediaLimit(),files:1}});
    if(!file)throw arenaError('Selecione uma imagem.');
    if(!['image/png','image/jpeg','image/webp'].includes(file.mimetype)){file.file.resume();throw arenaError('Use PNG, JPEG ou WebP.');}
    const data=await file.toBuffer();
    const label=String(file.filename || 'Imagem da Arena').replace(/[\x00-\x1f]/g,'').trim().slice(0,160) || 'Imagem da Arena';
    return reply.code(201).send(await uploadImage(data,{userId:req.user.id,label}));
  });
  app.post('/arena/admin/media/import',options({body:object({path:string,root:string,relative:string,label:{type:'string',minLength:1,maxLength:160}},['label'])}),async(req,reply)=> {
    if(!assertRateLimit(req,reply,'arena:media-import',{limit:20,windowMs:60_000}))return reply;
    const b=req.body,context={userId:req.user.id,label:b.label};
    if(b.path && !b.root && !b.relative)return importFoundryImage(b.path,context);
    if(b.root && b.relative && !b.path)return importLibraryImage(b.root,b.relative,context);
    throw arenaError('Selecione exatamente uma origem autorizada.');
  });
  app.post('/arena/admin/media/:id/token',options({params:object({id:uuid}),body:object({centerX:{type:'number',minimum:0,maximum:1},centerY:{type:'number',minimum:0,maximum:1},zoom:{type:'number',minimum:1,maximum:8},shape:{enum:['square','circle']},frame:{enum:['none','gold']}})}),async(req,reply)=> {
    if(!assertRateLimit(req,reply,'arena:media-token',{limit:30,windowMs:60_000}))return reply;
    return reply.code(201).send(await createToken(req.params.id,req.body,req.user));
  });
  app.get('/arena/media/:id',options({gm:false,params:object({id:uuid})}),async(req,reply)=> {
    const {row,data}=await readMedia(req.params.id,req.user);
    reply.header('Cache-Control','private, max-age=0, must-revalidate').header('ETag',`"${row.sha256}"`)
      .header('X-Content-Type-Options','nosniff').header('Cross-Origin-Resource-Policy','same-origin');
    if(req.headers['if-none-match']===`"${row.sha256}"`)return reply.code(304).send();
    return reply.type('image/webp').send(data);
  });
}
