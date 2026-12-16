import assert from "node:assert/strict";
import { register } from "node:module";

register("./ts-js-loader.mjs", import.meta.url);
const { crapsBet, crapsRemoveBet, crapsRoll, slotsSpin } = await import("../worker/acts1.ts");
const { baccaratDeal, baccaratRemoveBet, pokerAnte, pokerRemoveAnte, pokerShowdown, videopokerDraw } =
  await import("../worker/acts3.ts");
const { best5, compareRanks } = await import("../worker/gpoker.ts");

function createDb() {
  const players = new Map();
  const tables = new Map();
  const bets = [];
  let seq = 0;
  const db = {
    players,
    tables,
    bets,
    async query(raw, params = []) {
      const q = raw.replace(/\s+/g, " ").trim();
      if (q.startsWith("INSERT INTO public.casino_sim_bets")) {
        const [table_id, player_id, round, kind, amount, payload] = params;
        const row = {
          id: `bet-${++seq}`,
          table_id,
          player_id,
          round,
          kind,
          amount: Number(amount),
          payload: JSON.parse(payload || "{}"),
          created_at: new Date(Date.now() + seq).toISOString()
        };
        bets.push(row);
        return { rows: [{ id: row.id }] };
      }
      if (q.startsWith("SELECT b.*, p.display AS name FROM public.casino_sim_bets b")) {
        const [table_id, round] = params;
        return {
          rows: bets
            .filter((b) => b.table_id === table_id && b.round === round)
            .map((b) => ({ ...b, name: players.get(b.player_id)?.display || b.player_id }))
        };
      }
      if (q.startsWith("SELECT * FROM public.casino_sim_bets")) {
        const [table_id, round] = params;
        let rows = bets.filter((b) => b.table_id === table_id && b.round === round);
        if (q.includes("kind LIKE 'baccarat-%'")) rows = rows.filter((b) => b.kind.startsWith("baccarat-"));
        if (q.includes("player_id=$3")) rows = rows.filter((b) => b.player_id === params[2]);
        if (q.includes("ORDER BY created_at DESC")) rows = [...rows].reverse();
        return { rows: rows.map((b) => ({ ...b, payload: { ...b.payload } })) };
      }
      if (q.startsWith("DELETE FROM public.casino_sim_bets WHERE table_id=$1 AND round=$2 AND player_id=$3 AND kind='poker-ante'")) {
        const [table_id, round, player_id] = params;
        for (let i = bets.length - 1; i >= 0; i--) {
          const b = bets[i];
          if (b.table_id === table_id && b.round === round && b.player_id === player_id && b.kind === "poker-ante") {
            bets.splice(i, 1);
          }
        }
        return { rows: [] };
      }
      if (q.startsWith("DELETE FROM public.casino_sim_bets WHERE id=$1")) {
        const idx = bets.findIndex((b) => b.id === params[0]);
        if (idx >= 0) bets.splice(idx, 1);
        return { rows: [] };
      }
      if (q.startsWith("UPDATE public.casino_sim_players SET chips = chips -")) {
        const [playerId, amount] = params;
        const row = players.get(playerId);
        if (!row || row.chips < amount) return { rows: [] };
        row.chips -= amount;
        return { rows: [{ chips: row.chips }] };
      }
      if (q.startsWith("UPDATE public.casino_sim_players SET chips = chips +")) {
        const [playerId, amount] = params;
        const row = players.get(playerId);
        if (row) row.chips += amount;
        return { rows: [] };
      }
      if (q.startsWith("UPDATE public.casino_sim_bets SET payload = COALESCE(payload, '{}'::jsonb) || $2::jsonb WHERE id=$1")) {
        const [id, patch] = params;
        const row = bets.find((b) => b.id === id);
        if (row) row.payload = { ...(row.payload || {}), ...JSON.parse(patch) };
        return { rows: [] };
      }
      if (q.startsWith("INSERT INTO public.casino_sim_ledger")) return { rows: [] };
      if (q.startsWith("UPDATE public.casino_sim_tables SET state")) {
        const [id, state, round] = params;
        tables.set(id, { ...(tables.get(id) ?? {}), state: JSON.parse(state), round });
        return { rows: [] };
      }
      throw new Error(`Unsupported query in table-games fake: ${q}`);
    }
  };
  return db;
}

const load = (db, id) => ({ id, ...JSON.parse(JSON.stringify(db.tables.get(id))) });
const me = (id) => ({ id, display: id });
function seed(db, id, state, balances) {
  db.tables.set(id, { state, round: 1 });
  for (const [pid, chips] of Object.entries(balances)) db.players.set(pid, { id: pid, display: pid, chips });
}
const chips = (db, id) => db.players.get(id).chips;
const realRandom = Math.random;

