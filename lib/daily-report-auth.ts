import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/staff-auth';
import { supabaseAdmin } from '@/lib/supabase-admin';

/** Resolve a draft only for an authenticated, active member of its organisation. */
export async function requireDailyReportDraft(draftId: string): Promise<
  { draft: { id: string; organisation_id: string } } | NextResponse
> {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ ok: false, message: 'Sign in required' }, { status: 401 });
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(draftId)) {
    return NextResponse.json({ ok: false, message: 'Draft not found' }, { status: 404 });
  }
  const { data: draft, error: draftError } = await supabaseAdmin.from('daily_report_drafts')
    .select('id, organisation_id').eq('id', draftId).single();
  if (draftError || !draft) return NextResponse.json({ ok: false, message: 'Draft not found' }, { status: 404 });
  const { data: staff, error: staffError } = await supabaseAdmin.from('staff_profiles')
    .select('id, org_id, active').eq('id', user.id).eq('org_id', draft.organisation_id)
    .eq('active', true).maybeSingle();
  if (staffError || !staff) return NextResponse.json({ ok: false, message: 'Draft not found' }, { status: 404 });
  return { draft };
}
