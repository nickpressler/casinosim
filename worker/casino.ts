import type { Db } from "./pgdb.js";
import { loadTable } from "./gtables.js";
import { crapsBet, crapsRemoveBet, crapsRoll, rouletteBet, rouletteRemoveBet, rouletteSettle, rouletteSpin, slotsSpin } from "./acts1.js";
import { blackjackBet, blackjackInsurance, blackjackPlay } from "./acts2.js";
import {
  baccaratDeal,
  baccaratRemoveBet,
  kenoPlay,
  pokerAnte,
  pokerRemoveAnte,
  pokerShowdown,
  videopokerDeal,
  videopokerDraw
} from "./acts3.js";

// Public engine API (unchanged): parties, tables, shared state, game actions.
export { getChips } from "./chips.js";
export {
  createGuestInvite,
  createParty,
  dissolveParty,
  formatInviteCode,
  joinParty,
  leaveParty,
  myPartyId,
  redeemGuestInvite,
  updatePartySettings
} from "./parties.js";
export { buildState } from "./gstate.js";
export { openTable, sit } from "./gtables.js";

export async function doAction(db: Db, me: any, type: string, body: any): Promise<{ result?: any }> {
  const tableId = String(body.tableId || "");
  if (!tableId) throw new Error("Choose a table first — open one from the floor.");
  const t = await loadTable(db, tableId);
  const game = t.game as string;
  if (t.party_id) {
    const { rows: gp } = await db.query(`SELECT games FROM public.casino_sim_parties WHERE id=$1 LIMIT 1`, [t.party_id]);
    const allowed = Array.isArray(gp[0]?.games) ? gp[0].games : null;
    if (allowed && !allowed.includes(game)) throw new Error("That game is not open in this party.");
  }

  switch (`${game}:${type}`) {
    case "slots:spin":
      return slotsSpin(db, me, t, body);
    case "roulette:bet":
      return rouletteBet(db, me, t, body);
    case "roulette:remove-bet":
      return rouletteRemoveBet(db, me, t, body);
    case "roulette:spin":
      return rouletteSpin(db, me, t);
    case "roulette:settle":
      return rouletteSettle(db, me, t);
    case "craps:bet":
      return crapsBet(db, me, t, body);
    case "craps:remove-bet":
      return crapsRemoveBet(db, me, t, body);
    case "craps:roll":
      return crapsRoll(db, me, t);
    case "blackjack:bet":
      return blackjackBet(db, me, t, body);
    case "blackjack:hit":
    case "blackjack:stand":
    case "blackjack:double":
      return blackjackPlay(db, me, t, type);
    case "blackjack:insurance":
      return blackjackInsurance(db, me, t, body);
    case "poker:ante":
      return pokerAnte(db, me, t, body);
    case "poker:remove-ante":
      return pokerRemoveAnte(db, me, t);
    case "poker:showdown":
      return pokerShowdown(db, me, t);
    case "baccarat:deal":
      return baccaratDeal(db, me, t, body);
    case "baccarat:remove-bet":
      return baccaratRemoveBet(db, me, t, body);
    case "videopoker:deal":
      return videopokerDeal(db, me, t, body);
    case "videopoker:draw":
      return videopokerDraw(db, me, t, body);
    case "keno:play":
      return kenoPlay(db, me, t, body);
    default:
      throw new Error("Unknown action for this table.");
  }
}
