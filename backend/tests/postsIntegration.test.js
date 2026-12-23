import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import Fastify from 'fastify';
import pg from 'pg';
import { registerClient } from '../src/ws/broadcast.js';

const connection = process.env.ARENA_TEST_DATABASE_URL;
describe.runIf(Boolean(connection))('Feed with PostgreSQL and separate viewer sessions', () => {
  const schema = 'feed_' + randomUUID().replaceAll('-', '');
  const users = [randomUUID(), randomUUID()];
  const post = randomUUID();
  const app = Fastify();
  const sockets = [];
  let db;
  const request = (index, method, url, payload) => app.inject({
    method, url, payload, headers: { 'x-fixture': users[index] },
  });

  beforeAll(async () => {
    const url = new URL(connection);
    if (url.hostname !== '127.0.0.1' || url.port !== '55439' || url.pathname !== '/arena_test') {
      throw Error('Only the disposable Arena database is allowed.');
    }
    const setup = new pg.Client({ connectionString: connection });
    await setup.connect();
    try { await setup.query('CREATE SCHEMA ' + schema); } finally { await setup.end(); }
    url.searchParams.set('options', '-csearch_path=' + schema);
    vi.stubEnv('DATABASE_URL', url.toString());
    db = await import('../src/db/index.js');
    await db.runMigrations();
    for (const id of users) {
      await db.query("INSERT INTO users(id,email,name,role) VALUES($1,$2,'Fixture','PLAYER')", [id, id + '@example.invalid']);
    }
    await db.query("INSERT INTO posts(id,author_id,content,like_count) VALUES($1,$2,'Feed',99)", [post, users[0]]);
    app.addHook('preHandler', async req => { req.user = { id: req.headers['x-fixture'] }; });
    await app.register((await import('../src/routes/posts.js')).postRoutes);
    for (const id of [users[0], users[0], users[1]]) {
      const ws = Object.assign(new EventEmitter(), { readyState: 1, events: [] });
      ws.send = raw => ws.events.push(JSON.parse(raw));
      registerClient(ws, id);
      sockets.push(ws);
    }
  }, 30000);

  afterAll(async () => {
    sockets.forEach(s => s.emit('close'));
    await app.close();
    if (db) {
      await db.query('DROP SCHEMA ' + schema + ' CASCADE');
      await db.pool.end();
    }
    vi.unstubAllEnvs();
  });

  it('delivers the personal like to both tabs, repairs drift and serializes concurrent toggles', async () => {
    const like = index => request(index, 'POST', '/posts/' + post + '/like', {});
    expect((await like(0)).json()).toEqual({ likeCount: 1, liked: true });
    const shared = { postId: post, likeCount: 1 };
    const own = { ...shared, likedByMe: true };
    expect(sockets.map(s => s.events.at(-1).data)).toEqual([own, own, shared]);
    const results = await Promise.all([like(1), like(1), like(0)]);
    expect(results.map(r => r.statusCode)).toEqual([200, 200, 200]);
    for (const index of [0, 1]) {
      expect((await request(index, 'GET', '/posts')).json()[0]).toMatchObject({ likeCount: 0, likedByMe: false });
    }
    expect((await request(1, 'POST', '/posts/' + randomUUID() + '/like', {})).statusCode).toBe(404);
  });

  it('publishes absolute counts for nested replies and deletion, including the last child', async () => {
    const reply = async parentId => {
      const result = await request(1, 'POST', '/posts', { parentId, content: 'Teste' });
      expect(result.statusCode, result.body).toBe(201);
      expect(sockets[0].events.at(-1)).toMatchObject({ type: 'REPLY_CREATED', data: result.json() });
      return result.json();
    };
    const first = await reply(post);
    expect(first.parentReplyCount).toBe(1);
    expect((await reply(post)).parentReplyCount).toBe(2);
    const child = await reply(first.id);
    expect(child.parentReplyCount).toBe(1);
    const path = '/posts/' + child.id;
    expect((await request(0, 'DELETE', path)).statusCode).toBe(404);
    expect((await request(1, 'DELETE', path)).json()).toMatchObject({ parentReplyCount: 0 });
    expect(sockets[0].events.at(-1)).toMatchObject({
      type: 'POST_DELETED', data: { postId: child.id, parentId: first.id, parentReplyCount: 0 },
    });
  });
});
