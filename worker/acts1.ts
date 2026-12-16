import type { Db } from "./pgdb.js";
import { giveChips, takeChips } from "./chips.js";
import { requireBet, saveTable } from "./gtables.js";
import { rouletteColor, roulettePayout, slotPayout, slotSpin } from "./grand.js";

// ---------- SLOTS (each seated friend spins their own machine, shown side-by-side) ----------
export async function slotsSpin(db: Db, me: any, t: any, body: any): Promise<{ result?: any }> {
  const state = t.state as any;
  const bet = requireBet(body.bet);
  if (!(await takeChips(db, me.id, bet, "slots", "slots spin"))) throw new Error("Not enough chips for that spin.");
  if (typeof state.jackpot !== "number" || !Number.isFinite(state.jackpot)) state.jackpot = 1000;
  state.jackpot += Math.max(1, Math.floor(bet * 0.05));
  const spin = slotSpin();
  let win = slotPayout(spin, bet);
  let jackpotHit = false;
  if (spin[0] === "7️⃣" && spin[1] === "7️⃣" && spin[2] === "7️⃣") {
    jackpotHit = true;
    win += state.jackpot;
    state.jackpot = 1000;
  }
  if (win > 0) {
    await giveChips(db, me.id, win, "slots", `slots ${spin.join("")} +${win}${jackpotHit ? " JACKPOT" : ""}`);
  }
  state.spins = state.spins || {};
  state.spins[me.id] = { name: me.display, spin, bet, win, jackpotHit, at: Date.now() };
  if (!state.biggest || win > state.biggest.amount) {
    state.biggest = win > 0 ? { name: me.display, amount: win, spin, at: Date.now() } : state.biggest || null;
  }
  await saveTable(db, { ...t, state });
  await db.query(`INSERT INTO public.casino_sim_bets (table_id, player_id, round, kind, amount, payload) VALUES ($1,$2,$3,$4,$5,$6)`, [
    t.id, me.id, t.round, "slots", bet, JSON.stringify({ spin, win, jackpotHit })
  ]);
  return { result: { spin, win, jackpotHit, jackpot: state.jackpot } };
}

// ---------- ROULETTE (one shared wheel, everybody's bets ride the same spin) ----------
const ROULETTE_KINDS = ["straight", "red", "black", "even", "odd", "low", "high", "dozen1", "dozen2", "dozen3"];

function rouletteIsSpinning(state: any): boolean {
  return Boolean(state.pending) || state.phase === "spinning" || state.phase === "settling";
}

export async function rouletteBet(db: Db, me: any, t: any, body: any): Promise<{ result?: any }> {
  const state = t.state as any;
  if (rouletteIsSpinning(state)) throw new Error("The wheel is spinning — wait for the ball to settle.");
  const bet = requireBet(body.amount);
  const kind = String(body.kind || "red");
  if (!ROULETTE_KINDS.includes(kind)) throw new Error("That is not a roulette bet.");
  const number = kind === "straight" ? Math.floor(Number(body.number ?? -1)) : -1;
  if (kind === "straight" && (number < 0 || number > 36)) throw new Error("Pick a roulette number from 0 to 36.");
  if (!(await takeChips(db, me.id, bet, "roulette", `roulette ${kind}`))) throw new Error("Not enough chips.");
  await db.query(`INSERT INTO public.casino_sim_bets (table_id, player_id, round, kind, amount, payload) VALUES ($1,$2,$3,$4,$5,$6)`, [
    t.id, me.id, t.round, kind, bet, JSON.stringify({ number })
  ]);
  // A chip on the felt starts a fresh round: the previous spin's settled
  // snapshot no longer applies, so nobody can win against a finished wheel.
  state.lastBets = null;
  state.phase = "betting";
  await saveTable(db, { ...t, state });
  return {};
}

