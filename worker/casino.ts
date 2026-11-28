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
  const r = await db.query(`UPDATE public.casino_sim_players SET chips = chips - $2 WHERE id=$1 AND chips >= $2 RETURNING chips`, [playerId, amount]);
  if (!r.rows[0]) return false;
  await db.query(`INSERT INTO public.casino_sim_ledger (player_id, game, delta, note) VALUES ($1,$2,$3,$4)`, [playerId, game, -amount, note]);
  return true;
}

async function giveChips(db: Db, playerId: string, amount: number, game: string, note: string): Promise<void> {
  if (amount <= 0) return;
  await db.query(`UPDATE public.casino_sim_players SET chips = chips + $2 WHERE id=$1`, [playerId, amount]);
  await db.query(`INSERT INTO public.casino_sim_ledger (player_id, game, delta, note) VALUES ($1,$2,$3,$4)`, [playerId, game, amount, note]);
}

// ---------- parties ----------
export async function myPartyId(db: Db, playerId: string): Promise<string | null> {
  const { rows } = await db.query(`SELECT party_id FROM public.casino_sim_party_members WHERE player_id=$1 LIMIT 1`, [playerId]);
  return rows[0]?.party_id ?? null;
}

export async function createParty(db: Db, playerId: string): Promise<string> {
  const old = await myPartyId(db, playerId);
  if (old) await db.query(`DELETE FROM public.casino_sim_party_members WHERE party_id=$1 AND player_id=$2`, [old, playerId]);
  for (let i = 0; i < 5; i++) {
    try {
      const code = partyCode();
      const { rows } = await db.query(`INSERT INTO public.casino_sim_parties (code, host_id) VALUES ($1,$2) RETURNING id`, [code, playerId]);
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
  if (old && old !== rows[0].id) await db.query(`DELETE FROM public.casino_sim_party_members WHERE party_id=$1 AND player_id=$2`, [old, playerId]);
  await db.query(`INSERT INTO public.casino_sim_party_members (party_id, player_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [rows[0].id, playerId]);
  return rows[0].id;
}

// ---------- state ----------
function memberRow(r: any) {
  return { id: r.id, name: r.display || r.username, sub: r.lunemo_sub, picture: r.avatar, chips: r.chips };
}

export async function buildState(db: Db, me: any): Promise<any> {
  const { rows: fresh } = await db.query(`SELECT * FROM public.casino_sim_players WHERE id=$1`, [me.id]);
  const player = fresh[0] ?? me;
  const partyId = await myPartyId(db, me.id);
  let party: any = null;
  let members: any[] = [];
  if (partyId) {
    const { rows: p } = await db.query(`SELECT * FROM public.casino_sim_parties WHERE id=$1`, [partyId]);
    const { rows: m } = await db.query(`SELECT p.* FROM public.casino_sim_party_members m JOIN public.casino_sim_players p ON p.id=m.player_id WHERE m.party_id=$1 ORDER BY m.joined_at`, [partyId]);
    members = m.map(memberRow);
    if (p[0]) party = { id: p[0].id, code: p[0].code, members };
  }
  // tables visible: party tables + my solo tables (recent 12)
  const { rows: tables } = partyId
    ? await db.query(`SELECT * FROM public.casino_sim_tables WHERE party_id=$1 ORDER BY updated_at DESC LIMIT 12`, [partyId])
    : await db.query(`SELECT t.* FROM public.casino_sim_tables t JOIN public.casino_sim_table_seats s ON s.table_id=t.id WHERE s.player_id=$1 ORDER BY t.updated_at DESC LIMIT 12`, [me.id]);
  const out: any[] = [];
  for (const t of tables) {
    const { rows: seats } = await db.query(`SELECT s.seat, p.* FROM public.casino_sim_table_seats s LEFT JOIN public.casino_sim_players p ON p.id=s.player_id WHERE s.table_id=$1 ORDER BY s.seat`, [t.id]);
    const { rows: bets } = await db.query(`SELECT b.*, p.display AS pname FROM public.casino_sim_bets b JOIN public.casino_sim_players p ON p.id=b.player_id WHERE b.table_id=$1 AND b.round=$2 ORDER BY b.created_at`, [t.id, t.round]);
    out.push({
      id: t.id,
      game: t.game,
      partyId: t.party_id,
      seats: seats.map((s: any) => ({ seat: s.seat, player: s.id ? { id: s.id, name: s.display, sub: s.lunemo_sub, picture: s.avatar, chips: s.chips } : null })),
      round: t.round,
      state: t.state,
      bets: bets.map((b: any) => ({ playerId: b.player_id, playerName: b.pname, kind: b.kind, amount: b.amount, payload: b.payload })),
      members
    });
  }
  const { rows: ledger } = await db.query(`SELECT id, game, delta, note, created_at AS created FROM public.casino_sim_ledger WHERE player_id=$1 ORDER BY created_at DESC LIMIT 12`, [me.id]);
  return {
    me: { id: player.id, name: player.display, sub: player.lunemo_sub, picture: player.avatar, chips: player.chips },
    party,
    tables: out,
    ledger
  };
}

// ---------- tables ----------
const SEATS: Record<string, number> = { slots: 6, roulette: 8, craps: 8, blackjack: 6, poker: 8, baccarat: 6, videopoker: 4, keno: 8 };

export async function openTable(db: Db, playerId: string, game: string): Promise<string> {
  const g = (game || "").toLowerCase();
  if (!SEATS[g]) throw new Error("Unknown game.");
  const partyId = await myPartyId(db, playerId);
  const { rows } = await db.query(`INSERT INTO public.casino_sim_tables (party_id, game, seats, state) VALUES ($1,$2,$3,$4) RETURNING id`, [partyId, g, SEATS[g], JSON.stringify(initialState(g))]);
  const id = rows[0].id;
  for (let s = 0; s < SEATS[g]; s++) await db.query(`INSERT INTO public.casino_sim_table_seats (table_id, seat, player_id) VALUES ($1,$2,NULL)`, [id, s]);
  return id;
}

function initialState(game: string): any {
  switch (game) {
    case "roulette": return { phase: "betting", number: null, color: null, history: [] };
    case "craps": return { phase: "come-out", point: null, dice: [1, 6], history: [] };
    case "blackjack": return { phase: "betting", dealer: [], hands: {} };
    case "poker": return { phase: "ante", community: [], hands: {}, lastWinner: null };
    case "baccarat": return { phase: "betting", player: [], banker: [], winner: null };
    case "slots": return { spins: {} };
    case "videopoker": return { hands: {} };
    case "keno": return { draw: [], lastPicks: {} };
    default: return {};
  }
}

export async function sit(db: Db, tableId: string, playerId: string, seat: number): Promise<void> {
  const { rows: t } = await db.query(`SELECT * FROM public.casino_sim_tables WHERE id=$1`, [tableId]);
  if (!t[0]) throw new Error("That table is gone.");
  if (seat < 0 || seat >= t[0].seats) throw new Error("That seat does not exist.");
  await db.query(`UPDATE public.casino_sim_table_seats SET player_id=NULL WHERE player_id=$1 AND table_id=$2`, [playerId, tableId]);
  const { rows: taken } = await db.query(`SELECT player_id FROM public.casino_sim_table_seats WHERE table_id=$1 AND seat=$2`, [tableId, seat]);
  if (taken[0]?.player_id && taken[0].player_id !== playerId) throw new Error("A friend just took that seat.");
  await db.query(`UPDATE public.casino_sim_table_seats SET player_id=$1 WHERE table_id=$2 AND seat=$3`, [playerId, tableId, seat]);
  await db.query(`UPDATE public.casino_sim_tables SET updated_at=now() WHERE id=$1`, [tableId]);
}

// ---------- games ----------
async function loadTable(db: Db, tableId: string) {
  const { rows } = await db.query(`SELECT * FROM public.casino_sim_tables WHERE id=$1`, [tableId]);
  if (!rows[0]) throw new Error("That table is gone.");
  return rows[0];
}

async function saveTable(db: Db, t: any) {
  await db.query(`UPDATE public.casino_sim_tables SET state=$2, round=$3, updated_at=now() WHERE id=$1`, [t.id, JSON.stringify(t.state), t.round]);
}

function requireBet(bet: number): number {
  const b = Math.floor(Number(bet));
  if (!Number.isFinite(b) || b < 5 || b > 1000) throw new Error("Bets are 5-1,000 chips.");
  return b;
}

// SLOTS - 3 reels, weighted, ~96% RTP with jackpot
const SLOT_SYMBOLS = ["X", "Y", "Z"];
const SLOT_W = [30, 25, 18, 12, 9, 6];
