import type { Db } from "./pgdb.js";

export async function getChips(db: Db, playerId: string): Promise<number> {
  const { rows } = await db.query(`SELECT chips FROM public.casino_sim_players WHERE id=$1`, [playerId]);
  return rows[0]?.chips ?? 0;
}

export async function takeChips(db: Db, playerId: string, amount: number, game: string, note: string): Promise<boolean> {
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

export async function giveChips(db: Db, playerId: string, amount: number, game: string, note: string): Promise<void> {
  if (amount <= 0) return;
  await db.query(`UPDATE public.casino_sim_players SET chips = chips + $2 WHERE id=$1`, [playerId, amount]);
  await db.query(`INSERT INTO public.casino_sim_ledger (player_id, game, delta, note) VALUES ($1,$2,$3,$4)`, [
    playerId,
    game,
    amount,
    note
  ]);
}
