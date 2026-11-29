import type { Db } from "./pgdb.js";
import { deck, handTotal } from "./cards.js";
import { giveChips, takeChips } from "./chips.js";
import { requireBet, saveTable } from "./gtables.js";

// ---------- BLACKJACK (same table, same dealer, separate hands) ----------
export async function blackjackBet(db: Db, me: any, t: any, body: any): Promise<{ result?: any }> {
  const state = t.state as any;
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

export async function blackjackPlay(db: Db, me: any, t: any, type: string): Promise<{ result?: any }> {
  const state = t.state as any;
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
      hand.outcome = "bust";
      hand.prize = 0;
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

export async function finishBlackjack(db: Db, t: any, state: any, playerId: string, natural: boolean): Promise<{ result?: any }> {
  const hand = state.hands?.[playerId];
  if (!hand) throw new Error("No hand.");
  let dealer = [...(state.dealer || [])];
  let d = [...(state.deck || [])];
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
  hand.outcome = outcome;
  hand.prize = prize;
  if (prize > 0) await giveChips(db, playerId, prize, "blackjack", `blackjack ${outcome} +${prize}`);
  await saveTable(db, { ...t, state });
  return { result: { player: hand.cards, dealer, outcome, prize, pTotal: pt, dTotal: dt } };
}
