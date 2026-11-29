import type { Db } from "./pgdb.js";
import { deck, handTotal } from "./cards.js";
import { giveChips, takeChips } from "./chips.js";
import { requireBet, saveTable } from "./gtables.js";

// ---------- BLACKJACK ----------
// One shoe and one dealer per round. The first bet cuts the shoe; anyone who
// joins the same round gets the same two dealer cards and the same deck.
// Nobody is scored until every hand is done, then the dealer draws once.

export async function blackjackBet(db: Db, me: any, t: any, body: any): Promise<{ result?: any }> {
  const state = t.state as any;
  const bet = requireBet(body.amount);
  const existing = state.hands?.[me.id];
  if (existing?.live) throw new Error("Finish this hand first.");
  if (state.phase === "player" && existing) throw new Error("Wait for this round to finish.");
  if (!(await takeChips(db, me.id, bet, "blackjack", "blackjack bet"))) throw new Error("Not enough chips.");

  if (state.phase !== "player" || !state.dealer?.length) {
    const d = deck();
    state.deck = d;
    state.dealer = [d.pop()!, d.pop()!];
    state.hands = {};
    state.phase = "player";
  }

  const d = state.deck as string[];
  const player = [d.pop()!, d.pop()!];
  state.hands = state.hands || {};
  const natural = handTotal(player).total === 21;
  state.hands[me.id] = { cards: player, bet, live: !natural, natural, name: me.display };

  await db.query(`INSERT INTO public.casino_sim_bets (table_id, player_id, round, kind, amount, payload) VALUES ($1,$2,$3,$4,$5,$6)`, [
    t.id, me.id, t.round, "blackjack", bet, JSON.stringify({ player })
  ]);

  if (natural) return settleRound(db, t, state, me.id);
  await saveTable(db, { ...t, state });
  return { result: { player, dealer: [state.dealer[0], "🂠"] } };
}

export async function blackjackPlay(db: Db, me: any, t: any, type: string): Promise<{ result?: any }> {
  const state = t.state as any;
  const hand = state.hands?.[me.id];
  if (!hand?.live) throw new Error("Place a blackjack bet first.");
  if (state.phase !== "player") throw new Error("That round is already closed.");

  if (type === "blackjack:double") {
    if (hand.cards.length !== 2) throw new Error("You can only double on two cards.");
    if (!(await takeChips(db, me.id, hand.bet, "blackjack", "blackjack double"))) throw new Error("Not enough chips to double.");
    hand.bet *= 2;
    hand.cards.push(state.deck.pop());
    hand.live = false;
    return settleRound(db, t, state, me.id);
  }

  if (type === "blackjack:hit") {
    hand.cards.push(state.deck.pop());
    const { total } = handTotal(hand.cards);
    if (total > 21) {
      hand.live = false;
      hand.outcome = "bust";
      hand.prize = 0;
      const result = await settleRound(db, t, state, me.id);
      const dealer = state.phase === "player" ? [state.dealer[0], "🂠"] : state.dealer;
      return { result: { ...(result.result || {}), player: hand.cards, dealer, outcome: "bust", total } };
    }
    await saveTable(db, { ...t, state });
    return { result: { player: hand.cards, dealer: [state.dealer[0], "🂠"], total } };
  }

  hand.live = false;
  return settleRound(db, t, state, me.id);
}

/** Draws the dealer once for the whole table and scores every finished hand. */
async function settleRound(db: Db, t: any, state: any, actorId?: string): Promise<{ result?: any }> {
  const hands = Object.entries<any>(state.hands || {});
  if (hands.some(([, h]) => h.live)) {
    await saveTable(db, { ...t, state });
    return {};
  }

  let dealer = [...(state.dealer || [])];
  let d = [...(state.deck || [])];
  const total = (cs: string[]) => handTotal(cs).total;
  while (total(dealer) < 17) dealer.push(d.pop()!);
  state.dealer = dealer;
  state.deck = d;

  for (const [pid, h] of hands) {
    if (h.prize !== undefined) continue;
    const pt = total(h.cards);
    const dt = total(dealer);
    let prize = 0;
    let outcome = "";
    if (h.natural && pt === 21) {
      prize = Math.floor(h.bet * 2.5);
      outcome = "blackjack";
    } else if (pt > 21) {
      outcome = "bust";
    } else if (dt > 21 || pt > dt) {
      prize = h.bet * 2;
      outcome = "win";
    } else if (pt === dt) {
      prize = h.bet;
      outcome = "push";
    } else {
      outcome = "lose";
    }
    h.live = false;
    h.outcome = outcome;
    h.prize = prize;
    if (prize > 0) await giveChips(db, pid, prize, "blackjack", `blackjack ${outcome} +${prize}`);
  }

  state.phase = "done";
  const round = t.round + 1;
  await saveTable(db, { ...t, state, round });

  const mine = actorId ? state.hands?.[actorId] : null;
  return mine
    ? {
        result: {
          player: mine.cards,
          dealer,
          outcome: mine.outcome,
          prize: mine.prize,
          pTotal: total(mine.cards),
          dTotal: total(dealer)
        }
      }
    : {};
}
