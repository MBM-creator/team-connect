alter table public.job_daily_plan_materials add column if not exists outcome_links text[] not null default '{}';
alter table public.job_daily_plan_equipment add column if not exists outcome_links text[] not null default '{}';
