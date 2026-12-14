import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextResponse } from 'next/server';
const { getSessionUser, from } = vi.hoisted(() => ({ getSessionUser: vi.fn(), from: vi.fn() }));
vi.mock('@/lib/staff-auth', () => ({ getSessionUser }));
vi.mock('@/lib/supabase-admin', () => ({ supabaseAdmin: { from } }));
import { requireDailyReportDraft } from '@/lib/daily-report-auth';
const DRAFT_A = '11111111-1111-4111-8111-111111111111';
const DRAFT_B = '22222222-2222-4222-8222-222222222222';
describe('legacy draft server authorisation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getSessionUser.mockResolvedValue({ id: 'alice', user_metadata: { org_id: 'org-b', role: 'admin' } });
    from.mockImplementation((table: string) => {
      const filters: Record<string, unknown> = {};
      const resolve = () => {
        const rows = table === 'daily_report_drafts'
          ? [{ id: DRAFT_A, organisation_id: 'org-a' }, { id: DRAFT_B, organisation_id: 'org-b' }]
          : [{ id: 'alice', org_id: 'org-a', active: true }, { id: 'bob', org_id: 'org-b', active: true }, { id: 'inactive', org_id: 'org-a', active: false }];
        return { data: rows.find(row => Object.entries(filters).every(([key, value]) => (row as Record<string, unknown>)[key] === value)) ?? null, error: null };
      };
      const query = { select: () => query, eq: (key: string, value: unknown) => { filters[key] = value; return query; }, single: async () => resolve(), maybeSingle: async () => resolve() };
      return query;
    });
  });
  it('rejects unauthenticated access before privileged lookup', async () => {
    getSessionUser.mockResolvedValue(null);
    expect((await requireDailyReportDraft(DRAFT_A) as NextResponse).status).toBe(401);
    expect(from).not.toHaveBeenCalled();
  });
  it('permits the active member in its own organisation', async () => {
    expect(await requireDailyReportDraft(DRAFT_A)).toMatchObject({ draft: { id: DRAFT_A, organisation_id: 'org-a' } });
  });
  it('rejects another organisation and ignores editable metadata', async () => {
    expect((await requireDailyReportDraft(DRAFT_B) as NextResponse).status).toBe(404);
  });
  it('independently permits the second user and rejects the first organisation', async () => {
    getSessionUser.mockResolvedValue({ id: 'bob' });
    expect(await requireDailyReportDraft(DRAFT_B)).toMatchObject({ draft: { id: DRAFT_B } });
    expect((await requireDailyReportDraft(DRAFT_A) as NextResponse).status).toBe(404);
  });
  it('rejects inactive staff', async () => {
    getSessionUser.mockResolvedValue({ id: 'inactive' });
    expect((await requireDailyReportDraft(DRAFT_A) as NextResponse).status).toBe(404);
  });
  it('rejects invalid object identifiers before database lookup', async () => {
    expect((await requireDailyReportDraft('../foreign') as NextResponse).status).toBe(404);
    expect(from).not.toHaveBeenCalled();
  });
});
