-- ---------------------------------------------------------------------------
-- Purchases. The money is Stripe's business, the credits are in credit_ledger.
-- This ties the two together: which order, by whom, and what came back.
-- ---------------------------------------------------------------------------
create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- For people: on the receipt, in the history and in a withdrawal.
  order_number text not null unique default 'LB-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  credits integer not null check (credits > 0),
  amount_cents integer not null check (amount_cents > 0),
  currency text not null default 'eur',
  status text not null default 'open' check (status in ('open', 'paid', 'failed', 'expired', 'refunded', 'partly_refunded')),
  refunded_credits integer not null default 0 check (refunded_credits between 0 and credits),
  stripe_session_id text unique,
  stripe_payment_intent_id text unique,
  -- The student asked to use the credits right away, before the 14 days for withdrawing are over.
  early_start_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index purchases_user on public.purchases (user_id, created_at desc);
alter table public.purchases enable row level security;
create policy "own purchases: read" on public.purchases for select to authenticated using (user_id = (select auth.uid()));
grant select on public.purchases to authenticated;

create table public.billing_customers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  stripe_customer_id text not null unique,
  created_at timestamptz not null default now()
);
-- Only the server needs this.
alter table public.billing_customers enable row level security;

-- ---------------------------------------------------------------------------
-- Limits in a sliding window: "15 messages in any 60 seconds". Keys are user ids
-- and hashed IP addresses. Rows are gone after an hour. Losing them in a crash
-- would do no harm, so the table skips the write-ahead log.
-- ---------------------------------------------------------------------------
create unlogged table public.rate_limit_hits (
  key text not null,
  at timestamptz not null default now()
);
create index rate_limit_hits_key_at on public.rate_limit_hits (key, at desc);
create index rate_limit_hits_at on public.rate_limit_hits (at);
alter table public.rate_limit_hits enable row level security;

-- 0 = go ahead, and it counts. Otherwise the seconds until there is room again, and nothing counts.
create function public.rate_limit_take(p_keys text[], p_limits integer[], p_window_seconds integer, p_now timestamptz default clock_timestamp())
returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  since timestamptz := p_now - make_interval(secs => p_window_seconds);
  wait integer := 0;
  item record;
  blocking timestamptz;
begin
  -- Always in the same order, so two requests can't wait for each other.
  for item in select t.key, t.max from unnest(p_keys, p_limits) as t (key, max) order by t.key loop
    perform pg_advisory_xact_lock(hashtextextended('rate:' || item.key, 0));
    -- The hit that has to leave the window before there is room again.
    select h.at into blocking from public.rate_limit_hits h
    where h.key = item.key and h.at > since
    order by h.at desc offset item.max - 1 limit 1;
    if found then
      wait := greatest(wait, ceil(extract(epoch from blocking - since))::integer, 1);
    end if;
  end loop;
  if wait = 0 then
    insert into public.rate_limit_hits (key, at) select unnest(p_keys), p_now;
  end if;
  return wait;
end;
$$;
revoke execute on function public.rate_limit_take(text[], integer[], integer, timestamptz) from public, anon, authenticated;
grant execute on function public.rate_limit_take(text[], integer[], integer, timestamptz) to service_role;

-- ---------------------------------------------------------------------------
-- New accounts show once that a person is typing.
-- ---------------------------------------------------------------------------
alter table public.profiles add column human_checked_at timestamptz;
comment on column public.profiles.human_checked_at is 'Passed a Turnstile check. Only written by the server.';
-- Everybody who has already chatted counts as checked.
update public.profiles p set human_checked_at = now()
where exists (select 1 from public.chat_messages m where m.user_id = p.id and m.role = 'student');