export async function rouletteRemoveBet(db: Db, me: any, t: any, body: any): Promise<{ result?: any }> {
  const state = t.state as any;
  if (rouletteIsSpinning(state)) throw new Error("The wheel is spinning — wait for the ball to settle.");
  const { rows } = await db.query(
    `SELECT * FROM public.casino_sim_bets WHERE table_id=$1 AND round=$2 AND player_id=$3 ORDER BY created_at DESC`,
    [t.id, t.round, me.id]
  );
  const mine = rows.filter((b: any) => ROULETTE_KINDS.includes(b.kind));
  let chosen: any[];
  if (body?.all === true) chosen = mine;
  else if (body?.betId) chosen = mine.filter((b: any) => String(b.id) === String(body.betId));
  else chosen = mine.slice(0, 1);
  if (!chosen.length) throw new Error("You have no bet on the felt to remove.");
  let refund = 0;
  for (const b of chosen) {
    await db.query(`DELETE FROM public.casino_sim_bets WHERE id=$1`, [b.id]);
    refund += Number(b.amount) || 0;
  }
  if (refund > 0) await giveChips(db, me.id, refund, "roulette", `roulette bet removed +${refund}`);
  state.lastBets = null;
  await saveTable(db, { ...t, state });
  return { result: { removed: chosen.length, refund } };
}

export async function rouletteSpin(db: Db, me: any, t: any): Promise<{ result?: any }> {
  const state = t.state as any;
  if (rouletteIsSpinning(state)) throw new Error("The wheel is spinning — wait for the ball to settle.");
  const { rows: bets } = await db.query(`SELECT * FROM public.casino_sim_bets WHERE table_id=$1 AND round=$2`, [t.id, t.round]);
  if (!bets.length) throw new Error("Place a bet first — your friends' bets ride the same spin.");
  const n = Math.floor(Math.random() * 37);
  const color = rouletteColor(n);
  const startedAt = Date.now();
  const durationMs = 4200;
  const spinId = `${startedAt}-${crypto.randomUUID()}`;
  // Freeze exactly the bets that ride this spin. The ball animation runs for
  // every player at the table; payouts are credited only when it settles.
  const snapshot = bets.map((b: any) => ({
    id: b.id,
    playerId: b.player_id,
    kind: b.kind,
    amount: b.amount,
    payload: b.payload
  }));
  state.pending = { spinId, startedAt, durationMs, number: n, color, bets: snapshot };
  state.phase = "spinning";
  state.lastBets = null;
  await saveTable(db, { ...t, state });
  return { result: { number: n, color, spinId, startedAt, durationMs } };
}

export async function rouletteSettle(db: Db, me: any, t: any): Promise<{ result?: any }> {
  const state = t.state as any;
  const pending = state.pending;
  if (!pending) return { result: { settled: true, number: state.number, color: state.color } };
  const now = Date.now();
  if (now < Number(pending.startedAt || 0) + Number(pending.durationMs || 0)) {
    throw new Error("The wheel is still spinning.");
  }
  // Claim the settlement atomically so only one client can pay the spin.
  const claim = await db.query(
    `UPDATE public.casino_sim_tables SET state = jsonb_set(state, '{phase}', '"settling"'), updated_at=now() WHERE id=$1 AND state->>'phase'='spinning' AND state->'pending'->>'spinId'=$2 RETURNING state`,
    [t.id, pending.spinId]
  );
  if (!claim.rows[0]) {
    const { rows } = await db.query(`SELECT state FROM public.casino_sim_tables WHERE id=$1`, [t.id]);
    const fresh = rows[0]?.state;
    if (fresh?.pending) return { result: { settling: true } };
    return { result: { settled: true, number: fresh?.number ?? state.number, color: fresh?.color ?? state.color } };
  }
  for (const b of pending.bets || []) {
    const mult = roulettePayout(b.kind, b.payload, pending.number);
    if (mult >= 0) {
      const prize = b.amount * (mult + 1);
      await giveChips(db, b.playerId, prize, "roulette", `roulette ${pending.number}${String(pending.color)[0]} +${prize}`);
    }
  }
  state.number = pending.number;
  state.color = pending.color;
  state.history = [pending.number, ...(state.history || [])].slice(0, 10);
  state.lastBets = (pending.bets || []).map((b: any) => ({
    id: b.id,
    playerId: b.playerId,
    kind: b.kind,
    amount: b.amount,
    payload: b.payload
  }));
  state.pending = null;
  state.phase = "betting";
  const round = t.round + 1;
  await saveTable(db, { ...t, state, round });
  return { result: { settled: true, number: pending.number, color: pending.color, round } };
}

