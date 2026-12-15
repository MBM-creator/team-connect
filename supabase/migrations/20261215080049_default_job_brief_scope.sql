-- Existing text stays untouched. A manual save, including clearing, prevents defaults.
ALTER TABLE public.job_briefs ADD COLUMN IF NOT EXISTS content_source text
  CHECK (content_source IN ('client_connect', 'manual'));

CREATE OR REPLACE FUNCTION public.initialise_job_brief_from_scope(
  p_job_id uuid, p_organisation_id uuid, p_cc_project_id uuid,
  p_cc_quote_id uuid, p_content text
) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF nullif(btrim(p_content), '') IS NULL OR length(p_content) > 10000 THEN
    RAISE EXCEPTION 'Invalid scope content';
  END IF;
  -- Lock the linked job so a concurrent remapping cannot copy another quote's scope.
  PERFORM 1 FROM public.jobs WHERE id = p_job_id AND organisation_id = p_organisation_id
    AND cc_project_id = p_cc_project_id AND cc_quote_id IS NOT DISTINCT FROM p_cc_quote_id
    FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Job link changed'; END IF;
  INSERT INTO public.job_briefs(job_id, content, content_source, updated_at)
    VALUES (p_job_id, p_content, 'client_connect', now())
  ON CONFLICT(job_id) DO UPDATE
    SET content = EXCLUDED.content, content_source = 'client_connect', updated_at = now()
    WHERE public.job_briefs.content_source IS NULL
      AND nullif(btrim(public.job_briefs.content), '') IS NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.initialise_job_brief_from_scope(uuid,uuid,uuid,uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.initialise_job_brief_from_scope(uuid,uuid,uuid,uuid,text) TO service_role;
