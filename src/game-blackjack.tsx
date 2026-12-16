import { useState } from "react";
import {
  BET_MIN,
  BetBar,
  CardSvg,
  ChipMark,
  Console,
  TableDefs,
  betProblem,
  fmt,
  handTotal,
  seatChips,
  useAct,
  type StageProps
} from "./game-shared";

/* ——— BLACKJACK ——— */

export function BlackjackStage({ table, meId, refresh }: StageProps) {
  const { busy, note, send, setNote } = useAct(table, refresh);
  const [amount, setAmount] = useState(50);
  const chips = seatChips(table, meId);
  const betNote = betProblem(amount, chips);
  const hands = table.state?.hands || {};
  const phase = table.state?.phase;
  const dealer: string[] = table.state?.dealer?.length ? table.state.dealer : [];
  const hideHole = phase === "player";
  const mine = hands[meId];
  // Keep the last dealt cards on screen while the refreshed table state arrives.
  const [preview, setPreview] = useState<string[] | null>(null);
  const displayHand = mine ?? (preview && preview.length === 2 ? { cards: preview, bet: amount, live: phase === "player" } : null);
  const dealerUpAce = dealer[0]?.startsWith("A") ?? false;
  const unresolvedInsurance = Object.values<any>(hands).filter(
    (h) => h && h.prize === undefined && h.insuranceAvailable && !h.insuranceDecided
  );
  const insuranceOpen = phase === "player" && dealerUpAce && unresolvedInsurance.length > 0;
  const mineOffer = Boolean(mine && mine.prize === undefined && mine.insuranceAvailable && !mine.insuranceDecided);
  const insurancePrice = mine ? Math.floor(mine.bet / 2) : 0;
  const waiting = !!mine && !mine.live && phase === "player" && !insuranceOpen;
  const mySeat = table.seats.find((s) => s.player?.id === meId)?.seat ?? -1;
  const cx = 500;
  const dealerY = 92;
  const seatCount = Math.max(1, table.seats.length);

  const seatPos = (i: number) => {
    const a = (150 - (seatCount === 1 ? 60 : (i / (seatCount - 1)) * 120)) * (Math.PI / 180);
    return { x: cx + Math.cos(a) * 300, y: dealerY + Math.sin(a) * 300 };
  };

  const call = async (type: string, extra: Record<string, unknown> = {}) => {
    const r = await send(type, extra);
    const res = r?.result;
    if (!res) return r;
    if (Array.isArray(res.player)) {
      setPreview(res.player);
    } else if (type === "stand" || type === "double") {
      setPreview(null);
    }
    if (res.insurance === "accepted") setNote(`Insurance accepted · ${fmt(res.amount)} chips.`);
    else if (res.insurance === "declined") setNote("Insurance declined.");
    else if (res.outcome === "dealer blackjack") {
      setNote(res.insurancePrize > 0 ? `Dealer blackjack · insurance paid ${fmt(res.insurancePrize)} chips.` : "Dealer blackjack.");
    }
    return r;
  };

  return (
    <div className="g-stage">
      <svg viewBox="0 0 1000 590" className="g-svg" role="img" aria-label="Blackjack table">
        <TableDefs id="bjk" />
        {/* standard blackjack table: straight dealer edge, half-round player edge */}
        <path d="M 88 46 H 912 A 412 412 0 0 1 88 46 Z" fill="url(#bjk-rail)" filter="url(#bjk-sh)" />
        <path d="M 106 64 H 894 A 394 394 0 0 1 106 64 Z" fill="#2b1b0d" />
        <path d="M 114 72 H 886 A 386 386 0 0 1 114 72 Z" fill="url(#bjk-felt)" stroke="rgba(226,200,148,0.36)" />
        <path d="M 114 72 H 886 A 386 386 0 0 1 114 72 Z" fill="url(#bjk-weave)" />

        <text x={cx} y={104} textAnchor="middle" className="g-felt-title">
          BLACKJACK
        </text>
        <text x={cx} y={124} textAnchor="middle" className="g-felt-caption">
          PAYS 3 TO 2
        </text>
        <text x={cx} y={142} textAnchor="middle" className="g-felt-sub">
          DEALER MUST DRAW TO 16 AND STAND ON ALL 17s · INSURANCE PAYS 2 TO 1
        </text>

        {/* dealer */}
        <g>
          <text x={cx - 128} y={166} textAnchor="end" className="g-dealer-label">
            DEALER
          </text>
          <rect x={cx - 120} y={176} width={64} height={30} rx={3} className="g-total" />
          <text x={cx - 88} y={196} textAnchor="middle" className="g-total-text">
            {dealer.length ? handTotal(hideHole ? [dealer[0]] : dealer) : 0}
          </text>
          {dealer.map((c, i) => {
            const step = 30;
            const x = cx - ((dealer.length - 1) * step) / 2 + i * step - 26;
            const hidden = hideHole && i === 1;
            return <CardSvg key={`${i}-${c}-${hidden}`} card={c} x={x} y={148} down={hidden} rot={i === 0 ? -5 : 5} delay={i * 90} w={56} h={78} />;
          })}
          {!dealer.length && (
            <>
              <rect x={cx - 58} y={148} width={56} height={78} rx={5} className="g-card-slot" />
              <rect x={cx + 2} y={148} width={56} height={78} rx={5} className="g-card-slot" />
            </>
          )}
        </g>

        {/* dealer's chip tray, drop box and discard tray */}
        <g>
          <rect x={686} y={94} width={126} height={46} rx={4} className="g-chip-tray" />
          {Array.from({ length: 12 }, (_, i) => (
            <circle
              key={i}
              cx={698 + (i % 6) * 19}
              cy={106 + Math.floor(i / 6) * 16}
              r={6.5}
              className={`g-fchip ${["c5", "c25", "c100", "c500"][i % 4]}`}
            />
          ))}
          <text x={749} y={134} textAnchor="middle" className="g-tray-text">
            CHIP TRAY
          </text>
          <rect x={686} y={146} width={126} height={16} rx={2} className="g-cash-drawer" />
          <rect x={696} y={151} width={106} height={6} rx={1} className="g-cash-slot" />
        </g>
        <g>
          <rect x={110} y={96} width={92} height={34} rx={3} className="g-shoe" />
          <rect x={114} y={100} width={84} height={26} rx={2} className="g-shoe-in" />
          <text x={156} y={118} textAnchor="middle" className="g-shoe-text">
            DISCARD
          </text>
          <rect x={776} y={174} width={110} height={30} rx={3} className="g-shoe" />
          <rect x={780} y={178} width={102} height={22} rx={2} className="g-shoe-in" />
          <text x={831} y={194} textAnchor="middle" className="g-shoe-text">
            SHOE · 6 DECKS
          </text>
        </g>

        {table.seats.map((s) => {
          const p = seatPos(s.seat);
          const isMe = s.player?.id === meId;
          const h = s.player ? (isMe ? displayHand : hands[s.player.id]) : null;
          const cards: string[] = h?.cards || [];
          const cw = 44;
          const step = 17;
          return (
            <g key={s.seat} className="g-seat">
              <circle cx={p.x} cy={p.y} r={34} className={`g-bet-circle ${isMe ? "mine" : ""} ${s.player ? "taken" : ""}`} />
              <circle cx={p.x} cy={p.y} r={27} className="g-bet-circle-in" />
              <text x={p.x} y={p.y + 4} textAnchor="middle" className="g-bet-circle-text">
                {h?.bet ? "BET" : isMe ? "YOUR BET" : "BET"}
              </text>
              {h?.bet ? <ChipMark x={p.x} y={p.y + 16} amount={h.bet} mine={isMe} small /> : null}

              {cards.map((c, i) => (
                <CardSvg
                  key={`${i}-${c}`}
                  card={c}
                  x={p.x - ((cards.length - 1) * step) / 2 + i * step - cw / 2}
                  y={p.y - 104 - Math.abs(i - (cards.length - 1) / 2) * 2}
                  rot={(i - (cards.length - 1) / 2) * 7}
                  delay={i * 80}
                  w={cw}
                  h={64}
                />
              ))}

              <rect x={p.x - 40} y={p.y + 36} width={80} height={20} rx={2} className={isMe ? "g-nameplate mine" : "g-nameplate"} />
              <text x={p.x} y={p.y + 50} textAnchor="middle" className="g-nameplate-text">
                {s.player ? (isMe ? "YOU" : s.player.name.split(" ")[0]) : "OPEN SEAT"}
              </text>
              {h && cards.length > 0 && (
                <text
                  x={p.x}
                  y={p.y + 76}
                  textAnchor="middle"
                  className={`g-hand-total ${h.outcome === "bust" || h.outcome === "dealer blackjack" ? "bad" : h.outcome === "win" || h.outcome === "blackjack" ? "good" : ""}`}
                >
                  {handTotal(cards)}
                  {h.outcome ? ` · ${h.outcome.toUpperCase()}` : ""}
                </text>
              )}
            </g>
          );
        })}

        <text x={cx} y={572} textAnchor="middle" className="g-felt-caption">
          {insuranceOpen
            ? `DEALER SHOWS AN ACE · INSURANCE OPEN${mineOffer ? " · YOUR DECISION IS DUE" : " · WAITING ON THE TABLE"}`
            : "SIX SEATS · ONE DEALER · INSURANCE PAYS 2 TO 1"}
        </text>
      </svg>

      {insuranceOpen && (
        <div className="g-insurance" role="group" aria-label="Blackjack insurance offer">
          <div className="g-insurance-copy">
            <b>Dealer shows an ace.</b>
            <span>
              {mineOffer
                ? mine.natural
                  ? `Take even money for ${fmt(insurancePrice)} or let the blackjack ride.`
                  : `Insurance costs ${fmt(insurancePrice)} and pays 2 to 1 if the dealer has blackjack.`
                : `Waiting on ${unresolvedInsurance.length} ${unresolvedInsurance.length === 1 ? "decision" : "decisions"} at this table.`}
            </span>
          </div>
          {mineOffer && (
            <div className="g-insurance-actions">
              <button className="g-btn gold" onClick={() => call("insurance", { amount: insurancePrice })} disabled={busy}>
                {mine.natural ? `Take even money · ${insurancePrice}` : `Take insurance · ${insurancePrice}`}
              </button>
              <button className="g-btn ghost" onClick={() => call("insurance", { decline: true })} disabled={busy}>
                {mine.natural ? "Let it ride" : "No insurance"}
              </button>
            </div>
          )}
        </div>
      )}

      <Console
        rules="Blackjack pays 3:2 · Dealer stands on all 17s · Insurance costs half the bet and pays 2:1 · Split not offered"
        note={
          note ||
          (displayHand?.cards?.length
            ? `${displayHand.cards.join(" ")} · ${handTotal(displayHand.cards)}${mine?.outcome ? ` · ${mine.outcome.toUpperCase()}` : ""}${mine?.prize !== undefined ? (mine.prize > 0 ? ` · PAID ${fmt(mine.prize)}` : " · NO PAY") : ""}`
            : waiting
              ? "The shoe is open until every hand at this table is finished."
              : null)
        }
      >
        <BetBar value={amount} onChange={setAmount} disabled={!!mine?.live || busy || insuranceOpen} available={chips} />
        {mine?.live && !mineOffer ? (
          <>
            <button className="g-btn gold" onClick={() => call("hit")} disabled={busy || insuranceOpen}>
              Hit
            </button>
            <button className="g-btn ghost" onClick={() => call("stand")} disabled={busy || insuranceOpen}>
              Stand
            </button>
            <button className="g-btn ghost" onClick={() => call("double")} disabled={busy || insuranceOpen || mine.cards.length !== 2}>
              Double
            </button>
          </>
        ) : (
          <button className="g-btn gold" onClick={() => call("bet", { amount })} disabled={busy || waiting || insuranceOpen || !!betNote}>
            {waiting || insuranceOpen
              ? "Hand in play"
              : amount < BET_MIN
                ? "Pick chips to bet"
                : amount > chips
                  ? "Not enough chips"
                  : `Deal · ${fmt(amount)}`}
          </button>
        )}
        {mySeat >= 0 && <span className="g-console-meta">Seat {mySeat + 1} · Round {table.round}</span>}
      </Console>
    </div>
  );
}
