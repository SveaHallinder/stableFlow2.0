-- Chat message content reports (App Store Guideline 1.2 / UGC safety).
-- Extends content_reports for target_type = 'message' with chat membership RLS,
-- no self-reports, duplicate-report protection, and optional reason category/details.
-- Apply in Supabase before releasing v1.0.1 — do not skip this migration.

begin;

-- Widen target_type to include chat messages.
alter table public.content_reports
  drop constraint if exists content_reports_target_type_check;

alter table public.content_reports
  add constraint content_reports_target_type_check
  check (target_type in ('post', 'comment', 'message'));

-- Optional chat context + structured reason fields (legacy post/comment rows keep nulls).
alter table public.content_reports
  add column if not exists conversation_id uuid references public.conversations(id) on delete cascade;

alter table public.content_reports
  add column if not exists reason_category text;

alter table public.content_reports
  add column if not exists details text;

alter table public.content_reports
  drop constraint if exists content_reports_reason_category_check;

alter table public.content_reports
  add constraint content_reports_reason_category_check
  check (
    reason_category is null
    or reason_category in ('inappropriate', 'harassment', 'spam', 'other')
  );

alter table public.content_reports
  drop constraint if exists content_reports_message_context_check;

alter table public.content_reports
  add constraint content_reports_message_context_check
  check (
    (target_type = 'message' and conversation_id is not null)
    or (target_type in ('post', 'comment') and conversation_id is null)
  );

-- One report per reporter per target (posts, comments, messages).
create unique index if not exists content_reports_reporter_target_uidx
  on public.content_reports (reporter_user_id, target_type, target_id)
  where reporter_user_id is not null;

create index if not exists content_reports_conversation_idx
  on public.content_reports (conversation_id, created_at desc)
  where conversation_id is not null;

-- Insert: posts/comments stay stable-member scoped; messages require chat access,
-- matching conversation_id, optional stable linkage, and not the author's own message.
drop policy if exists "content_reports_insert" on public.content_reports;
create policy "content_reports_insert" on public.content_reports
  for insert
  to authenticated
  with check (
    reporter_user_id = (select auth.uid())
    and (
      (
        target_type in ('post', 'comment')
        and conversation_id is null
        and public.is_stable_member(stable_id)
      )
      or (
        target_type = 'message'
        and conversation_id is not null
        and exists (
          select 1
          from public.messages m
          join public.conversations c on c.id = m.conversation_id
          where m.id = target_id
            and m.conversation_id = conversation_id
            and m.author_id is distinct from (select auth.uid())
            and private.can_access_chat(m.conversation_id)
            and (
              stable_id is not distinct from c.stable_id
              or (
                c.stable_id is null
                and stable_id is not null
                and public.is_stable_member(stable_id)
                and public.shares_stable_with(m.author_id)
              )
            )
        )
      )
    )
  );

-- Select: reporters see only their own rows; stable managers see reports for their stable.
-- No cross-user reads of others' private reports.
drop policy if exists "content_reports_select" on public.content_reports;
create policy "content_reports_select" on public.content_reports
  for select
  to authenticated
  using (
    reporter_user_id = (select auth.uid())
    or (stable_id is not null and public.can_manage_groups(stable_id))
  );

-- Update (resolve): only stable managers for reports tied to a stable.
drop policy if exists "content_reports_update" on public.content_reports;
create policy "content_reports_update" on public.content_reports
  for update
  to authenticated
  using (stable_id is not null and public.can_manage_groups(stable_id))
  with check (stable_id is not null and public.can_manage_groups(stable_id));

-- No authenticated DELETE — reporters and peers cannot tamper with filed reports.
drop policy if exists "content_reports_delete" on public.content_reports;

commit;
