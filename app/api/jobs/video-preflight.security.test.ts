import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
const { guard, validate, sign, from } = vi.hoisted(() => ({ guard: vi.fn(), validate: vi.fn(), sign: vi.fn(), from: vi.fn() }));
vi.mock('@/lib/guard-staff-api', () => ({ guardStaffApi: guard }));
vi.mock('@/lib/job-org-validation', () => ({
  validateJobForOrg: validate, isValidUuid: () => true, normalizeSupabaseError: () => ({ code: null }),
}));
vi.mock('@/lib/supabase-admin', () => ({ supabaseAdmin: { from, storage: { from: () => ({ createSignedUploadUrl: sign }) } } }));
import { POST as media } from './[jobId]/media/video/preflight/route';
import { POST as note } from './[jobId]/notes/[noteId]/attachments/preflight/route';
import { POST as qa } from './[jobId]/qa/runs/[runId]/sections/[sectionCode]/video/preflight/route';
const JOB = '11111111-1111-4111-8111-111111111111';
const NOTE = '22222222-2222-4222-8222-222222222222';
const RUN = '33333333-3333-4333-8333-333333333333';
describe('signed video upload preflight security', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://fixture.supabase.invalid');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'fixture-anon');
    guard.mockResolvedValue({ org: { id: 'org-a' } });
    validate.mockResolvedValue({ job: { id: JOB, name: 'Own job' } });
    sign.mockResolvedValue({ data: { token: 'exact-path-fixture-token' }, error: null });
    from.mockImplementation((table: string) => {
      const query = {
        select: () => query, eq: () => query, is: () => query, limit: () => query,
        single: async () => ({ data: { id: NOTE, job_id: JOB, qa_type: 'sign_off' }, error: null }),
        maybeSingle: async () => ({ data: null, error: null }),
        then: (resolve: (result: unknown) => unknown) => Promise.resolve({ count: 0, error: null }).then(resolve),
      };
      return query;
    });
  });
  const invoke = (handler: typeof media) => handler(new NextRequest('http://localhost/api/video?orgSlug=alpha', {
    method: 'POST', body: JSON.stringify({ fileName: 'video.mp4', mimeType: 'video/mp4', fileSizeBytes: 4, durationSeconds: 1 }),
  }), { params: Promise.resolve({ jobId: JOB, noteId: NOTE, runId: RUN, sectionCode: 'supervisor_signoff' }) });
  for (const [name, handler] of [['media', media], ['note', note], ['qa', qa]] as const) {
    it(name + ' denies unauthenticated token requests', async () => {
      guard.mockResolvedValue(NextResponse.json({ ok: false }, { status: 401 }));
      expect((await invoke(handler as typeof media)).status).toBe(401);
      expect(sign).not.toHaveBeenCalled(); expect(from).not.toHaveBeenCalled();
    });
    it(name + ' denies foreign jobs before signing', async () => {
      validate.mockResolvedValue(NextResponse.json({ ok: false }, { status: 404 }));
      expect((await invoke(handler as typeof media)).status).toBe(404);
      expect(sign).not.toHaveBeenCalled(); expect(from).not.toHaveBeenCalled();
    });
    it(name + ' binds the signed token to the server-selected path without overwrite', async () => {
      const response = await invoke(handler as typeof media);
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.upload.headers['x-signature']).toBe('exact-path-fixture-token');
      expect(sign).toHaveBeenCalledWith(body.upload.path, { upsert: false });
      expect(body.upload.metadata.objectName).toBe(body.upload.path);
      expect(body.upload.path).toMatch(/^jobs\/own-job__11111111\//);
    });
    it(name + ' fails closed if signing fails', async () => {
      sign.mockResolvedValue({ data: null, error: { message: 'private error' } });
      const response = await invoke(handler as typeof media);
      expect(response.status).toBe(500);
      expect(JSON.stringify(await response.json())).not.toContain('private error');
    });
  }
});
