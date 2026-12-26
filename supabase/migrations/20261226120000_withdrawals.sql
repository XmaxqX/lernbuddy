-- ---------------------------------------------------------------------------
-- "Vertrag widerrufen": what people send with the withdrawal form. It works
-- without an account, and it has to outlive the account of somebody who deletes
-- it right after. So there is no user_id, only the order it is about.
-- ---------------------------------------------------------------------------
create table public.withdrawals (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 100),
  email text not null check (char_length(email) between 3 and 254),
  -- As written by the person. purchase_id is set if we know this order.
  order_number text not null check (char_length(order_number) between 1 and 40),
  -- Null stands for the whole order.
  credits integer check (credits > 0),
  purchase_id uuid references public.purchases (id) on delete set null,
  -- When the mail server took the confirmation.
  confirmed_at timestamptz,
  handled_at timestamptz,
  created_at timestamptz not null default now()
);
create index withdrawals_open on public.withdrawals (created_at) where handled_at is null;
create index withdrawals_purchase on public.withdrawals (purchase_id);
-- Only the server reads and writes here.
alter table public.withdrawals enable row level security;
