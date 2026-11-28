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
    const { rows: m } = await db.query(
      `SELECT p.* FROM public.casino_sim_party_members m JOIN public.casino_sim_players p ON p.id=m.player_id WHERE m.party_id=$1 ORDER BY m.joined_at`,
      [partyId]
    );
    members = m.map(memberRow);
    if (p[0]) party = { id: p[0].id, code: p[0].code, members };
  }
  const { rows: tables } = partyId
    ? await db.query(`SELECT * FROM public.casino_sim_tables WHERE party_id=$1 ORDER BY updated_at DESC LIMIT 12`, [partyId])
    : await db.query(
        `SELECT t.* FROM public.casino_sim_tables t JOIN public.casino_sim_table_seats s ON s.table_id=t.id WHERE s.player_id=$1 ORDER BY t.updated_at DESC LIMIT 12`,
        [me.id]
      );
  const out: any[] = [];
  for (const t of tables) {
    const { rows: seats } = await db.query(
      `SELECT s.seat, p.* FROM public.casino_sim_table_seats s LEFT JOIN public.casino_sim_players p ON p.id=s.player_id WHERE s.table_id=$1 ORDER BY s.seat`,
      [t.id]
    );
    const { rows: bets } = await db.query(
      `SELECT b.*, p.display AS pname FROM public.casino_sim_bets b JOIN public.casino_sim_players p ON p.id=b.player_id WHERE b.table_id=$1 AND b.round=$2 ORDER BY b.created_at`,
      [t.id, t.round]
    );
    out.push({
      id: t.id,
      game: t.game,
      partyId: t.party_id,
      seats: seats.map((s: any) => ({
        seat: s.seat,
        player: s.id ? { id: s.id, name: s.display, sub: s.lunemo_sub, picture: s.avatar, chips: s.chips } : null
      })),
      round: t.round,
      state: t.state,
      bets: bets.map((b: any) => ({ playerId: b.player_id, playerName: b.pname, kind: b.kind, amount: b.amount, payload: b.payload })),
      members
    });
  }
  const { rows: ledger } = await db.query(
    `SELECT id, game, delta, note, created_at AS created FROM public.casino_sim_ledger WHERE player_id=$1 ORDER BY created_at DESC LIMIT 12`,
    [me.id]
  );
  return {
    me: { id: player.id, name: player.display, sub: player.lunemo_sub, picture: player.avatar, chips: player.chips },
    party,
    tables: out,
    ledger
  };
}

// ---------- tables ----------
const SEATS: Record<string, number> = {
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
  const { rows } = await db.query(
    `INSERT INTO public.casino_sim_tables (party_id, game, seats, state) VALUES ($1,$2,$3,$4) RETURNING id`,
    [partyId, g, SEATS[g], JSON.stringify(initialState(g))]
  );
  const id = rows[0].id;
  for (let s = 0; s < SEATS[g]; s++)
    await db.query(`INSERT INTO public.casino_sim_table_seats (table_id, seat, player_id) VALUES ($1,$2,NULL)`, [id, s]);
  return id;
}

function initialState(game: string): any {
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
      return { spins: {} };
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
  await db.query(`UPDATE public.casino_sim_table_seats SET player_id=NULL WHERE player_id=$1 AND table_id=$2`, [playerId, tableId]);
  const { rows: taken } = await db.query(`SELECT player_id FROM public.casino_sim_table_seats WHERE table_id=$1 AND seat=$2`, [
    tableId,
    seat
  ]);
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
  await db.query(`UPDATE public.casino_sim_tables SET state=$2, round=$3, updated_at=now() WHERE id=$1`, [
    t.id,
    JSON.stringify(t.state),
    t.round
  ]);
}

function requireBet(bet: number): number {
  const b = Math.floor(Number(bet));
  if (!Number.isFinite(b) || b < 5 || b > 1000) throw new Error("Bets are 5–1,000 chips.");
  return b;
}

