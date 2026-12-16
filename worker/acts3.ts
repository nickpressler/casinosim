import type { Db } from "./pgdb.js";
import { cardValue, deck } from "./cards.js";
import { giveChips, takeChips } from "./chips.js";
import { requireBet, saveTable } from "./gtables.js";
import { POKER_NAMES, best5, compareRanks, pokerRank } from "./gpoker.js";

// ---------- POKER (shared community board, each player plays against the dealer) ----------
export async function pokerAnte(db: Db, me: any, t: any, body: any): Promise<{ result?: any }> {
  const state = t.state as any;
  const bet = requireBet(body.amount);
  if (state.hands && typeof state.hands === "object" && !Array.isArray(state.hands) && state.hands[me.id]) {
    throw new Error("You already have a hand in this round. Play the showdown or remove your ante.");
  }
  if (!(await takeChips(db, me.id, bet, "poker", "poker ante"))) throw new Error("Not enough chips.");
  let d: string[] = Array.isArray(state.deck) && state.deck.length >= 7 ? [...state.deck] : deck();
  if (!Array.isArray(state.community) || state.community.length !== 5) {
    if (!Array.isArray(state.dealerCards) || state.dealerCards.length !== 2) {
      state.dealerCards = [d.pop()!, d.pop()!];
    }
    state.community = [d.pop()!, d.pop()!, d.pop()!, d.pop()!, d.pop()!];
  } else if (!Array.isArray(state.dealerCards) || state.dealerCards.length !== 2) {
    state.dealerCards = [d.pop()!, d.pop()!];
  }
  const hole = [d.pop()!, d.pop()!];
  state.deck = d;
  state.hands = state.hands && typeof state.hands === "object" && !Array.isArray(state.hands) ? state.hands : {};
  state.hands[me.id] = { cards: hole, bet, name: me.display };
  state.lastResult = null;
  state.phase = "showdown-ready";
  await db.query(`INSERT INTO public.casino_sim_bets (table_id, player_id, round, kind, amount, payload) VALUES ($1,$2,$3,$4,$5,$6)`, [
    t.id, me.id, t.round, "poker-ante", bet, JSON.stringify({ hole })
  ]);
  await saveTable(db, { ...t, state });
  return { result: { hole, community: state.community } };
}

export async function pokerRemoveAnte(db: Db, me: any, t: any): Promise<{ result?: any }> {
  const state = t.state as any;
  const hand = state.hands?.[me.id];
  if (!hand) throw new Error("You have no ante in this round.");
  const refund = Number(hand.bet) || 0;
  delete state.hands[me.id];
  if (!Object.keys(state.hands).length) {
    state.hands = {};
    state.community = [];
    state.deck = [];
    state.dealerCards = [];
    state.phase = "ante";
  }
  await db.query(
    `DELETE FROM public.casino_sim_bets WHERE table_id=$1 AND round=$2 AND player_id=$3 AND kind='poker-ante'`,
    [t.id, t.round, me.id]
  );
  if (refund > 0) await giveChips(db, me.id, refund, "poker", `poker ante removed +${refund}`);
  await saveTable(db, { ...t, state });
  return { result: { refund, removed: 1 } };
}

