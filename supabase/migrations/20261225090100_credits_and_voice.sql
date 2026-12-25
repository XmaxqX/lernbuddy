-- Credit ledger and voice metering.
--
-- Balance = sum(delta). A call writes two rows: `reserve` (-1) when it starts,
-- then exactly one of `consume` (0) or `refund` (+1) when it is settled.
-- Only the server (service role) can call the functions that write here.

create type public.voice_status as enum ('reserved', 'active', 'paused', 'ended', 'expired', 'failed');
create type public.voice_credit_state as enum ('reserved', 'consumed', 'refunded');
create type public.credit_reason as enum ('purchase', 'grant', 'reserve', 'consume', 'refund');

-- ---------------------------------------------------------------------------
-- voice_sessions
-- ---------------------------------------------------------------------------
create table public.voice_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Chosen by the browser per click on "start", so a double click is one session.
  request_id uuid not null,
  status public.voice_status not null default 'reserved',
  credit_state public.voice_credit_state not null default 'reserved',
  mode public.learning_mode not null default 'socratic',
  language text not null default 'de' check (language in ('de', 'en')),
  subject_id uuid,
  topic text check (char_length(topic) <= 200),
  document_ids uuid[] not null default '{}',
  limit_seconds integer not null default 3600 check (limit_seconds > 0),
  connected_seconds numeric(10, 3) not null default 0 check (connected_seconds >= 0),
  started_at timestamptz,
  last_heartbeat_at timestamptz,
  disconnected_at timestamptz,
  ended_at timestamptz,
  end_reason text check (end_reason in (
    'student_ended', 'tutor_ended', 'time_limit', 'grace_expired',
    'connection_failure', 'provider_error', 'never_connected'
  )),
  provider text not null,
  provider_conversation_id text,
  provider_conversation_ids text[] not null default '{}',
  -- What the provider reports per conversation: {"conv_1": {"seconds": 812, "cost_usd": 1.2}}.
  -- For cost tracking and as a cross-check; provider_seconds is the sum.
  provider_calls jsonb not null default '{}'::jsonb,
  provider_seconds integer,
  reconnect_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, request_id),
  foreign key (subject_id, user_id) references public.subjects (id, user_id) on delete set null (subject_id),
  constraint closed_sessions_are_settled check (
    (status in ('reserved', 'active', 'paused')) = (credit_state = 'reserved')
  )
);
create unique index voice_sessions_one_open_per_user on public.voice_sessions (user_id)
  where status in ('reserved', 'active', 'paused');
create index voice_sessions_user_created on public.voice_sessions (user_id, created_at desc);
create index voice_sessions_conversations on public.voice_sessions using gin (provider_conversation_ids);

create trigger voice_sessions_updated_at before update on public.voice_sessions
  for each row execute function public.set_updated_at();

alter table public.voice_sessions enable row level security;
create policy "own voice sessions: read" on public.voice_sessions for select to authenticated
  using (user_id = (select auth.uid()));
grant select on public.voice_sessions to authenticated;

-- ---------------------------------------------------------------------------
-- transcripts: one row per spoken turn
-- ---------------------------------------------------------------------------
create table public.transcripts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  voice_session_id uuid not null,
  seq integer not null check (seq >= 0),
  role text not null check (role in ('student', 'tutor')),
  content text not null check (char_length(content) <= 8000),
  created_at timestamptz not null default now(),
  unique (voice_session_id, seq),
  foreign key (voice_session_id, user_id) references public.voice_sessions (id, user_id) on delete cascade
);

alter table public.transcripts enable row level security;
create policy "own transcripts: read" on public.transcripts for select to authenticated
  using (user_id = (select auth.uid()));
grant select on public.transcripts to authenticated;