const SLOT_SYMBOLS = ["🍒", "🍋", "🔔", "⭐", "💎", "7️⃣"];
const SLOT_W = [30, 25, 18, 12, 9, 6];
function slotSpin(): string[] {
  const pick = () => {
    const tot = SLOT_W.reduce((a, b) => a + b, 0);
    let r = Math.random() * tot;
    for (let i = 0; i < SLOT_SYMBOLS.length; i++) {
      r -= SLOT_W[i];
      if (r <= 0) return SLOT_SYMBOLS[i];
    }
    return SLOT_SYMBOLS[0];
  };
  return [pick(), pick(), pick()];
}
function slotPayout(spin: string[], bet: number): number {
  const [a, b, c] = spin;
  if (a === "7️⃣" && b === "7️⃣" && c === "7️⃣") return bet * 50;
  if (a === "💎" && b === "💎" && c === "💎") return bet * 20;
  if (a === b && b === c) return bet * 8;
  if (a === b || b === c || a === c) return bet * 2;
  if (spin.includes("🍒")) return Math.floor(bet * 0.5);
  return 0;
}

const REDS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
function rouletteColor(n: number): string {
  if (n === 0) return "green";
  return REDS.has(n) ? "red" : "black";
}
function roulettePayout(kind: string, payload: any, n: number): number {
  const color = rouletteColor(n);
  const even = n !== 0 && n % 2 === 0;
  const low = n >= 1 && n <= 18;
  switch (kind) {
    case "straight":
      return Number(payload?.number) === n ? 35 : -1;
    case "red":
      return color === "red" ? 1 : -1;
    case "black":
      return color === "black" ? 1 : -1;
    case "even":
      return even ? 1 : -1;
    case "odd":
      return n !== 0 && !even ? 1 : -1;
    case "low":
      return low && n !== 0 ? 1 : -1;
    case "high":
      return n >= 19 ? 1 : -1;
    case "dozen1":
      return n >= 1 && n <= 12 ? 2 : -1;
    case "dozen2":
      return n >= 13 && n <= 24 ? 2 : -1;
    case "dozen3":
      return n >= 25 ? 2 : -1;
    default:
      return -1;
  }
}

function pokerRank(cards: string[]): { cat: number; tie: number[] } {
  const vals = cards.map((c) => {
    const r = c.slice(0, -1);
    return r === "A" ? 14 : r === "K" ? 13 : r === "Q" ? 12 : r === "J" ? 11 : parseInt(r, 10);
  });
  const suits = cards.map((c) => c.slice(-1));
  const flush = suits.every((s) => s === suits[0]);
  const sorted = [...vals].sort((a, b) => b - a);
  const counts = new Map<number, number>();
  for (const v of vals) counts.set(v, (counts.get(v) ?? 0) + 1);
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const uniq = [...new Set(sorted)].sort((a, b) => b - a);
  let straightHigh = 0;
  if (uniq.length === 5) {
    if (uniq[0] - uniq[4] === 4) straightHigh = uniq[0];
    if (uniq.join(",") === "14,5,4,3,2") straightHigh = 5;
  }
  if (flush && straightHigh) return { cat: 8, tie: [straightHigh] };
  if (groups[0][1] === 4) return { cat: 7, tie: [groups[0][0], groups[1][0]] };
  if (groups[0][1] === 3 && groups[1][1] === 2) return { cat: 6, tie: [groups[0][0], groups[1][0]] };
  if (flush) return { cat: 5, tie: sorted };
  if (straightHigh) return { cat: 4, tie: [straightHigh] };
  if (groups[0][1] === 3) return { cat: 3, tie: [groups[0][0], ...sorted.filter((v) => v !== groups[0][0])] };
  if (groups[0][1] === 2 && groups[1][1] === 2) return { cat: 2, tie: [Math.max(groups[0][0], groups[1][0]), Math.min(groups[0][0], groups[1][0]), sorted.find((v) => v !== groups[0][0] && v !== groups[1][0])!] };
  if (groups[0][1] === 2) return { cat: 1, tie: [groups[0][0], ...sorted.filter((v) => v !== groups[0][0])] };
  return { cat: 0, tie: sorted };
}
function best5(seven: string[]): { cat: number; tie: number[]; hand: string[] } {
  let best: any = null;
  for (let a = 0; a < 7; a++)
    for (let b = a + 1; b < 7; b++)
      for (let c = b + 1; c < 7; c++)
        for (let d = c + 1; d < 7; d++)
          for (let e = d + 1; e < 7; e++) {
            const h = [seven[a], seven[b], seven[c], seven[d], seven[e]];
            const r = pokerRank(h);
            if (!best || r.cat > best.cat || (r.cat === best.cat && JSON.stringify(r.tie) > JSON.stringify(best.tie)))
              best = { ...r, hand: h };
          }
  return best;
}
const POKER_NAMES = ["high card", "pair", "two pair", "three of a kind", "straight", "flush", "full house", "four of a kind", "straight flush"];

