-- Foundation: privileges, shared types, profiles, subjects, exams.

-- First, so that the rules below don't apply to the extension's own functions.
create schema if not exists extensions;
create extension if not exists vector with schema extensions;

-- Nothing in `public` is reachable through the Data API unless a migration
-- grants it. Row Level Security then decides which rows.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated;
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public grant all on tables to service_role;
alter default privileges for role postgres in schema public grant all on sequences to service_role;
alter default privileges for role postgres in schema public grant execute on functions to service_role;

create type public.learning_mode as enum ('socratic', 'explainer', 'quiz', 'teach_back', 'exam_drill');

create function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  school_level text check (char_length(school_level) <= 80),
  learning_goal text check (char_length(learning_goal) <= 500),
  ui_language text not null default 'de' check (ui_language in ('de', 'en')),
  tutor_language text not null default 'de' check (tutor_language in ('de', 'en')),
  preferred_mode public.learning_mode not null default 'socratic',
  timezone text not null default 'Europe/Vienna' check (char_length(timezone) <= 64),
  -- Compact text injected into every chat and call. Written by the server only.
  knowledge_summary text not null default '',
  -- Age and transcription notice confirmed. Nothing works before that.
  consent_at timestamptz,
  onboarded_at timestamptz,
  -- "Not now" per planning question: {"next_topic": "<timestamp>", ...}
  coach_snooze jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;
create policy "own profile: read" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "own profile: update" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
grant select on public.profiles to authenticated;
grant update (
  display_name, school_level, learning_goal, ui_language, tutor_language, preferred_mode,
  timezone, consent_at, onboarded_at, coach_snooze
) on public.profiles to authenticated;

-- Every account gets a profile, whichever way it signed up.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(nullif(btrim(coalesce(new.raw_user_meta_data ->> 'given_name', new.raw_user_meta_data ->> 'name', '')), ''), 80))
  on conflict (id) do nothing;
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- subjects: each has the colour of its exercise-book cover
-- ---------------------------------------------------------------------------
create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  color text not null default 'blue'
    check (color in ('red', 'blue', 'yellow', 'green', 'orange', 'violet', 'brown', 'grey')),
  created_at timestamptz not null default now(),
  -- Target of composite foreign keys, so a row can only point at its owner's rows.
  unique (id, user_id)
);
create unique index subjects_user_name on public.subjects (user_id, lower(btrim(name)));

alter table public.subjects enable row level security;
create policy "own subjects" on public.subjects for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.subjects to authenticated;

-- ---------------------------------------------------------------------------
-- exams
-- ---------------------------------------------------------------------------
create table public.exams (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  subject_id uuid,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  exam_date date not null,
  created_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (subject_id, user_id) references public.subjects (id, user_id) on delete set null (subject_id)
);
create index exams_user_date on public.exams (user_id, exam_date);

alter table public.exams enable row level security;
create policy "own exams" on public.exams for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.exams to authenticated;
