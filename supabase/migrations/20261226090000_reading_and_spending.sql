-- What today's text AI has cost, for the daily limit of the paid fallback.
create function public.usage_spent_since(p_since timestamptz) returns numeric
language sql stable security invoker set search_path = '' as $$
  select coalesce(sum(est_cost_usd), 0) from public.usage_events where created_at >= p_since and kind <> 'voice';
$$;
revoke execute on function public.usage_spent_since(timestamptz) from public, anon, authenticated;
grant execute on function public.usage_spent_since(timestamptz) to service_role;

-- Page number -> text of the pages that have been read already: by the browser
-- before the upload, or by an earlier attempt that stopped halfway. Emptied when
-- the document is ready.
alter table public.documents add column read_pages jsonb not null default '{}'::jsonb;
