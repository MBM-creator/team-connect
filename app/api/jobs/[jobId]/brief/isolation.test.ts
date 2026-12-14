import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
const guard = vi.fn();
const from = vi.fn();
vi.mock('@/lib/guard-staff-api', () => ({ guardStaffApi: (...args: unknown[]) => guard(...args) }));
vi.mock('@/lib/supabase-admin', () => ({ supabaseAdmin: { from: (...args: unknown[]) => from(...args) } }));
import { GET, PATCH } from './route';
const ORG_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ORG_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const JOB_A = '11111111-1111-4111-8111-111111111111';
const JOB_B = '22222222-2222-4222-8222-222222222222';
let writes: Record<string, unknown>[];
let briefs: Record<string, string>;
describe('direct job brief API tenant isolation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    writes = [];
    briefs = { [JOB_A]: 'Brief A', [JOB_B]: 'Brief B' };
    guard.mockImplementation(async (slug: string) => slug === 'alpha'
      ? { org: { id: ORG_A }, staff: { id: 'alice', org_id: ORG_A, role: 'field', active: true } }
      : NextResponse.json({ ok: false }, { status: 403 }));
    from.mockImplementation((table: string) => {
      const filters: Record<string, unknown> = {};
      let payload: Record<string, unknown> | undefined;
      const resolve = () => {
        if (table === 'organisations') return { data: filters.slug === 'alpha' ? { id: ORG_A } : { id: ORG_B }, error: null };
        if (table === 'jobs') {
          const owner = filters.id === JOB_A ? ORG_A : ORG_B;
          return { data: filters.organisation_id === owner ? { id: filters.id } : null, error: null };
        }
        if (table === 'job_briefs') {
          const job = String(payload?.job_id ?? filters.job_id);
          if (payload) { writes.push(payload); briefs[job] = String(payload.content); }
          return { data: { id: 'brief', job_id: job, content: briefs[job] }, error: null };
        }
        throw new Error('Unexpected privileged table ' + table);
      };
      const query = {
        select: () => query,
        eq: (key: string, value: unknown) => { filters[key] = value; return query; },
        upsert: (value: Record<string, unknown>) => { payload = value; return query; },
        single: async () => resolve(), maybeSingle: async () => resolve(),
      };
      return query;
    });
  });
  const invoke = (method: 'GET' | 'PATCH', jobId: string, body: unknown = undefined, slug = 'alpha') =>
    (method === 'GET' ? GET : PATCH)(new NextRequest('http://localhost/api/jobs/' + jobId + '/brief?orgSlug=' + slug, {
      method, ...(method === 'PATCH' ? { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } } : {}),
    }), { params: Promise.resolve({ jobId }) });
  it.each(['GET', 'PATCH'] as const)('rejects unauthenticated %s before privileged reads or writes', async method => {
    guard.mockResolvedValue(NextResponse.json({ ok: false }, { status: 401 }));
    expect((await invoke(method, JOB_A, { content: 'Injected' })).status).toBe(401);
    expect(from).not.toHaveBeenCalled();
    expect(writes).toHaveLength(0);
  });
  it.each(['GET', 'PATCH'] as const)('rejects guessed foreign job during %s', async method => {
    expect((await invoke(method, JOB_B, { content: 'Injected' })).status).toBe(404);
    expect(writes).toHaveLength(0);
    expect(briefs[JOB_B]).toBe('Brief B');
    expect(from).not.toHaveBeenCalledWith('job_briefs');
  });
  it('rejects a foreign organisation slug', async () => {
    expect((await invoke('GET', JOB_B, undefined, 'beta')).status).toBe(403);
    expect(from).not.toHaveBeenCalled();
  });
  it('reads the permitted own job', async () => {
    const response = await invoke('GET', JOB_A);
    expect(response.status).toBe(200);
    expect((await response.json()).brief.content).toBe('Brief A');
  });
  it('ignores body tenant and job IDs and updates only the authorised path job', async () => {
    const response = await invoke('PATCH', JOB_A, { content: 'Updated A', organisation_id: ORG_B, job_id: JOB_B });
    expect(response.status).toBe(200);
    expect(writes).toHaveLength(1);
    expect(writes[0].job_id).toBe(JOB_A);
    expect(briefs[JOB_A]).toBe('Updated A');
    expect(briefs[JOB_B]).toBe('Brief B');
  });
});
// Uses actual route handlers; database and identity provider are fixture adapters.
// Real database RLS and real token verification are independently tracked.
