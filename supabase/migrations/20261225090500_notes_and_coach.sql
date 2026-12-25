-- Study notes, mastery, flashcards, plan, and the summary of each session.

create type public.note_type as enum ('summary', 'mistake', 'takeaway', 'open_question');
create type public.mastery_trend as enum ('new', 'learning', 'practicing', 'mastered');
create type public.session_kind as enum ('chat', 'voice');
create type public.plan_status as enum ('planned', 'done', 'skipped');

-- One row per finished session: what the summary screen shows.
create table public.session_summaries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind public.session_kind not null,
  -- The chat or the call. Survives when that is deleted.
  source_id uuid not null,
  status text not null default 'pending' check (status in ('pending', 'ready', 'empty', 'failed')),
  title text,
  summary text,
  topics text[] not null default '{}',
  next_step text,
  -- Per topic, for the summary screen: [{"subject_id", "topic", "score", "previous_score"}]
  progress jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index session_summaries_source on public.session_summaries (source_id, created_at desc);
create unique index session_summaries_one_per_call on public.session_summaries (source_id) where kind = 'voice';
create index session_summaries_user on public.session_summaries (user_id, created_at desc);

create trigger session_summaries_updated_at before update on public.session_summaries
  for each row execute function public.set_updated_at();

alter table public.session_summaries enable row level security;
create policy "own summaries" on public.session_summaries for select to authenticated
  using (user_id = (select auth.uid()));
create policy "own summaries: delete" on public.session_summaries for delete to authenticated
  using (user_id = (select auth.uid()));
grant select, delete on public.session_summaries to authenticated;

create table public.study_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  subject_id uuid,
  topic text not null check (char_length(btrim(topic)) between 1 and 120),
  type public.note_type not null,
  content text not null check (char_length(btrim(content)) between 1 and 4000),
  -- For mistakes: how it looked in the session.
  example text check (char_length(example) <= 2000),
  resolved boolean not null default false,
  -- How often the same mistake came up.
  occurrences integer not null default 1 check (occurrences > 0),
  -- Set once the student changed the text. The tutor never touches it again.
  edited_at timestamptz,
  summary_id uuid references public.session_summaries (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (subject_id, user_id) references public.subjects (id, user_id) on delete set null (subject_id)
);
create index study_notes_user_topic on public.study_notes (user_id, subject_id, lower(topic));
create index study_notes_summary on public.study_notes (summary_id);

create trigger study_notes_updated_at before update on public.study_notes
  for each row execute function public.set_updated_at();

alter table public.study_notes enable row level security;
create policy "own notes" on public.study_notes for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.study_notes to authenticated;

create table public.topic_mastery (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  subject_id uuid,
  topic text not null check (char_length(btrim(topic)) between 1 and 120),
  topic_key text generated always as (lower(btrim(topic))) stored,
  score integer not null default 0 check (score between 0 and 100),
  previous_score integer check (previous_score between 0 and 100),
  trend public.mastery_trend not null default 'new',
  correct_count integer not null default 0,
  incorrect_count integer not null default 0,
  session_count integer not null default 0,
  last_practiced_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique nulls not distinct (user_id, subject_id, topic_key),
  foreign key (subject_id, user_id) references public.subjects (id, user_id) on delete cascade
);

alter table public.topic_mastery enable row level security;
create policy "own mastery" on public.topic_mastery for select to authenticated
  using (user_id = (select auth.uid()));
create policy "own mastery: delete" on public.topic_mastery for delete to authenticated
  using (user_id = (select auth.uid()));
grant select, delete on public.topic_mastery to authenticated;

create table public.flashcards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  subject_id uuid,
  topic text not null check (char_length(btrim(topic)) between 1 and 120),
  question text not null check (char_length(btrim(question)) between 1 and 1000),
  answer text not null check (char_length(btrim(answer)) between 1 and 2000),
  question_key text generated always as (md5(lower(btrim(question)))) stored,
  -- Leitner box: 1 = again tomorrow, 5 = once a month.
  box integer not null default 1 check (box between 1 and 5),
  due_at timestamptz not null default now(),
  edited_at timestamptz,
  summary_id uuid references public.session_summaries (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, question_key),
  foreign key (subject_id, user_id) references public.subjects (id, user_id) on delete set null (subject_id)
);
create index flashcards_due on public.flashcards (user_id, due_at);
create index flashcards_summary on public.flashcards (summary_id);