export async function pokerShowdown(db: Db, me: any, t: any): Promise<{ result?: any }> {
  const state = t.state as any;
  const entries = Object.entries<any>(state.hands || {});
  if (!entries.length) throw new Error("Someone needs to ante first.");
  let d: string[] = Array.isArray(state.deck) ? [...state.deck] : [];
  let community: string[] = Array.isArray(state.community) ? state.community : [];
  if (community.length !== 5) {
    if (d.length < 5) d = deck();
    community = [d.pop()!, d.pop()!, d.pop()!, d.pop()!, d.pop()!];
  }
  let dealer: string[] | null =
    Array.isArray(state.dealerCards) && state.dealerCards.length === 2 ? state.dealerCards : null;
  if (!dealer) {
    if (d.length < 2) d = deck();
    dealer = [d.pop()!, d.pop()!];
  }
  const dealerBest = best5([...dealer, ...community]);
  const results: any[] = [];
  const winning: { name: string; hand: string; cards: string[] }[] = [];
  let pot = 0;
  for (const [pid, h] of entries) {
    const playerBest = best5([...h.cards, ...community]);
    const cmp = compareRanks(playerBest, dealerBest);
    const outcome = cmp > 0 ? "win" : cmp === 0 ? "push" : "lose";
    const prize = outcome === "win" ? h.bet * 2 : outcome === "push" ? h.bet : 0;
    pot += h.bet;
    if (prize > 0) {
      await giveChips(db, pid, prize, "poker", `poker ${POKER_NAMES[playerBest.cat]} ${outcome} +${prize}`);
    }
    const row = {
      playerId: pid,
      name: h.name,
      bet: h.bet,
      outcome,
      prize,
      hand: POKER_NAMES[playerBest.cat],
      cards: playerBest.hand
    };
    results.push(row);
    if (outcome === "win") winning.push({ name: h.name, hand: row.hand, cards: row.cards });
  }
  state.lastWinner = winning;
  state.lastResult = {
    dealer: { cards: dealer, hand: POKER_NAMES[dealerBest.cat], cardsBest: dealerBest.hand },
    results,
    community
  };
  state.hands = {};
  state.deck = [];
  state.community = [];
  state.dealerCards = [];
  state.phase = "ante";
  const round = t.round + 1;
  await saveTable(db, { ...t, state, round });
  return { result: { dealer, dealerHand: POKER_NAMES[dealerBest.cat], results, pot } };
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

    const coupPending =
      state.coupBets &&
      typeof state.coupBets === "object" &&
      !Array.isArray(state.coupBets) &&
      Object.keys(state.coupBets).length > 0;
    if (state.coupRound !== t.round || !coupPending) {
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

export async function baccaratRemoveBet(db: Db, me: any, t: any, body: any): Promise<{ result?: any }> {
  const state = t.state as any;
  const { rows } = await db.query(
    `SELECT * FROM public.casino_sim_bets WHERE table_id=$1 AND round=$2 AND player_id=$3 AND kind LIKE 'baccarat-%' ORDER BY created_at DESC`,
    [t.id, t.round, me.id]
  );
  const mine = rows.filter((b: any) => ["baccarat-player", "baccarat-banker", "baccarat-tie"].includes(b.kind));
  let chosen: any[];
  if (body?.all === true) chosen = mine;
  else if (body?.betId) chosen = mine.filter((b: any) => String(b.id) === String(body.betId));
  else chosen = mine.slice(0, 1);
  if (!chosen.length) throw new Error("You have no baccarat bet to remove.");
  let refund = 0;
  for (const b of chosen) {
    await db.query(`DELETE FROM public.casino_sim_bets WHERE id=$1`, [b.id]);
    const amount = Number(b.amount) || 0;
    refund += amount;
    const side = b.kind.replace("baccarat-", "");
    const entry = state.coupBets?.[me.id];
    if (entry && entry.side === side) {
      entry.bet -= amount;
      if (entry.bet <= 0) delete state.coupBets[me.id];
    }
  }
  if (refund > 0) await giveChips(db, me.id, refund, "baccarat", `baccarat bet removed +${refund}`);
  await saveTable(db, { ...t, state });
  return { result: { removed: chosen.length, refund } };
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
  let label = POKER_NAMES[r.cat];
  if (r.cat === 8) {
    if (r.tie[0] === 14) {
      mult = 250;
      label = "royal flush";
    } else {
      mult = 50;
    }
  }
  else if (r.cat === 7) mult = 25;
  else if (r.cat === 6) mult = 9;
  else if (r.cat === 5) mult = 6;
  else if (r.cat === 4) mult = 4;
  else if (r.cat === 3) mult = 3;
  else if (r.cat === 2) mult = 2;
  else if (r.cat === 1 && r.tie[0] >= 11) mult = 1;
  const prize = h.bet * mult;
  if (prize > 0) await giveChips(db, me.id, prize, "videopoker", `video poker ${label} +${prize}`);
  delete state.hands[me.id];
  await db.query(`INSERT INTO public.casino_sim_bets (table_id, player_id, round, kind, amount, payload) VALUES ($1,$2,$3,$4,$5,$6)`, [
    t.id, me.id, t.round, "videopoker", h.bet, JSON.stringify({ hand, prize })
  ]);
  await saveTable(db, { ...t, state });
  return { result: { hand, prize, label: mult > 0 ? label : "no win" } };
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