// ---------- CRAPS (shared dice, every printed bet rides the same roll) ----------
type CrapsKind = "pass" | "dont" | "field" | "come" | "odds" | "big6" | "big8";
type CrapsStake = {
  id: string;
  playerId: string;
  name?: string;
  kind: CrapsKind;
  amount: number;
  number: number | null;
};
const CRAPS_KINDS: CrapsKind[] = ["pass", "dont", "field", "come", "odds", "big6", "big8"];
const LINE_KINDS: CrapsKind[] = ["pass", "dont", "come"];

function crapsTableStakes(state: any): CrapsStake[] {
  return Array.isArray(state.stakes)
    ? state.stakes.filter((s: any) => s && CRAPS_KINDS.includes(s.kind) && Number.isFinite(s.amount))
    : [];
}

async function crapsOpenStakes(db: Db, state: any, t: any): Promise<{ open: CrapsStake[] }> {
  const { rows: bets } = await db.query(
    `SELECT b.*, p.display AS name FROM public.casino_sim_bets b LEFT JOIN public.casino_sim_players p ON p.id = b.player_id WHERE b.table_id=$1 AND b.round=$2 ORDER BY b.created_at`,
    [t.id, t.round]
  );
  const closed = new Set<string>(Array.isArray(state.closedStakeIds) ? state.closedStakeIds : []);
  const open = new Map<string, CrapsStake>();
  for (const s of crapsTableStakes(state)) open.set(String(s.id), { ...s, id: String(s.id) });
  for (const b of bets) {
    if (!b || !CRAPS_KINDS.includes(b.kind)) continue;
    const id = String(b.id);
    if (open.has(id) || closed.has(id)) continue;
    if (b.payload?.active === false) {
      closed.add(id);
      continue;
    }
    open.set(id, {
      id,
      playerId: b.player_id,
      name: b.name,
      kind: b.kind,
      amount: Number(b.amount),
      number: typeof b.payload?.number === "number" ? b.payload.number : state.point ?? null
    });
  }
  state.closedStakeIds = [...closed];
  return { open: [...open.values()] };
}

async function closeCrapsStake(db: Db, state: any, stake: CrapsStake, outcome: string): Promise<void> {
  const closed = new Set<string>(Array.isArray(state.closedStakeIds) ? state.closedStakeIds : []);
  closed.add(String(stake.id));
  state.closedStakeIds = [...closed];
  await db.query(`UPDATE public.casino_sim_bets SET payload = COALESCE(payload, '{}'::jsonb) || $2::jsonb WHERE id=$1`, [
    stake.id,
    JSON.stringify({ active: false, outcome })
  ]);
}

function oddsPrize(amount: number, number: number): number {
  if (number === 4 || number === 10) return amount * 3;
  if (number === 5 || number === 9) return Math.floor((amount * 5) / 2);
  return Math.floor((amount * 11) / 5);
}

function fieldPrize(amount: number, number: number): number {
  if (number === 2 || number === 12) return amount * 3;
  if ([3, 4, 9, 10, 11].includes(number)) return amount * 2;
  return 0;
}

