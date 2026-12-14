import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
const { guard, draftAccess, from, storageFrom, send } = vi.hoisted(() => ({
  guard: vi.fn(), draftAccess: vi.fn(), from: vi.fn(), storageFrom: vi.fn(), send: vi.fn(),
}));
vi.mock('@/lib/guard-staff-api', () => ({ guardStaffApi: guard }));
vi.mock('@/lib/daily-report-auth', () => ({ requireDailyReportDraft: draftAccess }));
vi.mock('@/lib/supabase-admin', () => ({ supabaseAdmin: { from, storage: { from: storageFrom } } }));
vi.mock('resend', () => ({ Resend: class { emails = { send }; } }));
import { POST as draft } from './draft/route';
import { POST as submit } from './submit/route';
import { POST as legacy } from './route';
import { POST as upload, DELETE as remove } from './draft/[draftId]/upload/route';
const DRAFT = '11111111-1111-4111-8111-111111111111';
describe('legacy report API authentication gates', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    guard.mockResolvedValue(NextResponse.json({ ok: false }, { status: 401 }));
    draftAccess.mockResolvedValue(NextResponse.json({ ok: false }, { status: 401 }));
  });
  it.each([['draft', draft], ['submit', submit]] as const)('blocks anonymous %s without database, storage or email calls', async (_name, handler) => {
    const response = await handler(new NextRequest('http://localhost/api/daily-report', { method: 'POST', body: JSON.stringify({ orgSlug: 'alpha', draftId: DRAFT }) }));
    expect(response.status).toBe(401);
    expect(from).not.toHaveBeenCalled();
    expect(storageFrom).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });
  it('blocks the anonymous legacy form route', async () => {
    const form = new FormData(); form.set('orgSlug', 'alpha');
    expect((await legacy(new NextRequest('http://localhost/api/daily-report', { method: 'POST', body: form }))).status).toBe(401);
    expect(from).not.toHaveBeenCalled(); expect(send).not.toHaveBeenCalled();
  });
  it.each([['POST', upload], ['DELETE', remove]] as const)('blocks anonymous draft photo %s before body parsing or storage mutation', async (method, handler) => {
    const response = await handler(new NextRequest('http://localhost/api/daily-report/draft/' + DRAFT + '/upload', { method }), { params: Promise.resolve({ draftId: DRAFT }) });
    expect(response.status).toBe(401);
    expect(draftAccess).toHaveBeenCalledWith(DRAFT);
    expect(from).not.toHaveBeenCalled(); expect(storageFrom).not.toHaveBeenCalled(); expect(send).not.toHaveBeenCalled();
  });
  it('blocks a foreign organisation before draft creation', async () => {
    guard.mockResolvedValue(NextResponse.json({ ok: false }, { status: 403 }));
    expect((await draft(new NextRequest('http://localhost/api/daily-report/draft', { method: 'POST', body: JSON.stringify({ orgSlug: 'foreign' }) }))).status).toBe(403);
    expect(from).not.toHaveBeenCalled();
  });
  it('creates a permitted own-organisation draft', async () => {
    guard.mockResolvedValue({ org: { id: 'org-a' } });
    const insert = vi.fn().mockReturnValue({ select: () => ({ single: async () => ({ data: { id: DRAFT }, error: null }) }) });
    from.mockImplementation((table: string) => table === 'organisations'
      ? { select: () => ({ eq: () => ({ single: async () => ({ data: { id: 'org-a' }, error: null }) }) }) }
      : { insert });
    expect((await draft(new NextRequest('http://localhost/api/daily-report/draft', { method: 'POST', body: JSON.stringify({ orgSlug: 'alpha' }) }))).status).toBe(201);
    expect(insert).toHaveBeenCalledWith({ organisation_id: 'org-a' });
    expect(storageFrom).not.toHaveBeenCalled(); expect(send).not.toHaveBeenCalled();
  });
});
