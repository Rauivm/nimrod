import {afterEach, describe, expect, it, vi} from 'vitest';

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

async function setup(responses, env = {}) {
  vi.resetModules();
  vi.stubEnv('NODE_ENV', 'production');
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  const query = vi.fn();
  for (const rows of responses) query.mockResolvedValueOnce({rows});
  vi.doMock('../src/db/index.js', () => ({query}));
  const {cfAuthMiddleware} = await import('../src/middleware/auth.js');
  return {query, auth: cfAuthMiddleware};
}

describe('Authentication without unchanged user writes', () => {
  const row = {id:'user-id', email:'player@example.test', name:'player', role:'PLAYER'};
  const request = () => ({headers:{'cf-access-authenticated-user-email':row.email}});

  it('uses a read for an existing identity and observes permission changes immediately', async () => {
    const {query, auth} = await setup([[row], [{...row, role:'GM'}], [row]]);
    const req = request();
    await auth(req);
    expect(req.user.role).toBe('PLAYER');
    await auth(req);
    expect(req.user.role).toBe('GM');
    await auth(req);
    expect(req.user.role).toBe('PLAYER');
    expect(query).toHaveBeenCalledTimes(3);
    for (const [sql] of query.mock.calls) expect(sql).toMatch(/^SELECT /);
  });

  it('still creates a new authenticated user', async () => {
    const {query, auth} = await setup([[], [row]]);
    const req = request();
    await auth(req);
    expect(req.user).toEqual(row);
    expect(query.mock.calls[1][0]).toContain('INSERT INTO users');
  });

  it('never uses the development role to provision a production account', async () => {
    const {query,auth}=await setup([[],[row]],{DEV_USER_ROLE:'GM_PRINCIPAL'});
    await auth(request());
    expect(query.mock.calls[1][1][2]).toBe('PLAYER');
  });

  it('updates a changed authenticated name without changing the stored role', async () => {
    const {query, auth} = await setup([[{...row, role:'GM'}], [{...row, name:'New name', role:'GM'}]]);
    const req = request(); req.headers['cf-access-user-name'] = 'New name';
    await auth(req);
    expect(req.user.role).toBe('GM');
    expect(req.user.name).toBe('New name');
    expect(query.mock.calls[1][0]).not.toContain('role = EXCLUDED.role');
  });

  it('does not treat development identity headers as production authentication', async () => {
    const {query, auth} = await setup([], {DEV_USER_EMAIL:row.email, DEV_USER_ROLE:'GM'});
    const req = {headers:{'x-dev-user':row.email}};
    const reply = {code:vi.fn().mockReturnThis(), send:vi.fn().mockReturnThis()};
    await auth(req, reply);
    expect(reply.code).toHaveBeenCalledWith(401);
    expect(query).not.toHaveBeenCalled();
    expect(req.user).toBeUndefined();
  });

  it('preserves explicit development role changes', async () => {
    const {query, auth} = await setup([[row], [{...row, role:'GM'}]], {
      NODE_ENV:'development', DEV_USER_EMAIL:row.email, DEV_USER_NAME:row.name, DEV_USER_ROLE:'GM',
    });
    const req = {headers:{}};
    await auth(req);
    expect(req.user.role).toBe('GM');
    expect(query.mock.calls[1][0]).toContain('role = EXCLUDED.role');
  });
});