export async function doAction(db: Db, me: any, type: string, body: any): Promise<{ result?: any }> {
  const tableId = String(body.tableId || "");
  if (!tableId) throw new Error("Choose a table first — open one from the floor.");
  const t = await loadTable(db, tableId);
  const state = t.state as any;
  const game = t.game as string;

  switch (`${game}:${type}`) {
    case "slots:spin": {
      const bet = requireBet(body.bet);
      if (!(await takeChips(db, me.id, bet, "slots", "slots spin"))) throw new Error("Not enough chips for that spin.");
      const spin = slotSpin();
      const win = slotPayout(spin, bet);
      if (win > 0) await giveChips(db, me.id, win, "slots", `slots ${spin.join("")} +${win}`);
      state.spins = state.spins || {};
      state.spins[me.id] = { name: me.display, spin, bet, win, at: Date.now() };
      await saveTable(db, { ...t, state });
      await db.query(`INSERT INTO public.casino_sim_bets (table_id, player_id, round, kind, amount, payload) VALUES ($1,$2,$3,$4,$5,$6)`, [
        t.id, me.id, t.round, "slots", bet, JSON.stringify({ spin, win })
      ]);
      return { result: { spin, win } };
    }
    case "roulette:bet": {
      const bet = requireBet(body.amount);
      const kind = String(body.kind || "red");
      if (!(await takeChips(db, me.id, bet, "roulette", `roulette ${kind}`))) throw new Error("Not enough chips.");
      await db.query(`INSERT INTO public.casino_sim_bets (table_id, player_id, round, kind, amount, payload) VALUES ($1,$2,$3,$4,$5,$6)`, [
        t.id, me.id, t.round, kind, bet, JSON.stringify({ number: Number(body.number ?? -1) })
      ]);
      state.phase = "betting";
      await saveTable(db, { ...t, state });
      return {};
    }
    case "roulette:spin": {
      const { rows: bets } = await db.query(`SELECT * FROM public.casino_sim_bets WHERE table_id=$1 AND round=$2`, [t.id, t.round]);
      if (!bets.length) throw new Error("Place a bet first — your friends' bets ride the same spin.");
      const n = Math.floor(Math.random() * 37);
      const color = rouletteColor(n);
      for (const b of bets) {
        const mult = roulettePayout(b.kind, b.payload, n);
        if (mult >= 0) {
          const prize = b.amount * (mult + 1);
          await giveChips(db, b.player_id, prize, "roulette", `roulette ${n}${color[0]} +${prize}`);
        }
      }
      state.number = n;
      state.color = color;
      state.history = [n, ...(state.history || [])].slice(0, 10);
      state.phase = "betting";
      const round = t.round + 1;
      await saveTable(db, { ...t, state, round });
      return { result: { number: n, color } };
    }
    case "craps:bet": {
      const bet = requireBet(body.amount);
      const kind = String(body.kind || "pass");
      if (!(await takeChips(db, me.id, bet, "craps", `craps ${kind}`))) throw new Error("Not enough chips.");
      await db.query(`INSERT INTO public.casino_sim_bets (table_id, player_id, round, kind, amount, payload) VALUES ($1,$2,$3,$4,$5,$6)`, [
        t.id, me.id, t.round, kind, bet, JSON.stringify({})
      ]);
      await saveTable(db, { ...t, state });
      return {};
    }
    case "craps:roll": {
      const { rows: bets } = await db.query(`SELECT * FROM public.casino_sim_bets WHERE table_id=$1 AND round=$2`, [t.id, t.round]);
      if (!bets.length) throw new Error("Place a pass-line bet first.");
      const d1 = 1 + Math.floor(Math.random() * 6);
      const d2 = 1 + Math.floor(Math.random() * 6);
      const sum = d1 + d2;
      let point = state.point as number | null;
      let resolved = "point";
      if (!point) {
        if (sum === 7 || sum === 11) resolved = "pass-win";
        else if (sum === 2 || sum === 3 || sum === 12) resolved = "pass-lose";
        else {
          point = sum;
          resolved = "point-set";
        }
      } else {
        if (sum === point) resolved = "pass-win";
        else if (sum === 7) resolved = "pass-lose";
      }
      if (resolved === "pass-win") {
        for (const b of bets) if (b.kind === "pass") await giveChips(db, b.player_id, b.amount * 2, "craps", `craps pass wins ${sum}`);
      }
      if (resolved === "pass-win" || resolved === "pass-lose") point = null;
      state.dice = [d1, d2];
      state.point = point;
      state.phase = point ? "point" : "come-out";
      state.history = [`${d1}+${d2}=${sum}`, ...(state.history || [])].slice(0, 10);
      const round = resolved === "pass-win" || resolved === "pass-lose" ? t.round + 1 : t.round;
      await saveTable(db, { ...t, state, round });
      return { result: { d1, d2, sum, resolved, point } };
    }
    case "blackjack:bet": {
      const bet = requireBet(body.amount);
      if (state.hands?.[me.id]?.live) throw new Error("Finish this hand first.");
      if (!(await takeChips(db, me.id, bet, "blackjack", "blackjack bet"))) throw new Error("Not enough chips.");
      const d = deck();
      const player = [d.pop()!, d.pop()!];
      const dealer = [d.pop()!, d.pop()!];
      state.deck = d;
      state.dealer = dealer;
      state.hands = state.hands || {};
      state.hands[me.id] = { cards: player, bet, live: true, name: me.display };
      state.phase = "player";
      await db.query(`INSERT INTO public.casino_sim_bets (table_id, player_id, round, kind, amount, payload) VALUES ($1,$2,$3,$4,$5,$6)`, [
        t.id, me.id, t.round, "blackjack", bet, JSON.stringify({ player })
      ]);
      await saveTable(db, { ...t, state });
      const { total } = handTotal(player);
      if (total === 21) return finishBlackjack(db, t, state, me.id, true);
      return { result: { player, dealer: [dealer[0], "🂠"] } };
    }
    case "blackjack:hit":
    case "blackjack:stand":
    case "blackjack:double": {
      const hand = state.hands?.[me.id];
      if (!hand?.live) throw new Error("Place a blackjack bet first.");
      if (type === "blackjack:double") {
        if (hand.cards.length !== 2) throw new Error("You can only double on two cards.");
        if (!(await takeChips(db, me.id, hand.bet, "blackjack", "blackjack double"))) throw new Error("Not enough chips to double.");
        hand.bet *= 2;
        hand.cards.push(state.deck.pop());
        hand.live = false;
        await saveTable(db, { ...t, state });
        return finishBlackjack(db, t, state, me.id, false);
      }
      if (type === "blackjack:hit") {
        hand.cards.push(state.deck.pop());
        const { total } = handTotal(hand.cards);
        if (total > 21) {
          hand.live = false;
          await saveTable(db, { ...t, state });
          return { result: { player: hand.cards, dealer: state.dealer, outcome: "bust", total } };
        }
        await saveTable(db, { ...t, state });
        return { result: { player: hand.cards, dealer: [state.dealer[0], "🂠"], total } };
      }
      hand.live = false;
      await saveTable(db, { ...t, state });
      return finishBlackjack(db, t, state, me.id, false);
    }
    case "poker:ante": {
      const bet = requireBet(body.amount);
      if (!(await takeChips(db, me.id, bet, "poker", "poker ante"))) throw new Error("Not enough chips.");
      const d = state.deck?.length ? state.deck : deck();
      const hole = [d.pop()!, d.pop()!];
      state.deck = d;
      if (!state.community?.length) {
        state.community = [d.pop()!, d.pop()!, d.pop()!, d.pop()!, d.pop()!];
      }
      state.hands = state.hands || {};
      state.hands[me.id] = { cards: hole, bet, name: me.display };
      state.phase = "showdown-ready";
      await db.query(`INSERT INTO public.casino_sim_bets (table_id, player_id, round, kind, amount, payload) VALUES ($1,$2,$3,$4,$5,$6)`, [
        t.id, me.id, t.round, "poker-ante", bet, JSON.stringify({ hole })
      ]);
      await saveTable(db, { ...t, state });
      return { result: { hole, community: state.community } };
    }
    case "poker:showdown": {
      const entries = Object.entries<any>(state.hands || {});
      if (!entries.length) throw new Error("Someone needs to ante first.");
      const community: string[] = state.community || [];
      const scored = entries.map(([pid, h]) => ({ pid, ...h, best: best5([...h.cards, ...community]) }));
      scored.sort((a, b) => b.best.cat - a.best.cat || JSON.stringify(b.best.tie).localeCompare(JSON.stringify(a.best.tie)));
      const pot = scored.reduce((s, e) => s + e.bet, 0);
      const winners = scored.filter((s) => s.best.cat === scored[0].best.cat && JSON.stringify(s.best.tie) === JSON.stringify(scored[0].best.tie));
      const share = Math.floor(pot / winners.length);
      for (const w of winners) await giveChips(db, w.pid, share, "poker", `poker ${POKER_NAMES[w.best.cat]} +${share}`);
      state.lastWinner = winners.map((w) => ({ name: w.name, hand: POKER_NAMES[w.best.cat], cards: w.best.hand }));
      state.hands = {};
      state.deck = [];
      state.community = [];
      state.phase = "ante";
      const round = t.round + 1;
      await saveTable(db, { ...t, state, round });
      return { result: { winners: state.lastWinner, pot } };
    }
    case "baccarat:deal": {
      const bet = requireBet(body.amount);
      const side = ["player", "banker", "tie"].includes(String(body.side)) ? String(body.side) : "player";
      if (!(await takeChips(db, me.id, bet, "baccarat", `baccarat ${side}`))) throw new Error("Not enough chips.");
      const d = deck();
      const draw = () => d.pop()!;
      const pv = (cs: string[]) => cs.reduce((s, c) => s + Math.min(cardValue(c), 10), 0) % 10;
      const player = [draw(), draw()];
      const banker = [draw(), draw()];
      if (pv(player) <= 5) player.push(draw());
      if (pv(banker) <= 5) banker.push(draw());
      const p = pv(player);
      const b = pv(banker);
      const winner = p > b ? "player" : b > p ? "banker" : "tie";
      let prize = 0;
      if (side === winner) prize = side === "tie" ? bet * 9 : side === "banker" ? Math.floor(bet * 1.95) : bet * 2;
      if (prize > 0) await giveChips(db, me.id, prize, "baccarat", `baccarat ${winner} +${prize}`);
      state.player = player;
      state.banker = banker;
      state.winner = winner;
      await db.query(`INSERT INTO public.casino_sim_bets (table_id, player_id, round, kind, amount, payload) VALUES ($1,$2,$3,$4,$5,$6)`, [
        t.id, me.id, t.round, `baccarat-${side}`, bet, JSON.stringify({ player, banker, winner, prize })
      ]);
      await saveTable(db, { ...t, state });
      return { result: { player, banker, winner, prize } };
    }
    case "videopoker:deal": {
      const bet = requireBet(body.amount);
      if (!(await takeChips(db, me.id, bet, "videopoker", "video poker deal"))) throw new Error("Not enough chips.");
      const d = deck();
      const hand = [d.pop()!, d.pop()!, d.pop()!, d.pop()!, d.pop()!];
      state.hands = state.hands || {};
      state.hands[me.id] = { cards: hand, deck: d, bet, name: me.display };
      await saveTable(db, { ...t, state });
      return { result: { hand } };
    }
    case "videopoker:draw": {
      const h = state.hands?.[me.id];
      if (!h) throw new Error("Deal first.");
      const hold: boolean[] = Array.isArray(body.hold) ? body.hold.slice(0, 5) : [false, false, false, false, false];
      const d = [...h.deck];
      const hand = h.cards.map((c: string, i: number) => (hold[i] ? c : d.pop()!));
      const r = pokerRank(hand);
      let mult = 0;
      if (r.cat === 8) mult = 250;
      else if (r.cat === 7) mult = 50;
      else if (r.cat === 6) mult = 9;
      else if (r.cat === 5) mult = 6;
      else if (r.cat === 4) mult = 4;
      else if (r.cat === 3) mult = 3;
      else if (r.cat === 2) mult = 2;
      else if (r.cat === 1 && r.tie[0] >= 11) mult = 1;
      const prize = h.bet * mult;
      if (prize > 0) await giveChips(db, me.id, prize, "videopoker", `video poker ${POKER_NAMES[r.cat]} +${prize}`);
      delete state.hands[me.id];
      await db.query(`INSERT INTO public.casino_sim_bets (table_id, player_id, round, kind, amount, payload) VALUES ($1,$2,$3,$4,$5,$6)`, [
        t.id, me.id, t.round, "videopoker", h.bet, JSON.stringify({ hand, prize })
      ]);
      await saveTable(db, { ...t, state });
      return { result: { hand, prize, label: mult > 0 ? POKER_NAMES[r.cat] : "no win" } };
    }
    case "keno:play": {
      const bet = requireBet(body.amount);
      const picks: number[] = [...new Set(((body.picks as number[]) || []).map(Number))].filter((n) => n >= 1 && n <= 40).slice(0, 5);
      if (picks.length !== 5) throw new Error("Pick 5 numbers, 1–40.");
      if (!(await takeChips(db, me.id, bet, "keno", "keno"))) throw new Error("Not enough chips.");
      const pool = Array.from({ length: 40 }, (_, i) => i + 1);
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      const draw = pool.slice(0, 20).sort((a, b) => a - b);
      const hits = picks.filter((p) => draw.includes(p)).length;
      const mult = [0, 0, 1, 4, 20, 100][hits] ?? 0;
      const prize = bet * mult;
      if (prize > 0) await giveChips(db, me.id, prize, "keno", `keno ${hits}/5 +${prize}`);
      state.draw = draw;
      state.lastPicks = { ...(state.lastPicks || {}), [me.id]: { name: me.display, picks, hits, prize } };
      await db.query(`INSERT INTO public.casino_sim_bets (table_id, player_id, round, kind, amount, payload) VALUES ($1,$2,$3,$4,$5,$6)`, [
        t.id, me.id, t.round, "keno", bet, JSON.stringify({ picks, draw, hits, prize })
      ]);
      await saveTable(db, { ...t, state });
      return { result: { draw, hits, prize } };
    }
    default:
      throw new Error("Unknown action for this table.");
  }
}

