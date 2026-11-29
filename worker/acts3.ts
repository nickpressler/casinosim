import type { Db } from "./pgdb.js";
import { cardValue, deck } from "./cards.js";
import { giveChips, takeChips } from "./chips.js";
import { requireBet, saveTable } from "./gtables.js";
import { POKER_NAMES, best5, pokerRank } from "./gpoker.js";

// ---------- POKER (same table, community cards shared by the party) ----------
export async function pokerAnte(db: Db, me: any, t: any, body: any): Promise<{ result?: any }> {
  const state = t.state as any;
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

export async function pokerShowdown(db: Db, me: any, t: any): Promise<{ result?: any }> {
  const state = t.state as any;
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

// ---------- BACCARAT (one shared coup: every current bet rides the same hand) ----------
type BaccaratSide = "player" | "banker" | "tie";

export async function baccaratDeal(db: Db, me: any, t: any, body: any): Promise<{ result?: any }> {
  const state = t.state as any;
  const wantsCoup = body.resolve === true || body.coup === true || body.stage === "coup";

  if (!wantsCoup) {
    const bet = requireBet(body.amount);
    const side = (["player", "banker", "tie"].includes(String(body.side)) ? String(body.side) : "player") as BaccaratSide;
    if (!(await takeChips(db, me.id, bet, "baccarat", `baccarat ${side}`))) throw new Error("Not enough chips.");

    if (state.coupRound !== t.round || typeof state.coupBets !== "object" || state.coupBets === null) {
      state.coupBets = {};
      state.coupRound = t.round;
      state.player = [];
      state.banker = [];
      state.winner = null;
      state.settlements = [];
    }
    const previous = state.coupBets[me.id];
    if (previous && previous.side !== side) {
      await giveChips(db, me.id, bet, "baccarat", "baccarat bet refunded before the coup");
      throw new Error("One side per coup. Deal the shared hand before switching sides.");
    }
    state.coupBets[me.id] = { side, bet: (previous?.bet ?? 0) + bet, name: me.display };
    await db.query(`INSERT INTO public.casino_sim_bets (table_id, player_id, round, kind, amount, payload) VALUES ($1,$2,$3,$4,$5,$6)`, [
      t.id, me.id, t.round, `baccarat-${side}`, bet, JSON.stringify({ pending: true })
    ]);
    const count = Object.keys(state.coupBets).length;
    await saveTable(db, { ...t, state });
    return { result: { pending: true, side, bets: count } };
  }

  const { rows: bets } = await db.query(
    `SELECT * FROM public.casino_sim_bets WHERE table_id=$1 AND round=$2 AND kind LIKE 'baccarat-%' ORDER BY created_at`,
    [t.id, t.round]
  );
  const live = bets.filter((b: any) => ["baccarat-player", "baccarat-banker", "baccarat-tie"].includes(b.kind));
  if (!live.length) throw new Error("Take a side first — the coup needs at least one bet.");

  const d = deck();
  const draw = () => d.pop()!;
  const pv = (cs: string[]) => cs.reduce((s, c) => s + Math.min(cardValue(c), 10), 0) % 10;
  const player = [draw(), draw()];
  const banker = [draw(), draw()];
  if (pv(player) <= 5) player.push(draw());
  if (pv(banker) <= 5) banker.push(draw());
  const p = pv(player);
  const b = pv(banker);
  const winner = (p > b ? "player" : b > p ? "banker" : "tie") as BaccaratSide;
  const settlements = [];
  for (const row of live) {
    const side = row.kind.replace("baccarat-", "") as BaccaratSide;
    let prize = 0;
    if (side === winner) prize = side === "tie" ? row.amount * 9 : side === "banker" ? Math.floor(row.amount * 1.95) : row.amount * 2;
    if (prize > 0) await giveChips(db, row.player_id, prize, "baccarat", `baccarat ${winner} +${prize}`);
    settlements.push({ playerId: row.player_id, side, bet: row.amount, prize });
  }

  state.player = player;
  state.banker = banker;
  state.winner = winner;
  state.settlements = settlements;
  state.coupBets = {};
  state.coupRound = t.round + 1;
  const round = t.round + 1;
  await saveTable(db, { ...t, state, round });
  return { result: { player, banker, winner, settlements } };
}

// ---------- VIDEO POKER (Jacks or better, solo hand, visible to party) ----------
export async function videopokerDeal(db: Db, me: any, t: any, body: any): Promise<{ result?: any }> {
  const state = t.state as any;
  const bet = requireBet(body.amount);
  if (!(await takeChips(db, me.id, bet, "videopoker", "video poker deal"))) throw new Error("Not enough chips.");
  const d = deck();
  const hand = [d.pop()!, d.pop()!, d.pop()!, d.pop()!, d.pop()!];
  state.hands = state.hands || {};
  state.hands[me.id] = { cards: hand, deck: d, bet, name: me.display };
  await saveTable(db, { ...t, state });
  return { result: { hand } };
}

export async function videopokerDraw(db: Db, me: any, t: any, body: any): Promise<{ result?: any }> {
  const state = t.state as any;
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

// ---------- KENO ----------
export async function kenoPlay(db: Db, me: any, t: any, body: any): Promise<{ result?: any }> {
  const state = t.state as any;
  const bet = requireBet(body.amount);
  const picks: number[] = [...new Set((body.picks as number[] || []).map(Number))].filter((n) => n >= 1 && n <= 40).slice(0, 5);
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
