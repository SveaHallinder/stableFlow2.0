-- Chat message content reports RLS. Synthetic fixtures only; every change rolls back.
\set ON_ERROR_STOP on
begin;
set local statement_timeout = '30s';

create function pg_temp.report_id(value text) returns uuid language sql immutable
as $$select md5('stableflow-chat-reports-20261212-' || value)::uuid$$;
create temporary table report_test_results(label text primary key);
grant select, insert on pg_temp.report_test_results to authenticated, anon;
create function pg_temp.report_assert(label text, predicate boolean) returns text language plpgsql as $$
begin
  if predicate is distinct from true then raise exception 'FAIL %', label; end if;
  insert into pg_temp.report_test_results values (label);
  return 'PASS ' || label;
end;
$$;
create function pg_temp.report_denied(label text, statement text, expected text default '42501') returns text language plpgsql as $$
declare actual_code text;
begin
  begin execute statement;
  exception when others then get stacked diagnostics actual_code = returned_sqlstate;
  end;
  if actual_code is distinct from expected then
    raise exception 'FAIL %: expected %, got %', label, expected, coalesce(actual_code, 'success');
  end if;
  insert into pg_temp.report_test_results values (label);
  return 'PASS ' || label;
end;
$$;

insert into auth.users(id) select pg_temp.report_id(x)
  from unnest(array['owner', 'peer', 'outsider', 'other-owner']) x;
insert into public.profiles(id) select pg_temp.report_id(x)
  from unnest(array['owner', 'peer', 'outsider', 'other-owner']) x
  on conflict (id) do nothing;
insert into public.stables(id, name, created_by) values
  (pg_temp.report_id('stable'), 'Synthetic report stable', pg_temp.report_id('owner')),
  (pg_temp.report_id('other'), 'Synthetic other stable', pg_temp.report_id('other-owner'));
insert into public.stable_members(stable_id, user_id, role, access) values
  (pg_temp.report_id('stable'), pg_temp.report_id('owner'), 'admin', 'owner'),
  (pg_temp.report_id('stable'), pg_temp.report_id('peer'), 'rider', 'view'),
  (pg_temp.report_id('stable'), pg_temp.report_id('outsider'), 'rider', 'view'),
  (pg_temp.report_id('other'), pg_temp.report_id('other-owner'), 'admin', 'owner');
insert into public.conversations(id, stable_id, title, is_group, created_by_user_id, chat_kind) values
  (pg_temp.report_id('stable-chat'), pg_temp.report_id('stable'), 'Stallchatt', true, pg_temp.report_id('owner'), 'stable'),
  (pg_temp.report_id('direct'), null, 'Direkt', false, pg_temp.report_id('owner'), 'direct');
insert into public.conversation_members(conversation_id, user_id) values
  (pg_temp.report_id('direct'), pg_temp.report_id('owner')),
  (pg_temp.report_id('direct'), pg_temp.report_id('peer'));
insert into public.messages(id, conversation_id, author_id, text) values
  (pg_temp.report_id('stable-msg'), pg_temp.report_id('stable-chat'), pg_temp.report_id('owner'), 'Stable message'),
  (pg_temp.report_id('peer-stable-msg'), pg_temp.report_id('stable-chat'), pg_temp.report_id('peer'), 'Peer stable message'),
  (pg_temp.report_id('direct-msg'), pg_temp.report_id('direct'), pg_temp.report_id('owner'), 'Direct message');

set local role authenticated;
select set_config('request.jwt.claim.sub', pg_temp.report_id('peer')::text, true);
select set_config('request.jwt.claim.role', 'authenticated', true);

insert into public.content_reports(id, stable_id, reporter_user_id, target_type, target_id, conversation_id, reason, reason_category)
values (
  pg_temp.report_id('ok-stable'),
  pg_temp.report_id('stable'),
  pg_temp.report_id('peer'),
  'message',
  pg_temp.report_id('stable-msg'),
  pg_temp.report_id('stable-chat'),
  'Spam',
  'spam'
);
select pg_temp.report_assert('peer can report stable chat message', (
  select count(*) = 1 from public.content_reports where id = pg_temp.report_id('ok-stable')
));

