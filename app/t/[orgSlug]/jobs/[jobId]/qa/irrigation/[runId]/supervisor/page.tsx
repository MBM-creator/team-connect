'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { getIrrigationSectionDefinition, isIrrigationSectionCode, type IrrigationSectionCode } from '@/lib/irrigation-qa-v1-catalog';

interface IssueRow {
  id: string;
  section_code: string;
  item_key: string;
  severity: string;
  status: string;
  title: string | null;
}

type StaffRole = 'field' | 'supervisor' | 'admin';

function sectionLabel(code: string): string {
  return isIrrigationSectionCode(code)
    ? getIrrigationSectionDefinition(code as IrrigationSectionCode)?.title ?? code
    : code;
}

function issueStatusLabel(status: string): string {
  if (status === 'open') return 'Issue raised';
  if (status === 'rectification_required') return 'Rectification required';
  if (status === 'evidence_requested') return 'Rectified / awaiting supervisor evidence review';
  if (status === 'proceed_approved') return 'Supervisor approved to proceed';
  if (status === 'resolved_approved') return 'Cleared';
  return status.replace(/_/g, ' ');
}

export default function IrrigationQaSupervisorPage() {
  const params = useParams();
  return <IrrigationQaSupervisorPageContent key={JSON.stringify([params?.orgSlug ?? '', params?.jobId ?? '', params?.runId ?? ''])} />;
}

function IrrigationQaSupervisorPageContent() {
  const params = useParams();
  const orgSlug = (params?.orgSlug as string) ?? '';
  const jobId = (params?.jobId as string) ?? '';
  const runId = (params?.runId as string) ?? '';

  const [issues, setIssues] = useState<IssueRow[]>([]);
  const [photoRows, setPhotoRows] = useState<{ section_code: string; item_key: string }[]>([]);
  const [staffRole, setStaffRole] = useState<StaffRole | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [proceedReason, setProceedReason] = useState('');

  const refresh = useCallback((signal?: AbortSignal) => Promise.all([
      fetch(`/api/jobs/${jobId}/qa/runs/${runId}?orgSlug=${encodeURIComponent(orgSlug)}`, { signal }),
      fetch(`/api/auth/me?orgSlug=${encodeURIComponent(orgSlug)}`, { signal }),
    ]).then(async ([res, meRes]) => {
    const d = await res.json();
    const me = await meRes.json();
    if (signal?.aborted) return;
    if (!res.ok || !d?.ok || d.qaType !== 'irrigation') throw new Error(d?.message ?? 'load');
    if (meRes.ok && me?.staff?.role) setStaffRole(me.staff.role as StaffRole);
    setIssues(Array.isArray(d.issues) ? d.issues : []);
    setPhotoRows(Array.isArray(d.photoRows) ? d.photoRows : []);
  }), [jobId, orgSlug, runId]);

  useEffect(() => {
    if (!orgSlug || !jobId || !runId) return;
    const controller = new AbortController();
    refresh(controller.signal)
      .catch(() => {
        if (!controller.signal.aborted) setErr('Failed to load');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [orgSlug, jobId, runId, refresh]);

  async function act(issueId: string, action: string, reason?: string) {
    setBusyId(issueId);
    setErr(null);
    try {
      const res = await fetch(`/api/jobs/${jobId}/qa/runs/${runId}/issues/${issueId}?orgSlug=${encodeURIComponent(orgSlug)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, reason }),
      });
      const d = await res.json();
      if (!res.ok) {
        setErr(typeof d?.message === 'string' ? d.message : 'Action failed');
        return;
      }
      await refresh();
    } catch {
      setErr('Action failed');
    } finally {
      setBusyId(null);
    }
  }

  const openIssues = issues.filter((issue) => ['open', 'rectification_required', 'evidence_requested'].includes(issue.status));
  const canSupervise = staffRole === 'supervisor' || staffRole === 'admin';

  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4">
      <div className="max-w-2xl mx-auto">
        <Link href={`/t/${orgSlug}/jobs/${jobId}/qa/irrigation/${runId}`} className="text-sm text-[#698F00] hover:underline">
          ← Run overview
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-gray-900">Irrigation QA supervisor</h1>
        <p className="text-sm text-gray-600 mt-1">Actions are recorded under your signed-in staff account.</p>

        {!loading && !canSupervise && (
          <div className="mt-4 p-3 bg-amber-50 border border-amber-200 rounded text-sm text-amber-900">
            Your role can view this QA run, but supervisor actions require a supervisor or admin account.
          </div>
        )}
        {err && <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded text-sm text-red-800">{err}</div>}
        {loading && <p className="mt-4 text-gray-600">Loading…</p>}

        {!loading && (
          <>
            <h2 className="mt-8 text-lg font-semibold text-gray-900">Open issues</h2>
            <ul className="mt-2 space-y-3">
              {openIssues.length === 0 && <li className="text-sm text-gray-600">No open issues.</li>}
              {openIssues.map((issue) => {
                const issuePhotoCount = photoRows.filter((p) => p.section_code === issue.section_code && p.item_key === issue.item_key).length;
                return (
                  <li key={issue.id} className="border border-gray-200 rounded-lg p-3 bg-white text-sm">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-medium text-gray-900">{issue.title ?? issue.item_key}</p>
                      {issuePhotoCount > 0 && <span className="flex-none text-xs text-[#698F00] bg-[#698F00]/10 px-1.5 py-0.5 rounded">{issuePhotoCount} photo{issuePhotoCount !== 1 ? 's' : ''}</span>}
                    </div>
                    <p className="text-gray-500 text-xs mt-0.5">{sectionLabel(issue.section_code)}</p>
                    <p className="text-gray-600 mt-0.5 capitalize">{issue.severity.replace(/_/g, ' ')} · {issueStatusLabel(issue.status)}</p>
                    <Link href={`/t/${orgSlug}/jobs/${jobId}/qa/irrigation/${runId}/${encodeURIComponent(issue.section_code)}`} className="inline-block mt-1.5 text-xs text-[#698F00] hover:underline">
                      View section evidence →
                    </Link>
                    {canSupervise && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button type="button" disabled={busyId === issue.id} className="px-2 py-1 text-xs bg-white border rounded hover:bg-gray-50" onClick={() => act(issue.id, 'request_evidence')}>Request evidence</button>
                        <button type="button" disabled={busyId === issue.id} className="px-2 py-1 text-xs bg-white border rounded hover:bg-gray-50" onClick={() => act(issue.id, 'require_rectification')}>Require rectification</button>
                        <button type="button" disabled={busyId === issue.id} className="px-2 py-1 text-xs bg-white border rounded hover:bg-gray-50" onClick={() => act(issue.id, 'approve_rectification')}>Approve rectification</button>
                        <button type="button" disabled={busyId === issue.id || !proceedReason.trim()} className="px-2 py-1 text-xs bg-amber-50 border border-amber-200 rounded" onClick={() => act(issue.id, 'approve_to_proceed', proceedReason.trim())}>Approve to proceed</button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>

            {canSupervise && (
              <div className="mt-4">
                <label className="text-xs text-gray-600">Reason for “approve to proceed” (required)</label>
                <textarea className="w-full mt-1 border border-gray-300 rounded px-2 py-1 text-sm" rows={2} value={proceedReason} onChange={(e) => setProceedReason(e.target.value)} />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
