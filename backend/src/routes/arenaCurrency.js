import { foundryClient } from '../services/foundryIdentity.js';
import { isGM } from '../lib/roles.js';
import { arenaError } from '../services/arena/catalog.js';
import { claimCurrency, prepareCurrency, acknowledgeCurrency, MAX_COINS } from '../services/arena/currencyService.js';

const uuid={type:'string',format:'uuid'};
const coins={type:'integer',minimum:0,maximum:MAX_COINS};
const body=properties=>({type:'object',additionalProperties:false,properties,required:Object.keys(properties)});
export async function arenaCurrencyRoutes(app) {
  const options=schema=>({schema:{body:schema},preValidation:async req=> {
    if (req.body && Object.keys(req.body).some(k=>!Object.hasOwn(schema.properties,k))) throw arenaError('Campo não permitido.');
  },preHandler:async req=> {
    req.currencyIdentity=await foundryClient(req);
    if (!isGM(req.currencyIdentity.user)) throw arenaError('Somente um mestre associado pode confirmar moeda Foundry.',403);
  }});
  app.post('/nimrod/arena/currency/claim',options(body({clientId:uuid})),req=>claimCurrency(req.currencyIdentity,req.body.clientId));
  app.post('/nimrod/arena/currency/:id/prepare',{
    ...options(body({clientId:uuid,lease:uuid,gp:coins})),
    schema:{params:body({id:uuid}),body:body({clientId:uuid,lease:uuid,gp:coins})},
  },req=>prepareCurrency(req.currencyIdentity,req.params.id,req.body));
  const receipt=body({clientId:uuid,lease:uuid,result:{type:'string',enum:['applied','rejected']},
    marker:body({id:uuid,sequence:{type:'integer',minimum:1},beforeGp:coins,afterGp:coins}),
    currency:body({cp:coins,sp:coins,ep:coins,gp:coins,pp:coins}),error:{type:'string',maxLength:200}});
  receipt.required=['clientId','lease','result'];
  app.post('/nimrod/arena/currency/:id/ack',{
    ...options(receipt),schema:{params:body({id:uuid}),body:receipt},
  },req=>acknowledgeCurrency(req.currencyIdentity,req.params.id,req.body));
}
