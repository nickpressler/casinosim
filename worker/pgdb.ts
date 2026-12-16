import { Pool, type PoolConfig } from "pg";
import { SUPABASE_CA } from "./supabase-ca.js";

export type Db = {
  query: (text: string, params?: unknown[]) => Promise<{ rows: any[] }>;
};

let pool: Pool | null = null;

/** Supabase's shared pooler serves a chain rooted at Supabase Root 2021 CA, which
 *  public trust stores do not include. Pin it for *.supabase.* hosts and leave
 *  every other Postgres (local dev, self-hosted) on its own defaults. */
function poolConfig(url: string): PoolConfig {
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {
    return { connectionString: url, max: 4 };
  }
  if (!/\.supabase\.(com|co)$/.test(host)) return { connectionString: url, max: 4 };
  try {
    const parsed = new URL(url);
    parsed.searchParams.delete("sslmode");
    return { connectionString: parsed.toString(), max: 4, ssl: { ca: SUPABASE_CA } };
  } catch {
    return { connectionString: url, max: 4, ssl: { ca: SUPABASE_CA } };
  }
}

export function createPgDatabase(url: string): Db {
  if (!pool || (pool as any).__url !== url) {
    pool = new Pool(poolConfig(url));
    (pool as any).__url = url;
  }
  const p: Pool = pool;
  return {
    query: async (text: string, params: unknown[] = []) => {
      const res = await p.query(text, params as any[]);
      return { rows: res.rows };
    }
  };
}

export async function ensureCasinoSchema(db: Db): Promise<void> {
  await db.query(`CREATE EXTENSION IF NOT EXISTS "pgcrypto"`);
  await db.query(`
  CREATE TABLE IF NOT EXISTS public.casino_sim_players (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    lunemo_sub text UNIQUE NOT NULL,
    username text NOT NULL,
    display text NOT NULL,
    avatar text,
    chips integer NOT NULL DEFAULT 10000,
    is_guest boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS public.casino_sim_sessions (
    token text PRIMARY KEY,
    player_id uuid NOT NULL REFERENCES public.casino_sim_players(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL DEFAULT now() + interval '30 days'
  );
  CREATE TABLE IF NOT EXISTS public.casino_sim_parties (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code text UNIQUE NOT NULL,
    host_id uuid NOT NULL REFERENCES public.casino_sim_players(id) ON DELETE CASCADE,
    starting_chips integer NOT NULL DEFAULT 10000,
    games jsonb NOT NULL DEFAULT '["slots","roulette","craps","blackjack","poker","baccarat","videopoker","keno"]'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS public.casino_sim_party_members (
    party_id uuid NOT NULL REFERENCES public.casino_sim_parties(id) ON DELETE CASCADE,
    player_id uuid NOT NULL REFERENCES public.casino_sim_players(id) ON DELETE CASCADE,
    joined_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (party_id, player_id)
  );
  CREATE TABLE IF NOT EXISTS public.casino_sim_tables (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    party_id uuid REFERENCES public.casino_sim_parties(id) ON DELETE SET NULL,
    game text NOT NULL,
    seats integer NOT NULL DEFAULT 6,
    round integer NOT NULL DEFAULT 1,
    state jsonb NOT NULL DEFAULT '{}',
    updated_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS public.casino_sim_table_seats (
    table_id uuid NOT NULL REFERENCES public.casino_sim_tables(id) ON DELETE CASCADE,
    seat integer NOT NULL,
    player_id uuid REFERENCES public.casino_sim_players(id) ON DELETE SET NULL,
    PRIMARY KEY (table_id, seat)
  );
  CREATE TABLE IF NOT EXISTS public.casino_sim_bets (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    table_id uuid NOT NULL REFERENCES public.casino_sim_tables(id) ON DELETE CASCADE,
    player_id uuid NOT NULL REFERENCES public.casino_sim_players(id) ON DELETE CASCADE,
    round integer NOT NULL DEFAULT 1,
    kind text NOT NULL,
    amount integer NOT NULL,
    payload jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS public.casino_sim_ledger (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    player_id uuid NOT NULL REFERENCES public.casino_sim_players(id) ON DELETE CASCADE,
    game text NOT NULL,
    delta integer NOT NULL,
    note text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS public.casino_sim_guest_invites (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code text UNIQUE NOT NULL,
    party_id uuid NOT NULL REFERENCES public.casino_sim_parties(id) ON DELETE CASCADE,
    created_by uuid NOT NULL REFERENCES public.casino_sim_players(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL DEFAULT now() + interval '24 hours',
    used_at timestamptz,
    used_by uuid REFERENCES public.casino_sim_players(id) ON DELETE SET NULL,
    revoked_at timestamptz
  );
  ALTER TABLE public.casino_sim_parties ADD COLUMN IF NOT EXISTS starting_chips integer NOT NULL DEFAULT 10000;
  ALTER TABLE public.casino_sim_parties ADD COLUMN IF NOT EXISTS games jsonb NOT NULL DEFAULT '["slots","roulette","craps","blackjack","poker","baccarat","videopoker","keno"]'::jsonb;
  ALTER TABLE public.casino_sim_players ADD COLUMN IF NOT EXISTS is_guest boolean NOT NULL DEFAULT false;
  ALTER TABLE public.casino_sim_sessions ADD COLUMN IF NOT EXISTS guest_invite_id uuid REFERENCES public.casino_sim_guest_invites(id) ON DELETE CASCADE;
  CREATE UNIQUE INDEX IF NOT EXISTS casino_sim_guest_invites_one_active ON public.casino_sim_guest_invites(party_id) WHERE used_at IS NULL AND revoked_at IS NULL;
  CREATE INDEX IF NOT EXISTS casino_sim_guest_invites_party ON public.casino_sim_guest_invites(party_id);
  `);
}

export async function sessionPlayer(db: Db, req: Request): Promise<any | null> {
  const auth = req.headers.get("authorization") || "";
  const m = auth.match(/^Bearer (.+)$/);
  if (!m) return null;
  const { rows } = await db.query(
    `SELECT p.* FROM public.casino_sim_sessions s
     JOIN public.casino_sim_players p ON p.id = s.player_id
     LEFT JOIN public.casino_sim_guest_invites gi ON gi.id = s.guest_invite_id
     LEFT JOIN public.casino_sim_parties gp ON gp.id = gi.party_id
     WHERE s.token = $1 AND s.expires_at > now()
       AND (s.guest_invite_id IS NULL OR (gp.id IS NOT NULL AND EXISTS (
         SELECT 1 FROM public.casino_sim_party_members gm
         WHERE gm.party_id = gp.id AND gm.player_id = p.id
       )))
     LIMIT 1`,
    [m[1]]
  );
  return rows[0] ?? null;
}
