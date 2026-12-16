import { createPgDatabase, ensureCasinoSchema, sessionPlayer } from "./pgdb.js";
import { exchangeLunemoCode, lunemoSettings } from "./lunemo.js";
import {
  buildState,
  createGuestInvite,
  createParty,
  doAction,
  joinParty,
  leaveParty,
  openTable,
  redeemGuestInvite,
  sit,
  updatePartySettings
} from "./casino.js";
import type { Env } from "./types.js";

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
const bad = (msg: string, status = 400) => json({ error: msg }, status);

async function readBody(req: Request): Promise<any> {
  try {
    const b = await req.json();
    return b && typeof b === "object" ? b : {};
  } catch {
    return {};
  }
}

function randomToken(): string {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(req);

    // flat routes for Vercel catch-all (single path segment only)
    const FLAT: Record<string, string> = {
      "/api/login": "/api/auth/login",
      "/api/lunemo": "/api/auth/lunemo",
      "/api/lunemo-config": "/api/auth/lunemo/config"
    };
    if (FLAT[url.pathname]) url.pathname = FLAT[url.pathname];

    try {
      const db = createPgDatabase((process.env as any).DATABASE_URL);
      await ensureCasinoSchema(db);

      if (url.pathname === "/api/auth/lunemo/config" && req.method === "GET") {
        return json(lunemoSettings(env));
      }

      if (url.pathname === "/api/auth/guest" && req.method === "POST") {
        const body = await readBody(req);
        const redeemed = await redeemGuestInvite(db, String(body.code ?? ""), String(body.name ?? ""));
        return json({ token: redeemed.token, state: await buildState(db, redeemed.player) });
      }

      if (url.pathname === "/api/auth/lunemo" && req.method === "POST") {
        const body = await readBody(req);
        const exchanged = await exchangeLunemoCode(env, String(body.code ?? ""), String(body.verifier ?? ""), String(body.redirectUri ?? ""));
        if ("error" in exchanged) return bad(exchanged.error);
        const p = exchanged.profile;
        const username = (p.preferred_username || p.name || "player").toLowerCase().replace(/[^a-z0-9_]+/g, "_").slice(0, 24) || "player";
        const display = p.name || p.preferred_username || "Player";
        const { rows: existing } = await db.query(`SELECT * FROM public.casino_sim_players WHERE lunemo_sub=$1`, [p.sub]);
        let player = existing[0];
        if (!player) {
          const { rows } = await db.query(
            `INSERT INTO public.casino_sim_players (lunemo_sub, username, display, avatar) VALUES ($1,$2,$3,$4) RETURNING *`,
            [p.sub, `${username}_${p.sub.slice(0, 4)}`, display, p.picture]
          );
          player = rows[0];
        } else {
          await db.query(`UPDATE public.casino_sim_players SET display=$2, avatar=$3 WHERE id=$1`, [player.id, display, p.picture]);
          player.display = display;
          player.avatar = p.picture;
        }
        const token = randomToken();
        await db.query(`INSERT INTO public.casino_sim_sessions (token, player_id) VALUES ($1,$2)`, [token, player.id]);
        return json({ token, state: await buildState(db, player) });
      }

      const me = await sessionPlayer(db, req);
      if (!me) return json({ error: "Not signed in." }, 401);

      if (url.pathname === "/api/state" && req.method === "GET") return json({ state: await buildState(db, me) });
      if (url.pathname === "/api/auth/logout" && req.method === "POST") {
        const auth = req.headers.get("authorization") || "";
        const m = auth.match(/^Bearer (.+)$/);
        if (m) await db.query(`DELETE FROM public.casino_sim_sessions WHERE token=$1`, [m[1]]);
        return json({ ok: true });
      }
      if (url.pathname === "/api/party/create" && req.method === "POST") {
        const body = await readBody(req);
        await createParty(db, me.id, body);
        return json({ state: await buildState(db, me) });
      }
      if (url.pathname === "/api/party/join" && req.method === "POST") {
        const body = await readBody(req);
        await joinParty(db, me.id, String(body.code ?? ""));
        return json({ state: await buildState(db, me) });
      }
      if (url.pathname === "/api/party/settings" && req.method === "POST") {
        const body = await readBody(req);
        await updatePartySettings(db, me.id, body);
        return json({ state: await buildState(db, me) });
      }
      if (url.pathname === "/api/party/invites" && req.method === "POST") {
        const invite = await createGuestInvite(db, me.id);
        return json({ invite, state: await buildState(db, me) });
      }
      if (url.pathname === "/api/party/leave" && req.method === "POST") {
        await leaveParty(db, me.id);
        return json({ state: await buildState(db, me) });
      }
      if (url.pathname === "/api/table/open" && req.method === "POST") {
        const body = await readBody(req);
        const tableId = await openTable(db, me.id, String(body.game ?? ""));
        return json({ state: await buildState(db, me), tableId });
      }
      if (url.pathname === "/api/table/sit" && req.method === "POST") {
        const body = await readBody(req);
        await sit(db, String(body.tableId ?? ""), me.id, Number(body.seat));
        return json({ state: await buildState(db, me) });
      }
      if (url.pathname === "/api/action" && req.method === "POST") {
        const body = await readBody(req);
        const { result } = await doAction(db, me, String(body.type ?? ""), body);
        return json({ state: await buildState(db, me), result });
      }

      return bad("Unknown request.", 404);
    } catch (e: any) {
      console.error("api failure", e);
      return bad(e?.message || "Unexpected server error.", typeof e?.status === "number" ? e.status : 400);
    }
  }
};
