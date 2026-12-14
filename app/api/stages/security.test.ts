import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
const { user, from, insert } = vi.hoisted(() => ({ user: vi.fn(), from: vi.fn(), insert: vi.fn() }));
vi.mock('@/lib/staff-auth', () => ({ getSessionUser: user }));
vi.mock('@/lib/supabase-admin', () => ({ supabaseAdmin: { from } }));
import { GET, POST } from './route';
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
describe('stage endpoint server authorisation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    user.mockResolvedValue({ id: 'alice', user_metadata: { org_id: 'org-b' } });
    from.mockImplementation((table: string) => {
      const filters: Record<string, unknown> = {};
      const result = () => {
        if (table === 'staff_profiles') return { data: filters.id === 'alice' ? { org_id: 'org-a', active: true } : null, error: null };
        if (table === 'jobs') return { data: filters.id === A && filters.organisation_id === 'org-a' ? { id: A } : null, error: null };
        return { data: { id: 'stage', job_id: A, name: 'Allowed' }, error: null };
      };
      const query = {
        select: () => query, eq: (key: string, value: unknown) => { filters[key] = value; return query; },
        order: () => query, limit: () => query,
        insert: (value: unknown) => { insert(value); return query; },
        single: async () => result(), maybeSingle: async () => table === 'staff_profiles' ? result() : ({ data: null, error: null }),
        then: (resolve: (result: unknown) => unknown) => Promise.resolve({ data: [{ id: 'stage', job_id: A }], error: null }).then(resolve),
      };
      return query;
    });
  });
  const call = (method: 'GET' | 'POST', job = A) => method === 'GET'
    ? GET(new NextRequest('http://localhost/api/stages?jobId=' + job))
    : POST(new NextRequest('http://localhost/api/stages', { method, body: JSON.stringify({ jobId: job, name: 'Allowed', sortOrder: 0 }) }));
  it.each(['GET', 'POST'] as const)('denies anonymous %s before any privileged query', async method => {
    user.mockResolvedValue(null);
    expect((await call(method)).status).toBe(401);
    expect(from).not.toHaveBeenCalled(); expect(insert).not.toHaveBeenCalled();
  });
  it.each(['GET', 'POST'] as const)('denies foreign job %s and ignores metadata organisation', async method => {
    expect((await call(method, B)).status).toBe(404);
    expect(insert).not.toHaveBeenCalled();
    expect(from).not.toHaveBeenCalledWith('stages');
  });
  it.each(['GET', 'POST'] as const)('denies inactive/non-staff %s', async method => {
    user.mockResolvedValue({ id: 'inactive' });
    expect((await call(method)).status).toBe(403);
    expect(insert).not.toHaveBeenCalled();
  });
  it('permits own-organisation listing', async () => { expect((await call('GET')).status).toBe(200); });
  it('permits own-organisation creation', async () => {
    expect((await call('POST')).status).toBe(201);
    expect(insert).toHaveBeenCalledWith({ job_id: A, name: 'Allowed', sort_order: 0 });
  });
});