// Poker: numeric hand comparison must not sort by string ("10" is not below "9").
assert.ok(compareRanks({ cat: 1, tie: [10, 9, 5, 3, 2] }, { cat: 1, tie: [9, 8, 5, 3, 2] }) > 0);
const bestTwoPair = best5(["10♠", "10♥", "9♣", "9♦", "5♣", "2♥", "3♠"]);
assert.equal(bestTwoPair.cat, 2);
assert.deepEqual(bestTwoPair.tie, [10, 9, 5]);

// Poker: one player can ante and beat or lose to the house; two players share the board.
{
  const db = createDb();
  seed(db, "poker", { phase: "ante", community: [], hands: {}, lastWinner: null }, { a: 1000, b: 1000 });
  let r = await pokerAnte(db, me("a"), load(db, "poker"), { amount: 50 });
  assert.equal(r.result.hole.length, 2);
  assert.equal(r.result.community.length, 5);
  let state = load(db, "poker").state;
  assert.equal(state.hands.a.cards.length, 2);
  assert.equal(chips(db, "a"), 950);
  await assert.rejects(pokerAnte(db, me("a"), load(db, "poker"), { amount: 50 }), /already have a hand/i);
  r = await pokerAnte(db, me("b"), load(db, "poker"), { amount: 25 });
  assert.equal(chips(db, "a") + chips(db, "b"), 1925);
  const settled = await pokerShowdown(db, me("a"), load(db, "poker"));
  assert.equal(settled.result.results.length, 2);
  assert.equal(settled.result.dealer.length, 2);
  const after = load(db, "poker");
  assert.equal(after.round, 2);
  assert.equal(after.state.phase, "ante");
  assert.deepEqual(after.state.hands, {});
  assert.ok(after.state.lastResult?.dealer?.cards?.length === 2);
  for (const res of settled.result.results) {
    const delta = res.prize - res.bet;
    const expected = res.outcome === "win" ? res.bet : res.outcome === "push" ? 0 : -res.bet;
    assert.equal(delta, expected);
  }
  const totalAfter = chips(db, "a") + chips(db, "b");
  assert.equal(totalAfter, 1925 + settled.result.results.reduce((s, x) => s + x.prize, 0));

  // Remove ante refunds the player and clears a one-player board.
  const aBefore = chips(db, "a");
  await pokerAnte(db, me("a"), load(db, "poker"), { amount: 40 });
  assert.equal(chips(db, "a"), aBefore - 40);
  const removed = await pokerRemoveAnte(db, me("a"), load(db, "poker"));
  assert.equal(removed.result.refund, 40);
  assert.equal(chips(db, "a"), aBefore);
  state = load(db, "poker").state;
  assert.equal(state.phase, "ante");
  assert.equal(state.community.length, 0);
}

// Baccarat: a settled coup resets for the next bet, and pending bets can be removed.
{
  const db = createDb();
  seed(db, "bac", { phase: "betting", player: [], banker: [], winner: null }, { a: 1000, b: 1000 });
  await baccaratDeal(db, me("a"), load(db, "bac"), { amount: 50, side: "player" });
  await baccaratDeal(db, me("b"), load(db, "bac"), { amount: 25, side: "banker" });
  let r = await baccaratDeal(db, me("a"), load(db, "bac"), { resolve: true });
  assert.ok(["player", "banker", "tie"].includes(r.result.winner));
  let state = load(db, "bac").state;
  assert.ok(state.winner);
  assert.equal(state.settlements.length, 2);
  assert.equal(chips(db, "a") + chips(db, "b") >= 0, true);
  const before = chips(db, "a") + chips(db, "b");
  await baccaratDeal(db, me("a"), load(db, "bac"), { amount: 10, side: "player" });
  state = load(db, "bac").state;
  assert.equal(state.winner, null);
  assert.equal(state.player.length, 0);
  assert.equal(state.coupBets.a.bet, 10);
  await baccaratDeal(db, me("a"), load(db, "bac"), { amount: 5, side: "player" });
  assert.equal(load(db, "bac").state.coupBets.a.bet, 15);
  const removed = await baccaratRemoveBet(db, me("a"), load(db, "bac"), { all: true });
  assert.equal(removed.result.refund, 15);
  assert.equal(load(db, "bac").state.coupBets.a, undefined);
  await assert.rejects(baccaratDeal(db, me("a"), load(db, "bac"), { resolve: true }), /at least one bet/i);
  const aBefore = chips(db, "a");
  const bBefore = chips(db, "b");
  await baccaratDeal(db, me("b"), load(db, "bac"), { amount: 20, side: "tie" });
  const r2 = await baccaratDeal(db, me("b"), load(db, "bac"), { resolve: true });
  assert.ok(r2.result.winner);
  const bResult = r2.result.settlements.find((s) => s.playerId === "b");
  assert.ok(bResult);
  assert.equal(chips(db, "a"), aBefore);
  assert.equal(chips(db, "b"), bBefore - 20 + bResult.prize);
}

