-- Public player identity only. Credentials and email stay in Supabase Auth.
create table public.profiles (
  id uuid default auth.uid() primary key references auth.users(id) on delete cascade,
  username text collate "C" not null unique,
  created_at timestamptz not null default now(),
  constraint profiles_username_format
    check (username ~ '^[a-z][a-z0-9_]{2,19}$')
);

alter table public.profiles enable row level security;

-- Do not rely on Supabase's version-specific default table grants.
revoke all on table public.profiles from public, anon, authenticated, service_role;
grant select (id, username, created_at) on public.profiles to authenticated;
grant insert (username) on public.profiles to authenticated;
grant update (username) on public.profiles to authenticated;

-- Signed-in players can discover each other by username. Internal guest
-- sessions are not Supabase users and therefore cannot access this table.
create policy profiles_read_directory
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) is not null);

-- The id is assigned from the authenticated session, never the request body.
create policy profiles_create_own
  on public.profiles for insert
  to authenticated
  with check ((select auth.uid()) = id);

create policy profiles_update_own
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- No client delete grant/policy. Auth user deletion cascades to the profile.