create trigger flashcards_updated_at before update on public.flashcards
  for each row execute function public.set_updated_at();

alter table public.flashcards enable row level security;
create policy "own flashcards" on public.flashcards for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.flashcards to authenticated;

create table public.flashcard_reviews (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  flashcard_id uuid not null,
  knew_it boolean not null,
  reviewed_at timestamptz not null default now(),
  foreign key (flashcard_id, user_id) references public.flashcards (id, user_id) on delete cascade
);
create index flashcard_reviews_card on public.flashcard_reviews (flashcard_id, reviewed_at desc);

alter table public.flashcard_reviews enable row level security;
create policy "own reviews" on public.flashcard_reviews for select to authenticated
  using (user_id = (select auth.uid()));
create policy "own reviews: add" on public.flashcard_reviews for insert to authenticated
  with check (user_id = (select auth.uid()));
grant select, insert on public.flashcard_reviews to authenticated;

-- Log the answer and move the card in one step.
create function public.review_flashcard(p_flashcard_id uuid, p_knew_it boolean) returns public.flashcards
language plpgsql security invoker set search_path = '' as $$
declare
  card public.flashcards;
  days integer[] := array[1, 3, 7, 14, 30];
begin
  update public.flashcards
  set box = case when p_knew_it then least(box + 1, 5) else 1 end,
      due_at = now() + make_interval(days => case when p_knew_it then days[least(box + 1, 5)] else days[1] end)
  where id = p_flashcard_id and user_id = (select auth.uid())
  returning * into card;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  insert into public.flashcard_reviews (user_id, flashcard_id, knew_it) values (card.user_id, card.id, p_knew_it);
  return card;
end;
$$;
grant execute on function public.review_flashcard(uuid, boolean) to authenticated;

create table public.study_plan_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  subject_id uuid,
  exam_id uuid,
  topic text not null check (char_length(btrim(topic)) between 1 and 200),
  planned_at timestamptz,
  status public.plan_status not null default 'planned',
  origin text not null default 'student' check (origin in ('student', 'tutor', 'coach')),
  -- Why the coach had suggested it. A suggestion becomes a row once the student
  -- accepts it (planned) or doesn't want it (skipped).
  reason text check (reason in ('weak', 'mistake', 'exam', 'review')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (subject_id, user_id) references public.subjects (id, user_id) on delete set null (subject_id),
  foreign key (exam_id, user_id) references public.exams (id, user_id) on delete set null (exam_id)
);
create index study_plan_items_user on public.study_plan_items (user_id, status, planned_at);

create trigger study_plan_items_updated_at before update on public.study_plan_items
  for each row execute function public.set_updated_at();

alter table public.study_plan_items enable row level security;
create policy "own plan" on public.study_plan_items for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.study_plan_items to authenticated;

-- The summary row for a session that just ended. Coming back to the same chat
-- within two hours continues the same summary instead of starting another one.
create function public.open_session_summary(
  p_user_id uuid, p_kind public.session_kind, p_source_id uuid, p_now timestamptz default now()
) returns public.session_summaries
language plpgsql security invoker set search_path = '' as $$
declare
  s public.session_summaries;
begin
  perform pg_advisory_xact_lock(hashtextextended('summary:' || p_source_id::text, 0));
  select * into s from public.session_summaries
  where user_id = p_user_id and source_id = p_source_id
    and (p_kind = 'voice' or status = 'pending' or updated_at > p_now - interval '2 hours')
  order by created_at desc
  limit 1;
  if not found then
    insert into public.session_summaries (user_id, kind, source_id) values (p_user_id, p_kind, p_source_id)
    returning * into s;
  elsif p_kind = 'chat' and s.status <> 'pending' then
    update public.session_summaries set status = 'pending' where id = s.id returning * into s;
  end if;
  return s;
end;
$$;

