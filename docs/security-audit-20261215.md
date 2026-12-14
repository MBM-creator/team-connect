# Security audit register — 15 December 2026
No production deployment, financial writes, genuine notifications, production data deletion or new expenditure during these tests.
| Stage | Status |
|---|---|
| A Authentication and tenant isolation | In progress |
| B Actual production Node runtime | Blocked: managed provider patch level |
| C Financial integration security | Not started |
| D Hosted infrastructure | Not started |
| E Pre-production verification | Not started |
| F Controlled deployment | Gated by A–E |
| G Post-deployment | Not started |
## SEC-TC-A-001 — Missing dedicated isolation verification
Severity: medium verification gap. Stage A.
Sources: lib/staff-auth.ts:48; app/api/jobs/[jobId]/brief/route.ts:131; supabase/schema.sql:1.
Added lib/staff-auth.test.ts (10 cases) and app/api/jobs/[jobId]/brief/isolation.test.ts (7 cases).
Checks: production auth helper, two identities/orgs, inactive user, provider errors, editable metadata, direct GET/PATCH, foreign slug/job and request-body identity injection.
Repair commits: 5c9eb46052bc9b4f3b8bce33a6df67236ebf6232, 4823dd12d15ee668975025b320e37ab634fd6fd7; hoisting fix 9492219b7a1db97bdaae5f935fb2d8cc0f7bd8ec.
CI 49369600359 at b6d7d4f048937e2c80f8c0d6346cb68698915661: typecheck and tests steps success, final cleanup pending.
New isolated core database workflow e41db07679d75edf93b7625edd2a6f70552c93a3.
52 pgTAP assertions on real local Supabase: RLS flags, two user identities, anon access, CRUD denial, view checks and service-role positive CRUD controls.
Initial run 49369144904 correctly failed on invalid nested modifying CTE; fixed without removing assertions in b6d7d4f048937e2c80f8c0d6346cb68698915661. Fresh execution pending.
Scope limit: core schema plus four actual core migrations; newer tables/full migration replay/storage and actual provider expiry/revocation remain mandatory.
Production read-only catalog check: every public base table has RLS enabled; three reader views security_invoker=on. This does not validate policy correctness.
Status: in progress, no full Stage A clearance.

## SEC-TC-A-002 — Legacy report APIs bypassed staff authentication
Severity: high. Stage A. Confirmed by source inspection; no production exploit attempted.
Sources (original audit head): app/api/daily-report/draft/route.ts:49; app/api/daily-report/submit/route.ts:72; app/api/daily-report/draft/[draftId]/upload/route.ts:54 and DELETE handler; app/api/daily-report/route.ts:77.
Evidence: handlers used supabaseAdmin without any auth guard; caller-controlled orgSlug created drafts; draft UUID alone allowed photo upload/delete; submit could persist reports and dispatch genuine email.
Impact: unauthenticated data/storage mutations and notification abuse. RLS cannot stop service-role operations.
Remediation: guardStaffApi for organisation-bound report creation/submission; requireDailyReportDraft verifies provider user and active staff membership before upload/delete body parsing or storage operations; submission draft query binds authorised org.
Repair commits: eb1a1541f6b3782c0be97a848b1ae8bc571eef78, 959e596c81b65bc7d9efd29906c8708a1216f179, 3b60d7434ddc4b7e19560f7f3ec653f832dfd940, 980de515999656949a5f53bca3313bb40937c724, a411d0c3454e63221a4f4b46d5073d3538b24f10.
Tests: a8802abdbf3f0a68efeb9dd19fd9905723a5610e (6 helper cases), 88ec0c300b2189af3dc285cf827291409d01852f (7 direct API cases).
Status: repaired on isolated branch, CI verification pending. Not deployed.
Compatibility: legacy report users must have an active staff sign-in.
Earlier milestone: b6d7d4f048937e2c80f8c0d6346cb68698915661 passed 308 tests / 30 files and typecheck in 49369600359. Core database run 49369600390 passed 52/52 assertions and shutdown.

