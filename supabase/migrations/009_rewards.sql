-- Arkid Migration 009: جایزه‌نامه (reward ledger).
-- مدیر برای یک ایمیل مقدار امتیاز ثبت می‌کند؛ بازیکن همان مبلغ را یک‌بار
-- از داخل برنامه دریافت می‌کند. ردیف‌های موجود، حساب‌ها و اسنپ‌شات‌ها
-- دست نمی‌خورند. ایمن و idempotent.

create table if not exists public.arkid_rewards (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  amount integer not null,
  reason text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  claimed_by uuid references auth.users(id) on delete set null,
  constraint arkid_rewards_email_len check (char_length(email) between 5 and 200),
  constraint arkid_rewards_amount_range check (amount between 1 and 100000),
  constraint arkid_rewards_reason_len check (reason is null or char_length(reason) <= 200)
);

comment on table public.arkid_rewards is
  'جایزه‌نامهٔ آرکید: امتیازهایی که مدیر برای بازیکن ثبت می‌کند و بازیکن یک‌بار دریافت می‌کند.';

create index if not exists arkid_rewards_email_idx
  on public.arkid_rewards (lower(email), created_at desc);
create index if not exists arkid_rewards_created_idx
  on public.arkid_rewards (created_at desc);

alter table public.arkid_rewards enable row level security;

-- دسترسی‌ها: بازیکن فقط می‌تواند ردیف‌های خودش را بخواند و تنها دو ستون
-- «claimed_at» و «claimed_by» را مقدار بدهد؛ مبلغ و ایمیل قابل تغییر نیست.
revoke all on public.arkid_rewards from public, anon, authenticated;
grant select on public.arkid_rewards to authenticated;
grant insert, delete on public.arkid_rewards to authenticated;
grant update (claimed_at, claimed_by) on public.arkid_rewards to authenticated;

drop policy if exists "Players read own rewards" on public.arkid_rewards;
create policy "Players read own rewards" on public.arkid_rewards
  for select to authenticated
  using (lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));

drop policy if exists "Players claim own rewards" on public.arkid_rewards;
create policy "Players claim own rewards" on public.arkid_rewards
  for update to authenticated
  using (
    lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    and claimed_at is null
  )
  with check (
    lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    and claimed_at is not null
    and claimed_by = (select auth.uid())
  );

drop policy if exists "Admins manage rewards" on public.arkid_rewards;
create policy "Admins manage rewards" on public.arkid_rewards
  for all to authenticated
  using (exists (select 1 from public.arkid_admins a where a.user_id = (select auth.uid())))
  with check (exists (select 1 from public.arkid_admins a where a.user_id = (select auth.uid())));
