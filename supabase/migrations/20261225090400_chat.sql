-- Free text chat.

create table public.chat_threads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null default '' check (char_length(title) <= 160),
  mode public.learning_mode not null default 'socratic',
  subject_id uuid,
  topic text check (char_length(topic) <= 200),
  document_ids uuid[] not null default '{}',
  last_message_at timestamptz not null default now(),
  -- Everything up to here is already in the study notes.
  noted_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (subject_id, user_id) references public.subjects (id, user_id) on delete set null (subject_id)
);
create index chat_threads_user_recent on public.chat_threads (user_id, last_message_at desc);
create index chat_threads_awaiting_notes on public.chat_threads (last_message_at)
  where noted_until is null or noted_until < last_message_at;

create trigger chat_threads_updated_at before update on public.chat_threads
  for each row execute function public.set_updated_at();

alter table public.chat_threads enable row level security;
create policy "own threads" on public.chat_threads for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.chat_threads to authenticated;

create table public.chat_messages (
  -- The browser picks the id of a question, so a retry can't post it twice.
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  thread_id uuid not null,
  role text not null check (role in ('student', 'tutor')),
  content text not null check (char_length(content) <= 60000),
  mode public.learning_mode not null default 'socratic',
  -- [{path, name, mimeType}]
  attachments jsonb not null default '[]'::jsonb,
  -- [{n, documentId, documentName, pageStart, pageEnd}]
  citations jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  foreign key (thread_id, user_id) references public.chat_threads (id, user_id) on delete cascade
);
create index chat_messages_thread on public.chat_messages (thread_id, created_at);
create index chat_messages_daily on public.chat_messages (user_id, created_at) where role = 'student';

alter table public.chat_messages enable row level security;
create policy "own messages" on public.chat_messages for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, delete on public.chat_messages to authenticated;

-- Answers graded live by the tutor in quiz and exam mode.
create table public.quiz_answers (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  thread_id uuid not null,
  topic text not null check (char_length(topic) between 1 and 120),
  question text not null check (char_length(question) <= 1000),
  correct boolean not null,
  created_at timestamptz not null default now(),
  foreign key (thread_id, user_id) references public.chat_threads (id, user_id) on delete cascade
);
create index quiz_answers_thread on public.quiz_answers (thread_id, created_at);

alter table public.quiz_answers enable row level security;
create policy "own quiz answers" on public.quiz_answers for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, delete on public.quiz_answers to authenticated;
