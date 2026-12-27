begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(13);
insert into auth.users (id,email) values
  ('11111111-1111-4111-8111-111111111111','gostop-match-a@example.invalid'),
  ('22222222-2222-4222-8222-222222222222','gostop-match-b@example.invalid');
set local role service_role;
select lives_ok($$insert into public.match_results values
  ('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111','matgo','win',7,1,'finished',now()),
  ('33333333-3333-4333-8333-333333333333','22222222-2222-4222-8222-222222222222','matgo','loss',-7,1,'finished',now())$$,
  'Service can record authoritative results');
select lives_ok($$insert into public.match_results values
  ('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111','matgo','loss',-50,1,'finished',now())
  on conflict (match_id,player_id) do nothing$$,'Idempotent retry cannot overwrite result');
select throws_ok($$update public.match_results set points=99$$,'42501',null,'Writer has no update grant');
set local role anon;
select throws_ok($$select * from public.match_results$$,'42501',null,'Guest cannot read history');
select throws_ok($$select * from public.my_match_statistics()$$,'42501',null,'Guest cannot read statistics');
set local role authenticated;
set local request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
select results_eq($$select points from public.match_results$$, array[7::bigint], 'Owner sees own immutable result only');
select results_eq($$select matches from public.my_match_statistics()$$, array[1::bigint], 'Stats count only own matches');
select results_eq($$select wins from public.my_match_statistics()$$, array[1::bigint], 'Stats win count is correct');
select throws_ok($$insert into public.match_results values
  ('44444444-4444-4444-8444-444444444444','11111111-1111-4111-8111-111111111111','matgo','win',100,1,'finished',now())$$,
  '42501',null,'Player cannot forge own history');
select throws_ok($$update public.match_results set outcome='win'$$,'42501',null,'Player cannot update results');
select throws_ok($$delete from public.match_results$$,'42501',null,'Player cannot delete results');
set local request.jwt.claim.sub = '22222222-2222-4222-8222-222222222222';
select results_eq($$select points from public.match_results$$,array[-7::bigint],'Other player sees only own result');
reset role;
delete from auth.users where id='22222222-2222-4222-8222-222222222222';
select is_empty($$select * from public.match_results where player_id='22222222-2222-4222-8222-222222222222'$$,'Deleting user removes owned results');
select * from finish();
rollback;