// Craps: point, field, odds removal, and payouts for a shared roll.
{
  Math.random = () => 5 / 6; // die one = 6
  const seq = [5 / 6, 1 / 6]; // 6 + 2 = 8
  Math.random = () => seq.shift() ?? 5 / 6;
  const db = createDb();
  seed(db, "craps", { phase: "come-out", point: null, dice: [1, 6], history: [] }, { a: 1000, b: 1000 });
  await crapsBet(db, me("a"), load(db, "craps"), { kind: "pass", amount: 25 });
  await crapsBet(db, me("b"), load(db, "craps"), { kind: "pass", amount: 15 });
  let r = await crapsRoll(db, me("a"), load(db, "craps"));
  assert.equal(r.result.sum, 8);
  assert.equal(load(db, "craps").state.point, 8);
  assert.equal(chips(db, "a"), 975);
  assert.equal(chips(db, "b"), 985);
  await crapsBet(db, me("a"), load(db, "craps"), { kind: "odds", amount: 10 });
  assert.equal(chips(db, "a"), 965);
  const removed = await crapsRemoveBet(db, me("a"), load(db, "craps"), {});
  assert.equal(removed.result.refund, 10);
  assert.equal(chips(db, "a"), 975);
  assert.equal(load(db, "craps").state.stakes.some((s) => s.kind === "odds"), false);
  await crapsBet(db, me("a"), load(db, "craps"), { kind: "field", amount: 10 });
  assert.equal(chips(db, "a"), 965);
  seq.push(5 / 6, 1 / 6); // 6 + 2 = 8 again: pass + field pay
  r = await crapsRoll(db, me("a"), load(db, "craps"));
  assert.equal(r.result.sum, 8);
  assert.equal(chips(db, "a"), 1015);
  assert.equal(chips(db, "b"), 1015);
  const after = load(db, "craps");
  assert.equal(after.state.point, null);
  assert.equal(after.state.phase, "come-out");
  assert.equal(after.round, 2);
}

// Video poker: correct straight-flush, royal-flush, and four-of-a-kind multipliers.
{
  const db = createDb();
  seed(db, "vp", { hands: {} }, { a: 1000 });
  const deal = (cards, id) => {
    const row = load(db, "vp");
    row.state.hands.a = { cards, deck: ["2♠", "3♠", "4♠", "5♠", "6♠"], bet: 10, name: "a" };
    db.tables.set(id, { state: row.state, round: 1 });
  };
  deal(["10♠", "J♠", "Q♠", "K♠", "A♠"], "vp");
  let r = await videopokerDraw(db, me("a"), load(db, "vp"), { hold: [true, true, true, true, true] });
  assert.equal(r.result.prize, 2500);
  assert.match(r.result.label, /royal/i);
  deal(["5♥", "6♥", "7♥", "8♥", "9♥"], "vp");
  r = await videopokerDraw(db, me("a"), load(db, "vp"), { hold: [true, true, true, true, true] });
  assert.equal(r.result.prize, 500);
  deal(["7♠", "7♥", "7♦", "7♣", "2♠"], "vp");
  r = await videopokerDraw(db, me("a"), load(db, "vp"), { hold: [true, true, true, true, true] });
  assert.equal(r.result.prize, 250);
}

// Slots: triple sevens pay 50x plus the jackpot and reset it.
{
  Math.random = () => 0.999; // highest weight bucket = 7️⃣ on all three reels
  const db = createDb();
  seed(db, "slots", { spins: {}, jackpot: 1000, biggest: null }, { a: 1000 });
  const r = await slotsSpin(db, me("a"), load(db, "slots"), { bet: 10 });
  assert.deepEqual(r.result.spin, ["7️⃣", "7️⃣", "7️⃣"]);
  assert.equal(r.result.jackpotHit, true);
  const state = load(db, "slots").state;
  assert.equal(r.result.win, 500 + 1001);
  assert.equal(state.jackpot, 1000);
  assert.equal(chips(db, "a"), 1000 - 10 + 1501);
}
Math.random = realRandom;

console.log("table games regression passed");