async function finishBlackjack(db: Db, t: any, state: any, playerId: string, natural: boolean): Promise<{ result?: any }> {
  const hand = state.hands?.[playerId];
  if (!hand) throw new Error("No hand.");
  let dealer = [...(state.dealer || [])];
  const d = [...(state.deck || [])];
  const need = (cs: string[]) => handTotal(cs).total;
  while (need(dealer) < 17) dealer.push(d.pop()!);
  state.dealer = dealer;
  state.deck = d;
  const pt = need(hand.cards);
  const dt = need(dealer);
  let prize = 0;
  let outcome = "";
  if (natural && pt === 21) {
    prize = Math.floor(hand.bet * 2.5);
    outcome = "blackjack";
  } else if (pt > 21) {
    outcome = "bust";
  } else if (dt > 21 || pt > dt) {
    prize = hand.bet * 2;
    outcome = "win";
  } else if (pt === dt) {
    prize = hand.bet;
    outcome = "push";
  } else {
    outcome = "lose";
  }
  hand.live = false;
  if (prize > 0) await giveChips(db, playerId, prize, "blackjack", `blackjack ${outcome} +${prize}`);
  await saveTable(db, { ...t, state });
  return { result: { player: hand.cards, dealer, outcome, prize, pTotal: pt, dTotal: dt } };
}
