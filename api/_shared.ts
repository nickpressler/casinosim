import app from "../worker/index.js";
import type { Env } from "../worker/types.js";
import { createPgDatabase } from "../worker/pgdb.js";

let cached: { url: string; db: ReturnType<typeof createPgDatabase> } | null = null;

export function database() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Point it at the economysim Supabase Postgres database.");
  if (!cached || cached.url !== url) cached = { url, db: createPgDatabase(url) };
  return cached.db;
}

const assets = {
  fetch: async () => new Response("Not found", { status: 404 })
};

export async function handleApi(request: Request): Promise<Response> {
  const env = {
    DB: database(),
    ASSETS: assets,
    LUNEMO_ISSUER: process.env.LUNEMO_ISSUER ?? "https://lunemo.vercel.app",
    LUNEMO_CLIENT_ID: process.env.LUNEMO_CLIENT_ID ?? "casinosim"
  } as unknown as Env;
  return app.fetch(request, env);
}
