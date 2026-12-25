-- Background jobs and cost tracking. Server only: RLS is on without policies.

create table public.jobs (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('ingest_document', 'session_notes')),
  user_id uuid not null references auth.users (id) on delete cascade,
  ref_id uuid not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  attempts integer not null default 0,
  max_attempts integer not null default 3,
  run_after timestamptz not null default now(),
  locked_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index jobs_ready on public.jobs (run_after) where status in ('queued', 'running');
-- The same work is never queued twice.
create unique index jobs_one_open_per_ref on public.jobs (kind, ref_id) where status in ('queued', 'running');
alter table public.jobs enable row level security;

create function public.jobs_enqueue(
  p_kind text, p_user_id uuid, p_ref_id uuid, p_payload jsonb default '{}'::jsonb
) returns bigint
language plpgsql security invoker set search_path = '' as $$
declare
  v_id bigint;
begin
  insert into public.jobs (kind, user_id, ref_id, payload)
  values (p_kind, p_user_id, p_ref_id, coalesce(p_payload, '{}'::jsonb))
  on conflict (kind, ref_id) where status in ('queued', 'running') do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.jobs
    where kind = p_kind and ref_id = p_ref_id and status in ('queued', 'running');
  end if;
  return v_id;
end;
$$;

-- Takes one given job, or the next few that are due. A job whose worker died is
-- picked up again after ten minutes.
create function public.jobs_claim(
  p_job_id bigint default null, p_limit integer default 5, p_now timestamptz default now()
) returns setof public.jobs
language sql security invoker set search_path = '' as $$
  update public.jobs j
  set status = 'running', attempts = j.attempts + 1, locked_at = p_now
  where j.id in (
    select id from public.jobs
    where (p_job_id is null or id = p_job_id)
      and (
        (status = 'queued' and run_after <= p_now)
        or (status = 'running' and locked_at < p_now - interval '10 minutes')
      )
    order by run_after
    limit p_limit
    for update skip locked
  )
  returning j.*;
$$;

-- Returns the resulting status: done, queued (will retry) or failed (gave up).
create function public.jobs_finish(
  p_job_id bigint, p_error text default null, p_retry boolean default true, p_now timestamptz default now()
) returns text
language sql security invoker set search_path = '' as $$
  update public.jobs
  set status = case
        when p_error is null then 'done'
        when p_retry and attempts < max_attempts then 'queued'
        else 'failed'
      end,
      last_error = left(p_error, 500),
      -- 1, 4, 9 minutes
      run_after = case when p_error is null then run_after else p_now + make_interval(mins => attempts * attempts) end,
      finished_at = case when p_error is null or not p_retry or attempts >= max_attempts then p_now end
  where id = p_job_id
  returning status;
$$;

create table public.usage_events (
  id bigint generated always as identity primary key,
  -- Kept without the student after an account is deleted: only counts remain.
  user_id uuid references auth.users (id) on delete set null,
  kind text not null check (kind in ('chat', 'notes', 'ocr', 'summary', 'embedding', 'voice')),
  provider text not null,
  model text,
  ref_id uuid,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  voice_seconds integer not null default 0,
  est_cost_usd numeric(12, 6) not null default 0,
  created_at timestamptz not null default now()
);
create index usage_events_created on public.usage_events (created_at desc);
create index usage_events_ref on public.usage_events (ref_id);
-- One row per call, corrected once the provider reports the real cost.
create unique index usage_events_one_per_call on public.usage_events (ref_id) where kind = 'voice';
alter table public.usage_events enable row level security;

create function public.usage_save_call(
  p_user_id uuid, p_session_id uuid, p_provider text, p_seconds integer, p_cost_usd numeric
) returns void
language sql security invoker set search_path = '' as $$
  insert into public.usage_events (user_id, kind, provider, ref_id, voice_seconds, est_cost_usd)
  values (p_user_id, 'voice', p_provider, p_session_id, p_seconds, p_cost_usd)
  on conflict (ref_id) where kind = 'voice' do update
  set voice_seconds = excluded.voice_seconds, est_cost_usd = excluded.est_cost_usd;
$$;

create function public.usage_report(p_since timestamptz)
returns table (kind text, provider text, model text, events bigint, input_tokens bigint, output_tokens bigint, voice_seconds bigint, est_cost_usd numeric)
language sql stable security invoker set search_path = '' as $$
  select kind, provider, model, count(*), sum(input_tokens), sum(output_tokens), sum(voice_seconds), sum(est_cost_usd)
  from public.usage_events
  where created_at >= p_since
  group by kind, provider, model
  order by sum(est_cost_usd) desc, kind;
$$;

-- For the admin page: find a student by e-mail to grant credits.
create function public.admin_find_students(p_email text)
returns table (id uuid, email text, display_name text, balance integer, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select u.id, u.email::text, p.display_name, public.credit_balance(u.id), u.created_at
  from auth.users u
  left join public.profiles p on p.id = u.id
  where position(lower(btrim(p_email)) in lower(u.email)) > 0
  order by u.email
  limit 10;
$$;
