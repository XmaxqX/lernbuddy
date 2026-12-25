-- Uploaded material, its chunks, and hybrid search over them.

create type public.document_status as enum ('uploaded', 'processing', 'ready', 'failed');

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  subject_id uuid,
  topic text check (char_length(topic) <= 120),
  name text not null check (char_length(btrim(name)) between 1 and 200),
  storage_path text not null unique,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes >= 0),
  status public.document_status not null default 'uploaded',
  -- Machine-readable; the UI has a sentence for each.
  error_code text,
  page_count integer,
  chunk_count integer not null default 0,
  -- Two or three sentences, so the tutor knows what is on the table from the first second.
  summary text,
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (subject_id, user_id) references public.subjects (id, user_id) on delete set null (subject_id)
);
create index documents_user_created on public.documents (user_id, created_at desc);

create trigger documents_updated_at before update on public.documents
  for each row execute function public.set_updated_at();

alter table public.documents enable row level security;
create policy "own documents: read" on public.documents for select to authenticated
  using (user_id = (select auth.uid()));
create policy "own documents: tag and rename" on public.documents for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own documents: delete" on public.documents for delete to authenticated
  using (user_id = (select auth.uid()));
grant select, delete on public.documents to authenticated;
-- Status and paths belong to the server.
grant update (name, subject_id, topic) on public.documents to authenticated;

create table public.document_chunks (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  document_id uuid not null,
  chunk_index integer not null,
  page_start integer,
  page_end integer,
  heading text,
  content text not null,
  token_count integer not null default 0,
  embedding extensions.vector (1024),
  fts tsvector generated always as (
    to_tsvector('pg_catalog.german', content) || to_tsvector('pg_catalog.english', content)
  ) stored,
  unique (document_id, chunk_index),
  foreign key (document_id, user_id) references public.documents (id, user_id) on delete cascade
);
-- No HNSW index on purpose: every search is limited to one student, whose few
-- thousand chunks Postgres compares exactly in milliseconds. A global ANN index
-- filtered by user would miss results instead.
create index document_chunks_user_document on public.document_chunks (user_id, document_id);
create index document_chunks_fts on public.document_chunks using gin (fts);

alter table public.document_chunks enable row level security;
create policy "own chunks: read" on public.document_chunks for select to authenticated
  using (user_id = (select auth.uid()));
grant select on public.document_chunks to authenticated;

-- Reciprocal rank fusion of vector and keyword search. Runs with the caller's
-- rights: students are held to their own rows by RLS, the server passes the
-- verified user id.
create function public.search_document_chunks(
  p_user_id uuid,
  p_query text,
  p_embedding extensions.vector (1024) default null,
  p_document_ids uuid[] default null,
  p_subject_id uuid default null,
  p_limit integer default 6
) returns table (
  chunk_id bigint,
  document_id uuid,
  document_name text,
  page_start integer,
  page_end integer,
  heading text,
  content text,
  similarity double precision,
  score double precision
)
language sql stable security invoker set search_path = '' as $$
  with scope as (
    select c.id, c.embedding, c.fts
    from public.document_chunks c
    join public.documents d on d.id = c.document_id
    where c.user_id = p_user_id
      and d.status = 'ready'
      and (coalesce(cardinality(p_document_ids), 0) = 0 or c.document_id = any (p_document_ids))
      and (p_subject_id is null or d.subject_id = p_subject_id)
  ),
  -- Any matching word counts; ranking sorts out how many and how close. Words
  -- that are filler in either language are dropped, or "die" would match everything.
  words as (
    select lexeme as word
    from unnest(to_tsvector('pg_catalog.simple', p_query))
    where to_tsvector('pg_catalog.german', lexeme) <> ''::tsvector
      and to_tsvector('pg_catalog.english', lexeme) <> ''::tsvector
  ),
  query as (
    select string_agg(
      '(' || plainto_tsquery('pg_catalog.german', word)::text || ' | ' || plainto_tsquery('pg_catalog.english', word)::text || ')',
      ' | '
    )::tsquery as q
    from words
  ),
  by_vector as (
    select id,
      1 - (embedding operator(extensions.<=>) p_embedding) as similarity,
      row_number() over (order by embedding operator(extensions.<=>) p_embedding) as position
    from scope
    where p_embedding is not null and embedding is not null
    order by embedding operator(extensions.<=>) p_embedding
    limit 30
  ),
  by_keyword as (
    select s.id, row_number() over (order by ts_rank_cd(s.fts, query.q) desc, s.id) as position
    from scope s cross join query
    where query.q is not null and s.fts @@ query.q
    order by ts_rank_cd(s.fts, query.q) desc, s.id
    limit 30
  ),
  fused as (
    select coalesce(v.id, k.id) as id,
      v.similarity,
      coalesce(1.0 / (60 + v.position), 0) + coalesce(1.0 / (60 + k.position), 0) as score
    from by_vector v full join by_keyword k on k.id = v.id
  )
  select c.id, c.document_id, d.name, c.page_start, c.page_end, c.heading, c.content,
    f.similarity::double precision, f.score::double precision
  from fused f
  join public.document_chunks c on c.id = f.id
  join public.documents d on d.id = c.document_id
  order by f.score desc, c.id
  limit greatest(1, least(p_limit, 20));
$$;
grant execute on function public.search_document_chunks(uuid, text, extensions.vector, uuid[], uuid, integer) to authenticated;
