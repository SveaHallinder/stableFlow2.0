-- In-app pilot feedback (bugs, improvements, feature requests).
-- Authenticated users can insert and view their own rows.
-- Safe to re-run in the Supabase SQL Editor.

begin;

create table if not exists public.app_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  stable_id uuid references public.stables(id) on delete set null,
  category text not null check (category in ('bug', 'improvement', 'feature', 'other')),
  message text not null check (char_length(btrim(message)) > 0 and char_length(message) <= 4000),
  screen text,
  app_version text,
  platform text,
  created_at timestamptz not null default now()
);

create index if not exists app_feedback_user_created_idx
  on public.app_feedback (user_id, created_at desc);

create index if not exists app_feedback_stable_created_idx
  on public.app_feedback (stable_id, created_at desc)
  where stable_id is not null;

create index if not exists app_feedback_category_created_idx
  on public.app_feedback (category, created_at desc);

alter table public.app_feedback enable row level security;

revoke all on table public.app_feedback from public, anon, authenticated, service_role;
grant select, insert on table public.app_feedback to authenticated;
grant all on table public.app_feedback to service_role;

drop policy if exists "app_feedback_insert_own" on public.app_feedback;
create policy "app_feedback_insert_own" on public.app_feedback
  for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
  );

drop policy if exists "app_feedback_select_own" on public.app_feedback;
create policy "app_feedback_select_own" on public.app_feedback
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
  );

commit;
