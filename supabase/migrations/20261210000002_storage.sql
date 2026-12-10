-- Private bucket for drawings, photos and forms. Path convention: '{case_id}/{uuid}-{filename}'
insert into storage.buckets (id, name, public, file_size_limit)
values ('case-files', 'case-files', false, 26214400)  -- 25 MB
on conflict (id) do nothing;

create policy case_files_read on storage.objects for select to authenticated
  using (bucket_id = 'case-files'
         and private.can_access_case(((storage.foldername(name))[1])::uuid));

create policy case_files_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'case-files'
              and private.can_access_case(((storage.foldername(name))[1])::uuid));

create policy case_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'case-files' and (owner = auth.uid() or private.is_admin()));
