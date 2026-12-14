-- Video uploads must use a server-issued token bound to the exact object path.
-- Browser authentication alone must not grant bucket-wide insert/update access.
begin;
drop policy if exists authenticated_insert_job_media_video_objects on storage.objects;
drop policy if exists authenticated_update_job_media_video_objects on storage.objects;
drop policy if exists authenticated_insert_job_note_video_objects on storage.objects;
drop policy if exists authenticated_update_job_note_video_objects on storage.objects;
commit;
