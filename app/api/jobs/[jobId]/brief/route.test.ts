import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
const mocks = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn(), guard: vi.fn(), projects: vi.fn() }));
vi.mock('@/lib/supabase-admin', () => ({ supabaseAdmin: { from: mocks.from, rpc: mocks.rpc } }));
vi.mock('@/lib/guard-staff-api', () => ({ guardStaffApi: mocks.guard }));
vi.mock('@/lib/cc-client', () => ({ fetchCcProjects: mocks.projects }));
import { GET, PATCH } from './route';

const jobId = '11111111-1111-4111-8111-111111111111';
const orgId = '22222222-2222-4222-8222-222222222222';
const projectId = '33333333-3333-4333-8333-333333333333';
const quoteId = '44444444-4444-4444-8444-444444444444';
const params = { params: Promise.resolve({ jobId }) };
const request = () => new NextRequest(`https://tc.test/api/jobs/${jobId}/brief?orgSlug=mbm`);
let briefs: unknown[];
let job: Record<string, unknown> | null;
let upsert: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.clearAllMocks();
  briefs = [null, { id: 'brief', job_id: jobId, content: 'Install 25 m² paving.', content_source: 'client_connect' }];
  job = { id: jobId, cc_project_id: projectId, cc_quote_id: quoteId };
  mocks.guard.mockResolvedValue({});
  mocks.projects.mockResolvedValue([{ project_id: projectId, quote_id: quoteId, scope_of_works: 'Install 25 m² paving.' }]);
  mocks.rpc.mockResolvedValue({ error: null });
  upsert = vi.fn();
  mocks.from.mockImplementation((table: string) => {
    const chain: Record<string, ReturnType<typeof vi.fn>> = {};
    for (const name of ['select', 'eq', 'upsert']) chain[name] = vi.fn().mockReturnValue(chain);
    chain.upsert = upsert.mockReturnValue(chain);
    chain.single = vi.fn(async () => ({ data: table === 'organisations' ? { id: orgId } : table === 'jobs' ? job : { content: 'Manual' }, error: null }));
    chain.maybeSingle = vi.fn(async () => ({ data: briefs.shift() ?? null, error: null }));
    return chain;
  });
});

describe('job brief scope default', () => {
  it('initialises an empty linked job from the exact quote and verified organisation', async () => {
    const response = await GET(request(), params);
    expect(response.status).toBe(200);
    expect((await response.json()).brief.content).toBe('Install 25 m² paving.');
    expect(mocks.projects).toHaveBeenCalledWith(orgId, expect.any(String));
    expect(mocks.rpc).toHaveBeenCalledWith('initialise_job_brief_from_scope', {
      p_job_id: jobId, p_organisation_id: orgId, p_cc_project_id: projectId,
      p_cc_quote_id: quoteId, p_content: 'Install 25 m² paving.',
    });
  });
  it.each([{ content: 'Existing manual text', content_source: null }, { content: null, content_source: 'manual' },
    { content: 'Prior scope snapshot', content_source: 'client_connect' }])('preserves existing or deliberately cleared briefs', async brief => {
    briefs = [brief];
    expect((await (await GET(request(), params)).json()).brief).toEqual(brief);
    expect(mocks.projects).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it('does not use a different quote on the same project', async () => {
    mocks.projects.mockResolvedValue([{ project_id: projectId, quote_id: 'different', scope_of_works: 'Wrong scope' }]);
    await GET(request(), params);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it('keeps an unlinked job empty without contacting Client Connect', async () => {
    job = { id: jobId, cc_project_id: null, cc_quote_id: null };
    await GET(request(), params);
    expect(mocks.projects).not.toHaveBeenCalled();
  });
  it('returns the concurrent manual save after default initialisation', async () => {
    briefs[1] = { content: 'Manual won', content_source: 'manual' };
    expect((await (await GET(request(), params)).json()).brief.content).toBe('Manual won');
  });
  it('does not fetch or write data when authorisation fails', async () => {
    mocks.guard.mockResolvedValue(NextResponse.json({ error: 'Forbidden' }, { status: 403 }));
    expect((await GET(request(), params)).status).toBe(403);
    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.projects).not.toHaveBeenCalled();
  });
  it('does not fetch a scope for a job outside the verified organisation', async () => {
    job = null;
    expect((await GET(request(), params)).status).toBe(404);
    expect(mocks.projects).not.toHaveBeenCalled();
  });
  it('reports upstream failure without persisting a blank brief', async () => {
    mocks.projects.mockRejectedValue(new Error('Unavailable'));
    expect((await GET(request(), params)).status).toBe(500);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it('marks a manual clear so the default cannot reappear', async () => {
    const req = new NextRequest(request(), { method: 'PATCH', body: JSON.stringify({ content: '' }) });
    expect((await PATCH(req, params)).status).toBe(200);
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ content: null, content_source: 'manual' }), { onConflict: 'job_id' });
  });
});