export async function crapsBet(db: Db, me: any, t: any, body: any): Promise<{ result?: any }> {
  const state = t.state as any;
  const kind = String(body.kind || "pass") as CrapsKind;
  if (!CRAPS_KINDS.includes(kind)) throw new Error("That is not a bet on this layout.");
  const bet = requireBet(body.amount);
  const { open } = await crapsOpenStakes(db, state, t);
  const point = state.point ?? null;

  if (kind === "come" && !point) throw new Error("Come bets open after the point is set.");
  let oddsNumber: number | null = null;
  if (kind === "odds") {
    if (!point) throw new Error("Odds go behind a pass or come number after the point is set.");
    const pass = open.some((s) => s.playerId === me.id && s.kind === "pass" && s.number === point);
    const come = open.find((s) => s.playerId === me.id && s.kind === "come" && typeof s.number === "number");
    if (!pass && !come) throw new Error("Take odds only behind your own pass or numbered come bet.");
    oddsNumber = pass ? point : come!.number;
  }
  if (!(await takeChips(db, me.id, bet, "craps", `craps ${kind}`))) throw new Error("Not enough chips.");
  const number = kind === "odds" ? oddsNumber : kind === "pass" || kind === "dont" ? point : null;
  const { rows } = await db.query(
    `INSERT INTO public.casino_sim_bets (table_id, player_id, round, kind, amount, payload) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
    [t.id, me.id, t.round, kind, bet, JSON.stringify({ active: true, number })]
  );
  const stake: CrapsStake = {
    id: String(rows[0]?.id ?? `${me.id}-${Date.now()}`),
    playerId: me.id,
    name: me.display,
    kind,
    amount: bet,
    number
  };
  state.stakes = [...open, stake];
  if (state.point === undefined) state.point = null;
  await saveTable(db, { ...t, state });
  return { result: { pending: true, stake } };
}

export async function crapsRemoveBet(db: Db, me: any, t: any, body: any): Promise<{ result?: any }> {
  const state = t.state as any;
  const { open } = await crapsOpenStakes(db, state, t);
  const mine = open.filter((s) => s.playerId === me.id);
  let chosen: CrapsStake[];
  if (body?.all === true) chosen = mine;
  else if (body?.stakeId) chosen = mine.filter((s) => String(s.id) === String(body.stakeId));
  else chosen = mine.slice(-1);
  if (!chosen.length) throw new Error("You have no open bet to remove.");
  const ids = new Set(chosen.map((s) => String(s.id)));
  const closed = new Set<string>(Array.isArray(state.closedStakeIds) ? state.closedStakeIds : []);
  let refund = 0;
  const removeStake = async (stake: CrapsStake) => {
    await db.query(`DELETE FROM public.casino_sim_bets WHERE id=$1`, [stake.id]);
    closed.add(String(stake.id));
    refund += stake.amount;
  };
  for (const s of chosen) await removeStake(s);
  let remaining = open.filter((s) => !ids.has(String(s.id)));
  // Refund any odds whose pass/come number was just removed.
  const orphans = remaining.filter(
    (s) =>
      s.kind === "odds" &&
      !remaining.some(
        (line) =>
          line.playerId === s.playerId &&
          (line.kind === "pass" || (line.kind === "come" && line.number === s.number))
      )
  );
  for (const o of orphans) await removeStake(o);
  const orphanIds = new Set(orphans.map((o) => String(o.id)));
  remaining = remaining.filter((s) => !orphanIds.has(String(s.id)));
  if (!remaining.some((s) => LINE_KINDS.includes(s.kind))) {
    state.point = null;
    state.phase = "come-out";
  }
  state.closedStakeIds = [...closed];
  state.stakes = remaining;
  if (refund > 0) await giveChips(db, me.id, refund, "craps", `craps bet removed +${refund}`);
  await saveTable(db, { ...t, state });
  return { result: { removed: chosen.length + orphans.length, refund, stakes: remaining } };
}

export async function crapsRoll(db: Db, me: any, t: any): Promise<{ result?: any }> {
  const state = t.state as any;
  const { open } = await crapsOpenStakes(db, state, t);
  if (!open.some((s) => LINE_KINDS.includes(s.kind))) throw new Error("Place a pass, don't-pass, or come bet first.");
  const d1 = 1 + Math.floor(Math.random() * 6);
  const d2 = 1 + Math.floor(Math.random() * 6);
  const sum = d1 + d2;
  let point = (state.point as number | null) ?? null;
  const remaining = new Map<string, CrapsStake>(open.map((s) => [String(s.id), { ...s }]));
  const resolutions: { name?: string; kind: string; outcome: string; amount: number; prize: number }[] = [];
  const wins = new Set<string>();
  const losses = new Set<string>();

  const settle = async (stake: CrapsStake, outcome: "win" | "lose" | "push", prize = 0) => {
    if (!remaining.has(String(stake.id))) return;
    remaining.delete(String(stake.id));
    if (prize > 0) {
      const label = outcome === "push" ? "returned" : `wins ${sum}`;
      await giveChips(db, stake.playerId, prize, "craps", `craps ${stake.kind} ${label}`);
    }
    await closeCrapsStake(db, state, stake, outcome);
    resolutions.push({ name: stake.name, kind: stake.kind, outcome, amount: stake.amount, prize });
  };

  if (!point) {
    for (const s of [...remaining.values()]) {
      if (s.kind === "pass" || s.kind === "come") {
        if (sum === 7 || sum === 11) {
          wins.add(`${s.playerId}:${sum}`);
          await settle(s, "win", s.amount * 2);
        } else if (sum === 2 || sum === 3 || sum === 12) {
          losses.add(`${s.playerId}:${sum}`);
          await settle(s, "lose");
        } else {
          s.number = sum;
          remaining.set(String(s.id), s);
        }
      } else if (s.kind === "dont") {
        if (sum === 2 || sum === 3) {
          wins.add(`${s.playerId}:${sum}`);
          await settle(s, "win", s.amount * 2);
        } else if (sum === 12) {
          await settle(s, "push", s.amount);
        } else if (sum === 7 || sum === 11) {
          losses.add(`${s.playerId}:${sum}`);
          await settle(s, "lose");
        } else {
          s.number = sum;
          remaining.set(String(s.id), s);
        }
      }
    }
    if ([...remaining.values()].some((s) => s.kind === "pass" || s.kind === "dont" || s.kind === "come")) {
      point = sum;
    }
  } else {
    for (const s of [...remaining.values()]) {
      if (s.kind !== "come" || s.number !== null) continue;
      if (sum === 7 || sum === 11) {
        wins.add(`${s.playerId}:${sum}`);
        await settle(s, "win", s.amount * 2);
      } else if (sum === 2 || sum === 3 || sum === 12) {
        losses.add(`${s.playerId}:${sum}`);
        await settle(s, "lose");
      } else {
        s.number = sum;
        remaining.set(String(s.id), s);
      }
    }
    for (const s of [...remaining.values()]) {
      if (s.kind === "pass" && s.number === point) {
        if (sum === point) {
          wins.add(`${s.playerId}:${sum}`);
          await settle(s, "win", s.amount * 2);
        } else if (sum === 7) {
          losses.add(`${s.playerId}:${sum}`);
          await settle(s, "lose");
        }
      } else if (s.kind === "dont" && s.number === point) {
        if (sum === 7) {
          wins.add(`${s.playerId}:${sum}`);
          await settle(s, "win", s.amount * 2);
        } else if (sum === point) {
          losses.add(`${s.playerId}:${sum}`);
          await settle(s, "lose");
        }
      } else if (s.kind === "come" && typeof s.number === "number") {
        if (sum === s.number) {
          wins.add(`${s.playerId}:${sum}`);
          await settle(s, "win", s.amount * 2);
        } else if (sum === 7) {
          losses.add(`${s.playerId}:${sum}`);
          await settle(s, "lose");
        }
      }
    }
  }

  for (const s of [...remaining.values()]) {
    if (s.kind !== "odds" || typeof s.number !== "number") continue;
    const key = `${s.playerId}:${s.number}`;
    if (wins.has(key)) await settle(s, "win", oddsPrize(s.amount, s.number));
    else if (losses.has(key)) await settle(s, "lose");
  }
  for (const s of [...remaining.values()]) {
    if (s.kind === "field") {
      const prize = fieldPrize(s.amount, sum);
      await settle(s, prize > 0 ? "win" : "lose", prize);
    } else if (s.kind === "big6") {
      if (sum === 6) await settle(s, "win", s.amount * 2);
      else if (sum === 7) await settle(s, "lose");
    } else if (s.kind === "big8") {
      if (sum === 8) await settle(s, "win", s.amount * 2);
      else if (sum === 7) await settle(s, "lose");
    }
  }
  for (const s of [...remaining.values()]) {
    if (s.kind !== "odds") continue;
    const matched = [...remaining.values()].some(
      (line) =>
        line.playerId === s.playerId &&
        (line.kind === "pass" || line.kind === "come") &&
        (line.number === null || line.number === s.number)
    );
    if (!matched) await settle(s, "push", s.amount);
  }

  const unresolved = [...remaining.values()];
  const lineOpen = unresolved.some((s) => LINE_KINDS.includes(s.kind));
  let round = t.round;
  if (lineOpen) {
    state.point = point;
  } else {
    state.point = null;
    state.closedStakeIds = [];
    round = t.round + 1;
  }
  state.stakes = unresolved;
  state.dice = [d1, d2];
  state.phase = state.point ? "point" : "come-out";
  state.history = [`${d1}+${d2}=${sum}`, ...(state.history || [])].slice(0, 10);
  await saveTable(db, { ...t, state, round });
  return { result: { d1, d2, sum, resolved: resolutions, point: state.point, stakes: unresolved } };
}
