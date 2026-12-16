import { useState } from "react";
import {
  BET_MIN,
  BetBar,
  CardSvg,
  ChipMark,
  Console,
  TableDefs,
  TableFrame,
  betProblem,
  fmt,
  rankValue,
  seatChips,
  useAct,
  type StageProps
} from "./game-shared";

/* ——— POKER ——— */

type PokerResult = {
  dealer: { cards: string[]; hand: string; cardsBest?: string[] };
  results: { playerId: string; name: string; bet: number; outcome: string; prize: number; hand: string; cards: string[] }[];
  community: string[];
};

export function PokerStage({ table, meId, refresh }: StageProps) {
  const { busy, note, send, setNote } = useAct(table, refresh);
  const [amount, setAmount] = useState(50);
  const chips = seatChips(table, meId);
  const betNote = betProblem(amount, chips);
  const hands = table.state?.hands || {};
  const activeHands = Object.keys(hands).length > 0;
  const mine = hands[meId];
  const lastResult = !activeHands ? (table.state?.lastResult as PokerResult | undefined) : undefined;
  const community: string[] = activeHands ? table.state?.community || [] : lastResult?.community || [];
  const dealerCards: string[] = activeHands ? table.state?.dealerCards || [] : lastResult?.dealer?.cards || [];
  const revealDealer = !activeHands;
  const pot = Object.values<any>(hands).reduce((s, h) => s + (h.bet || 0), 0);
  const cx = 500;
  const cy = 265;
  const myResult = lastResult?.results.find((r) => r.playerId === meId);

  const pos = (i: number) => {
    const n = Math.max(1, table.seats.length);
    const a = (-90 + (i * 360) / n) * (Math.PI / 180);
    return { x: cx + Math.cos(a) * 400, y: cy + Math.sin(a) * 205 };
  };

  const removeAnte = async () => {
    const r = await send("remove-ante");
    if (r?.result) setNote(`Ante removed · ${fmt(r.result.refund)} chips back.`);
  };

  const lastNote = lastResult
    ? `Dealer: ${lastResult.dealer.hand}${myResult ? ` · You ${myResult.outcome.toUpperCase()}${myResult.prize > 0 ? ` +${fmt(myResult.prize)}` : ""}` : ""}`
    : null;

  return (
    <div className="g-stage">
      <svg viewBox="0 0 1000 540" className="g-svg" role="img" aria-label="Poker table">
        <TableDefs id="pkr" />
        <ellipse cx={cx} cy={cy} rx={472} ry={244} fill="url(#pkr-rail)" filter="url(#pkr-sh)" />
        <ellipse cx={cx} cy={cy} rx={452} ry={226} fill="#2b1b0d" />
        <ellipse cx={cx} cy={cy} rx={436} ry={212} fill="url(#pkr-felt)" stroke="rgba(226,200,148,0.34)" />
        <ellipse cx={cx} cy={cy} rx={436} ry={212} fill="url(#pkr-weave)" />
        <ellipse cx={cx} cy={cy} rx={320} ry={130} className="g-poker-line" />
        <text x={cx} y={168} textAnchor="middle" className="g-felt-title">
          TEXAS HOLD&apos;EM
        </text>
        <text x={cx} y={186} textAnchor="middle" className="g-felt-caption">
          BEAT THE DEALER · SHOWDOWN AFTER THE RIVER
        </text>

        {/* the house dealer's two cards */}
        <g>
          <text x={216} y={222} textAnchor="middle" className="g-felt-caption">
            DEALER
          </text>
          {dealerCards.length ? (
            dealerCards.map((c, i) => (
              <CardSvg
                key={`${i}-${c}-${revealDealer}`}
                card={c}
                x={190 + i * 26}
                y={232}
                w={38}
                h={54}
                rot={i ? 7 : -7}
                down={!revealDealer}
                delay={i * 90}
              />
            ))
          ) : (
            <>
              <rect x={190} y={232} width={38} height={54} rx={4} className="g-card-slot" />
              <rect x={214} y={232} width={38} height={54} rx={4} className="g-card-slot" />
            </>
          )}
        </g>

        {Array.from({ length: 5 }, (_, i) => {
          const x = cx - 2 * 78 + i * 78;
          return community[i] ? (
            <CardSvg key={`${i}-${community[i]}`} card={community[i]} x={x - 32} y={196} w={64} h={92} delay={i * 110} />
          ) : (
            <rect key={i} x={x - 32} y={196} width={64} height={92} rx={6} className="g-card-slot" />
          );
        })}

        <g transform="translate(500 340)">
          <ellipse cx={0} cy={0} rx={64} ry={20} className="g-pot-felt" />
          <ChipMark x={0} y={2} amount={pot} />
          <text x={0} y={30} textAnchor="middle" className="g-felt-caption">
            POT {fmt(pot)}
          </text>
        </g>

        {table.seats.map((s) => {
          const p = pos(s.seat);
          const h = s.player ? hands[s.player.id] : null;
          const isMe = s.player?.id === meId;
          const top = p.y < cy;
          const cardY = top ? p.y + 34 : p.y - 112;
          const nameY = top ? p.y - 40 : p.y + 46;
          return (
            <g key={s.seat}>
              <circle cx={p.x} cy={p.y} r={30} className={`g-poker-seat ${isMe ? "mine" : ""}`} />
              <text x={p.x} y={p.y + 5} textAnchor="middle" className="g-poker-initial">
                {s.player ? (isMe ? "Y" : s.player.name.slice(0, 1).toUpperCase()) : "·"}
              </text>
              <text x={p.x} y={nameY} textAnchor="middle" className="g-poker-name">
                {s.player ? (isMe ? "YOU" : s.player.name.split(" ")[0]) : "OPEN"}
                {h ? ` · ${fmt(h.bet)}` : ""}
              </text>
              {h?.cards?.map((c: string, i: number) => (
                <CardSvg
                  key={`${i}-${c}`}
                  card={c}
                  x={p.x - 24 + i * 26}
                  y={cardY}
                  w={38}
                  h={54}
                  rot={i ? 8 : -8}
                  down={!isMe}
                  delay={i * 90}
                />
              ))}
            </g>
          );
        })}

        {lastResult && (
          <g transform="translate(500 458)">
            <text textAnchor="middle" className="g-winner">
              {myResult
                ? `${myResult.outcome === "win" ? "YOU WIN" : myResult.outcome === "push" ? "PUSH" : "DEALER WINS"}${myResult.prize > 0 ? ` · ${fmt(myResult.prize)}` : ""}`
                : `DEALER · ${lastResult.dealer.hand.toUpperCase()}`}
            </text>
            <text y={22} textAnchor="middle" className="g-felt-caption">
              {lastResult.results
                .map((r) => `${r.playerId === meId ? "YOU" : r.name.split(" ")[0].toUpperCase()} ${r.outcome.toUpperCase()}${r.prize > 0 ? ` +${fmt(r.prize)}` : ""}`)
                .join(" · ")}
            </text>
          </g>
        )}
      </svg>

      <Console
        rules="Two hole cards, five shared, one dealer hand. Ante, then call the showdown; win pays 1:1 and a tie pushes."
        note={note || (mine ? "Ante is in. Call the showdown when the table is ready." : lastNote)}
      >
        <BetBar value={amount} onChange={setAmount} disabled={busy || !!mine} available={chips} />
        <button className="g-btn gold" onClick={() => send("ante", { amount })} disabled={busy || !!betNote || !!mine}>
          {mine
            ? "Ante in"
            : amount < BET_MIN
              ? "Pick chips to ante"
              : amount > chips
                ? "Not enough chips"
                : `Ante · ${fmt(amount)}`}
        </button>
        {mine && (
          <button className="g-btn ghost" onClick={removeAnte} disabled={busy}>
            Remove ante
          </button>
        )}
        <button className="g-btn ghost" onClick={() => send("showdown")} disabled={busy || !activeHands}>
          Showdown
        </button>
      </Console>
    </div>
  );
}

