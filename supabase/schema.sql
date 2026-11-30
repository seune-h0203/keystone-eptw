-- KEYSTONE work records: an append-only log the field screens write to.
-- Run once in the Supabase SQL editor, then run the INSERT at the bottom with your own team code.
--
-- The site is public, so its "anon" key is public too. That key alone can do nothing here:
-- both tables have row level security with no policy, and the only way in is through the two
-- functions below, which require the team code. There is no update or delete function.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.work_spaces (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  code_hash   text not null unique,
  created_at  timestamptz not null default now()
);

create table if not exists public.work_records (
  id           bigint generated always as identity primary key,
  space_id     uuid not null references public.work_spaces (id),
  client_key   text not null,
  kind         text not null check (kind in ('history', 'log', 'tag')),
  ref          text not null default '',
  action       text not null,
  actor        text not null default '',
  note         text not null default '',
  occurred_at  timestamptz not null,          -- time reported by the browser
  received_at  timestamptz not null default now(),  -- time set by the server
  unique (space_id, client_key)
);

create index if not exists work_records_recent on public.work_records (space_id, occurred_at desc);

alter table public.work_spaces  enable row level security;
alter table public.work_records enable row level security;
revoke all on public.work_spaces, public.work_records from anon, authenticated;

create or replace function public.ks_space(p_code text)
returns uuid
language sql stable security definer set search_path = ''
as $$
  select id from public.work_spaces
  where length(p_code) >= 16
    and code_hash = encode(extensions.digest(p_code, 'sha256'), 'hex');
$$;
revoke all on function public.ks_space(text) from public, anon, authenticated;

create or replace function public.ks_append(p_code text, p_records jsonb)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_space uuid := public.ks_space(p_code);
  v_added integer;
begin
  if v_space is null then
    raise exception 'invalid team code' using errcode = '28000';
  end if;
  if jsonb_typeof(p_records) <> 'array' or jsonb_array_length(p_records) > 200 then
    raise exception 'send an array of at most 200 records' using errcode = '22023';
  end if;

  insert into public.work_records (space_id, client_key, kind, ref, action, actor, note, occurred_at)
  select v_space, left(r.client_key, 80), r.kind, left(coalesce(r.ref, ''), 120), left(r.action, 200),
         left(coalesce(r.actor, ''), 120), left(coalesce(r.note, ''), 2000), r.occurred_at
  from jsonb_to_recordset(p_records)
       as r(client_key text, kind text, ref text, action text, actor text, note text, occurred_at timestamptz)
  on conflict (space_id, client_key) do nothing;

  get diagnostics v_added = row_count;
  return v_added;
end;
$$;

create or replace function public.ks_list(p_code text, p_limit integer default 100)
returns table (kind text, ref text, action text, actor text, note text, occurred_at timestamptz, received_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_space uuid := public.ks_space(p_code);
begin
  if v_space is null then
    raise exception 'invalid team code' using errcode = '28000';
  end if;
  return query
    select w.kind, w.ref, w.action, w.actor, w.note, w.occurred_at, w.received_at
    from public.work_records w
    where w.space_id = v_space
    order by w.occurred_at desc, w.id desc
    limit least(greatest(coalesce(p_limit, 100), 1), 500);
end;
$$;

revoke all on function public.ks_append(text, jsonb), public.ks_list(text, integer) from public;
grant execute on function public.ks_append(text, jsonb), public.ks_list(text, integer) to anon;

-- Create the team space: select only the statement below (without the leading "--") and run it once.
-- It makes a random team code, stores only its hash, and shows the code one time. Copy it somewhere safe;
-- do not put it in the repository or a chat.
--
-- with fresh as (select encode(extensions.gen_random_bytes(16), 'hex') as code),
--      saved as (insert into public.work_spaces (name, code_hash)
--                select 'keystone-demo', encode(extensions.digest(code, 'sha256'), 'hex') from fresh)
-- select code as team_code from fresh;
