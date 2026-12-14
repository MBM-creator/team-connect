# Security audit register — 15 December 2026
No production deployment, financial writes, genuine notifications, production data deletion or new expenditure during these tests.
| Stage | Status |
|---|---|
| A Authentication and tenant isolation | In progress |
| B Actual production Node runtime | Not started |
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
