
-- Restrict direct resumable video uploads to active staff in the job's organisation.
-- Existing application paths use a globally unique eight-character job-id suffix.
-- Ambiguous suffixes fail closed; existing storage paths and read grants are unchanged.
CREATE SCHEMA IF NOT EXISTS tc_storage_private;
REVOKE ALL ON SCHEMA tc_storage_private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA tc_storage_private TO authenticated;

CREATE OR REPLACE FUNCTION tc_storage_private.can_write_job_video(object_path text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  job_prefix text;
  matching_jobs bigint;
  v_job_id uuid;
  note_id text;
BEGIN
  IF auth.uid() IS NULL OR object_path IS NULL THEN RETURN false; END IF;
  IF object_path ~ '^jobs/[a-z0-9-]+__[0-9a-f]{8}/media/videos/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](mp4|mov|webm)$' THEN
    note_id := NULL;
  ELSIF object_path ~ '^jobs/[a-z0-9-]+__[0-9a-f]{8}/notes/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/videos/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](mp4|mov|webm)$' THEN
    note_id := split_part(object_path, '/', 4);
  ELSE RETURN false;
  END IF;

  job_prefix := right(split_part(object_path, '/', 2), 8);
  SELECT count(*), min(j.id::text)::uuid INTO matching_jobs, v_job_id
  FROM public.jobs j
  WHERE left(replace(j.id::text, '-', ''), 8) = job_prefix;

  IF matching_jobs <> 1 THEN RETURN false; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.jobs j JOIN public.staff_profiles s ON s.org_id = j.organisation_id
    WHERE j.id = v_job_id AND s.id = auth.uid() AND s.active
      AND s.role IN ('field', 'supervisor', 'admin')
  ) THEN RETURN false; END IF;

  RETURN note_id IS NULL OR EXISTS (
    SELECT 1 FROM public.job_notes n
    WHERE n.job_id = v_job_id AND n.id::text = note_id AND n.deleted_at IS NULL
  );
END;
$$;
REVOKE ALL ON FUNCTION tc_storage_private.can_write_job_video(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION tc_storage_private.can_write_job_video(text) TO authenticated;

-- Preflight assertions use JWT claims transaction-locally, never create storage objects.
DO $$
DECLARE
  staff_user uuid;
  job_prefix text;
  candidate text;
  note_candidate text;
  previous_claims text := current_setting('request.jwt.claims', true);
BEGIN
  SELECT s.id, left(replace(j.id::text,'-',''),8) INTO staff_user, job_prefix
  FROM public.staff_profiles s JOIN public.jobs j ON j.organisation_id=s.org_id
  WHERE s.active AND s.role IN ('field','supervisor','admin')
    AND (SELECT count(*) FROM public.jobs j2 WHERE left(replace(j2.id::text,'-',''),8)=left(replace(j.id::text,'-',''),8))=1
  LIMIT 1;
  IF staff_user IS NULL THEN RETURN; END IF;
  candidate := 'jobs/policy-check__'||job_prefix||'/media/videos/00000000-0000-4000-8000-000000000001.mp4';
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub',staff_user,'role','authenticated')::text, true);
  IF NOT tc_storage_private.can_write_job_video(candidate) THEN RAISE EXCEPTION 'Expected authorised staff video upload to pass'; END IF;
  IF tc_storage_private.can_write_job_video(replace(candidate,'.mp4','.pdf')) THEN RAISE EXCEPTION 'Unexpected file type allowed'; END IF;
  IF tc_storage_private.can_write_job_video('jobs/policy-check__'||job_prefix||'/notes/00000000-0000-4000-8000-000000000001/videos/00000000-0000-4000-8000-000000000002.mp4') THEN RAISE EXCEPTION 'Nonexistent note allowed'; END IF;
  SELECT 'jobs/policy-check__'||left(replace(j.id::text,'-',''),8)||'/notes/'||n.id::text||'/videos/00000000-0000-4000-8000-000000000002.mp4'
    INTO note_candidate
  FROM public.job_notes n JOIN public.jobs j ON j.id=n.job_id
  JOIN public.staff_profiles s ON s.org_id=j.organisation_id
  WHERE s.id=staff_user AND n.deleted_at IS NULL
    AND (SELECT count(*) FROM public.jobs j2 WHERE left(replace(j2.id::text,'-',''),8)=left(replace(j.id::text,'-',''),8))=1 LIMIT 1;
  IF note_candidate IS NOT NULL AND NOT tc_storage_private.can_write_job_video(note_candidate) THEN RAISE EXCEPTION 'Authorised note video denied'; END IF;
  PERFORM set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000000","role":"authenticated"}',true);
  IF tc_storage_private.can_write_job_video(candidate) THEN RAISE EXCEPTION 'Unrelated authenticated user allowed'; END IF;
  PERFORM set_config('request.jwt.claims','{"role":"anon"}',true);
  IF tc_storage_private.can_write_job_video(candidate) THEN RAISE EXCEPTION 'Anonymous user allowed'; END IF;
  PERFORM set_config('request.jwt.claims',coalesce(previous_claims,''),true);
END;
$$;

ALTER POLICY authenticated_insert_job_media_video_objects ON storage.objects
WITH CHECK (bucket_id = 'daily-reports' AND name LIKE 'jobs/%/media/videos/%' AND tc_storage_private.can_write_job_video(name));
ALTER POLICY authenticated_insert_job_note_video_objects ON storage.objects
WITH CHECK (bucket_id = 'daily-reports' AND name LIKE 'jobs/%/notes/%/videos/%' AND tc_storage_private.can_write_job_video(name));
ALTER POLICY authenticated_update_job_media_video_objects ON storage.objects
USING (bucket_id = 'daily-reports' AND name LIKE 'jobs/%/media/videos/%' AND tc_storage_private.can_write_job_video(name))
WITH CHECK (bucket_id = 'daily-reports' AND name LIKE 'jobs/%/media/videos/%' AND tc_storage_private.can_write_job_video(name));
ALTER POLICY authenticated_update_job_note_video_objects ON storage.objects
USING (bucket_id = 'daily-reports' AND name LIKE 'jobs/%/notes/%/videos/%' AND tc_storage_private.can_write_job_video(name))
WITH CHECK (bucket_id = 'daily-reports' AND name LIKE 'jobs/%/notes/%/videos/%' AND tc_storage_private.can_write_job_video(name));
