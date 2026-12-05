-- NEXORIS core data layer: user-owned JSON records preserve existing Firestore document shapes.
create table if not exists public.user_records (
  user_id uuid not null references auth.users(id) on delete cascade,
  collection_name text not null check (collection_name ~ '^[a-zA-Z][a-zA-Z0-9_]{0,63}$'),
  record_id text not null check (char_length(record_id) between 1 and 160),
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, collection_name, record_id)
);
create index if not exists user_records_collection_created_idx on public.user_records (user_id, collection_name, created_at desc);
alter table public.user_records enable row level security;
create policy "Users can read their own records" on public.user_records for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users can insert their own records" on public.user_records for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users can update their own records" on public.user_records for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users can delete their own records" on public.user_records for delete to authenticated using ((select auth.uid()) = user_id);

create table if not exists public.user_workspaces (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.user_workspaces enable row level security;
create policy "Users can read their own workspace" on public.user_workspaces for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users can create their own workspace" on public.user_workspaces for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users can update their own workspace" on public.user_workspaces for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create table if not exists public.user_private_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.user_private_profiles enable row level security;
create policy "Users can read their own private profile" on public.user_private_profiles for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users can create their own private profile" on public.user_private_profiles for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users can update their own private profile" on public.user_private_profiles for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

insert into storage.buckets (id, name, public, file_size_limit) values ('nexoris-user-files', 'nexoris-user-files', false, 26214400) on conflict (id) do nothing;
create policy "Users can read files in their own folder" on storage.objects for select to authenticated using (bucket_id = 'nexoris-user-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Users can upload files to their own folder" on storage.objects for insert to authenticated with check (bucket_id = 'nexoris-user-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Users can update files in their own folder" on storage.objects for update to authenticated using (bucket_id = 'nexoris-user-files' and (storage.foldername(name))[1] = (select auth.uid())::text) with check (bucket_id = 'nexoris-user-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Users can delete files in their own folder" on storage.objects for delete to authenticated using (bucket_id = 'nexoris-user-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
