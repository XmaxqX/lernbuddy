-- Files that nothing refers to: a photo that was picked but never sent, or an
-- upload whose page was closed before it was registered. The cron job deletes
-- them through the storage API; deleting rows here would leave the files behind.
create function public.forgotten_uploads(p_before timestamptz, p_limit integer default 100)
returns setof text
language sql stable security invoker set search_path = '' as $$
  select o.name
  from storage.objects o
  where o.bucket_id = 'uploads'
    and o.created_at < p_before
    and not exists (select 1 from public.documents d where d.storage_path = o.name)
    and not exists (
      select 1 from public.chat_messages m
      where m.user_id::text = (storage.foldername(o.name))[1]
        and m.attachments @> jsonb_build_array(jsonb_build_object('path', o.name))
    )
  order by o.created_at
  limit p_limit;
$$;