## SEC-TC-A-003 — Unscoped direct video Storage policies
Severity: high. Stage A. Confirmed in tracked SQL and production read-only policy metadata.
Sources: supabase/migrations/20260527153000_job_notes_video_attachments.sql:75; supabase/migrations/20260801120000_job_plans_and_media.sql:62.
Evidence: authenticated INSERT/UPDATE predicates checked only bucket and broad video path patterns, with no user, organisation or job relationship.
Impact: any authenticated account could create untracked objects under another job's video prefix. UPDATE SELECT prerequisites restrict some overwrites, but do not repair unrestricted INSERT.
Remediation: generated migration supabase/migrations/20261214192145_restrict_video_storage_tenant_access.sql removes four broad policies; authorised media, note and QA preflight handlers issue exact-path signed TUS tokens, with upsert false and /upload/resumable/sign endpoint. Existing browser client forwards x-signature.
Repair commits: bdffc6093526c25c33a98c016c2ab3252385efaf; async placement corrections 588b31663047c312e81757ea95a590f864162de0, ac85ad8e1d66df0a34750d286a86ed252cc71753, 7c36bdd635fb055a541e8583cfc831e29f9f47f6; signed endpoint corrections 72bdea585bd1c246e53f73b0cd711f1e99f544dd, 99cbe67c485c0db2f1aa87b25d9134b6bc22697c, fb2d5c0284f6e234543cb98c2b2009d99c089740.
Verification: 12 direct preflight tests in 1153c03e0265b1d37fb8d7692a98efc026579f4f; regression CI at 85f0aafacbce7e79f06d3e67d244ace7346b2a66 passed. Real local TUS run 49372715881 verified anonymous/forged/expired/revoked provider credentials, foreign signature-path denial and permitted signed upload completion. It failed at overwrite-initiation assertion because TUS may reject duplicates at completion; c3250b3c98f266a0fd821c9cc0067e8608b9604a now tests completed overwrite rejection and byte preservation. Fresh run pending.
Core DB assertions expanded from 52 to 71 to populate all tested tables/views and prove positive view controls (85f0aafacbce7e79f06d3e67d244ace7346b2a66).
Status: repaired, final integration verification pending; migration NOT applied to production.
Operational limitation: signed upload grants are time-limited bearer capabilities; individual tokens cannot be revoked, per Supabase documentation. No service keys are sent to browsers.
## SEC-TC-A-004 — Stage APIs lacked authentication and organisation scoping
Severity: high. Stage A.
Source: app/api/stages/route.ts:58,114 at original head.
Evidence: GET/POST used privileged client with caller-supplied jobId, no user check or organisation predicate.
Impact: guessed job IDs exposed stages/checklists and allowed stage creation.
Repair: active provider-verified staff lookup; job read constrained to server-derived staff org_id; requests do not rely on frontend restrictions or caller-supplied org IDs.
Repair commit: 74cd3bb3ab188144aa484f8e56cab63190d703c3. Eight API tests: de3ccf45117403a49c7b1c1915f9abebf937aa1c.
Status: repaired, fresh CI pending.
SEC-TC-A-002 verification: 49371040685 passed typecheck and 321 tests/32 files, including all new report guards and six draft-helper cases. Repair remains undeployed.
Inventory: all 64 API route source files materialised for full auth-boundary review; remaining unguarded auth/forgot-password route is intentionally public and requires abuse-control review in Stage D.

## Checkpoint — 15 December 2026
SEC-TC-A-003 final integration verification: run 49373676870 at c3250b3c98f266a0fd821c9cc0067e8608b9604a PASS. Real Auth rejected missing/forged/signed-expired/revoked credentials; unauthorised direct video creation and foreign-path signed replay denied; exact-path signed TUS completed; duplicate overwrite rejected at completion and original bytes preserved; 71/71 populated database assertions PASS; isolated stack stopped.
SEC-TC-A-004 test fixture was corrected in 399cd1457042e919f234d4dd754438685778ae4d. Full application regression passed 341 tests / 34 files, with typecheck/build and zero dependency vulnerabilities.
Compatibility run 49376065477 at a74d5e93619632cd737a498b1a1b4a3861205e8f passed clean installs, typecheck, all 341 regressions and builds on Node 22.24.0, 24.24.0 and 26.15.0.
Real fresh Vercel previews nevertheless returned:
- 24.x: 24.22.3, dpl_BpbRtPYkdvEeYewzExuVsct5x1nm.
- 26.x: 26.13.1, dpl_CqS8SkvZhTzbDCLDu7tW16zn7mRd.
- 22.x: 22.23.5, dpl_37iVQXhdsgKnQ4YMmF57RhSMEicB.
All are below the published 9 December upstream security releases. Vercel owns minor/patch selection.
Fallback probes were not promoted; package and lockfile restored to original 24.x in 5f62c899cab75c183adcff1e74075ff71cab41e1 / 60abc29d0717e8005d551004e19af78287a216d4.
Stage B: BLOCKED; shared support brief is in client-connect/docs/runtime-security-escalation-20261215.md.
Stage A: expanded tests passed, full coverage sign-off remains pending (newer tables/full historical replay).
Stage C/D: final review incomplete. Security adviser had only one INFO no-policy notice for server-only job_daily_plan_suggestion_feedback; no WARN/ERROR.
Stages E/F/G: not completed. No production migration, merge or promotion.
Resume with exact heads, complete outstanding A/C/D gates and verify provider patch before any production deployment.
