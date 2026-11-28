-- CasinoSim on the SAME Supabase project as economysim, kept separate.
-- Every table is prefixed casino_sim_* so nothing collides with economysim.
-- Run this once in the economysim project SQL editor (project ebbikqernjyxzvxntsca).
-- The backend also creates these with IF NOT EXISTS, so this file is the source of truth.

create extension if not exists "pgcrypto";

create table if not exists public.casino_sim_players (
  id uuid primary key default gen_random_uuid(),
  lunemo_sub text unique not null,
  username text not null,
  display text not null,
  avatar text,
  chips integer not null default 10000,
  created_at timestamptz not null default now()
);
create table if not exists public.casino_sim_sessions (
  token text primary key,
  player_id uuid not null references public.casino_sim_players(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days'
);
create table if not exists public.casino_sim_parties (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  host_id uuid not null references public.casino_sim_players(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists public.casino_sim_party_members (
  party_id uuid not null references public.casino_sim_parties(id) on delete cascade,
  player_id uuid not null references public.casino_sim_players(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (party_id, player_id)
);
create table if not exists public.casino_sim_tables (
  id uuid primary key default gen_random_uuid(),
  party_id uuid references public.casino_sim_parties(id) on delete set null,
  game text not null,
  seats integer not null default 6,
  round integer not null default 1,
  state jsonb not null default '{}',
  updated_at timestamptz not null default now()
);
create table if not exists public.casino_sim_table_seats (
  table_id uuid not null references public.casino_sim_tables(id) on delete cascade,
  seat integer not null,
  player_id uuid references public.casino_sim_players(id) on delete set null,
  primary key (table_id, seat)
);
create table if not exists public.casino_sim_bets (
  id uuid primary key default gen_random_uuid(),
  table_id uuid not null references public.casino_sim_tables(id) on delete cascade,
  player_id uuid not null references public.casino_sim_players(id) on delete cascade,
  round integer not null default 1,
  kind text not null,
  amount integer not null,
  payload jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create table if not exists public.casino_sim_ledger (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.casino_sim_players(id) on delete cascade,
  game text not null,
  delta integer not null,
  note text not null default '',
  created_at timestamptz not null default now()
);

-- Lunemo client registration (run once, operator only):
-- insert into public.oauth_clients (id, name, homepage, redirect_uris, scopes, created_at)
-- values ('casinosim', 'CasinoSim',
--   'https://<your-casinosim>.vercel.app/',
--   '["https://<your-casinosim>.vercel.app/"]',
--   '["openid", "profile"]', extract(epoch from now())*1000)
-- on conflict (id) do nothing;
