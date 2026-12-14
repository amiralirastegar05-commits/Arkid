-- Arkid Migration 008: announcements + admin allowlist.
-- Safe/idempotent. Adds two new tables only; no existing row, account,
-- progress or cloud snapshot is touched. Already applied to the live project.

create table if not exists public.arkid_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  note text,
  created_at timestamptz not null default now()
);

alter table public.arkid_admins enable row level security;
revoke all on public.arkid_admins from public, anon;
grant select on public.arkid_admins to authenticated;

drop policy if exists "Admins read own row" on public.arkid_admins;
create policy "Admins read own row" on public.arkid_admins
  for select to authenticated
  using (user_id = (select auth.uid()));

create table if not exists public.arkid_announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  kind text not null default 'info',
  link text,
  pinned boolean not null default false,
  published_at timestamptz not null default now(),
  expires_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint arkid_announcement_title_len check (char_length(title) between 1 and 120),
  constraint arkid_announcement_body_len check (char_length(body) between 1 and 2000),
  constraint arkid_announcement_kind check (kind in ('info', 'update', 'event', 'warning')),
  constraint arkid_announcement_link_len check (link is null or char_length(link) <= 300)
);

create index if not exists arkid_announcements_published_idx
  on public.arkid_announcements (published_at desc);

alter table public.arkid_announcements enable row level security;
revoke all on public.arkid_announcements from public, anon, authenticated;
grant select on public.arkid_announcements to anon, authenticated;
grant insert, update, delete on public.arkid_announcements to authenticated;

drop policy if exists "Anyone reads live announcements" on public.arkid_announcements;
create policy "Anyone reads live announcements" on public.arkid_announcements
  for select to anon, authenticated
  using (published_at <= now() and (expires_at is null or expires_at > now()));

drop policy if exists "Admins write announcements" on public.arkid_announcements;
create policy "Admins write announcements" on public.arkid_announcements
  for all to authenticated
  using (exists (select 1 from public.arkid_admins a where a.user_id = (select auth.uid())))
  with check (exists (select 1 from public.arkid_admins a where a.user_id = (select auth.uid())));

-- Bootstrap: the project owner becomes the first admin.
-- Add more admins later with:
--   insert into public.arkid_admins (user_id, note)
--   select id, 'مدیر' from auth.users where lower(email) = 'someone@example.com'
--   on conflict (user_id) do nothing;
insert into public.arkid_admins (user_id, note)
select id, 'owner' from auth.users where lower(email) = 'amiralirastegar05@gmail.com'
on conflict (user_id) do nothing;
