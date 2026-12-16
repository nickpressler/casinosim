import { useEffect, useState } from "react";
import {
  BET_MIN,
  BetBar,
  Console,
  SYMBOLS,
  betProblem,
  fmt,
  seatChips,
  sleep,
  useAct,
  type StageProps
} from "./game-shared";

/* ——— SLOTS ——— */

function Cabinet({
  symbols,
  name,
  bet,
  win,
  spinning,
  large,
  hot,
  big
}: {
  symbols: string[];
  name?: string;
  bet?: number;
  win?: number;
  spinning?: boolean;
  large?: boolean;
  hot?: boolean;
  big?: boolean;
}) {
  return (
    <div className={`g-cabinet ${large ? "is-large" : ""} ${spinning ? "is-spinning" : ""} ${hot ? "is-hot" : ""} ${big ? "is-big-win" : ""}`}>
      <div className="g-cab-marquee">
        <span>CASINO SIM</span>
        <span className="g-cab-lamps">
          {Array.from({ length: 7 }, (_, i) => (
            <span key={i} style={{ animationDelay: `${i * 120}ms` }} />
          ))}
        </span>
        <span>25¢</span>
      </div>
      <div className="g-cab-window">
        <div className="g-cab-payline" />
        {symbols.map((s, i) => (
          <div className="g-cab-reel" key={i} style={{ animationDelay: `${i * 80}ms` }}>
            <span>{s}</span>
          </div>
        ))}
        {big && !spinning && (
          <div className="g-coins">
            {Array.from({ length: 14 }, (_, i) => (
              <span
                key={i}
                style={{ "--dx": `${(i - 7) * 16}px`, animationDelay: `${i * 45}ms` } as React.CSSProperties}
              />
            ))}
          </div>
        )}
      </div>
      {hot && <div className="g-cab-hot">HOT MACHINE</div>}
      <div className="g-cab-foot">
        <b>{name || "Open seat"}</b>
        <span>{bet ? (win && win > 0 ? `PAYS ${fmt(win)}` : `BET ${fmt(bet)}`) : "READY"}</span>
      </div>
    </div>
  );
}

export function SlotsStage({ table, meId, refresh }: StageProps) {
  const { busy, note, send, setNote } = useAct(table, refresh);
  const [bet, setBet] = useState(25);
  const [spinning, setSpinning] = useState(false);
  const chips = seatChips(table, meId);
  const betNote = betProblem(bet, chips);
  const [faces, setFaces] = useState<string[]>(["🍒", "🔔", "💎"]);
  const spins = table.state?.spins || {};
  const mine = spins[meId];
  const jackpot = typeof table.state?.jackpot === "number" ? table.state.jackpot : 1000;
  const biggest = table.state?.biggest as { name: string; amount: number } | undefined;
  const mineBig = Boolean(mine && (mine.jackpotHit || (mine.bet && mine.win >= mine.bet * 8)));
  const liveFeed = Object.values<any>(spins)
    .filter((s) => s?.at)
    .sort((a, b) => b.at - a.at)
    .slice(0, 3);

  useEffect(() => {
    if (!spinning && mine?.spin) setFaces(mine.spin);
  }, [spinning, mine?.spin?.join("")]);

  const spin = async () => {
    if (spinning || busy) return;
    const problem = betProblem(bet, chips);
    if (problem) {
      setNote(problem);
      return;
    }
    setSpinning(true);
    const t = setInterval(() => setFaces(Array.from({ length: 3 }, () => SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)])), 70);
    const r = await send("spin", { bet });
    await sleep(1100);
    clearInterval(t);
    setSpinning(false);
    if (r?.result?.spin) setFaces(r.result.spin);
  };

  return (
    <div className="g-stage">
      <div className="g-jackpot">
        <div>
          <p className="g-eyebrow">Progressive jackpot</p>
          <p className="g-jackpot-amount">{fmt(jackpot)} CHIPS</p>
          <p className="g-jackpot-sub">Every spin feeds it · triple sevens take it</p>
        </div>
        <div className="g-jackpot-lights">
          {Array.from({ length: 10 }, (_, i) => (
            <span key={i} style={{ animationDelay: `${i * 90}ms` }} />
          ))}
        </div>
        <button type="button" className={`g-lever ${spinning ? "is-pulled" : ""}`} onClick={spin} disabled={spinning || busy || !!betNote} aria-label="Pull the lever">
          <span className="g-lever-arm" />
          <span className="g-lever-knob" />
          <span className="g-lever-text">{spinning ? "SPINNING" : "PULL"}</span>
        </button>
      </div>
      <div className="g-slots">
        <div className="g-slot-bank" aria-label="Your slot machine and party machines">
          <Cabinet large symbols={faces} name="Your machine" bet={spinning ? bet : mine?.bet} win={mine?.win} spinning={spinning} big={mineBig} />
          {table.seats
            .filter((s) => s.player?.id !== meId)
            .sort((a, b) => Number(!a.player) - Number(!b.player) || a.seat - b.seat)
            .map((s) => {
              const last = s.player ? spins[s.player.id] : null;
              return (
                <Cabinet
                  key={s.seat}
                  symbols={last?.spin || ["—", "—", "—"]}
                  name={s.player ? s.player.name.split(" ")[0] : `Open seat ${s.seat + 1}`}
                  bet={last?.bet}
                  win={last?.win}
                  hot={Boolean(last && last.bet && last.win >= last.bet * 8)}
                />
              );
            })}
        </div>
        <div className="g-slots-side">
          <div>
            <p className="g-eyebrow">Paytable · triple sevens sweep the jackpot</p>
            <ul className="g-paytable">
              <li><span>7 7 7 + jackpot</span><b>50×</b></li>
              <li><span>💎 💎 💎</span><b>20×</b></li>
              <li><span>Three of a kind</span><b>8×</b></li>
              <li><span>Any pair</span><b>2×</b></li>
              <li><span>Any cherry</span><b>½×</b></li>
            </ul>
            {biggest && (
              <p className="g-jackpot-biggest">
                HOUSE HIGH · {biggest.name} · {fmt(biggest.amount)}
              </p>
            )}
          </div>
          <div>
            <p className="g-eyebrow">Live party feed</p>
            <div className="g-party-list">
              {liveFeed.length ? liveFeed.map((s, i) => (
                <div key={i} className="g-party-row">
                  <span className="g-party-name">{s.name} · {(s.spin || []).join(" ")}</span>
                  <span className={`g-party-tag ${s.win > 0 ? "good" : ""}`}>{s.win > 0 ? `+${fmt(s.win)}` : `-${fmt(s.bet)}`}</span>
                </div>
              )) : <p className="g-party-empty">No spins yet. Pull first.</p>}
            </div>
          </div>
        </div>
      </div>
      <Console rules="Three reels, one line. Reels pay left to right." note={note}>
        <BetBar value={bet} onChange={setBet} disabled={spinning} available={chips} />
        <button className="g-btn gold" onClick={spin} disabled={spinning || busy || !!betNote}>
          {spinning ? "Spinning…" : bet < BET_MIN ? "Pick chips to bet" : bet > chips ? "Not enough chips" : `Pull · ${fmt(bet)}`}
        </button>
      </Console>
    </div>
  );
}
