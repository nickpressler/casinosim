import type { Db } from "./pgdb.js";
import { giveChips, takeChips } from "./chips.js";
import { requireBet, saveTable } from "./gtables.js";
import { rouletteColor, roulettePayout, slotPayout, slotSpin } from "./grand.js";

// ---------- SLOTS (each seated friend spins their own machine, shown side-by-side) ----------
export async function slotsSpin(db: Db, me: any, t: any, body: any): Promise<{ result?: any }> {
  const state = t.state as any;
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

// ---------- ROULETTE (one shared wheel, everybody's bets ride the same spin) ----------
export async function rouletteBet(db: Db, me: any, t: any, body: any): Promise<{ result?: any }> {
  const state = t.state as any;
  const bet = requireBet(body.amount);
  const kind = String(body.kind || "red");
  if (!(await takeChips(db, me.id, bet, "roulette", `roulette ${kind}`))) throw new Error("Not enough chips.");
  await db.query(`INSERT INTO public.casino_sim_bets (table_id, player_id, round, kind, amount, payload) VALUES ($1,$2,$3,$4,$5,$6)`, [
    t.id, me.id, t.round, kind, bet, JSON.stringify({ number: Number(body.number ?? -1) })
  ]);
  // A chip on the felt starts a fresh round: the previous spin's settled
  // snapshot no longer applies, so nobody can win against a finished wheel.
  state.lastBets = null;
  state.phase = "betting";
  await saveTable(db, { ...t, state });
  return {};
}

export async function rouletteSpin(db: Db, me: any, t: any): Promise<{ result?: any }> {
  const state = t.state as any;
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
  // Freeze exactly the bets that rode this spin. The client renders and pays
  // out from this snapshot, never from bets placed after the ball dropped.
  state.lastBets = bets.map((b: any) => ({
    playerId: b.player_id,
    kind: b.kind,
    amount: b.amount,
    payload: b.payload
  }));
  state.phase = "betting";
  const round = t.round + 1;
  await saveTable(db, { ...t, state, round });
  return { result: { number: n, color } };
}

// ---------- CRAPS (shared dice, shared table) ----------
export async function crapsBet(db: Db, me: any, t: any, body: any): Promise<{ result?: any }> {
  const state = t.state as any;
  const bet = requireBet(body.amount);
  const kind = String(body.kind || "pass");
  if (!(await takeChips(db, me.id, bet, "craps", `craps ${kind}`))) throw new Error("Not enough chips.");
  await db.query(`INSERT INTO public.casino_sim_bets (table_id, player_id, round, kind, amount, payload) VALUES ($1,$2,$3,$4,$5,$6)`, [
    t.id, me.id, t.round, kind, bet, JSON.stringify({})
  ]);
  await saveTable(db, { ...t, state });
  return {};
}

export async function crapsRoll(db: Db, me: any, t: any): Promise<{ result?: any }> {
  const state = t.state as any;
  const { rows: bets } = await db.query(`SELECT * FROM public.casino_sim_bets WHERE table_id=$1 AND round=$2`, [t.id, t.round]);
  if (!bets.length) throw new Error("Place a pass-line bet first.");
  const d1 = 1 + Math.floor(Math.random() * 6);
  const d2 = 1 + Math.floor(Math.random() * 6);
  const sum = d1 + d2;
  let point = state.point as number | null;
  let resolved: string = "point";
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
  } else if (resolved === "pass-lose") {
    point = null;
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
