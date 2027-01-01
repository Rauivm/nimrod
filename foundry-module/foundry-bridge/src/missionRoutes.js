// Fixed-route transport: the shared key stays on the server. The Nimrod backend
// still validates the linked Foundry JWT, world, mission, roster and context.
export async function missionRoutes(app,{upstream=process.env.NIMROD_URL,request=fetch,serviceKey=process.env.FOUNDRY_API_KEY}={}) {
  const uuid={type:'string',format:'uuid'};
  const idParams={type:'object',required:['id'],additionalProperties:false,properties:{id:uuid}};
  const proof={type:'object',required:['worldId','foundryUserId','isGM'],additionalProperties:false,properties:{worldId:{type:'string',minLength:1,maxLength:120},foundryUserId:{type:'string',minLength:1,maxLength:120},isGM:{type:'boolean'}}};
  const redeem={type:'object',required:['secret'],additionalProperties:false,properties:{secret:{type:'string',pattern:'^[a-f0-9]{64}$'}}};
  // Reject legacy/unbound event payloads before attaching the service key.
  const event={type:'object',required:['worldId','missionId','contextId','foundryEventId'],properties:{worldId:{type:'string',minLength:1,maxLength:120},missionId:uuid,contextId:uuid,foundryEventId:{type:'string',minLength:1,maxLength:512}}};
  const route=(method,path,{schema={},identity=false,key=false,bodyLimit=32768,replayPage=false}={})=>{
    app.route({method,url:'/mission'+path,schema,bodyLimit,handler:async(req,reply)=>{
      if(identity&&!/^Bearer [A-Za-z0-9_.-]+$/.test(req.headers.authorization||''))return reply.code(401).send({error:'Associe sua conta Nimrod.'});
      if(!upstream||(key&&!serviceKey))return reply.code(503).send({error:'Ponte de missoes nao configurada.'});
      const target=new URL(upstream);target.pathname=path.replace(':id',req.params?.id||'');target.search='';target.hash='';
      if(replayPage && req.query.page!==undefined)target.searchParams.set('page',String(req.query.page));
      const headers={'Content-Type':'application/json',...(identity?{Authorization:req.headers.authorization}:{}),...(key?{'X-Nimrod-Key':serviceKey}:{})};
      try{
        const response=await request(target,{method,headers,...(method==='POST'?{body:JSON.stringify(req.body||{})}:{}),redirect:'error',signal:AbortSignal.timeout(15000)});
        const raw=await response.text();
        let data;try{data=JSON.parse(raw);}catch{return reply.code(502).send({error:'Resposta invalida do Nimrod.'});}
        return reply.code(response.status).send(data);
      }catch{return reply.code(503).send({error:'Ponte de missoes temporariamente indisponivel.'});}
    }});
  };
  route('POST','/nimrod/identity/proofs',{key:true,schema:{body:proof},bodyLimit:2048});
  route('POST','/nimrod/identity/:id/redeem',{key:true,schema:{params:idParams,body:redeem},bodyLimit:2048});
  route('GET','/nimrod/missions',{identity:true});
  route('GET','/nimrod/missions/replays',{identity:true});
  route('GET','/nimrod/sessions/:id/replay',{identity:true,replayPage:true,schema:{params:idParams,querystring:{type:'object',additionalProperties:false,properties:{page:{type:'integer',minimum:0,maximum:99999}}}}});
  for(const action of ['start','pause','finish'])route('POST','/nimrod/missions/:id/'+action,{identity:true,schema:{params:idParams}});
  for(const action of ['select','release','connection','attendance'])route('POST','/nimrod/sessions/:id/'+action,{identity:true,schema:{params:idParams}});
  route('GET','/nimrod/sessions/:id/attendance',{identity:true,schema:{params:idParams}});
  for(const action of ['events','session-events'])route('POST','/sessions/:id/'+action,{identity:true,key:true,schema:{params:idParams,body:event}});
  route('GET','/health');
}
