-- Usage analytics for the admin: where people use Omma from, how long they
-- stay, and the cache side of every model call.

alter table public.usage_logs
  add column if not exists device text,
  add column if not exists os text,
  add column if not exists browser text,
  add column if not exists app_mode text,
  add column if not exists country text,
  add column if not exists cache_read_tokens integer,
  add column if not exists cache_write_tokens integer;

-- One row per open tab (id comes from the browser's sessionStorage).
create table if not exists public.app_sessions (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  started_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  active_seconds integer not null default 0,
  pages integer not null default 1,
  first_path text,
  last_path text,
  device text,
  os text,
  browser text,
  app_mode text,
  country text,
  city text,
  screen text,
  language text,
  timezone text
);

create index if not exists app_sessions_started_idx on public.app_sessions (started_at);
create index if not exists app_sessions_user_idx on public.app_sessions (user_id, started_at);
create index if not exists usage_logs_created_idx on public.usage_logs (created_at);

alter table public.app_sessions enable row level security;
revoke all on public.app_sessions from anon, authenticated;

-- Insert the first ping, then add up active time. The WHERE keeps a tab id
-- bound to the user who opened it.
create or replace function public.track_app_session(
  p_id uuid, p_user uuid, p_path text, p_active integer, p_new_page boolean,
  p_device text, p_os text, p_browser text, p_mode text,
  p_country text, p_city text, p_screen text, p_lang text, p_tz text
) returns void
language sql
as $$
  insert into public.app_sessions (
    id, user_id, first_path, last_path, active_seconds,
    device, os, browser, app_mode, country, city, screen, language, timezone
  ) values (
    p_id, p_user, p_path, p_path, greatest(0, least(coalesce(p_active, 0), 120)),
    p_device, p_os, p_browser, p_mode, p_country, p_city, p_screen, p_lang, p_tz
  )
  on conflict (id) do update set
    last_seen_at = now(),
    active_seconds = public.app_sessions.active_seconds + greatest(0, least(coalesce(p_active, 0), 120)),
    pages = public.app_sessions.pages + case when p_new_page then 1 else 0 end,
    last_path = coalesce(p_path, public.app_sessions.last_path),
    app_mode = coalesce(p_mode, public.app_sessions.app_mode)
  where public.app_sessions.user_id = p_user;
$$;

revoke execute on function public.track_app_session(uuid, uuid, text, integer, boolean, text, text, text, text, text, text, text, text, text) from public, anon, authenticated;
