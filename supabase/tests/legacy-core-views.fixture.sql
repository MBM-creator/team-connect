-- Isolated fixture additions for pre-migration legacy views, captured read-only
-- from pg_views on 15 December 2026. No customer records or credentials.
alter table public.daily_reports add column if not exists crew_name text;
create view public.daily_reports_reader_v1 as
select r.id as report_id, r.organisation_id, r.site_id, r.submitted_at, r.created_at,
r.crew_name, r.site_identifier, r.summary, r.finished_plan, r.not_finished_why,
r.catchup_plan, r.site_left_clean_notes,
coalesce(jsonb_agg(jsonb_build_object('photo_id',p.id,'storage_path',p.storage_path,'created_at',p.created_at)
order by p.created_at) filter(where p.id is not null),'[]'::jsonb) as photos
from public.daily_reports r left join public.daily_report_photos p on p.report_id=r.id group by r.id;
create view public.daily_reports_reader_v2 as
select r.id as report_id,r.submitted_at,r.created_at,o.id as organisation_id,
o.name as organisation_name,o.slug as organisation_slug,s.id as site_id,s.site_number,
s.site_name,s.active as site_active,coalesce(s.site_name,r.site_identifier,'Unknown site'::text) as site_display_name,
r.crew_name,r.site_identifier,r.summary,r.finished_plan,r.not_finished_why,r.catchup_plan,r.site_left_clean_notes,
coalesce(jsonb_agg(jsonb_build_object('photo_id',p.id,'storage_path',p.storage_path,'created_at',p.created_at)
order by p.created_at) filter(where p.id is not null),'[]'::jsonb) as photos
from public.daily_reports r join public.organisations o on o.id=r.organisation_id
left join public.sites s on s.id=r.site_id left join public.daily_report_photos p on p.report_id=r.id
group by r.id,o.id,s.id;
create view public.daily_reports_export_v1 as
select report_id,organisation_id,site_id,submitted_at,crew_name,site_identifier,finished_plan,not_finished_why,catchup_plan,site_left_clean_notes,summary
from public.daily_reports_reader_v1;
