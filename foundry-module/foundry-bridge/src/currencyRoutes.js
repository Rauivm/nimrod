// The bridge never supplies a credential to the currency consumer. The linked
// GM's existing, revocable JWT is forwarded and validated by the backend.
export async function currencyRoutes(app, { upstream=process.env.NIMROD_URL, request=fetch, serviceKey=process.env.FOUNDRY_API_KEY }={}) {
  // Creating a proof grants no access: redemption still requires the secret and
  // an explicit approval by an authenticated Nimrod GM, verified by the backend.
  const id={type:'string',format:'uuid'};
  const proof={type:'object',additionalProperties:false,required:['worldId','foundryUserId','isGM'],properties:{worldId:{type:'string',minLength:1,maxLength:120},foundryUserId:{type:'string',minLength:1,maxLength:120},isGM:{const:true}}};
  const redeem={type:'object',additionalProperties:false,required:['secret'],properties:{secret:{type:'string',pattern:'^[a-f0-9]{64}$'}}};
  for(const [path,schema] of [['/arena/identity/proofs',{body:proof}],['/arena/identity/:id/redeem',{params:{type:'object',required:['id'],properties:{id}},body:redeem}]]) {
    app.post(path,{bodyLimit:2048,schema},async(req,reply)=> {
      if(!upstream || !serviceKey) return reply.code(503).send({error:'Associação de mestre não configurada na ponte.'});
      const target=new URL(upstream);target.pathname=path.endsWith('/proofs')?'/nimrod/identity/proofs':`/nimrod/identity/${req.params.id}/redeem`;target.search='';target.hash='';
      try {
        const response=await request(target,{method:'POST',headers:{'Content-Type':'application/json','X-Nimrod-Key':serviceKey},body:JSON.stringify(req.body),signal:AbortSignal.timeout(15_000)});
        return reply.code(response.status).type('application/json').send(await response.text());
      } catch { return reply.code(503).send({error:'Associação temporariamente indisponível.'}); }
    });
  }
  for (const path of ['/arena/currency/claim','/arena/currency/:id/prepare','/arena/currency/:id/ack']) {
    app.post(path,{bodyLimit:16*1024},async(req,reply)=> {
      if(!/^Bearer [A-Za-z0-9_.-]+$/.test(req.headers.authorization || '')) return reply.code(401).send({error:'Associe sua conta de mestre ao Nimrod.'});
      if(req.params.id && !/^[a-f0-9-]{36}$/i.test(req.params.id)) return reply.code(400).send({error:'Operação inválida.'});
      if(!upstream) return reply.code(503).send({error:'Backend não configurado.'});
      const target=new URL(upstream);
      const suffix=path.replace(':id',req.params.id || '');
      target.pathname=`/nimrod${suffix}`; target.search=''; target.hash='';
      try {
        const res=await request(target,{method:'POST',headers:{'Content-Type':'application/json',Authorization:req.headers.authorization},body:JSON.stringify(req.body),signal:AbortSignal.timeout(15_000)});
        return reply.code(res.status).type('application/json').send(await res.text());
      } catch {
        return reply.code(503).send({error:'Confirmação de moeda temporariamente indisponível.'});
      }
    });
  }
}
