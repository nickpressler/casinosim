-- One-time guest invites for players who do not have a Lunemo account.
-- The backend also creates these with IF NOT EXISTS; run this once on an existing database.

alter table public.casino_sim_players
  add column if not exists is_guest boolean not null default false;

create table if not exists public.casino_sim_guest_invites (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  party_id uuid not null references public.casino_sim_parties(id) on delete cascade,
  created_by uuid not null references public.casino_sim_players(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours',
  used_at timestamptz,
  used_by uuid references public.casino_sim_players(id) on delete set null,
  revoked_at timestamptz
);

alter table public.casino_sim_sessions
  add column if not exists guest_invite_id uuid references public.casino_sim_guest_invites(id) on delete cascade;

create unique index if not exists casino_sim_guest_invites_one_active
  on public.casino_sim_guest_invites(party_id)
  where used_at is null and revoked_at is null;

create index if not exists casino_sim_guest_invites_party
  on public.casino_sim_guest_invites(party_id);

grant select, insert, update, delete on table public.casino_sim_guest_invites to casino_sim_app;
