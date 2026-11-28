# Casino Sim — multiplayer Vegas

Gorgeous multiplayer Las Vegas casino sim. Frontend on Vercel, backend on the **same Supabase project as economysim** (`ebbikqernjyxzvxntsca`), kept separate with `casino_sim_*` tables. Code lives **only** in `nickpressler/casinosim`.

## Games

Slots (side-by-side machines) · Roulette (one shared European wheel) · Craps (shared dice) · Blackjack (same table, same dealer) · Texas Hold'em (shared board, party showdown) · Baccarat · Video Poker (Jacks or better) · Keno.

## Multiplayer parties

1. Sign in with Lunemo.
2. Create a party → share the 6-letter code.
3. Pick a game → you see the **table layout first**, with gold markers where friends sit.
4. Open or pick a table, click a seat, play. Polls refresh every 2.5s so bets, spins, cards and dice stay in sync.

## Sign in with Lunemo

Implements `lunemo-chat/docs/login-with-lunemo.md` exactly:

- Browser (`src/lunemo.ts`): PKCE S256, `sessionStorage` verifier + state, `GET {ISSUER}/authorize`, callback at `/` with `?code&state`.
- Server (`worker/lunemo.ts`, `POST /api/auth/lunemo`): validates the origin-root redirect URI, exchanges the one-time code with its verifier server-side, calls `/api/oauth/userinfo`, keys the player by `sub` (never username).
- Config (`GET /api/auth/lunemo/config`): exposes only `issuer` + `clientId`.

## Hosting

- **Repo:** `nickpressler/casinosim` (this repo only — nothing is pushed anywhere else).
- **Frontend:** Vercel, Vite build, `dist`, rewrites `/api/*` → serverless `api/index`.
- **Backend:** Vercel serverless (`api/*.ts` → `worker/index.ts`) + Supabase Postgres via `DATABASE_URL`.
- **Database:** same project as economysim; run `supabase/migrations/0001_casino_sim.sql` once in that project's SQL editor. All tables are `casino_sim_*`; RLS stays as-is (server uses `DATABASE_URL`, anon key is never used for game writes).

## Env (Vercel → casinosim project)

- `DATABASE_URL` — economysim Supabase Postgres connection string.
- `LUNEMO_ISSUER=https://lunemo.vercel.app`
- `LUNEMO_CLIENT_ID=casinosim` (ask a Lunemo operator to register this client id with your exact `https://<app>.vercel.app/` redirect URI first).

## Local dev

```bash
npm install
# set DATABASE_URL + Lunemo vars in .env (see .env.example)
npm run dev
```
