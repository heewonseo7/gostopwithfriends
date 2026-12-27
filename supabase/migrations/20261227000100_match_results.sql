-- Immutable account-owned summaries, written only by the trusted game server.
create table public.match_results (
  match_id uuid not null,
  player_id uuid not null references auth.users(id) on delete cascade,
  mode text not null check (mode in ('matgo', 'gostop')),
  outcome text not null check (outcome in ('win', 'loss', 'tie')),
  points bigint not null,
  rounds_completed integer not null check (rounds_completed between 0 and 100),
  termination text not null check (termination in ('finished', 'forfeited')),
  ended_at timestamptz not null,
  primary key (match_id, player_id),
  check (termination <> 'finished' or rounds_completed > 0)
);
create index match_results_player_time
  on public.match_results (player_id, ended_at desc, match_id);

alter table public.match_results enable row level security;
revoke all on table public.match_results from public, anon, authenticated, service_role;
grant select on table public.match_results to authenticated;
grant select, insert on table public.match_results to service_role;
create policy match_results_read_own on public.match_results for select
  to authenticated using ((select auth.uid()) = player_id);

-- Statistics use the same invoker privileges and row-level policy as history.
create function public.my_match_statistics()
returns table(matches bigint, wins bigint, losses bigint, ties bigint, points numeric)
language sql stable security invoker set search_path = ''
as $$
  select count(*), count(*) filter (where outcome = 'win'),
    count(*) filter (where outcome = 'loss'), count(*) filter (where outcome = 'tie'),
    coalesce(sum(match_results.points), 0)
  from public.match_results
  where player_id = (select auth.uid())
$$;
revoke all on function public.my_match_statistics() from public, anon, authenticated, service_role;
grant execute on function public.my_match_statistics() to authenticated;
