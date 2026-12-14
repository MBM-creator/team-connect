import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextResponse } from 'next/server';
const { getUser, from } = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn() }));
vi.mock('@/lib/supabase-server', () => ({
  createSupabaseServerClient: async () => ({ auth: { getUser } }),
}));
vi.mock('@/lib/supabase-admin', () => ({ supabaseAdmin: { from } }));
import { requireStaffProfile } from '@/lib/staff-auth';
const organisations = [{ id: 'org-a', slug: 'alpha', name: 'Alpha' }, { id: 'org-b', slug: 'beta', name: 'Beta' }];
const staff = [
  { id: 'alice', org_id: 'org-a', role: 'field', active: true },
  { id: 'bob', org_id: 'org-b', role: 'admin', active: true },
  { id: 'inactive', org_id: 'org-a', role: 'admin', active: false },
];
describe('server staff authentication and organisation boundaries', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUser.mockResolvedValue({ data: { user: { id: 'alice', user_metadata: { role: 'admin', org_id: 'org-b' } } }, error: null });
    from.mockImplementation((table: string) => {
      const filters: Record<string, unknown> = {};
      const resolve = () => ({ data: (table === 'organisations' ? organisations : staff).find(row =>
        Object.entries(filters).every(([key, value]) => (row as Record<string, unknown>)[key] === value)
      ) ?? null, error: null });
      const query = {
        select: () => query,
        eq: (key: string, value: unknown) => { filters[key] = value; return query; },
        single: async () => resolve(),
        maybeSingle: async () => resolve(),
      };
      return query;
    });
  });
  it.each(['missing', 'expired', 'invalid', 'revoked'])('rejects %s authentication before privileged queries', async (reason) => {
    getUser.mockResolvedValue({ data: { user: null }, error: { message: reason } });
    const response = await requireStaffProfile('alpha');
    expect(response).toBeInstanceOf(NextResponse);
    expect((response as NextResponse).status).toBe(401);
    expect(from).not.toHaveBeenCalled();
  });
  it('allows an active user in their own organisation', async () => {
    const response = await requireStaffProfile('alpha');
    expect(response).not.toBeInstanceOf(NextResponse);
    expect(response).toMatchObject({ org: { id: 'org-a' }, staff: { id: 'alice', role: 'field' } });
  });
  it('denies a user-controlled foreign organisation slug', async () => {
    expect((await requireStaffProfile('beta') as NextResponse).status).toBe(403);
  });
  it('does not trust editable role metadata for admin access', async () => {
    expect((await requireStaffProfile('alpha', ['admin']) as NextResponse).status).toBe(403);
  });
  it('rejects deactivated staff', async () => {
    getUser.mockResolvedValue({ data: { user: { id: 'inactive' } }, error: null });
    expect((await requireStaffProfile('alpha') as NextResponse).status).toBe(403);
  });
  it('allows the independent second organisation administrator', async () => {
    getUser.mockResolvedValue({ data: { user: { id: 'bob' } }, error: null });
    expect(await requireStaffProfile('beta', ['admin'])).toMatchObject({ org: { id: 'org-b' }, staff: { id: 'bob' } });
    expect((await requireStaffProfile('alpha') as NextResponse).status).toBe(403);
  });
  it('fails closed when profile storage errors', async () => {
    from.mockImplementation(() => {
      const query = { select: () => query, eq: () => query, single: async () => ({ data: null, error: { message: 'unavailable' } }) };
      return query;
    });
    expect((await requireStaffProfile('alpha') as NextResponse).status).toBe(404);
  });
});
// Auth provider errors are simulated here; actual JWT expiry/revocation remains
// a separate integration gate. These tests execute the production auth helper.
