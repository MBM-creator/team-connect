import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
const mock = vi.hoisted(() => ({ guard: vi.fn(), from: vi.fn(), eq: vi.fn(), update: vi.fn(), loadedAt: null as string | null, found: true, plans: [] as {id:string}[], itemUpdates: [] as unknown[], itemError: false }));
vi.mock('@/lib/guard-staff-api', () => ({ guardStaffApi: mock.guard }));
vi.mock('@/lib/supabase-admin', () => ({ supabaseAdmin: { from: mock.from } }));
import { POST } from './route';
const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const request = (origin = 'https://team.example.com') => new NextRequest(`https://team.example.com/api/loading-lists/${id}/loaded?orgSlug=mbm`, { method: 'POST', headers: { origin } });
const params = { params: Promise.resolve({ checklistId: id }) };
beforeEach(() => {
  vi.clearAllMocks(); mock.loadedAt = null; mock.found = true; mock.plans = []; mock.itemUpdates = []; mock.itemError = false;
  mock.guard.mockResolvedValue({ staff: { id: 'creator' }, org: { id: 'mbm' } });
  const query: any = {
    select: () => query,
    eq: (...args: any[]) => { mock.eq(...args); return query; },
    maybeSingle: async () => ({ data: mock.found ? { id, loaded_at: mock.loadedAt, work_date: '2026-11-09' } : null, error: null }),
    update: (value: unknown) => { mock.update(value); return query; },
    is: async () => ({ error: null }),
  };
  mock.from.mockImplementation((table: string) => {
    if (table === 'job_daily_plans') {
      const plansQuery = {
        select: () => plansQuery,
        eq: (...args: unknown[]) => { mock.eq(...args); return plansQuery; },
        neq: async () => ({ data: mock.plans, error: null }),
      };
      return plansQuery;
    }
    if (table === 'job_daily_plan_materials' || table === 'job_daily_plan_equipment') {
      return { update: (value: unknown) => ({ in: (key: string, ids: string[]) => ({
        eq: async (statusKey: string, status: string) => {
          mock.itemUpdates.push({ table, value, key, ids, statusKey, status });
          return { error: mock.itemError ? { message: 'write failure' } : null };
        },
      }) }) };
    }
    return query;
  });
});
afterEach(() => vi.useRealTimers());
describe('creator loading confirmation', () => {
  it('requires sign-in before reading or changing a list', async () => {
    mock.guard.mockResolvedValue(NextResponse.json({ ok: false }, { status: 401 }));
    expect((await POST(request(), params)).status).toBe(401);
    expect(mock.from).not.toHaveBeenCalled();
  });
  it('scopes both the lookup and update to the creator and records confirmation', async () => {
    const response = await POST(request(), params);
    expect(response.status).toBe(200);
    expect(mock.eq.mock.calls.filter(([key]) => key === 'staff_profile_id')).toEqual([
      ['staff_profile_id', 'creator'], ['staff_profile_id', 'creator'],
    ]);
    expect(mock.update).toHaveBeenCalledWith({ loaded_at: expect.any(String), loaded_by_staff_profile_id: 'creator' });
  });
  it('updates only pending items on the creator’s date and organisation before confirming', async () => {
    mock.plans = [{ id: 'plan' }];
    expect((await POST(request(), params)).status).toBe(200);
    expect(mock.eq).toHaveBeenCalledWith('created_by_staff_profile_id', 'creator');
    expect(mock.eq).toHaveBeenCalledWith('work_date', '2026-11-09');
    expect(mock.eq).toHaveBeenCalledWith('jobs.organisation_id', 'mbm');
    expect(mock.itemUpdates).toEqual(['job_daily_plan_materials', 'job_daily_plan_equipment'].map(table => ({
      table, value: { checklist_status: 'loaded', checklist_reason: null },
      key: 'daily_plan_id', ids: ['plan'], statusKey: 'checklist_status', status: 'pending',
    })));
    expect(mock.update).toHaveBeenCalledTimes(1);
  });
  it('does not confirm the email when an item update fails', async () => {
    mock.plans = [{ id: 'plan' }]; mock.itemError = true;
    expect((await POST(request(), params)).status).toBe(500);
    expect(mock.update).not.toHaveBeenCalled();
  });
  it('confirms standalone notes without updating any checklist items', async () => {
    expect((await POST(request(), params)).status).toBe(200);
    expect(mock.itemUpdates).toEqual([]);
    expect(mock.update).toHaveBeenCalledTimes(1);
  });
  it('refuses someone else’s or a missing list', async () => {
    mock.found = false;
    expect((await POST(request(), params)).status).toBe(404);
    expect(mock.update).not.toHaveBeenCalled();
  });
  it('is idempotent and never rewrites the first confirmation', async () => {
    mock.loadedAt = '2026-11-09T01:00:00Z';
    expect(await (await POST(request(), params)).json()).toEqual({ ok: true, loadedAt: mock.loadedAt });
    expect(mock.update).not.toHaveBeenCalled();
  });
  it('refuses cross-origin confirmation', async () => {
    expect((await POST(request('https://attacker.example'), params)).status).toBe(403);
    expect(mock.update).not.toHaveBeenCalled();
  });
});