-- Sessions that ended without anybody asking for notes: idle chats, and calls
-- whose browser disappeared.
create function public.sessions_to_note(
  p_now timestamptz default now(), p_user_id uuid default null, p_limit integer default 20
) returns table (kind public.session_kind, source_id uuid, user_id uuid)
language sql stable security invoker set search_path = '' as $$
  (
    select 'chat'::public.session_kind, t.id, t.user_id
    from public.chat_threads t
    where (p_user_id is null or t.user_id = p_user_id)
      and (t.noted_until is null or t.noted_until < t.last_message_at)
      and t.last_message_at < p_now - interval '30 minutes'
      and t.last_message_at > p_now - interval '7 days'
      and (
        select count(*) from public.chat_messages m
        where m.thread_id = t.id and m.role = 'student'
          and (t.noted_until is null or m.created_at > t.noted_until)
      ) >= 2
    limit p_limit
  )
  union all
  (
    select 'voice'::public.session_kind, v.id, v.user_id
    from public.voice_sessions v
    where (p_user_id is null or v.user_id = p_user_id)
      and v.status not in ('reserved', 'active', 'paused')
      and v.connected_seconds >= 20
      and v.ended_at < p_now - interval '1 minute'
      and v.ended_at > p_now - interval '7 days'
      and not exists (select 1 from public.session_summaries s where s.source_id = v.id)
    limit p_limit
  );
$$;

-- Writes everything one session taught us, all or nothing. Running it twice for
-- the same summary changes nothing.
create function public.commit_session_notes(
  p_user_id uuid,
  p_summary_id uuid,
  p_changes jsonb
) returns boolean
language plpgsql security invoker set search_path = '' as $$
declare
  v_summary public.session_summaries;
begin
  select * into v_summary from public.session_summaries
  where id = p_summary_id and user_id = p_user_id for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_summary.status = 'ready' then
    return false;
  end if;

  insert into public.study_notes (user_id, subject_id, topic, type, content, example, summary_id)
  select p_user_id, n.subject_id, n.topic, n.type, n.content, n.example, v_summary.id
  from jsonb_to_recordset(coalesce(p_changes -> 'notes_insert', '[]')) as n (
    subject_id uuid, topic text, type public.note_type, content text, example text
  );

  -- Once a student edited a note, its words are theirs. Only the counters move.
  update public.study_notes t
  set content = case when t.edited_at is null then coalesce(n.content, t.content) else t.content end,
      example = case when t.edited_at is null then coalesce(n.example, t.example) else t.example end,
      occurrences = coalesce(n.occurrences, t.occurrences),
      resolved = coalesce(n.resolved, t.resolved),
      summary_id = v_summary.id
  from jsonb_to_recordset(coalesce(p_changes -> 'notes_update', '[]')) as n (
    id uuid, content text, example text, occurrences integer, resolved boolean
  )
  where t.id = n.id and t.user_id = p_user_id;

  insert into public.topic_mastery (
    user_id, subject_id, topic, score, previous_score, trend, correct_count, incorrect_count, session_count, last_practiced_at
  )
  select p_user_id, m.subject_id, m.topic, m.score, m.previous_score, m.trend,
    m.correct_count, m.incorrect_count, m.session_count, now()
  from jsonb_to_recordset(coalesce(p_changes -> 'mastery', '[]')) as m (
    subject_id uuid, topic text, score integer, previous_score integer, trend public.mastery_trend,
    correct_count integer, incorrect_count integer, session_count integer
  )
  on conflict (user_id, subject_id, topic_key) do update
  set score = excluded.score,
      previous_score = excluded.previous_score,
      trend = excluded.trend,
      correct_count = excluded.correct_count,
      incorrect_count = excluded.incorrect_count,
      session_count = excluded.session_count,
      last_practiced_at = excluded.last_practiced_at;

  insert into public.flashcards (user_id, subject_id, topic, question, answer, summary_id)
  select p_user_id, f.subject_id, f.topic, f.question, f.answer, v_summary.id
  from jsonb_to_recordset(coalesce(p_changes -> 'flashcards', '[]')) as f (
    subject_id uuid, topic text, question text, answer text
  )
  on conflict (user_id, question_key) do nothing;

  update public.session_summaries
  set status = 'ready',
      title = p_changes -> 'summary' ->> 'title',
      summary = p_changes -> 'summary' ->> 'summary',
      topics = coalesce(array(select jsonb_array_elements_text(p_changes -> 'summary' -> 'topics')), '{}'),
      next_step = p_changes -> 'summary' ->> 'next_step',
      progress = coalesce(p_changes -> 'summary' -> 'progress', '[]')
  where id = v_summary.id;

  if v_summary.kind = 'chat' then
    update public.chat_threads
    set noted_until = greatest(noted_until, (p_changes ->> 'noted_until')::timestamptz)
    where id = v_summary.source_id and user_id = p_user_id;
  end if;

  return true;
end;
$$;
