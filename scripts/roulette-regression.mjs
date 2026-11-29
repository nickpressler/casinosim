import assert from "node:assert/strict";
import { register } from "node:module";

register("./ts-js-loader.mjs", import.meta.url);
const { rouletteBet, rouletteSpin } = await import("../worker/acts1.ts");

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
          payload: JSON.parse(payload)
        };
        bets.push(row);
        return { rows: [row] };
      }
      if (text.startsWith("SELECT * FROM public.casino_sim_bets")) {
        const [tableId, round] = params;
        return { rows: bets.filter((bet) => bet.table_id === tableId && bet.round === round) };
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
let table = { id: "table-a", round: 1, state: { phase: "betting" } };
db.tables.set(table.id, { state: table.state, round: table.round });
const loadTable = () => ({ id: table.id, ...db.tables.get(table.id) });
const me = { id: "player-a", display: "Regression Alice" };
const sequence = [18.5 / 37, 10 / 37];
const realRandom = Math.random;
Math.random = () => sequence.shift() ?? realRandom();

await rouletteBet(db, me, loadTable(), { amount: 10, kind: "red" });
await rouletteSpin(db, me, loadTable(), {});
table = loadTable();
assert.equal(table.state.number, 18);
assert.equal(table.state.lastBets.length, 1);
assert.equal(table.state.lastBets[0].kind, "red");
assert.equal(db.players.get(me.id), 110);

await rouletteBet(db, me, loadTable(), { amount: 10, kind: "straight", number: 5 });
table = loadTable();
assert.equal(table.state.lastBets, null);
assert.equal(db.players.get(me.id), 100);
assert.equal(db.bets.filter((bet) => bet.round === 2).length, 1);

await rouletteSpin(db, me, loadTable(), {});
table = loadTable();
assert.equal(table.state.number, 10);
assert.equal(table.state.lastBets.length, 1);
assert.equal(table.state.lastBets[0].kind, "straight");
assert.equal(db.players.get(me.id), 100);

console.log("roulette post-spin regression passed");