-- ---------------------------------------------------------------------------
-- credit_ledger: append-only
-- ---------------------------------------------------------------------------
create table public.credit_ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  delta integer not null,
  reason public.credit_reason not null,
  voice_session_id uuid,
  -- One purchase or grant per key, e.g. the Stripe event id later on.
  idempotency_key text,
  note text check (char_length(note) <= 300),
  created_by uuid,
  created_at timestamptz not null default now(),
  foreign key (voice_session_id, user_id) references public.voice_sessions (id, user_id) on delete cascade,
  constraint ledger_row_shape check (
    case reason
      when 'purchase' then delta > 0 and voice_session_id is null and idempotency_key is not null
      when 'grant' then delta <> 0 and voice_session_id is null and idempotency_key is not null
      when 'reserve' then delta = -1 and voice_session_id is not null
      when 'consume' then delta = 0 and voice_session_id is not null
      when 'refund' then delta = 1 and voice_session_id is not null
    end
  )
);
create index credit_ledger_user on public.credit_ledger (user_id, id desc);
create unique index credit_ledger_once_per_reason on public.credit_ledger (voice_session_id, reason)
  where voice_session_id is not null;
create unique index credit_ledger_settled_once on public.credit_ledger (voice_session_id)
  where reason in ('consume', 'refund');
create unique index credit_ledger_idempotency on public.credit_ledger (idempotency_key)
  where idempotency_key is not null;

create function public.credit_ledger_append_only() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- The only way out is deleting the whole account (right to erasure).
  if tg_op = 'DELETE' and not exists (select 1 from auth.users where id = old.user_id) then
    return old;
  end if;
  raise exception 'credit_ledger is append-only' using errcode = '42501';
end;
$$;
create trigger credit_ledger_append_only before update or delete on public.credit_ledger
  for each row execute function public.credit_ledger_append_only();

alter table public.credit_ledger enable row level security;
create policy "own ledger: read" on public.credit_ledger for select to authenticated
  using (user_id = (select auth.uid()));
grant select on public.credit_ledger to authenticated;

-- ---------------------------------------------------------------------------
-- Balance, grants, purchases
-- ---------------------------------------------------------------------------
create function public.credit_balance(p_user_id uuid) returns integer
language sql stable security invoker set search_path = '' as $$
  select coalesce(sum(delta), 0)::integer from public.credit_ledger where user_id = p_user_id;
$$;
grant execute on function public.credit_balance(uuid) to authenticated;

