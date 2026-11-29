import assert from "node:assert/strict";
import { register } from "node:module";

register("./ts-js-loader.mjs", import.meta.url);
const { blackjackInsurance, blackjackPlay } = await import("../worker/acts2.ts");

function createDb() {
  const players = new Map();
  const tables = new Map();
  const db = {
    players,
    tables,
    async query(text, params = []) {
      if (text.startsWith("INSERT INTO public.casino_sim_bets")) return { rows: [] };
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
      throw new Error(`Unsupported query in blackjack fake: ${text}`);
    }
  };
  return db;
}

function openTestTable(db, id, state, balances) {
  db.tables.set(id, { state, round: 1 });
  for (const [playerId, balance] of Object.entries(balances)) db.players.set(playerId, balance);
  return { id, ...db.tables.get(id) };
}

function refresh(db, table) {
  return { id: table.id, ...db.tables.get(table.id) };
}

const me = (id) => ({ id, display: id });

// Insurance must come before table play, and declining insurance keeps a losing hand losing.
{
  const db = createDb();
  let table = openTestTable(
    db,
    "insurance-order",
    {
      phase: "player",
      dealer: ["A♠", "6♣"],
      deck: ["5♦"],
      hands: {
        alice: {
          cards: ["9♥", "7♦"],
          bet: 100,
          live: true,
          natural: false,
          insuranceAvailable: true,
          insurance: 0,
          insuranceDecided: false
        }
      }
    },
    { alice: 900 }
  );
  await assert.rejects(blackjackPlay(db, me("alice"), refresh(db, table), "blackjack:hit"), /insurance/i);
  const declined = await blackjackInsurance(db, me("alice"), refresh(db, table), { decline: true });
  assert.equal(declined.result.insurance, "declined");
  await blackjackPlay(db, me("alice"), refresh(db, table), "blackjack:stand");
  table = refresh(db, table);
  assert.equal(table.state.hands.alice.outcome, "lose");
  assert.equal(table.state.hands.alice.insurancePrize, 0);
  assert.equal(db.players.get("alice"), 900);
}

// When one player decides, a pending teammate still blocks table play.
{
  const db = createDb();
  let table = openTestTable(
    db,
    "insurance-shared-window",
    {
      phase: "player",
      dealer: ["A♠", "9♣"],
      deck: [],
      hands: {
        alice: {
          cards: ["10♥", "8♦"],
          bet: 100,
          live: true,
          natural: false,
          insuranceAvailable: true,
          insurance: 0,
          insuranceDecided: false
        },
        bob: {
          cards: ["10♠", "9♥"],
          bet: 100,
          live: true,
          natural: false,
          insuranceAvailable: true,
          insurance: 0,
          insuranceDecided: false
        }
      }
    },
    { alice: 900, bob: 900 }
  );
  await blackjackInsurance(db, me("alice"), refresh(db, table), { decline: true });
  await assert.rejects(blackjackPlay(db, me("alice"), refresh(db, table), "blackjack:stand"), /waiting/i);
}

// A blackjack, paid insurance, and a non-blackjack all share the same dealer blackjack.
{
  const db = createDb();
  let table = openTestTable(
    db,
    "dealer-blackjack",
    {
      phase: "player",
      dealer: ["A♠", "K♣"],
      deck: [],
      hands: {
        alice: {
          cards: ["10♥", "10♦"],
          bet: 100,
          live: true,
          natural: false,
          insuranceAvailable: true,
          insurance: 0,
          insuranceDecided: false
        },
        bob: {
          cards: ["A♥", "K♦"],
          bet: 100,
          live: true,
          natural: true,
          insuranceAvailable: true,
          insurance: 0,
          insuranceDecided: false
        }
      }
    },
    { alice: 900, bob: 900 }
  );
  await blackjackInsurance(db, me("bob"), refresh(db, table), {});
  table = refresh(db, table);
  assert.equal(table.state.phase, "player");
  const settled = await blackjackInsurance(db, me("alice"), refresh(db, table), { amount: 50 });
  assert.equal(settled.result.outcome, "dealer blackjack");
  table = refresh(db, table);
  assert.equal(table.state.phase, "done");
  assert.equal(table.round, 2);
  assert.equal(table.state.hands.alice.insurancePrize, 150);
  assert.equal(table.state.hands.bob.outcome, "push");
  assert.equal(db.players.get("alice"), 1000);
  assert.equal(db.players.get("bob"), 1100);
}

// Insurance is unavailable without an ace, capped at half the bet, and decided once.
{
  const db = createDb();
  const table = openTestTable(
    db,
    "insurance-limits",
    {
      phase: "player",
      dealer: ["K♠", "9♣"],
      deck: [],
      hands: {
        alice: {
          cards: ["10♥", "8♦"],
          bet: 100,
          live: true,
          natural: false,
          insuranceAvailable: false,
          insurance: 0,
          insuranceDecided: false
        }
      }
    },
    { alice: 1000 }
  );
  await assert.rejects(blackjackInsurance(db, me("alice"), refresh(db, table), {}), /ace/i);

  const capped = openTestTable(
    db,
    "insurance-cap",
    {
      phase: "player",
      dealer: ["A♠", "9♣"],
      deck: [],
      hands: {
        bob: {
          cards: ["10♥", "8♦"],
          bet: 101,
          live: true,
          natural: false,
          insuranceAvailable: true,
          insurance: 0,
          insuranceDecided: false
        }
      }
    },
    { bob: 1000 }
  );
  await assert.rejects(blackjackInsurance(db, me("bob"), refresh(db, capped), { amount: 51 }), /1–50/);
  await blackjackInsurance(db, me("bob"), refresh(db, capped), {});
  await assert.rejects(blackjackInsurance(db, me("bob"), refresh(db, capped), { decline: true }), /already decided/);
}

console.log("blackjack insurance regression passed");
