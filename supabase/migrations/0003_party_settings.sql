-- Host-chosen starting money and open games for each party.

alter table public.casino_sim_parties
  add column if not exists starting_chips integer not null default 10000;

alter table public.casino_sim_parties
  add column if not exists games jsonb not null default '["slots","roulette","craps","blackjack","poker","baccarat","videopoker","keno"]'::jsonb;
