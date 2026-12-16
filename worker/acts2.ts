import type { Db } from "./pgdb.js";
import { deck, handTotal } from "./cards.js";
import { giveChips, takeChips } from "./chips.js";
import { requireBet, saveTable } from "./gtables.js";

// ---------- BLACKJACK ----------
// One shoe and one dealer per round. The first bet cuts the shoe; anyone who
// joins the same round gets the same two dealer cards and the same deck.
// When the dealer shows an ace, every two-card hand must accept or decline
// insurance before anyone can hit, stand, or double. Insurance costs up to
// half the original bet and pays 2:1 when the dealer's hole card is a ten.
// Nobody is scored until every hand and insurance decision is done, then the
// dealer draws once unless a dealer blackjack ends the round immediately.

const dealerUpcardIsAce = (dealer: string[]) => dealer[0]?.startsWith("A") ?? false;
const dealerHasBlackjack = (dealer: string[]) => dealer.length === 2 && handTotal(dealer).total === 21;
const pendingInsurance = (state: any) =>
  Object.values<any>(state.hands || {}).some(
    (h) => h && h.prize === undefined && h.insuranceAvailable && !h.insuranceDecided
  );
const handsObject = (state: any): Record<string, any> => {
  if (!state.hands || typeof state.hands !== "object" || Array.isArray(state.hands)) state.hands = {};
  return state.hands;
};
const roundIsHealthy = (state: any) =>
  state.phase === "player" &&
  Array.isArray(state.dealer) &&
  state.dealer.length >= 2 &&
  Array.isArray(state.deck) &&
  state.deck.length >= 4 &&
  !!state.hands &&
  typeof state.hands === "object" &&
  !Array.isArray(state.hands);
const roundIsActive = (state: any) =>
  Object.values<any>(state.hands || {}).some(
    (h) => h && h.prize === undefined && (h.live || (h.insuranceAvailable && !h.insuranceDecided))
  );

export async function blackjackBet(db: Db, me: any, t: any, body: any): Promise<{ result?: any }> {
  let table = t;
  const state = table.state as any;
  const bet = requireBet(body.amount);
  const hands = handsObject(state);
  const existing = hands[me.id];
  if (existing?.live) throw new Error("Finish this hand first.");
  if (state.phase === "player" && existing && roundIsActive(state)) {
    throw new Error("Wait for this round to finish.");
  }
  // A settled hand with no live hands left is a leftover from an interrupted
  // round. Start a clean round instead of locking this player out of cards.
  const staleRound = state.phase === "player" && !!existing && !roundIsActive(state);
  if (!(await takeChips(db, me.id, bet, "blackjack", "blackjack bet"))) throw new Error("Not enough chips.");

  if (!roundIsHealthy(state) || staleRound) {
    const d = deck();
    state.deck = d;
    state.dealer = [d.pop()!, d.pop()!];
    state.hands = {};
    state.phase = "player";
    if (staleRound) table = { ...table, round: table.round + 1 };
  }

  const d = state.deck as string[];
  const player = [d.pop()!, d.pop()!];
  state.hands = state.hands || {};
  const natural = handTotal(player).total === 21;
  const insuranceAvailable = dealerUpcardIsAce(state.dealer);
  state.hands[me.id] = {
    cards: player,
    bet,
    live: !natural || insuranceAvailable,
    natural,
    name: me.display,
    insuranceAvailable,
    insurance: 0,
    insuranceDecided: false
  };

  await db.query(`INSERT INTO public.casino_sim_bets (table_id, player_id, round, kind, amount, payload) VALUES ($1,$2,$3,$4,$5,$6)`, [
    table.id, me.id, table.round, "blackjack", bet, JSON.stringify({ player })
  ]);

  if (natural && !insuranceAvailable) return settleRound(db, table, state, me.id);
  await saveTable(db, { ...table, state });
  return { result: { player, dealer: [state.dealer[0], "🂠"], insuranceAvailable } };
}

