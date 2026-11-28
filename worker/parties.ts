import type { Db } from "./pgdb.js";

function partyCode(): string {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 6; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

export async function myPartyId(db: Db, playerId: string): Promise<string | null> {
  const { rows } = await db.query(
    `SELECT party_id FROM public.casino_sim_party_members WHERE player_id=$1 LIMIT 1`,
    [playerId]
  );
  return rows[0]?.party_id ?? null;
}

export async function createParty(db: Db, playerId: string): Promise<string> {
  const old = await myPartyId(db, playerId);
  if (old) await db.query(`DELETE FROM public.casino_sim_party_members WHERE party_id=$1 AND player_id=$2`, [old, playerId]);
  for (let i = 0; i < 5; i++) {
    try {
      const code = partyCode();
      const { rows } = await db.query(
        `INSERT INTO public.casino_sim_parties (code, host_id) VALUES ($1,$2) RETURNING id`,
        [code, playerId]
      );
      const id = rows[0].id;
      await db.query(`INSERT INTO public.casino_sim_party_members (party_id, player_id) VALUES ($1,$2)`, [id, playerId]);
      return id;
    } catch {}
  }
  throw new Error("Could not create a party code. Try again.");
}

export async function joinParty(db: Db, playerId: string, code: string): Promise<string> {
  const c = (code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
  const { rows } = await db.query(`SELECT id FROM public.casino_sim_parties WHERE code=$1`, [c]);
  if (!rows[0]) throw new Error("No party uses that code. Check the letters with your friend.");
  const old = await myPartyId(db, playerId);
  if (old && old !== rows[0].id)
    await db.query(`DELETE FROM public.casino_sim_party_members WHERE party_id=$1 AND player_id=$2`, [old, playerId]);
  await db.query(
    `INSERT INTO public.casino_sim_party_members (party_id, player_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
    [rows[0].id, playerId]
  );
  return rows[0].id;
}