create function public.credits_add(
  p_user_id uuid,
  p_amount integer,
  p_reason public.credit_reason,
  p_idempotency_key text,
  p_note text default null,
  p_created_by uuid default null
) returns integer
language plpgsql security invoker set search_path = '' as $$
begin
  if p_reason not in ('purchase', 'grant') then
    raise exception 'invalid_reason' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('credits:' || p_user_id::text, 0));

  if exists (select 1 from public.credit_ledger where idempotency_key = p_idempotency_key) then
    return public.credit_balance(p_user_id);
  end if;
  -- A negative grant corrects an earlier one, but never into debt.
  if public.credit_balance(p_user_id) + p_amount < 0 then
    raise exception 'balance_below_zero' using errcode = 'P0001';
  end if;

  insert into public.credit_ledger (user_id, delta, reason, idempotency_key, note, created_by)
  values (p_user_id, p_amount, p_reason, p_idempotency_key, p_note, p_created_by);
  return public.credit_balance(p_user_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Voice metering. Every function takes `p_now` so tests can move the clock.
-- ---------------------------------------------------------------------------
create function public.voice_rules() returns table (
  stale_after interval,       -- no heartbeat for this long = connection lost
  grace_window interval,      -- time to come back into the same session
  connect_window interval,    -- time to connect at all after reserving
  refund_below_seconds integer,
  max_age interval            -- a session can't be stretched with endless pauses
)
language sql immutable set search_path = '' as $$
  select interval '45 seconds', interval '10 minutes', interval '2 minutes', 180, interval '3 hours';
$$;

create function public.voice_reserve_session(
  p_user_id uuid,
  p_request_id uuid,
  p_provider text,
  p_mode public.learning_mode default 'socratic',
  p_language text default 'de',
  p_subject_id uuid default null,
  p_topic text default null,
  p_document_ids uuid[] default '{}',
  p_limit_seconds integer default 3600,
  p_now timestamptz default now()
) returns public.voice_sessions
language plpgsql security invoker set search_path = '' as $$
declare
  s public.voice_sessions;
begin
  -- One credit decision per student at a time.
  perform pg_advisory_xact_lock(hashtextextended('credits:' || p_user_id::text, 0));

  select * into s from public.voice_sessions where user_id = p_user_id and request_id = p_request_id;
  if found then
    return s;
  end if;

  if exists (
    select 1 from public.voice_sessions
    where user_id = p_user_id and status in ('reserved', 'active', 'paused')
  ) then
    raise exception 'open_session' using errcode = 'P0001';
  end if;

  if public.credit_balance(p_user_id) < 1 then
    raise exception 'insufficient_credits' using errcode = 'P0001';
  end if;

  insert into public.voice_sessions (
    user_id, request_id, provider, mode, language, subject_id, topic, document_ids, limit_seconds, created_at
  ) values (
    p_user_id, p_request_id, p_provider, p_mode, p_language, p_subject_id, p_topic,
    coalesce(p_document_ids, '{}'), p_limit_seconds, p_now
  ) returning * into s;

  insert into public.credit_ledger (user_id, delta, reason, voice_session_id, created_at)
  values (p_user_id, -1, 'reserve', s.id, p_now);

  return s;
end;
$$;

create function public.voice_attach_conversation(
  p_session_id uuid,
  p_user_id uuid,
  p_conversation_id text
) returns public.voice_sessions
language plpgsql security invoker set search_path = '' as $$
declare
  s public.voice_sessions;
begin
  update public.voice_sessions
  set provider_conversation_id = p_conversation_id,
      provider_conversation_ids = case
        when p_conversation_id = any (provider_conversation_ids) then provider_conversation_ids
        else array_append(provider_conversation_ids, p_conversation_id)
      end
  where id = p_session_id and user_id = p_user_id and status in ('reserved', 'active', 'paused')
  returning * into s;
  if not found then
    raise exception 'session_closed' using errcode = 'P0001';
  end if;
  return s;
end;
$$;

-- Closes a session and settles its credit. Idempotent: a closed session is
-- returned unchanged. `p_provider_seconds` is the call length the provider
-- reports, so a browser can't talk its way into a refund.
create function public.voice_end_session(
  p_session_id uuid,
  p_user_id uuid,
  p_reason text,
  p_provider_seconds integer default null,
  p_now timestamptz default now()
) returns public.voice_sessions
language plpgsql security invoker set search_path = '' as $$
declare
  s public.voice_sessions;
  rules record;
  v_elapsed interval;
  v_technical boolean;
  v_refund boolean;
  v_used numeric;
begin
  select * into rules from public.voice_rules();
  select * into s from public.voice_sessions where id = p_session_id and user_id = p_user_id for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if s.status not in ('reserved', 'active', 'paused') then
    return s;
  end if;

  if s.status = 'active' then
    v_elapsed := p_now - s.last_heartbeat_at;
    if v_elapsed <= rules.stale_after then
      s.connected_seconds := least(s.connected_seconds + extract(epoch from greatest(v_elapsed, interval '0')), s.limit_seconds);
    else
      s.disconnected_at := s.last_heartbeat_at;
    end if;
  end if;

  -- Ending a call that is already interrupted is still the interruption's fault.
  v_technical := p_reason in ('connection_failure', 'provider_error', 'grace_expired', 'never_connected')
    or s.status = 'paused'
    or s.disconnected_at is not null;
  v_used := greatest(s.connected_seconds, coalesce(p_provider_seconds, 0));
  v_refund := v_used < rules.refund_below_seconds and (s.started_at is null or v_technical);

  s.end_reason := case
    when s.started_at is null and p_reason <> 'provider_error' then 'never_connected'
    else p_reason
  end;
  s.status := case
    when s.end_reason in ('never_connected', 'connection_failure', 'provider_error') then 'failed'
    when s.end_reason = 'grace_expired' then 'expired'
    else 'ended'
  end::public.voice_status;

  update public.voice_sessions
  set status = s.status,
      end_reason = s.end_reason,
      connected_seconds = s.connected_seconds,
      disconnected_at = s.disconnected_at,
      ended_at = p_now,
      provider_seconds = coalesce(p_provider_seconds, provider_seconds),
      credit_state = (case when v_refund then 'refunded' else 'consumed' end)::public.voice_credit_state
  where id = s.id
  returning * into s;

  insert into public.credit_ledger (user_id, delta, reason, voice_session_id, created_at)
  values (
    s.user_id,
    case when v_refund then 1 else 0 end,
    (case when v_refund then 'refund' else 'consume' end)::public.credit_reason,
    s.id,
    p_now
  )
  on conflict do nothing;

  return s;
end;
$$;

-- Called every 15 seconds by the call screen. Adds connected time only while
-- the browser reports a live connection, and closes the session at the limit.
create function public.voice_heartbeat(
  p_session_id uuid,
  p_user_id uuid,
  p_connected boolean,
  p_now timestamptz default now(),
  -- Which connection is reporting. After a reconnect the old one has no say.
  p_conversation_id text default null
) returns public.voice_sessions
language plpgsql security invoker set search_path = '' as $$
declare
  s public.voice_sessions;
  rules record;
begin
  select * into rules from public.voice_rules();
  select * into s from public.voice_sessions where id = p_session_id and user_id = p_user_id for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  -- Closed: nothing is counted any more. The caller sees the status and hangs up.
  if s.status not in ('reserved', 'active', 'paused') then
    return s;
  end if;
  if p_conversation_id is distinct from s.provider_conversation_id and p_conversation_id is not null then
    raise exception 'superseded' using errcode = 'P0001';
  end if;

  if s.status = 'paused' and p_now > s.disconnected_at + rules.grace_window then
    return s; -- too late to resume; the server settles it as grace_expired
  end if;
  if s.status = 'active' and p_now > s.last_heartbeat_at + rules.stale_after + rules.grace_window then
    return s;
  end if;

  if p_connected then
    if s.status = 'active' then
      -- Same connection as before, so the time in between was call time, even
      -- if some heartbeats got lost.
      s.connected_seconds := s.connected_seconds + extract(epoch from greatest(p_now - s.last_heartbeat_at, interval '0'));
    else
      s.status := 'active';
      s.started_at := coalesce(s.started_at, p_now);
      s.disconnected_at := null;
    end if;
    s.last_heartbeat_at := p_now;
  elsif s.status = 'active' then
    s.connected_seconds := s.connected_seconds
      + extract(epoch from least(greatest(p_now - s.last_heartbeat_at, interval '0'), rules.stale_after));
    s.status := 'paused';
    s.disconnected_at := p_now;
    s.last_heartbeat_at := p_now;
  end if;

  update public.voice_sessions
  set status = s.status,
      started_at = s.started_at,
      connected_seconds = least(s.connected_seconds, s.limit_seconds),
      last_heartbeat_at = s.last_heartbeat_at,
      disconnected_at = s.disconnected_at
  where id = s.id
  returning * into s;

  if s.connected_seconds >= s.limit_seconds then
    return public.voice_end_session(s.id, s.user_id, 'time_limit', null, p_now);
  end if;
  return s;
end;
$$;

-- Checks that a dropped call may continue, before a new connection is minted.
-- `p_provider_seconds`: how long the earlier connections lasted according to the
-- provider. If that is clearly more than the heartbeats said, it wins.
create function public.voice_prepare_reconnect(
  p_session_id uuid,
  p_user_id uuid,
  p_now timestamptz default now(),
  p_provider_seconds integer default null
) returns public.voice_sessions
language plpgsql security invoker set search_path = '' as $$
declare
  s public.voice_sessions;
  rules record;
  v_elapsed interval;
begin
  select * into rules from public.voice_rules();
  select * into s from public.voice_sessions where id = p_session_id and user_id = p_user_id for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if s.status not in ('reserved', 'active', 'paused') then
    raise exception 'session_closed' using errcode = 'P0001';
  end if;

  if s.status = 'active' then
    -- The page was reloaded: count up to now, or up to the last sign of life.
    v_elapsed := p_now - s.last_heartbeat_at;
    if v_elapsed <= rules.stale_after then
      s.connected_seconds := s.connected_seconds + extract(epoch from greatest(v_elapsed, interval '0'));
      s.disconnected_at := p_now;
    else
      s.disconnected_at := s.last_heartbeat_at;
    end if;
    s.status := 'paused';
  end if;

  if s.status = 'paused' and p_now > s.disconnected_at + rules.grace_window then
    raise exception 'grace_expired' using errcode = 'P0001';
  end if;
  if s.started_at is not null and p_now > s.started_at + rules.max_age then
    raise exception 'grace_expired' using errcode = 'P0001';
  end if;
  -- One minute of tolerance per connection: the provider notices a drop later than we do.
  if p_provider_seconds > s.connected_seconds + 60 * greatest(cardinality(s.provider_conversation_ids), 1) then
    s.connected_seconds := p_provider_seconds;
  end if;
  if s.connected_seconds >= s.limit_seconds then
    raise exception 'time_used_up' using errcode = 'P0001';
  end if;

  update public.voice_sessions
  set status = s.status,
      connected_seconds = s.connected_seconds,
      disconnected_at = s.disconnected_at,
      reconnect_count = reconnect_count + 1
  where id = s.id
  returning * into s;
  return s;
end;
$$;

-- Length and cost of one finished conversation, from the provider's webhook or
-- API. The same report twice changes nothing.
create function public.voice_record_provider_call(
  p_conversation_id text,
  p_seconds integer,
  p_cost_usd numeric default null
) returns public.voice_sessions
language plpgsql security invoker set search_path = '' as $$
declare
  s public.voice_sessions;
begin
  update public.voice_sessions
  set provider_calls = provider_calls
    || jsonb_build_object(p_conversation_id, jsonb_build_object('seconds', p_seconds, 'cost_usd', p_cost_usd))
  where provider_conversation_ids @> array[p_conversation_id]
  returning * into s;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  update public.voice_sessions
  set provider_seconds = (select sum((value ->> 'seconds')::integer) from jsonb_each(s.provider_calls))
  where id = s.id
  returning * into s;
  return s;
end;
$$;

-- Open sessions whose time is up without anyone saying goodbye.
create function public.voice_sessions_due(
  p_now timestamptz default now(),
  p_user_id uuid default null,
  p_limit integer default 100
) returns table (session_id uuid, user_id uuid, reason text, conversation_id text)
language sql stable security invoker set search_path = '' as $$
  select s.id, s.user_id,
    case when s.status = 'reserved' then 'never_connected' else 'grace_expired' end,
    s.provider_conversation_id
  from public.voice_sessions s cross join public.voice_rules() r
  where s.status in ('reserved', 'active', 'paused')
    and (p_user_id is null or s.user_id = p_user_id)
    and (
      (s.status = 'reserved' and p_now > s.created_at + r.connect_window)
      or (s.status = 'paused' and p_now > s.disconnected_at + r.grace_window)
      or (s.status = 'active' and p_now > s.last_heartbeat_at + r.stale_after + r.grace_window)
    )
  order by s.created_at
  limit p_limit;
$$;
