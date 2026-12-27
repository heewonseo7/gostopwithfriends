begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(23);

-- Isolated test identities; everything in this transaction is rolled back.
insert into auth.users (id, email)
values
  ('11111111-1111-4111-8111-111111111111', 'gostop-profile-test-a@example.invalid'),
  ('22222222-2222-4222-8222-222222222222', 'gostop-profile-test-b@example.invalid');

set local role anon;
select throws_ok(
  $$select id, username from public.profiles$$,
  '42501', null, 'Guest cannot read the profile directory'
);
select throws_ok(
  $$insert into public.profiles (username) values ('rlstest_guest')$$,
  '42501', null, 'Guest cannot create a profile'
);
select throws_ok(
  $$update public.profiles set username = 'rlstest_guest'$$,
  '42501', null, 'Guest cannot update profiles'
);
select throws_ok(
  $$delete from public.profiles$$,
  '42501', null, 'Guest cannot delete profiles'
);

set local role authenticated;
set local request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
select throws_ok(
  $$insert into public.profiles (username) values ('Uppercase')$$,
  '23514', null, 'Uppercase usernames rejected'
);
select throws_ok(
  $$insert into public.profiles (username) values ('ab')$$,
  '23514', null, 'Too-short usernames rejected'
);
select throws_ok(
  $$insert into public.profiles (username) values ('abcdefghijklmnopqrstu')$$,
  '23514', null, 'Too-long usernames rejected'
);
select throws_ok(
  $$insert into public.profiles (username) values ('bad name')$$,
  '23514', null, 'Spaces in usernames rejected'
);
select throws_ok(
  $$insert into public.profiles (username) values ('playeré')$$,
  '23514', null, 'Non-ASCII usernames rejected'
);
select throws_ok(
  $$insert into public.profiles (username) values ('_bad')$$,
  '23514', null, 'Usernames must start with a letter'
);
select throws_ok(
  $$insert into public.profiles (id, username)
    values ('22222222-2222-4222-8222-222222222222', 'rlstest_impersonate')$$,
  '42501', null, 'Cannot supply another account id'
);
select results_eq(
  $$insert into public.profiles (username) values ('rlstest_alpha_01') returning id$$,
  array['11111111-1111-4111-8111-111111111111'::uuid],
  'Profile id is assigned from the authenticated identity'
);
select throws_ok(
  $$insert into public.profiles (username) values ('rlstest_duplicate')$$,
  '23505', null, 'Only one profile per account'
);
select throws_ok(
  $$update public.profiles set id = '22222222-2222-4222-8222-222222222222'
    where id = '11111111-1111-4111-8111-111111111111'$$,
  '42501', null, 'Owner cannot change the profile id'
);
select throws_ok(
  $$update public.profiles set created_at = now()$$,
  '42501', null, 'Owner cannot rewrite creation timestamp'
);
select results_eq(
  $$update public.profiles set username = 'rlstest_alpha_02'
    where id = '11111111-1111-4111-8111-111111111111' returning (username collate "C" = 'rlstest_alpha_02')$$,
  array[true],
  'Owner can change their username'
);

set local request.jwt.claim.sub = '22222222-2222-4222-8222-222222222222';
select results_eq(
  $$select (username collate "C" = 'rlstest_alpha_02') from public.profiles where id = '11111111-1111-4111-8111-111111111111'$$,
  array[true],
  'Another registered player can discover the username'
);
select is_empty(
  $$update public.profiles set username = 'rlstest_hacked'
    where id = '11111111-1111-4111-8111-111111111111' returning id$$,
  'Another player cannot rename the profile'
);
select results_eq(
  $$select (username collate "C" = 'rlstest_alpha_02') from public.profiles where id = '11111111-1111-4111-8111-111111111111'$$,
  array[true],
  'Blocked update leaves the original username intact'
);
select throws_ok(
  $$insert into public.profiles (username) values ('rlstest_alpha_02')$$,
  '23505', null, 'Usernames are unique across accounts'
);
select results_eq(
  $$insert into public.profiles (username) values ('rlstest_beta_01') returning id$$,
  array['22222222-2222-4222-8222-222222222222'::uuid],
  'Second player creates their own profile'
);
select throws_ok(
  $$delete from public.profiles where id = '22222222-2222-4222-8222-222222222222'$$,
  '42501', null, 'Client cannot delete even its own profile'
);

reset role;
delete from auth.users where id = '22222222-2222-4222-8222-222222222222';
select is_empty(
  $$select id from public.profiles where id = '22222222-2222-4222-8222-222222222222'$$,
  'Deleting an Auth account removes its associated profile'
);

select * from finish();
rollback;
