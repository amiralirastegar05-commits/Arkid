-- Eitaa -> Supabase account links.
-- Written and read only by the Cloudflare Worker with the service-role key.
-- No end user (anon or authenticated) may read or write this table directly;
-- clients learn their own link only in the Worker response.

create table if not exists public.eitaa_accounts (
  eitaa_user_id bigint primary key,
  supabase_user_id uuid not null unique references auth.users(id) on delete cascade,
  email text not null,
  first_name text,
  last_name text,
  username text,
  language_code text,
  photo_url text,
  allows_write_to_pm boolean not null default false,
  created_at timestamptz not null default now(),
  last_login_at timestamptz not null default now(),
  welcome_sent_at timestamptz
);

comment on table public.eitaa_accounts is
  'Server-only map between Eitaa user ids and Supabase auth users. Never exposed through the Data API.';

create index if not exists eitaa_accounts_last_login_idx
  on public.eitaa_accounts (last_login_at desc);

alter table public.eitaa_accounts enable row level security;

-- RLS is enabled and no policy exists: anon/authenticated get nothing even if
-- a grant is added by mistake later. Service role bypasses RLS by design.
revoke all on public.eitaa_accounts from public, anon, authenticated;

-- Defence in depth: reject rows that point at a missing profile owner.
-- (auth.users has an FK with cascade delete, so links disappear with the user.)
