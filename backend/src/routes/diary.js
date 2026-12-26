import { requireAuth, requireGM } from '../lib/roles.js';
import { diary, changeChronicle } from '../services/diary.js';

export async function diaryRoutes(app) {
  app.addHook('onRequest', async (_req,reply) => { reply.header('Cache-Control','private, no-store'); });
  app.addHook('preHandler',async (req,reply) => { if (!requireAuth(req,reply)) return reply; });
  app.get('/characters/:id/diary', req => diary(req.params.id,req.user));
  app.post('/sessions/:id/chronicle', async (req,reply) => {
    if (!requireGM(req,reply)) return reply;
    return changeChronicle(req.params.id,req.user,req.body);
  });
}