select pg_temp.report_denied(
  'peer cannot report own message',
  $$insert into public.content_reports(id, stable_id, reporter_user_id, target_type, target_id, conversation_id, reason_category)
    values (pg_temp.report_id('self'), pg_temp.report_id('stable'), pg_temp.report_id('peer'), 'message',
      pg_temp.report_id('peer-stable-msg'), pg_temp.report_id('stable-chat'), 'spam')$$
);

insert into public.content_reports(id, stable_id, reporter_user_id, target_type, target_id, conversation_id, reason_category)
values (
  pg_temp.report_id('ok-direct'),
  pg_temp.report_id('stable'),
  pg_temp.report_id('peer'),
  'message',
  pg_temp.report_id('direct-msg'),
  pg_temp.report_id('direct'),
  'harassment'
);
select pg_temp.report_assert('peer can report direct message with shared stable', (
  select count(*) = 1 from public.content_reports where id = pg_temp.report_id('ok-direct')
));

select pg_temp.report_denied(
  'duplicate report blocked',
  $$insert into public.content_reports(id, stable_id, reporter_user_id, target_type, target_id, conversation_id, reason_category)
    values (pg_temp.report_id('dup'), pg_temp.report_id('stable'), pg_temp.report_id('peer'), 'message',
      pg_temp.report_id('direct-msg'), pg_temp.report_id('direct'), 'spam')$$,
  '23505'
);

select set_config('request.jwt.claim.sub', pg_temp.report_id('outsider')::text, true);
select pg_temp.report_denied(
  'same-stable outsider cannot report private chat message',
  $$insert into public.content_reports(id, stable_id, reporter_user_id, target_type, target_id, conversation_id, reason_category)
    values (pg_temp.report_id('outsider-direct'), pg_temp.report_id('stable'), pg_temp.report_id('outsider'), 'message',
      pg_temp.report_id('direct-msg'), pg_temp.report_id('direct'), 'spam')$$
);
select pg_temp.report_assert('outsider cannot read peer reports', (
  select count(*) = 0 from public.content_reports where id = pg_temp.report_id('ok-direct')
));

select set_config('request.jwt.claim.sub', pg_temp.report_id('other-owner')::text, true);
select pg_temp.report_denied(
  'other-stable owner cannot report foreign chat message',
  $$insert into public.content_reports(id, stable_id, reporter_user_id, target_type, target_id, conversation_id, reason_category)
    values (pg_temp.report_id('foreign'), pg_temp.report_id('other'), pg_temp.report_id('other-owner'), 'message',
      pg_temp.report_id('stable-msg'), pg_temp.report_id('stable-chat'), 'spam')$$
);
select pg_temp.report_assert('other-stable owner cannot read foreign reports', (
  select count(*) = 0 from public.content_reports where reporter_user_id = pg_temp.report_id('peer')
));

select set_config('request.jwt.claim.sub', pg_temp.report_id('owner')::text, true);
select pg_temp.report_assert('stable manager can read open reports', (
  select count(*) >= 2 from public.content_reports where stable_id = pg_temp.report_id('stable')
));
update public.content_reports
  set resolved_at = now(), resolved_by_user_id = pg_temp.report_id('owner')
  where id = pg_temp.report_id('ok-stable');
select pg_temp.report_assert('stable manager can resolve report', (
  select resolved_at is not null from public.content_reports where id = pg_temp.report_id('ok-stable')
));

select set_config('request.jwt.claim.sub', pg_temp.report_id('peer')::text, true);
-- RLS hides unauthorized UPDATE/DELETE as zero-row success (no 42501).
update public.content_reports
  set resolved_at = now(), resolved_by_user_id = pg_temp.report_id('peer')
  where id = pg_temp.report_id('ok-direct');
select pg_temp.report_assert('reporter cannot resolve own report via update', (
  select resolved_at is null and resolved_by_user_id is null
  from public.content_reports where id = pg_temp.report_id('ok-direct')
));
delete from public.content_reports where id = pg_temp.report_id('ok-direct');
select pg_temp.report_assert('reporter cannot delete own report', (
  select count(*) = 1 from public.content_reports where id = pg_temp.report_id('ok-direct')
));

reset role;
select count(*) || ' chat content report checks passed' from pg_temp.report_test_results;
rollback;
