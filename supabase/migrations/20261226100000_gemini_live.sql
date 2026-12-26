-- Calls where the browser talks to the voice provider directly (Gemini Live).
alter table public.voice_sessions
  -- Lets the provider pick up the conversation where it was. Good for one reconnect.
  add column resume_handle text check (char_length(resume_handle) <= 4000),
  -- Measured by the browser per conversation: {"<id>": {"audio_in": 812, "audio_out": 1140, "cost_usd": 1.2}}.
  -- Only for the cost overview. Time and credits never depend on it.
  add column usage jsonb not null default '{}'::jsonb;

create function public.voice_report_connection(
  p_session_id uuid,
  p_user_id uuid,
  p_conversation_id text,
  p_resume_handle text default null,
  p_usage jsonb default null
) returns void
language sql security invoker set search_path = '' as $$
  update public.voice_sessions
  set resume_handle = case when provider_conversation_id = p_conversation_id then coalesce(p_resume_handle, resume_handle) else resume_handle end,
      usage = case when p_usage is null then usage else usage || jsonb_build_object(p_conversation_id, p_usage) end
  where id = p_session_id and user_id = p_user_id and provider_conversation_ids @> array[p_conversation_id];
$$;
revoke execute on function public.voice_report_connection(uuid, uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.voice_report_connection(uuid, uuid, text, text, jsonb) to service_role;

alter table public.usage_events
  add column audio_in_seconds integer not null default 0,
  add column audio_out_seconds integer not null default 0;

drop function public.usage_save_call(uuid, uuid, text, integer, numeric);
create function public.usage_save_call(
  p_user_id uuid, p_session_id uuid, p_provider text, p_seconds integer, p_cost_usd numeric,
  p_audio_in_seconds integer default 0, p_audio_out_seconds integer default 0
) returns void
language sql security invoker set search_path = '' as $$
  insert into public.usage_events (user_id, kind, provider, ref_id, voice_seconds, est_cost_usd, audio_in_seconds, audio_out_seconds)
  values (p_user_id, 'voice', p_provider, p_session_id, p_seconds, p_cost_usd, p_audio_in_seconds, p_audio_out_seconds)
  on conflict (ref_id) where kind = 'voice' do update
  set voice_seconds = excluded.voice_seconds, est_cost_usd = excluded.est_cost_usd,
      audio_in_seconds = excluded.audio_in_seconds, audio_out_seconds = excluded.audio_out_seconds;
$$;
revoke execute on function public.usage_save_call(uuid, uuid, text, integer, numeric, integer, integer) from public, anon, authenticated;
grant execute on function public.usage_save_call(uuid, uuid, text, integer, numeric, integer, integer) to service_role;

drop function public.usage_report(timestamptz);
create function public.usage_report(p_since timestamptz)
returns table (
  kind text, provider text, model text, events bigint, input_tokens bigint, output_tokens bigint,
  voice_seconds bigint, audio_in_seconds bigint, audio_out_seconds bigint, est_cost_usd numeric
)
language sql stable security invoker set search_path = '' as $$
  select kind, provider, model, count(*), sum(input_tokens), sum(output_tokens),
    sum(voice_seconds), sum(audio_in_seconds), sum(audio_out_seconds), sum(est_cost_usd)
  from public.usage_events
  where created_at >= p_since
  group by kind, provider, model
  order by sum(est_cost_usd) desc, kind;
$$;
revoke execute on function public.usage_report(timestamptz) from public, anon, authenticated;
grant execute on function public.usage_report(timestamptz) to service_role;
