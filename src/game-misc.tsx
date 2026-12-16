import { useEffect, useState } from "react";
import {
  BET_MIN,
  BetBar,
  CardSvg,
  Console,
  betProblem,
  fmt,
  seatChips,
  useAct,
  type StageProps
} from "./game-shared";

/* ——— VIDEO POKER ——— */

const PAYTABLE: [string, number][] = [
  ["Royal flush", 250],
  ["Straight flush", 50],
  ["Four of a kind", 25],
  ["Full house", 9],
  ["Flush", 6],
  ["Straight", 4],
  ["Three of a kind", 3],
  ["Two pair", 2],
  ["Jacks or better", 1]
];

export function VideoPokerStage({ table, meId, refresh }: StageProps) {
  const { busy, note, send, setNote } = useAct(table, refresh);
  const [amount, setAmount] = useState(25);
  const chips = seatChips(table, meId);
  const betNote = betProblem(amount, chips);
  const [hold, setHold] = useState<boolean[]>([false, false, false, false, false]);
  const [drawn, setDrawn] = useState<{ cards: string[]; label: string; prize: number } | null>(null);
  const mine = table.state?.hands?.[meId];

  useEffect(() => {
    if (mine) setHold([false, false, false, false, false]);
  }, [mine?.cards?.join("")]);

  const deal = async () => {
    const problem = betProblem(amount, chips);
    if (problem) {
      setNote(problem);
      return;
    }
    setDrawn(null);
    await send("deal", { amount });
  };

  const draw = async () => {
    const r = await send("draw", { hold });
    if (r?.result) setDrawn({ cards: r.result.hand, label: r.result.label, prize: r.result.prize ?? 0 });
  };

  return (
    <div className="g-stage">
      <div className="g-vp">
        <div className="g-vp-machine">
          <div className="g-vp-top">
            <span>VIDEO POKER</span>
            <span className="g-vp-credit">CREDITS · {fmt(table.seats.find((s) => s.player?.id === meId)?.player?.chips ?? 0)}</span>
          </div>
          <div className="g-vp-cards">
            {(mine?.cards || drawn?.cards || ["—", "—", "—", "—", "—"]).map((c: string, i: number) => (
              <div key={i} className="g-vp-slot">
                {mine ? (
                  <button className={`g-hold ${hold[i] ? "on" : ""}`} onClick={() => setHold((h) => h.map((v, j) => (j === i ? !v : v)))}>
                    <span className="g-hold-tag">{hold[i] ? "HELD" : "HOLD"}</span>
                    {c !== "—" ? (
                      <svg viewBox="0 0 56 80" className="g-card-svg">
                        <CardSvg card={c} x={0} y={0} w={56} h={80} />
                      </svg>
                    ) : (
                      <span className="g-vp-empty">—</span>
                    )}
                  </button>
                ) : drawn && c !== "—" ? (
                  <svg viewBox="0 0 56 80" className="g-card-svg">
                    <CardSvg card={c} x={0} y={0} w={56} h={80} delay={i * 80} />
                  </svg>
                ) : (
                  <span className="g-vp-empty">—</span>
                )}
              </div>
            ))}
          </div>
          <div className="g-vp-status">
            {drawn ? (
              <span className={drawn.prize > 0 ? "good" : ""}>
                {drawn.label.toUpperCase()} {drawn.prize > 0 ? `· PAID ${fmt(drawn.prize)}` : "· NO PAY"}
              </span>
            ) : mine ? (
              <span>HOLD WHAT YOU LIKE · THEN DRAW</span>
            ) : (
              <span>PLACE A BET TO DEAL</span>
            )}
          </div>
        </div>
        <div className="g-vp-pay">
          <p className="g-eyebrow">Jacks or better</p>
          <ul className="g-paytable">
            {PAYTABLE.map(([label, mult]) => (
              <li key={label}>
                <span>{label}</span>
                <b>{mult}×</b>
              </li>
            ))}
          </ul>
          <p className="g-eyebrow">At the bar</p>
          <div className="g-party-list">
            {table.seats.map((s) => (
              <div className="g-party-row" key={s.seat}>
                <span className="g-party-name">{s.player ? (s.player.id === meId ? "You" : s.player.name.split(" ")[0]) : `Open seat ${s.seat + 1}`}</span>
                <span className="g-party-tag">{s.player && table.state?.hands?.[s.player.id] ? "HOLDING" : s.player ? "READY" : "OPEN"}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <Console rules="Hold any card, draw once. A pair of jacks or better pays." note={note}>
        <BetBar value={amount} onChange={setAmount} disabled={!!mine || busy} available={chips} />
        {mine ? (
          <button className="g-btn gold" onClick={draw} disabled={busy}>
            Draw
          </button>
        ) : (
          <button className="g-btn gold" onClick={deal} disabled={busy || !!betNote}>
            {amount < BET_MIN ? "Pick chips to deal" : amount > chips ? "Not enough chips" : `Deal · ${fmt(amount)}`}
          </button>
        )}
      </Console>
    </div>
  );
}

/* ——— KENO ——— */

export function KenoStage({ table, meId, refresh }: StageProps) {
  const { busy, note, send, setNote } = useAct(table, refresh);
  const [amount, setAmount] = useState(10);
  const chips = seatChips(table, meId);
  const betNote = betProblem(amount, chips);
  const [picks, setPicks] = useState<number[]>([]);
  const [revealed, setRevealed] = useState(0);
  const [result, setResult] = useState<{ hits: number; prize: number } | null>(null);
  const draw: number[] = table.state?.draw || [];

  useEffect(() => {
    if (!draw.length) return;
    setRevealed(0);
    const t = setInterval(() => setRevealed((n) => (n >= draw.length ? n : n + 1)), 55);
    return () => clearInterval(t);
  }, [draw.join(",")]);

  const toggle = (n: number) =>
    setPicks((p) => (p.includes(n) ? p.filter((x) => x !== n) : p.length >= 5 ? p : [...p, n]));

  const play = async () => {
    if (picks.length !== 5) return;
    const problem = betProblem(amount, chips);
    if (problem) {
      setNote(problem);
      return;
    }
    setResult(null);
    const r = await send("play", { amount, picks });
    if (r?.result) setResult({ hits: r.result.hits, prize: r.result.prize });
  };

  return (
    <div className="g-stage">
      <div className="g-keno">
        <div className="g-keno-board">
          <div className="g-keno-head">
            <span>KENO LOUNGE</span>
            <span>20 OF 40 DRAWN</span>
          </div>
          <div className="g-keno-grid">
            {Array.from({ length: 40 }, (_, i) => i + 1).map((n) => {
              const picked = picks.includes(n);
              const shown = draw.slice(0, revealed).includes(n);
              const hit = picked && shown;
              return (
                <button
                  key={n}
                  className={`g-keno-num ${picked ? "picked" : ""} ${shown ? "shown" : ""} ${hit ? "hit" : ""}`}
                  onClick={() => toggle(n)}
                  disabled={busy}
                >
                  {n}
                </button>
              );
            })}
          </div>
        </div>
        <div className="g-keno-side">
          <p className="g-eyebrow">Your ticket</p>
          <div className="g-ticket">
            {Array.from({ length: 5 }, (_, i) => (
              <span key={i}>{picks[i] ?? "—"}</span>
            ))}
          </div>
          <ul className="g-paytable">
            <li><span>5 hits</span><b>100×</b></li>
            <li><span>4 hits</span><b>20×</b></li>
            <li><span>3 hits</span><b>4×</b></li>
            <li><span>2 hits</span><b>1×</b></li>
          </ul>
          {result && (
            <p className={`g-keno-result ${result.prize > 0 ? "good" : ""}`}>
              {result.hits}/5 · {result.prize > 0 ? `PAID ${fmt(result.prize)}` : "NO PAY"}
            </p>
          )}
          <p className="g-eyebrow">Party tickets</p>
          <div className="g-party-list">
            {Object.entries<any>(table.state?.lastPicks || {}).map(([pid, r]) => (
              <div className="g-party-row" key={pid}>
                <span className="g-party-name">{pid === meId ? "You" : (r.name || "Friend").split(" ")[0]}</span>
                <span className={`g-party-tag ${r.prize > 0 ? "good" : ""}`}>
                  {r.hits}/5{r.prize > 0 ? ` · ${fmt(r.prize)}` : ""}
                </span>
              </div>
            ))}
            {!Object.keys(table.state?.lastPicks || {}).length && <span className="g-party-empty">Nobody has played this draw yet.</span>}
          </div>
        </div>
      </div>

      <Console rules="Pick five numbers. Twenty are drawn; the board belongs to the room." note={note}>
        <BetBar value={amount} onChange={setAmount} disabled={busy} available={chips} />
        <button className="g-btn gold" onClick={play} disabled={busy || picks.length !== 5 || !!betNote}>
          {picks.length === 5
            ? amount < BET_MIN
              ? "Pick chips to play"
              : amount > chips
                ? "Not enough chips"
                : `Play · ${fmt(amount)}`
            : `Pick ${5 - picks.length} more`}
        </button>
      </Console>
    </div>
  );
}