/* ——— BACCARAT ——— */

export function BaccaratStage({ table, meId, refresh }: StageProps) {
  const { busy, note, send, setNote } = useAct(table, refresh);
  const [amount, setAmount] = useState(50);
  const chips = seatChips(table, meId);
  const betNote = betProblem(amount, chips);
  const [side, setSide] = useState<"player" | "banker" | "tie">("player");
  const player: string[] = table.state?.player || [];
  const banker: string[] = table.state?.banker || [];
  const winner = table.state?.winner as string | undefined;

  const score = (cards: string[]) => cards.reduce((s, c) => s + Math.min(rankValue(c) === 11 ? 1 : rankValue(c), 10), 0) % 10;
  const bets = table.bets.filter((b) => b.kind.startsWith("baccarat-"));
  const pendingBets = winner ? [] : bets;
  const myPending = pendingBets.filter((b) => b.playerId === meId);
  const totals = {
    player: pendingBets.filter((b) => b.kind === "baccarat-player").reduce((s, b) => s + b.amount, 0),
    banker: pendingBets.filter((b) => b.kind === "baccarat-banker").reduce((s, b) => s + b.amount, 0),
    tie: pendingBets.filter((b) => b.kind === "baccarat-tie").reduce((s, b) => s + b.amount, 0)
  };
  const settled = (table.state?.settlements || []) as { playerId: string; side: string; bet: number; prize: number }[];
  const mySettled = settled.filter((s) => s.playerId === meId);
  const myPrize = mySettled.reduce((s, r) => s + r.prize, 0);
  const myStake = mySettled.reduce((s, r) => s + r.bet, 0);

  const place = async () => {
    if (busy) return;
    const problem = betProblem(amount, chips);
    if (problem) {
      setNote(problem);
      return;
    }
    await send("deal", { amount, side });
  };
  const dealCoup = () => {
    if (busy || !pendingBets.length) return;
    send("deal", { resolve: true });
  };
  const removeBets = async (all: boolean) => {
    if (busy || !myPending.length) return;
    const r = await send("remove-bet", all ? { all: true } : {});
    if (r?.result) {
      setNote(
        `Removed ${r.result.removed} ${r.result.removed === 1 ? "bet" : "bets"} · ${fmt(r.result.refund)} chips back.`
      );
    }
  };

  const box = (x: number, y: number, w: number, h: number, kind: "player" | "banker" | "tie", label: string, odds: string) => {
    const on = side === kind;
    const won = winner === kind;
    return (
      <g key={kind} className="g-cell" onClick={() => !busy && setSide(kind)}>
        <rect x={x} y={y} width={w} height={h} rx={6} className={`g-bac-box ${kind} ${on ? "on" : ""} ${won ? "won" : ""}`} />
        <text x={x + w / 2} y={y + h / 2 + 2} textAnchor="middle" className="g-bac-label">
          {label}
        </text>
        <text x={x + w / 2} y={y + h - 12} textAnchor="middle" className="g-bac-odds">
          {odds}
        </text>
        {totals[kind] > 0 && <ChipMark x={x + w - 30} y={y + h - 26} amount={totals[kind]} mine={pendingBets.some((b) => b.playerId === meId && b.kind === `baccarat-${kind}`)} small />}
      </g>
    );
  };

  return (
    <div className="g-stage">
      <svg viewBox="0 0 1000 520" className="g-svg" role="img" aria-label="Baccarat table">
        <TableDefs id="bac" />
        <TableFrame id="bac" x={14} y={10} w={972} h={500} rx={52} />
        <text x={500} y={58} textAnchor="middle" className="g-table-title">
          BACCARAT
        </text>
        <text x={70} y={104} className="g-felt-caption">
          PUNTO BANCO · PLAYER 1:1 · BANKER 0.95:1 · TIE 8:1
        </text>

        {box(70, 126, 180, 76, "player", "PLAYER", "1 to 1")}
        {box(70, 214, 180, 76, "banker", "BANKER", "0.95 to 1")}
        {box(70, 302, 180, 66, "tie", "TIE", "8 to 1")}

        <g>
          <text x={640} y={122} textAnchor="middle" className="g-bac-hand-label">
            PLAYER
          </text>
          <rect x={566} y={130} width={148} height={30} rx={15} className="g-score">
            <title>Player score</title>
          </rect>
          <text x={640} y={151} textAnchor="middle" className="g-score-text">
            {player.length ? score(player) : "—"}
          </text>
          {player.map((c, i) => (
            <CardSvg key={`${i}-${c}`} card={c} x={566 + i * 52} y={176} w={50} h={72} rot={(i - 1) * 5} delay={i * 120} />
          ))}
          {player.length === 0 && <rect x={566} y={176} width={50} height={72} rx={5} className="g-card-slot" />}
        </g>

        <g>
          <text x={640} y={294} textAnchor="middle" className="g-bac-hand-label">
            BANKER
          </text>
          <rect x={566} y={302} width={148} height={30} rx={15} className="g-score" />
          <text x={640} y={323} textAnchor="middle" className="g-score-text">
            {banker.length ? score(banker) : "—"}
          </text>
          {banker.map((c, i) => (
            <CardSvg key={`${i}-${c}`} card={c} x={566 + i * 52} y={338} w={50} h={72} rot={(i - 1) * 5} delay={i * 120} />
          ))}
          {banker.length === 0 && <rect x={566} y={338} width={50} height={72} rx={5} className="g-card-slot" />}
        </g>

        <g transform="translate(824 208)">
          <text textAnchor="middle" className="g-felt-caption">
            {winner ? `${winner.toUpperCase()} WINS` : "PLACE YOUR BET"}
          </text>
          <text y={30} textAnchor="middle" className={`g-bac-winner ${winner || ""}`}>
            {winner ? (mySettled.length ? `${myPrize >= myStake ? "+" : ""}${fmt(myPrize - myStake)} FOR YOU` : `${winner.toUpperCase()} TAKES IT`) : ""}
          </text>
          <text y={-30} textAnchor="middle" className="g-felt-sub">
            SHOE · 8 DECKS
          </text>
        </g>

        {/* six places at the table, each with its own chips */}
        {table.seats.map((s) => {
          const x = 250 + s.seat * 100;
          const y = 430;
          const isMe = s.player?.id === meId;
          const open = s.player ? pendingBets.filter((b) => b.playerId === s.player!.id) : [];
          const closed = s.player ? settled.filter((r) => r.playerId === s.player!.id) : [];
          const stake = open.length
            ? open.reduce((sum, b) => sum + b.amount, 0)
            : closed.reduce((sum, b) => sum + b.bet, 0);
          const sideLabel = open.length
            ? open[0].kind.replace("baccarat-", "").slice(0, 1).toUpperCase()
            : closed.length
              ? closed[0].side.slice(0, 1).toUpperCase()
              : "";
          return (
            <g key={s.seat}>
              <circle cx={x} cy={y} r={19} className={`g-bac-seat ${isMe ? "mine" : ""}`} />
              <text x={x} y={y + 5} textAnchor="middle" className="g-bac-seat-initial">
                {s.player ? (isMe ? "Y" : s.player.name.slice(0, 1).toUpperCase()) : s.seat + 1}
              </text>
              <text x={x} y={y + 34} textAnchor="middle" className="g-bac-seat-name">
                {s.player ? (isMe ? "YOU" : s.player.name.split(" ")[0]) : "OPEN"}
              </text>
              {stake > 0 && (
                <>
                  <ChipMark x={x + 24} y={y - 4} amount={stake} mine={isMe} small />
                  <text x={x - 24} y={y + 4} textAnchor="middle" className={`g-bac-seat-side ${sideLabel.toLowerCase()}`}>
                    {sideLabel}
                  </text>
                </>
              )}
            </g>
          );
        })}

        <text x={500} y={486} textAnchor="middle" className="g-felt-sub">
          {winner
            ? `LAST HAND · ${winner.toUpperCase()} · ${settled.length} ${settled.length === 1 ? "BET" : "BETS"} SHARED IT · PLACE A BET FOR THE NEXT COUP`
            : pendingBets.length
              ? `${pendingBets.length} ${pendingBets.length === 1 ? "BET" : "BETS"} WAITING · DEAL ONE SHARED COUP`
              : "SIX SEATS · PLACE A BET, THEN DEAL ONE SHARED COUP"}
        </text>
      </svg>

      <Console rules="Every bet in the current coup rides one shared hand. Closest to nine wins." note={note}>
        <BetBar value={amount} onChange={setAmount} disabled={busy} available={chips} />
        {myPending.length > 0 && (
          <>
            <button className="g-btn ghost" onClick={() => removeBets(false)} disabled={busy}>
              Undo bet
            </button>
            <button className="g-btn ghost" onClick={() => removeBets(true)} disabled={busy}>
              Clear my bets
            </button>
          </>
        )}
        <button className="g-btn ghost" onClick={place} disabled={busy || !!betNote}>
          {amount < BET_MIN ? "Pick chips to bet" : amount > chips ? "Not enough chips" : `Bet · ${fmt(amount)} on ${side}`}
        </button>
        <button className="g-btn gold" onClick={dealCoup} disabled={busy || !pendingBets.length}>
          Deal shared coup{pendingBets.length ? ` · ${pendingBets.length} ${pendingBets.length === 1 ? "bet" : "bets"}` : ""}
        </button>
      </Console>
    </div>
  );
}
