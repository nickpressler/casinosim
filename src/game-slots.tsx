import { useEffect, useRef, useState } from "react";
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

const randomFaces = () => Array.from({ length: 3 }, () => SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)]);

function Cabinet({
  symbols,
  name,
  bet,
  win,
  spinning,
  stopped,
  spinAt,
  large,
  hot,
  big,
  jackpotHit
}: {
  symbols: string[];
  name?: string;
  bet?: number;
  win?: number;
  spinning?: boolean;
  stopped?: number;
  spinAt?: number;
  large?: boolean;
  hot?: boolean;
  big?: boolean;
  jackpotHit?: boolean;
}) {
  const controlled = spinning !== undefined;
  const prevAt = useRef<number | undefined>(undefined);
  const [autoSpin, setAutoSpin] = useState(false);
  const [autoStopped, setAutoStopped] = useState(3);

  // Other players' machines spin too when their result lands in shared state.
  useEffect(() => {
    if (controlled || !spinAt) return;
    if (prevAt.current === undefined) {
      prevAt.current = spinAt;
      return;
    }
    if (prevAt.current === spinAt) return;
    prevAt.current = spinAt;
    setAutoSpin(true);
    setAutoStopped(0);
    const timers = [
      window.setTimeout(() => setAutoStopped(1), 460),
      window.setTimeout(() => setAutoStopped(2), 680),
      window.setTimeout(() => setAutoStopped(3), 900),
      window.setTimeout(() => setAutoSpin(false), 1080)
    ];
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [spinAt, controlled]);

  const activeSpinning = controlled ? Boolean(spinning) : autoSpin;
  const stopCount = controlled ? stopped ?? 3 : autoStopped;

  return (
    <div
      className={`g-cabinet ${large ? "is-large" : ""} ${activeSpinning ? "is-spinning" : ""} ${hot && !activeSpinning ? "is-hot" : ""} ${
        big && !activeSpinning ? "is-big-win" : ""
      }`}
    >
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
          <div
            className={`g-cab-reel ${activeSpinning && i >= stopCount ? "is-rolling" : ""} ${
              activeSpinning && i < stopCount ? "is-stopped" : ""
            }`}
            key={i}
          >
            <span>{s}</span>
          </div>
        ))}
        {!activeSpinning && win && win > 0 ? (
          <div className="g-cab-win">
            {jackpotHit ? "JACKPOT! " : "WIN "}
            {fmt(win)}
          </div>
        ) : null}
        {big && !activeSpinning && (
          <div className="g-coins">
            {Array.from({ length: 16 }, (_, i) => (
              <span
                key={i}
                style={{ "--dx": `${(i - 8) * 15}px`, animationDelay: `${i * 40}ms` } as React.CSSProperties}
              />
            ))}
          </div>
        )}
      </div>
      {hot && !activeSpinning && <div className="g-cab-hot">HOT MACHINE</div>}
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
  const [stopped, setStopped] = useState(3);
  const [faces, setFaces] = useState<string[]>(["🍒", "🔔", "💎"]);
  const [winFlash, setWinFlash] = useState(false);
  const tickRef = useRef<number | null>(null);
  const flashRef = useRef<number | null>(null);
  const chips = seatChips(table, meId);
  const betNote = betProblem(bet, chips);
  const spins = table.state?.spins || {};
  const mine = spins[meId];
  const jackpot = typeof table.state?.jackpot === "number" ? table.state.jackpot : 1000;
  const biggest = table.state?.biggest as { name: string; amount: number } | undefined;
  const mineBig = Boolean(winFlash || (mine && (mine.jackpotHit || (mine.bet && mine.win >= mine.bet * 8))));
  const liveFeed = Object.values<any>(spins)
    .filter((s) => s?.at)
    .sort((a, b) => b.at - a.at)
    .slice(0, 3);

  useEffect(() => {
    if (!spinning && mine?.spin) setFaces(mine.spin);
  }, [spinning, mine?.spin?.join("")]);

  useEffect(
    () => () => {
      if (tickRef.current) window.clearInterval(tickRef.current);
      if (flashRef.current) window.clearTimeout(flashRef.current);
    },
    []
  );

  const spin = async () => {
    if (spinning || busy) return;
    const problem = betProblem(bet, chips);
    if (problem) {
      setNote(problem);
      return;
    }
    if (flashRef.current) window.clearTimeout(flashRef.current);
    setWinFlash(false);
    setStopped(0);
    setSpinning(true);

    let current = [...faces];
    let stoppedLocal = 0;
    let final: string[] = current;
    tickRef.current = window.setInterval(() => {
      const rnd = randomFaces();
      current = current.map((s, i) => (i < stoppedLocal && final[i] ? final[i] : rnd[i]));
      setFaces([...current]);
    }, 65);

    const started = Date.now();
    const r = await send("spin", { bet });
    const resultSpin = Array.isArray(r?.result?.spin) ? (r.result.spin as string[]) : null;
    if (resultSpin) final = resultSpin;
    const minRoll = 760;
    const left = Math.max(0, minRoll - (Date.now() - started));
    if (left > 0) await sleep(left);

    for (let i = 0; i < 3; i++) {
      stoppedLocal = i + 1;
      if (final[i]) current[i] = final[i];
      setStopped(stoppedLocal);
      setFaces([...current]);
      await sleep(i === 2 ? 170 : 230);
    }
    if (tickRef.current) {
      window.clearInterval(tickRef.current);
      tickRef.current = null;
    }
    setFaces([...current]);
    if (resultSpin) setFaces(resultSpin);
    setSpinning(false);
    if (r?.result?.win > 0) {
      setWinFlash(true);
      flashRef.current = window.setTimeout(() => setWinFlash(false), 2800);
    }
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
        <button
          type="button"
          className={`g-lever ${spinning ? "is-pulled" : ""}`}
          onClick={spin}
          disabled={spinning || busy || !!betNote}
          aria-label="Pull the lever"
        >
          <span className="g-lever-arm" />
          <span className="g-lever-knob" />
          <span className="g-lever-text">{spinning ? "SPINNING" : "PULL"}</span>
        </button>
      </div>
      <div className="g-slots">
        <div className="g-slot-bank" aria-label="Your slot machine and party machines">
          <Cabinet
            large
            symbols={faces}
            name="Your machine"
            bet={spinning ? bet : mine?.bet}
            win={mine?.win}
            spinning={spinning}
            stopped={stopped}
            big={mineBig}
            jackpotHit={Boolean(mine?.jackpotHit)}
          />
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
                  spinAt={last?.at}
                  hot={Boolean(last && last.bet && last.win >= last.bet * 8)}
                  big={Boolean(last && last.bet && last.win >= last.bet * 8)}
                  jackpotHit={Boolean(last?.jackpotHit)}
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
