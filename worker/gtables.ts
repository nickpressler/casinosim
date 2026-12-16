import type { Db } from "./pgdb.js";
import { ALL_GAMES, myPartyId } from "./parties.js";

export const SEATS: Record<string, number> = {
  slots: 6,
  roulette: 8,
  craps: 8,
  blackjack: 6,
  poker: 8,
  baccarat: 6,
  videopoker: 4,
  keno: 8
};

export async function openTable(db: Db, playerId: string, game: string): Promise<string> {
  const g = (game || "").toLowerCase();
  if (!SEATS[g]) throw new Error("Unknown game.");
  const partyId = await myPartyId(db, playerId);
  if (partyId) {
    const { rows: gp } = await db.query(`SELECT games FROM public.casino_sim_parties WHERE id=$1 LIMIT 1`, [partyId]);
    const games = Array.isArray(gp[0]?.games) ? gp[0].games : [...ALL_GAMES];
    if (!games.includes(g)) throw new Error("That game is not open in this party.");
  }

  // One table per game per party: entering a room joins the room's table
  // instead of creating another one.
  let existing: any = null;
  if (partyId) {
    const { rows } = await db.query(
      `SELECT * FROM public.casino_sim_tables WHERE party_id=$1 AND game=$2 ORDER BY id LIMIT 1`,
      [partyId, g]
    );
    existing = rows[0] ?? null;
  } else {
    const { rows } = await db.query(
      `SELECT t.* FROM public.casino_sim_tables t
         JOIN public.casino_sim_table_seats s ON s.table_id=t.id
        WHERE s.player_id=$1 AND t.game=$2 AND t.party_id IS NULL
        ORDER BY t.id LIMIT 1`,
      [playerId, g]
    );
    existing = rows[0] ?? null;
  }

  let id: string;
  if (existing) {
    id = existing.id;
  } else {
    const { rows } = await db.query(
      `INSERT INTO public.casino_sim_tables (party_id, game, seats, state) VALUES ($1,$2,$3,$4) RETURNING id`,
      [partyId, g, SEATS[g], JSON.stringify(initialState(g))]
    );
    id = rows[0].id;
    for (let s = 0; s < SEATS[g]; s++)
      await db.query(`INSERT INTO public.casino_sim_table_seats (table_id, seat, player_id) VALUES ($1,$2,NULL)`, [id, s]);
  }

  const { rows: mine } = await db.query(
    `SELECT seat FROM public.casino_sim_table_seats WHERE table_id=$1 AND player_id=$2`,
    [id, playerId]
  );
  if (!mine.length) {
    const { rows: all } = await db.query(
      `SELECT seat, player_id FROM public.casino_sim_table_seats WHERE table_id=$1 ORDER BY seat`,
      [id]
    );
    const free = all.find((s: any) => !s.player_id);
    if (!free) throw new Error("Every seat at that table is taken.");
    await sit(db, id, playerId, free.seat);
  }
  return id;
}

export function initialState(game: string): any {
  switch (game) {
    case "roulette":
      return { phase: "betting", number: null, color: null, history: [] };
    case "craps":
      return { phase: "come-out", point: null, dice: [1, 6], history: [] };
    case "blackjack":
      return { phase: "betting", dealer: [], hands: {} };
    case "poker":
      return { phase: "ante", community: [], hands: {}, lastWinner: null };
    case "baccarat":
      return { phase: "betting", player: [], banker: [], winner: null };
    case "slots":
      return { spins: {}, jackpot: 1000, biggest: null };
    case "videopoker":
      return { hands: {} };
    case "keno":
      return { draw: [], lastPicks: {} };
    default:
      return {};
  }
}

export async function sit(db: Db, tableId: string, playerId: string, seat: number): Promise<void> {
  const { rows: t } = await db.query(`SELECT * FROM public.casino_sim_tables WHERE id=$1`, [tableId]);
  if (!t[0]) throw new Error("That table is gone.");
  if (seat < 0 || seat >= t[0].seats) throw new Error("That seat does not exist.");
  // One player, one seat: free any seat they held at another table so the
  // floor never shows a friend in two rooms at once.
  await db.query(`UPDATE public.casino_sim_table_seats SET player_id=NULL WHERE player_id=$1`, [playerId]);
  const { rows: taken } = await db.query(`SELECT player_id FROM public.casino_sim_table_seats WHERE table_id=$1 AND seat=$2`, [
    tableId,
    seat
  ]);
  if (taken[0]?.player_id && taken[0].player_id !== playerId) throw new Error("A friend just took that seat.");
  await db.query(`UPDATE public.casino_sim_table_seats SET player_id=$1 WHERE table_id=$2 AND seat=$3`, [playerId, tableId, seat]);
  await db.query(`UPDATE public.casino_sim_tables SET updated_at=now() WHERE id=$1`, [tableId]);
}

export async function loadTable(db: Db, tableId: string) {
  const { rows } = await db.query(`SELECT * FROM public.casino_sim_tables WHERE id=$1`, [tableId]);
  if (!rows[0]) throw new Error("That table is gone.");
  return rows[0];
}

export async function saveTable(db: Db, t: any) {
  await db.query(`UPDATE public.casino_sim_tables SET state=$2, round=$3, updated_at=now() WHERE id=$1`, [
    t.id,
    JSON.stringify(t.state),
    t.round
  ]);
}

export function requireBet(bet: number): number {
  const b = Math.floor(Number(bet));
  if (!Number.isFinite(b) || b < 5 || b > 1000000) throw new Error("Bets are 5–1,000,000 chips.");
  return b;
}
