-- Biz Sales 360: one-time Supabase setup.
-- Open your project at supabase.com -> SQL Editor -> New query, paste all of this, and click Run.
-- Safe to run more than once. Then run tables.sql too (one table per kind of data).

-- All app data as one document, with a version number so two saves can't overwrite each other.
create table if not exists public.app_data (
  id text primary key default 'main',
  data jsonb not null,
  rev bigint not null default 0,
  updated_at timestamptz not null default now()
);

-- One copy of the previous data per day, in case something needs to be undone.
create table if not exists public.app_backups (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  data jsonb not null
);

-- Everyone who can log in, and what they can see:
--   owner   = the full office app (clients, invoices, payments, costs, team)
--   manager = Project manager screen (assign people to orders, see daily reports)
--   team    = Team screen (own orders, own daily work report)
-- Passwords are kept by Supabase Auth, not here. Deleting a login in Authentication removes its row too.
create table if not exists public.app_users (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  name text not null default '',
  role text not null check (role in ('owner', 'manager', 'team')),
  staff_id text,            -- the person in Settings -> Team (empty for the owner)
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists app_users_role on public.app_users (role);

-- Lock the tables. With row level security on and no policies, the public key can read or write
-- nothing; only the app's server (using the secret key) can. Logins go through Supabase Auth.
alter table public.app_data enable row level security;
alter table public.app_backups enable row level security;
alter table public.app_users enable row level security;
revoke all on public.app_data from anon, authenticated;
revoke all on public.app_backups from anon, authenticated;
revoke all on public.app_users from anon, authenticated;