export async function blackjackInsurance(db: Db, me: any, t: any, body: any): Promise<{ result?: any }> {
  const state = t.state as any;
  const hand = state.hands?.[me.id];
  if (state.phase !== "player") throw new Error("That round is already closed.");
  if (!hand) throw new Error("Place a blackjack bet first.");
  if (hand.prize !== undefined) throw new Error("That hand is already settled.");
  if (!dealerUpcardIsAce(state.dealer || [])) throw new Error("Insurance is only offered when the dealer shows an ace.");
  if (!hand.insuranceAvailable) throw new Error("Insurance is no longer available on that hand.");
  if (hand.insuranceDecided) throw new Error("Insurance is already decided for that hand.");
  if (hand.cards.length !== 2) throw new Error("Insurance must be taken before the third card.");

  const decline = body.decline === true || body.accept === false;
  if (!decline) {
    const max = Math.floor(hand.bet / 2);
    const amount = body.amount === undefined ? max : Math.floor(Number(body.amount));
    if (!Number.isFinite(amount) || amount < 1 || amount > max) throw new Error(`Insurance is 1–${max} chips.`);
    if (!(await takeChips(db, me.id, amount, "blackjack", "blackjack insurance"))) throw new Error("Not enough chips for insurance.");
    hand.insurance = amount;
  } else {
    hand.insurance = 0;
  }
  hand.insuranceDecided = true;
  if (hand.natural) hand.live = false;

  if (pendingInsurance(state)) {
    await saveTable(db, { ...t, state });
    return { result: { insurance: decline ? "declined" : "accepted", amount: hand.insurance, dealer: [state.dealer[0], "🂠"] } };
  }
  if (dealerHasBlackjack(state.dealer)) return settleDealerBlackjack(db, t, state, me.id);
  const settlement = await settleRound(db, t, state, me.id);
  if (settlement.result) return settlement;
  return { result: { insurance: decline ? "declined" : "accepted", amount: hand.insurance, dealer: [state.dealer[0], "🂠"] } };
}

export async function blackjackPlay(db: Db, me: any, t: any, type: string): Promise<{ result?: any }> {
  const state = t.state as any;
  const hand = state.hands?.[me.id];
  if (!hand) throw new Error("Place a blackjack bet first.");
  if (hand.prize !== undefined || !hand.live) throw new Error("That hand is already finished.");
  if (state.phase !== "player") throw new Error("That round is already closed.");
  if (dealerUpcardIsAce(state.dealer || [])) {
    if (hand.insuranceAvailable && !hand.insuranceDecided) {
      throw new Error(hand.natural ? "Take even money or let the blackjack ride first." : "Decide on insurance first.");
    }
    if (pendingInsurance(state)) throw new Error("Waiting for insurance decisions at this table.");
  }
  if (hand.natural) throw new Error("That blackjack is already finished.");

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

/** Ends the round immediately when the hole card gives the dealer blackjack. */
async function settleDealerBlackjack(db: Db, t: any, state: any, actorId?: string): Promise<{ result?: any }> {
  const dealer = [...(state.dealer || [])];
  const total = (cs: string[]) => handTotal(cs).total;

  for (const [pid, h] of Object.entries<any>(state.hands || {})) {
    if (h.prize !== undefined) continue;
    const insurancePrize = h.insurance > 0 ? h.insurance * 3 : 0;
    if (insurancePrize > 0) await giveChips(db, pid, insurancePrize, "blackjack", `blackjack insurance +${insurancePrize}`);
    const mainPrize = h.natural && total(h.cards) === 21 ? h.bet : 0;
    const outcome = h.natural && total(h.cards) === 21 ? "push" : "dealer blackjack";
    if (mainPrize > 0) await giveChips(db, pid, mainPrize, "blackjack", `blackjack ${outcome} +${mainPrize}`);
    h.live = false;
    h.outcome = outcome;
    h.insurancePrize = insurancePrize;
    h.prize = mainPrize + insurancePrize;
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
          insurancePrize: mine.insurancePrize ?? 0,
          pTotal: total(mine.cards),
          dTotal: total(dealer)
        }
      }
    : {};
}

/** Draws the dealer once for the whole table and scores every finished hand. */
async function settleRound(db: Db, t: any, state: any, actorId?: string): Promise<{ result?: any }> {
  const hands = Object.entries<any>(state.hands || {});
  if (pendingInsurance(state)) {
    await saveTable(db, { ...t, state });
    return {};
  }
  if (hands.some(([, h]) => h.live)) {
    await saveTable(db, { ...t, state });
    return {};
  }

  let dealer = [...(state.dealer || [])];
  let d = [...(state.deck || [])];
  const total = (cs: string[]) => handTotal(cs).total;
  const dealerNatural = dealerHasBlackjack(dealer);
  if (!dealerNatural) {
    while (total(dealer) < 17) dealer.push(d.pop()!);
    state.dealer = dealer;
    state.deck = d;
  }

  for (const [pid, h] of hands) {
    if (h.prize !== undefined) continue;
    const pt = total(h.cards);
    const dt = total(dealer);
    const insurancePrize = h.insurance > 0 && dealerNatural ? h.insurance * 3 : 0;
    if (insurancePrize > 0) await giveChips(db, pid, insurancePrize, "blackjack", `blackjack insurance +${insurancePrize}`);
    let prize = 0;
    let outcome = "";
    if (dealerNatural) {
      if (h.natural && pt === 21) {
        prize = h.bet;
        outcome = "push";
      } else {
        outcome = "dealer blackjack";
      }
    } else if (h.natural && pt === 21) {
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
    h.insurancePrize = insurancePrize;
    h.prize = prize + insurancePrize;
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
          insurancePrize: mine.insurancePrize ?? 0,
          pTotal: total(mine.cards),
          dTotal: total(dealer)
        }
      }
    : {};
}
