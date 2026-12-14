begin;
create extension if not exists pgtap;
select plan(71);
insert into public.organisations(id,slug,name) values
('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','synthetic-a','Synthetic A'),
('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','synthetic-b','Synthetic B');
insert into public.jobs(id,organisation_id,name) values
('11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Job A'),
('22222222-2222-4222-8222-222222222222','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','Job B');
insert into public.job_briefs(job_id,content) values
('11111111-1111-4111-8111-111111111111','Brief A'),
('22222222-2222-4222-8222-222222222222','Brief B');
insert into public.sites(id,organisation_id,site_number,site_code_hash) values
('aaaaaaaa-0000-4000-8000-000000000001','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','A','synthetic-a'),
('bbbbbbbb-0000-4000-8000-000000000001','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','B','synthetic-b');
insert into public.daily_reports(id,organisation_id,site_identifier,summary,finished_plan,site_left_clean_notes) values
('aaaaaaaa-0000-4000-8000-000000000002','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','A','Report A',true,'Clean'),
('bbbbbbbb-0000-4000-8000-000000000002','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','B','Report B',true,'Clean');
insert into public.daily_report_photos(report_id,storage_path) values
('aaaaaaaa-0000-4000-8000-000000000002','synthetic/a.jpg'),
('bbbbbbbb-0000-4000-8000-000000000002','synthetic/b.jpg');
insert into public.stages(job_id,name) values
('11111111-1111-4111-8111-111111111111','Stage A'),
('22222222-2222-4222-8222-222222222222','Stage B');
-- No direct browser database access is permitted by this app architecture.
-- Every API uses a privileged server client, so API isolation is a separate gate.
select ok((select relrowsecurity from pg_class where oid='public.organisations'::regclass), 'organisations has RLS enabled');
select ok((select relrowsecurity from pg_class where oid='public.sites'::regclass), 'sites has RLS enabled');
select ok((select relrowsecurity from pg_class where oid='public.daily_reports'::regclass), 'daily_reports has RLS enabled');
select ok((select relrowsecurity from pg_class where oid='public.daily_report_photos'::regclass), 'daily_report_photos has RLS enabled');
select ok((select relrowsecurity from pg_class where oid='public.jobs'::regclass), 'jobs has RLS enabled');
select ok((select relrowsecurity from pg_class where oid='public.stages'::regclass), 'stages has RLS enabled');
select ok((select relrowsecurity from pg_class where oid='public.job_briefs'::regclass), 'job_briefs has RLS enabled');
reset role;
set local role anon;
select set_config('request.jwt.claim.sub','',true);
select set_config('request.jwt.claims','{}',true);
select is((select count(*) from public.organisations),0::bigint,'anon  cannot read organisations');
select is((select count(*) from public.sites),0::bigint,'anon  cannot read sites');
select is((select count(*) from public.daily_reports),0::bigint,'anon  cannot read daily_reports');
select is((select count(*) from public.daily_report_photos),0::bigint,'anon  cannot read daily_report_photos');
select is((select count(*) from public.stages),0::bigint,'anon  cannot read stages');
with changed as (update public.organisations set name='Tampered' returning 1) select is((select count(*) from changed),0::bigint,'anon cannot update organisations');
with changed as (delete from public.organisations returning 1) select is((select count(*) from changed),0::bigint,'anon cannot delete organisations');
select is((select count(*) from public.jobs),0::bigint,'anon  cannot read jobs');
with changed as (update public.jobs set name='Tampered' returning 1) select is((select count(*) from changed),0::bigint,'anon cannot update jobs');
with changed as (delete from public.jobs returning 1) select is((select count(*) from changed),0::bigint,'anon cannot delete jobs');
select is((select count(*) from public.job_briefs),0::bigint,'anon  cannot read job_briefs');
with changed as (update public.job_briefs set content='Tampered' returning 1) select is((select count(*) from changed),0::bigint,'anon cannot update job_briefs');
with changed as (delete from public.job_briefs returning 1) select is((select count(*) from changed),0::bigint,'anon cannot delete job_briefs');
select throws_ok($sql$insert into public.jobs(organisation_id,name) values('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','Injected')$sql$,'42501',null,'anon cannot create job in another organisation');
select is((select count(*) from public.daily_reports_reader_v1),0::bigint,'anon cannot bypass RLS through daily_reports_reader_v1');
select is((select count(*) from public.daily_reports_reader_v2),0::bigint,'anon cannot bypass RLS through daily_reports_reader_v2');
select is((select count(*) from public.daily_reports_export_v1),0::bigint,'anon cannot bypass RLS through daily_reports_export_v1');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"aaaaaaaa-0000-4000-8000-000000000001"}',true);
select is((select count(*) from public.organisations),0::bigint,'authenticated aaaaaaaa-0000-4000-8000-000000000001 cannot read organisations');
select is((select count(*) from public.sites),0::bigint,'authenticated aaaaaaaa-0000-4000-8000-000000000001 cannot read sites');
select is((select count(*) from public.daily_reports),0::bigint,'authenticated aaaaaaaa-0000-4000-8000-000000000001 cannot read daily_reports');
select is((select count(*) from public.daily_report_photos),0::bigint,'authenticated aaaaaaaa-0000-4000-8000-000000000001 cannot read daily_report_photos');
select is((select count(*) from public.stages),0::bigint,'authenticated aaaaaaaa-0000-4000-8000-000000000001 cannot read stages');
with changed as (update public.organisations set name='Tampered' returning 1) select is((select count(*) from changed),0::bigint,'authenticated cannot update organisations');
with changed as (delete from public.organisations returning 1) select is((select count(*) from changed),0::bigint,'authenticated cannot delete organisations');
select is((select count(*) from public.jobs),0::bigint,'authenticated aaaaaaaa-0000-4000-8000-000000000001 cannot read jobs');
with changed as (update public.jobs set name='Tampered' returning 1) select is((select count(*) from changed),0::bigint,'authenticated cannot update jobs');
with changed as (delete from public.jobs returning 1) select is((select count(*) from changed),0::bigint,'authenticated cannot delete jobs');
select is((select count(*) from public.job_briefs),0::bigint,'authenticated aaaaaaaa-0000-4000-8000-000000000001 cannot read job_briefs');
with changed as (update public.job_briefs set content='Tampered' returning 1) select is((select count(*) from changed),0::bigint,'authenticated cannot update job_briefs');
with changed as (delete from public.job_briefs returning 1) select is((select count(*) from changed),0::bigint,'authenticated cannot delete job_briefs');
select throws_ok($sql$insert into public.jobs(organisation_id,name) values('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','Injected')$sql$,'42501',null,'authenticated cannot create job in another organisation');
select is((select count(*) from public.daily_reports_reader_v1),0::bigint,'authenticated cannot bypass RLS through daily_reports_reader_v1');
select is((select count(*) from public.daily_reports_reader_v2),0::bigint,'authenticated cannot bypass RLS through daily_reports_reader_v2');
select is((select count(*) from public.daily_reports_export_v1),0::bigint,'authenticated cannot bypass RLS through daily_reports_export_v1');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','bbbbbbbb-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"bbbbbbbb-0000-4000-8000-000000000001"}',true);
select is((select count(*) from public.organisations),0::bigint,'authenticated bbbbbbbb-0000-4000-8000-000000000001 cannot read organisations');
select is((select count(*) from public.sites),0::bigint,'authenticated bbbbbbbb-0000-4000-8000-000000000001 cannot read sites');
select is((select count(*) from public.daily_reports),0::bigint,'authenticated bbbbbbbb-0000-4000-8000-000000000001 cannot read daily_reports');
select is((select count(*) from public.daily_report_photos),0::bigint,'authenticated bbbbbbbb-0000-4000-8000-000000000001 cannot read daily_report_photos');
select is((select count(*) from public.stages),0::bigint,'authenticated bbbbbbbb-0000-4000-8000-000000000001 cannot read stages');
with changed as (update public.organisations set name='Tampered' returning 1) select is((select count(*) from changed),0::bigint,'authenticated cannot update organisations');
with changed as (delete from public.organisations returning 1) select is((select count(*) from changed),0::bigint,'authenticated cannot delete organisations');
select is((select count(*) from public.jobs),0::bigint,'authenticated bbbbbbbb-0000-4000-8000-000000000001 cannot read jobs');
with changed as (update public.jobs set name='Tampered' returning 1) select is((select count(*) from changed),0::bigint,'authenticated cannot update jobs');
with changed as (delete from public.jobs returning 1) select is((select count(*) from changed),0::bigint,'authenticated cannot delete jobs');
select is((select count(*) from public.job_briefs),0::bigint,'authenticated bbbbbbbb-0000-4000-8000-000000000001 cannot read job_briefs');
with changed as (update public.job_briefs set content='Tampered' returning 1) select is((select count(*) from changed),0::bigint,'authenticated cannot update job_briefs');
with changed as (delete from public.job_briefs returning 1) select is((select count(*) from changed),0::bigint,'authenticated cannot delete job_briefs');
select throws_ok($sql$insert into public.jobs(organisation_id,name) values('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','Injected')$sql$,'42501',null,'authenticated cannot create job in another organisation');
select is((select count(*) from public.daily_reports_reader_v1),0::bigint,'authenticated cannot bypass RLS through daily_reports_reader_v1');
select is((select count(*) from public.daily_reports_reader_v2),0::bigint,'authenticated cannot bypass RLS through daily_reports_reader_v2');
select is((select count(*) from public.daily_reports_export_v1),0::bigint,'authenticated cannot bypass RLS through daily_reports_export_v1');
reset role;
set local role service_role;
select is((select count(*) from public.organisations),2::bigint,'server can see seeded organisations');
select is((select count(*) from public.jobs),2::bigint,'server can see seeded jobs');
select is((select count(*) from public.job_briefs where content in ('Brief A','Brief B')),2::bigint,'denied mutations preserved populated briefs');
select lives_ok($sql$insert into public.jobs(organisation_id,name) values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Permitted server write')$sql$,'server creates authorised fixture');
with changed as (update public.jobs set name='Updated' where name='Permitted server write' returning 1) select is((select count(*) from changed),1::bigint,'server updates fixture');
with changed as (delete from public.jobs where name='Updated' returning 1) select is((select count(*) from changed),1::bigint,'server deletes fixture');
select is((select count(*) from public.sites),2::bigint,'server sees populated sites');
select is((select count(*) from public.daily_reports),2::bigint,'server sees populated daily_reports');
select is((select count(*) from public.daily_report_photos),2::bigint,'server sees populated daily_report_photos');
select is((select count(*) from public.stages),2::bigint,'server sees populated stages');
select is((select count(*) from public.daily_reports_reader_v1),2::bigint,'server sees populated daily_reports_reader_v1');
select is((select count(*) from public.daily_reports_reader_v2),2::bigint,'server sees populated daily_reports_reader_v2');
select is((select count(*) from public.daily_reports_export_v1),2::bigint,'server sees populated daily_reports_export_v1');
select * from finish();
rollback;
