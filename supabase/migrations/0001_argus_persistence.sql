-- Argus Research Assistant 2.0: Durable Postgres + Storage persistence with strict RLS

create schema if not exists app_private;
revoke all on schema app_private from public;

-- Trigger helper to keep updated_at fresh
create or replace function app_private.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- User profiles (display info + last opened report across devices)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  display_name text not null default '',
  avatar_url text not null default '',
  last_active_report_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Reports (both multi-agent research reports and PDF literature analyses)
create table if not exists public.reports (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null default 'research' check (type in ('research', 'pdf_analysis')),
  topic text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  filtered_research jsonb not null default '[]'::jsonb,
  removed_sources jsonb not null default '[]'::jsonb,
  markdown_content text,
  briefing_summary text,
  speech_text text,
  has_audio boolean not null default false,
  audio_path text,
  file_name text,
  project_tag text,
  year text,
  analysis text,
  pdf_path text
);

create index if not exists reports_user_created_idx
  on public.reports (user_id, created_at desc);

-- Link profiles.last_active_report_id safely to reports(id)
alter table public.profiles
  drop constraint if exists profiles_last_active_report_id_fkey;
alter table public.profiles
  add constraint profiles_last_active_report_id_fkey
  foreign key (last_active_report_id)
  references public.reports (id)
  on delete set null;

create index if not exists profiles_last_active_report_idx
  on public.profiles (last_active_report_id);

-- Persistent tutor chat history (replaces *_chat.json files)
create table if not exists public.chat_messages (
  id bigint generated always as identity primary key,
  report_id text not null references public.reports (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'model')),
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists chat_messages_report_user_created_idx
  on public.chat_messages (report_id, user_id, created_at asc, id asc);

create index if not exists chat_messages_user_idx
  on public.chat_messages (user_id);

-- updated_at triggers
drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function app_private.set_updated_at();

drop trigger if exists reports_set_updated_at on public.reports;
create trigger reports_set_updated_at
  before update on public.reports
  for each row execute function app_private.set_updated_at();

-- Auto-create profile row on Supabase Auth signup (function lives in private schema)
create or replace function app_private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_avatar text;
begin
  v_name := coalesce(
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'name',
    split_part(coalesce(new.email, ''), '@', 1),
    'Scholar'
  );
  v_avatar := coalesce(
    new.raw_user_meta_data ->> 'avatar_url',
    new.raw_user_meta_data ->> 'picture',
    ''
  );

  insert into public.profiles (id, email, display_name, avatar_url)
  values (new.id, coalesce(new.email, ''), v_name, v_avatar)
  on conflict (id) do update
  set
    email = excluded.email,
    display_name = case
      when public.profiles.display_name = '' then excluded.display_name
      else public.profiles.display_name
    end,
    avatar_url = case
      when excluded.avatar_url <> '' then excluded.avatar_url
      else public.profiles.avatar_url
    end,
    updated_at = now();

  return new;
end;
$$;

revoke all on function app_private.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function app_private.handle_new_user();

-- Enable Row Level Security on every public table
alter table public.profiles enable row level security;
alter table public.reports enable row level security;
alter table public.chat_messages enable row level security;

-- Explicit table grants (authenticated only; zero anonymous access)
revoke all on public.profiles from anon;
revoke all on public.reports from anon;
revoke all on public.chat_messages from anon;

grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.reports to authenticated;
grant select, insert, delete on public.chat_messages to authenticated;
grant usage, select on sequence public.chat_messages_id_seq to authenticated;

-- RLS policies: profiles
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles for insert
  to authenticated
  with check ((select auth.uid()) = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- RLS policies: reports
drop policy if exists "reports_select_own" on public.reports;
create policy "reports_select_own"
  on public.reports for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "reports_insert_own" on public.reports;
create policy "reports_insert_own"
  on public.reports for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "reports_update_own" on public.reports;
create policy "reports_update_own"
  on public.reports for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "reports_delete_own" on public.reports;
create policy "reports_delete_own"
  on public.reports for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- RLS policies: chat_messages (also enforces report ownership on insert)
drop policy if exists "chat_messages_select_own" on public.chat_messages;
create policy "chat_messages_select_own"
  on public.chat_messages for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "chat_messages_insert_own" on public.chat_messages;
create policy "chat_messages_insert_own"
  on public.chat_messages for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.reports r
      where r.id = report_id
        and r.user_id = (select auth.uid())
    )
  );

drop policy if exists "chat_messages_delete_own" on public.chat_messages;
create policy "chat_messages_delete_own"
  on public.chat_messages for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- Private Storage bucket for generated WAV audio briefings and uploaded PDFs
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'argus-artifacts',
  'argus-artifacts',
  false,
  52428800,
  array['audio/wav', 'audio/x-wav', 'audio/mpeg', 'application/pdf']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = 52428800,
  allowed_mime_types = array['audio/wav', 'audio/x-wav', 'audio/mpeg', 'application/pdf'];

-- Storage RLS policies (folder prefix = auth.uid(); all 4 ops for upsert & cleanup)
drop policy if exists "argus_artifacts_select_own" on storage.objects;
create policy "argus_artifacts_select_own"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'argus-artifacts'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "argus_artifacts_insert_own" on storage.objects;
create policy "argus_artifacts_insert_own"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'argus-artifacts'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "argus_artifacts_update_own" on storage.objects;
create policy "argus_artifacts_update_own"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'argus-artifacts'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'argus-artifacts'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "argus_artifacts_delete_own" on storage.objects;
create policy "argus_artifacts_delete_own"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'argus-artifacts'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
