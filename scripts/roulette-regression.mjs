import assert from "node:assert/strict";
import { register } from "node:module";

register("./ts-js-loader.mjs", import.meta.url);
const { rouletteBet, rouletteRemoveBet, rouletteSettle, rouletteSpin } = await import("../worker/acts1.ts");

function createDb() {
  const players = new Map([["player-a", 100]]);
  const bets = [];
  const tables = new Map();
  const db = {
    players,
    bets,
    tables,
    async query(text, params = []) {
      if (text.startsWith("INSERT INTO public.casino_sim_bets")) {
        const [tableId, playerId, round, kind, amount, payload] = params;
        const row = {
          id: `bet-${bets.length + 1}`,
          table_id: tableId,
          player_id: playerId,
          round,
          kind,
          amount,
          payload: JSON.parse(payload),
          created_at: new Date(Date.now() + bets.length).toISOString()
        };
        bets.push(row);
        return { rows: [row] };
      }
      if (text.startsWith("SELECT * FROM public.casino_sim_bets")) {
        const tableId = params[0];
        const round = params[1];
        const playerId = text.includes("player_id=$3") ? params[2] : null;
        let rows = bets.filter((bet) => bet.table_id === tableId && bet.round === round);
        if (playerId) rows = rows.filter((bet) => bet.player_id === playerId);
        rows = rows.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
        return { rows };
      }
      if (text.startsWith("DELETE FROM public.casino_sim_bets WHERE id=$1")) {
        const idx = bets.findIndex((bet) => bet.id === params[0]);
        if (idx >= 0) bets.splice(idx, 1);
        return { rows: [] };
      }
      if (text.startsWith("UPDATE public.casino_sim_players SET chips = chips -")) {
        const [playerId, amount] = params;
        const balance = players.get(playerId) ?? 0;
        if (balance < amount) return { rows: [] };
        players.set(playerId, balance - amount);
        return { rows: [{ chips: balance - amount }] };
      }
      if (text.startsWith("UPDATE public.casino_sim_players SET chips = chips +")) {
        const [playerId, amount] = params;
        players.set(playerId, (players.get(playerId) ?? 0) + amount);
        return { rows: [] };
      }
      if (text.startsWith("INSERT INTO public.casino_sim_ledger")) return { rows: [] };
      if (text.startsWith("UPDATE public.casino_sim_tables SET state = jsonb_set")) {
        const id = params[0];
        const spinId = params[1];
        const row = tables.get(id);
        if (row && row.state.phase === "spinning" && row.state.pending?.spinId === spinId) {
          row.state.phase = "settling";
          return { rows: [{ state: row.state }] };
        }
        return { rows: [] };
      }
      if (text.startsWith("SELECT state FROM public.casino_sim_tables WHERE id=$1")) {
        const row = tables.get(params[0]);
        return { rows: row ? [{ state: row.state }] : [] };
      }
      if (text.startsWith("UPDATE public.casino_sim_tables SET state")) {
        const [id, state, round] = params;
        tables.set(id, { ...(tables.get(id) ?? {}), state: JSON.parse(state), round });
        return { rows: [] };
      }
      throw new Error(`Unsupported query in regression fake: ${text}`);
    }
  };
  return db;
}

const db = createDb();
const table = { id: "table-a", round: 1, state: { phase: "betting" } };
db.tables.set(table.id, { state: table.state, round: table.round });
const loadTable = () => {
  const row = db.tables.get(table.id);
  return { id: table.id, round: row.round, state: JSON.parse(JSON.stringify(row.state)) };
};
const me = { id: "player-a", display: "Regression Alice" };
const sequence = [18.5 / 37, 10 / 37];
const realRandom = Math.random;
Math.random = () => sequence.shift() ?? realRandom();

// Placing bets and removing the last one refunds the chips.
await rouletteBet(db, me, loadTable(), { amount: 10, kind: "red" });
await rouletteBet(db, me, loadTable(), { amount: 5, kind: "straight", number: 5 });
assert.equal(db.players.get(me.id), 85);
let removed = await rouletteRemoveBet(db, me, loadTable(), {});
assert.equal(removed.result.refund, 5);
assert.equal(db.players.get(me.id), 90);
assert.equal(db.bets.filter((b) => b.round === 1).length, 1);

// A spin is pending for every client until the ball settles. Nothing is paid early.
const spun = await rouletteSpin(db, me, loadTable(), {});
assert.equal(spun.result.number, 18);
assert.equal(spun.result.color, "red");
let state = loadTable();
assert.ok(state.state.pending);
assert.equal(state.state.phase, "spinning");
assert.equal(db.players.get(me.id), 90);
await assert.rejects(rouletteSpin(db, me, loadTable(), {}), /spinning/i);
await assert.rejects(rouletteBet(db, me, loadTable(), { amount: 5, kind: "red" }), /spinning/i);
await assert.rejects(rouletteRemoveBet(db, me, loadTable(), { all: true }), /spinning/i);
await assert.rejects(rouletteSettle(db, me, loadTable()), /still spinning/i);

// Age the pending spin and settle it.
let row = db.tables.get(table.id);
row.state.pending.startedAt = Date.now() - 5000;
const settled = await rouletteSettle(db, me, loadTable());
assert.equal(settled.result.settled, true);
state = loadTable();
assert.equal(state.state.pending, null);
assert.equal(state.state.number, 18);
assert.equal(state.state.lastBets.length, 1);
assert.equal(state.state.lastBets[0].kind, "red");
assert.equal(state.round, 2);
assert.equal(db.players.get(me.id), 110);

// A losing straight bet can be placed and then cleared for a full refund.
await rouletteBet(db, me, loadTable(), { amount: 10, kind: "straight", number: 5 });
await rouletteBet(db, me, loadTable(), { amount: 5, kind: "black" });
assert.equal(db.players.get(me.id), 95);
const cleared = await rouletteRemoveBet(db, me, loadTable(), { all: true });
assert.equal(cleared.result.refund, 15);
assert.equal(db.players.get(me.id), 110);
assert.equal(db.bets.filter((b) => b.round === 2).length, 0);

await rouletteBet(db, me, loadTable(), { amount: 10, kind: "straight", number: 5 });
assert.equal(loadTable().state.lastBets, null);
await rouletteSpin(db, me, loadTable(), {});
row = db.tables.get(table.id);
row.state.pending.startedAt = Date.now() - 5000;
await rouletteSettle(db, me, loadTable());
state = loadTable();
assert.equal(state.state.number, 10);
assert.equal(state.state.lastBets.length, 1);
assert.equal(state.state.lastBets[0].kind, "straight");
assert.equal(db.players.get(me.id), 100);

// Replaying the same pending spin cannot settle it twice.
await rouletteBet(db, me, loadTable(), { amount: 10, kind: "red" });
await rouletteSpin(db, me, loadTable(), {});
row = db.tables.get(table.id);
row.state.pending.startedAt = Date.now() - 5000;
const pendingBefore = row.state.pending.spinId;
await rouletteSettle(db, me, loadTable());
await rouletteSettle(db, me, loadTable());
assert.equal(loadTable().state.pending, null);
assert.equal(loadTable().round, 4);
assert.notEqual(pendingBefore, null);

console.log("roulette pending-settle and bet-removal regression passed");
