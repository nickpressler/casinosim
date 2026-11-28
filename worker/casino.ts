import type { Db } from "./pgdb.js";

// ---------- cards / dice helpers ----------
const SUITS = ["♠", "♥", "♦", "♣"];
const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];

export function deck(): string[] {
  const d: string[] = [];
  for (const s of SUITS) for (const r of RANKS) d.push(`${r}${s}`);
  for (let i = d.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}

export function cardValue(c: string): number {
  const r = c.slice(0, -1);
  if (r === "A") return 11;
  if (["K", "Q", "J"].includes(r)) return 10;
  return parseInt(r, 10);
}

export function handTotal(cards: string[]): { total: number; soft: boolean } {
  let total = 0;
  let aces = 0;
  for (const c of cards) {
    total += cardValue(c);
    if (c.startsWith("A")) aces++;
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces--;
  }
  return { total, soft: aces > 0 };
}

function partyCode(): string {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 6; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

// ---------- chips ----------
export async function getChips(db: Db, playerId: string): Promise<number> {
  const { rows } = await db.query(`SELECT chips FROM public.casino_sim_players WHERE id=$1`, [playerId]);
  return rows[0]?.chips ?? 0;
}

async function takeChips(db: Db, playerId: string, amount: number, game: string, note: string): Promise<boolean> {
  const r = await db.query(
    `UPDATE public.casino_sim_players SET chips = chips - $2 WHERE id=$1 AND chips >= $2 RETURNING chips`,
    [playerId, amount]
  );
  if (!r.rows[0]) return false;
  await db.query(`INSERT INTO public.casino_sim_ledger (player_id, game, delta, note) VALUES ($1,$2,$3,$4)`, [
    playerId,
    game,
    -amount,
    note
  ]);
  return true;
}

async function giveChips(db: Db, playerId: string, amount: number, game: string, note: string): Promise<void> {
  if (amount <= 0) return;
  await db.query(`UPDATE public.casino_sim_players SET chips = chips + $2 WHERE id=$1`, [playerId, amount]);
  await db.query(`INSERT INTO public.casino_sim_ledger (player_id, game, delta, note) VALUES ($1,$2,$3,$4)`, [
    playerId,
    game,
    amount,
    note
  ]);
}

// ---------- parties ----------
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
