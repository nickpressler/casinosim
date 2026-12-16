import { useEffect, useMemo, useRef, useState } from "react";
import { act, type SharedTable } from "./api";
import {
  BET_MIN,
  BetBar,
  ChipMark,
  Console,
  REDS,
  TableDefs,
  TableFrame,
  WHEEL,
  betProblem,
  fmt,
  seatChips,
  useAct,
  type StageProps
} from "./game-shared";

/* ——— ROULETTE ——— */

const ROULETTE_STEP = 360 / 37;
const polar = (cx: number, cy: number, r: number, deg: number): [number, number] => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
};
const sectorPath = (cx: number, cy: number, rOuter: number, rInner: number, a0: number, a1: number) => {
  const [x0, y0] = polar(cx, cy, rOuter, a0);
  const [x1, y1] = polar(cx, cy, rOuter, a1);
  const [x2, y2] = polar(cx, cy, rInner, a1);
  const [x3, y3] = polar(cx, cy, rInner, a0);
  return `M ${x0} ${y0} A ${rOuter} ${rOuter} 0 0 1 ${x1} ${y1} L ${x2} ${y2} A ${rInner} ${rInner} 0 0 0 ${x3} ${y3} Z`;
};

const OUTSIDE_KINDS = ["low", "even", "red", "black", "odd", "high"];

type PendingSpin = {
  spinId: string;
  startedAt: number;
  durationMs: number;
  remainingMs?: number;
  number: number;
  color: string;
  bets: SharedTable["bets"];
};

function RouletteWheel({
  rotation,
  spinning,
  durationMs,
  spinId,
  number,
  color
}: {
  rotation: number;
  spinning: boolean;
  durationMs: number;
  spinId?: string;
  number: number | null;
  color?: string;
}) {
  const cx = 778;
  const cy = 310;
  const r = 150;
  const winIdx = number !== null ? WHEEL.indexOf(number) : -1;
  return (
    <g>
      <circle cx={cx} cy={cy} r={r + 36} className="g-wheel-bowl" />
      <circle cx={cx} cy={cy} r={r + 28} className="g-wheel-bowl-in" />
      <circle cx={cx} cy={cy} r={r + 19} className="g-wheel-rim" />
      <circle cx={cx} cy={cy} r={r + 14} className="g-wheel-track" />
      {Array.from({ length: 8 }, (_, i) => {
        const [x, y] = polar(cx, cy, r + 7, i * 45);
        return <path key={i} d={`M ${x} ${y - 5.5} L ${x + 5.5} ${y} L ${x} ${y + 5.5} L ${x - 5.5} ${y} Z`} className="g-deflector" />;
      })}
      <g
        className="g-wheel-rotor"
        style={{ transform: `rotate(${rotation}deg)`, transformOrigin: `${cx}px ${cy}px`, transitionDuration: `${durationMs}ms` }}
      >
        {WHEEL.map((n, i) => {
          const a0 = i * ROULETTE_STEP - ROULETTE_STEP / 2;
          const a1 = a0 + ROULETTE_STEP;
          const col = n === 0 ? "green" : REDS.has(n) ? "red" : "black";
          return (
            <g key={n}>
              <path d={sectorPath(cx, cy, r, r * 0.64, a0, a1)} className={`g-sector ${col}`} />
              {i === winIdx && number !== null ? <path d={sectorPath(cx, cy, r, r * 0.64, a0, a1)} className="g-sector-win" /> : null}
              <g transform={`rotate(${i * ROULETTE_STEP} ${cx} ${cy})`}>
                <text x={cx} y={cy - r * 0.82} textAnchor="middle" className="g-wheel-num">
                  {n}
                </text>
              </g>
            </g>
          );
        })}
        {WHEEL.map((n, i) => {
          const a = i * ROULETTE_STEP - ROULETTE_STEP / 2;
          const [x1, y1] = polar(cx, cy, r, a);
          const [x2, y2] = polar(cx, cy, r * 0.64, a);
          return <line key={`f${n}`} x1={x1} y1={y1} x2={x2} y2={y2} className="g-fret" />;
        })}
        <circle cx={cx} cy={cy} r={r * 0.64} className="g-wheel-inner" />
        <circle cx={cx} cy={cy} r={r * 0.6} className="g-wheel-cone" />
        {Array.from({ length: 16 }, (_, i) => (
          <line
            key={`sp${i}`}
            x1={cx}
            y1={cy - r * 0.58}
            x2={cx}
            y2={cy - r * 0.3}
            transform={`rotate(${i * 22.5} ${cx} ${cy})`}
            className="g-wheel-spoke"
          />
        ))}
      </g>
      <circle cx={cx} cy={cy} r={30} className="g-turret" />
      {[0, 45, 90, 135].map((a) => (
        <line key={a} x1={cx} y1={cy - 27} x2={cx} y2={cy + 27} transform={`rotate(${a} ${cx} ${cy})`} className="g-turret-arm" />
      ))}
      <circle cx={cx} cy={cy} r={11} className="g-turret-knob" />
      <g
        key={`ball-${spinId || "idle"}`}
        className={spinning ? "g-ball-orbit" : ""}
        style={{ transformOrigin: `${cx}px ${cy}px`, animationDuration: `${Math.max(500, durationMs)}ms` }}
      >
        <circle cx={cx} cy={cy - r * 0.86} r={7} className="g-ball-halo" />
        <circle cx={cx} cy={cy - r * 0.86} r={6.5} className="g-ball-dot" />
      </g>
      <circle cx={cx} cy={cy - r * 0.86} r={2.5} className="g-ball-pin" />
      <path d={`M ${cx} ${cy - r - 34} l 8 13 h -16 z`} className="g-wheel-marker" />
    </g>
  );
}

type BetPos = { x: number; y: number };

const betReturn = (kind: string, amount: number, payload: any, n: number) => {
  const color = n === 0 ? "green" : REDS.has(n) ? "red" : "black";
  const even = n !== 0 && n % 2 === 0;
  switch (kind) {
    case "straight":
      return Number(payload?.number) === n ? amount * 36 : 0;
    case "red":
      return color === "red" ? amount * 2 : 0;
    case "black":
      return color === "black" ? amount * 2 : 0;
    case "even":
      return even ? amount * 2 : 0;
    case "odd":
      return n !== 0 && !even ? amount * 2 : 0;
    case "low":
      return n >= 1 && n <= 18 ? amount * 2 : 0;
    case "high":
      return n >= 19 ? amount * 2 : 0;
    case "dozen1":
      return n >= 1 && n <= 12 ? amount * 3 : 0;
    case "dozen2":
      return n >= 13 && n <= 24 ? amount * 3 : 0;
    case "dozen3":
      return n >= 25 ? amount * 3 : 0;
    default:
      return 0;
  }
};

const betLabel = (kind: string, n?: number) =>
  kind === "straight"
    ? String(n ?? "")
    : kind.startsWith("dozen")
      ? `${["1st", "2nd", "3rd"][Number(kind.slice(5)) - 1]} 12`
      : kind === "low"
        ? "1–18"
        : kind === "high"
          ? "19–36"
          : kind.toUpperCase();

export function RouletteStage({ table, meId, refresh }: StageProps) {
  const { busy, note, send, setNote } = useAct(table, refresh);
  const [amount, setAmount] = useState(25);
  const pending = (table.state?.pending || null) as PendingSpin | null;
  const spinning = Boolean(pending);
  const number = typeof table.state?.number === "number" ? table.state.number : null;
  const color = table.state?.color as string | undefined;
  const startIdx = number !== null ? WHEEL.indexOf(number) : 0;
  const [rot, setRot] = useState(() => -startIdx * ROULETTE_STEP);
  const [animDuration, setAnimDuration] = useState(0);
  const handledSpin = useRef<string | null>(null);
  const settleTimer = useRef<number | null>(null);
  const chips = seatChips(table, meId);
  const betNote = betProblem(amount, chips);

  const settled = (table.state?.lastBets ?? null) as SharedTable["bets"] | null;
  const shown = !pending && number !== null && color ? { n: number, color } : null;
  const showResult = !spinning && !!shown && !!settled;
  const betsOnFelt = pending ? pending.bets || [] : showResult ? settled! : table.bets;
  const bets = useMemo(() => {
    const m = new Map<string, { total: number; mine: boolean }>();
    for (const b of betsOnFelt) {
      const key = b.kind === "straight" ? `s${b.payload?.number}` : b.kind;
      const cur = m.get(key) || { total: 0, mine: false };
      cur.total += b.amount;
      if (b.playerId === meId) cur.mine = true;
      m.set(key, cur);
    }
    return m;
  }, [betsOnFelt, meId]);

  // One shared spin for everyone: the server stores the spin id, start time and
  // result. Every client animates the wheel to that result, and nobody sees a
  // win or a chip change until the ball has settled.
  useEffect(() => {
    if (!pending?.spinId || handledSpin.current === pending.spinId) return;
    handledSpin.current = pending.spinId;
    const remaining = Math.max(250, Math.min(Number(pending.remainingMs ?? pending.durationMs ?? 4200), 4200));
    const k = WHEEL.indexOf(Number(pending.number));
    if (k >= 0) {
      setAnimDuration(remaining);
      setRot((prev) => {
        const targetMod = (((-k * ROULETTE_STEP) % 360) + 360) % 360;
        const curMod = ((prev % 360) + 360) % 360;
        const delta = ((targetMod - curMod) % 360 + 360) % 360;
        const laps = Math.max(4, Math.min(7, Math.round(remaining / 750)));
        return prev + laps * 360 + delta;
      });
    }
    if (settleTimer.current) window.clearTimeout(settleTimer.current);
    settleTimer.current = window.setTimeout(async () => {
      try {
        const r = await act("settle", { tableId: table.id });
        if (r?.result?.settling) await new Promise((res) => setTimeout(res, 320));
      } catch {
        /* another player may have already settled the wheel */
      }
      await refresh();
    }, remaining + 80);
  }, [pending?.spinId]);

  useEffect(
    () => () => {
      if (settleTimer.current) window.clearTimeout(settleTimer.current);
    },
    []
  );

  const pos = (key: string): BetPos | null => {
    if (key === "s0") return { x: gx + cw / 2, y: gy + (ch * 3) / 2 };
    if (key.startsWith("s")) {
      const n = Number(key.slice(1));
      const col = Math.floor((n - 1) / 3);
      const row = 2 - ((n - 1) % 3);
      return { x: gx + cw + col * cw + cw / 2, y: gy + row * ch + ch / 2 };
    }
    const dz = ["dozen1", "dozen2", "dozen3"].indexOf(key);
    if (dz >= 0) return { x: gx + cw + dz * 4 * cw + 2 * cw, y: gy + 3 * ch + 19 };
    const out = OUTSIDE_KINDS.indexOf(key);
    if (out >= 0) return { x: gx + cw + out * 2 * cw + cw, y: gy + 3 * ch + 60 };
    return null;
  };

  const gx = 52;
  const gy = 132;
  const cw = 41;
  const ch = 44;

  const place = async (kind: string, n?: number) => {
    if (spinning || busy) return;
    const problem = betProblem(amount, chips);
    if (problem) {
      setNote(problem);
      return;
    }
    const r = await send("bet", { kind, amount, number: n ?? -1 });
    if (r) setNote(`${fmt(amount)} on ${betLabel(kind, n)}.`);
  };

  const removeBets = async (all: boolean) => {
    if (spinning || busy) return;
    const r = await send("remove-bet", all ? { all: true } : {});
    if (r?.result) {
      setNote(
        `Removed ${r.result.removed} ${r.result.removed === 1 ? "bet" : "bets"} · ${fmt(r.result.refund)} chips back.`
      );
    }
  };

  const spin = async () => {
    if (spinning || busy) return;
    if (!table.bets.length) {
      setNote("Put a chip on the felt first — the whole room rides the same spin.");
      return;
    }
    await send("spin");
  };

  const cells = (r: number, c: number) => c * 3 + (3 - r);

  const winRects: { x: number; y: number; w: number; h: number }[] = [];
  if (showResult && shown) {
    const n = shown.n;
    if (n === 0) {
      winRects.push({ x: gx, y: gy, w: cw, h: ch * 3 });
    } else {
      winRects.push({ x: gx + cw + Math.floor((n - 1) / 3) * cw, y: gy + (2 - ((n - 1) % 3)) * ch, w: cw, h: ch });
      winRects.push({ x: gx + cw + Math.floor((n - 1) / 12) * 4 * cw, y: gy + 3 * ch + 2, w: 4 * cw, h: 34 });
      const hits = [REDS.has(n) ? "red" : "black", n % 2 === 0 ? "even" : "odd", n <= 18 ? "low" : "high"];
      for (const k of hits) {
        const i = OUTSIDE_KINDS.indexOf(k);
        winRects.push({ x: gx + cw + i * 2 * cw, y: gy + 3 * ch + 40, w: 2 * cw, h: 40 });
      }
    }
  }

  const myOpenBets = table.bets.filter((b) => b.playerId === meId);
  const myOpenTotal = myOpenBets.reduce((s, b) => s + b.amount, 0);
  const myBets = betsOnFelt.filter((b) => b.playerId === meId);
  const myStake = myBets.reduce((s, b) => s + b.amount, 0);
  const myReturn = showResult && shown ? myBets.reduce((s, b) => s + betReturn(b.kind, b.amount, b.payload, shown.n), 0) : 0;
  const myNet = myReturn - myStake;
  const resultNote = showResult && shown
    ? `${shown.n} ${shown.color.toUpperCase()}${myStake ? ` · ${myNet >= 0 ? "+" : ""}${fmt(myNet)} chips${myReturn > 0 ? ` (returned ${fmt(myReturn)})` : ""}` : " · no bets on that spin"}`
    : pending
      ? "No more bets — the ball is rolling."
      : null;
  const historyShown = table.state?.history || [];

  return (
    <div className="g-stage">
      <svg viewBox="0 0 1000 620" className="g-svg" role="img" aria-label="Roulette table">
        <TableDefs id="rlt" />
        <TableFrame id="rlt" x={14} y={10} w={972} h={600} rx={56} />
        <RouletteWheel
          rotation={rot}
          spinning={spinning}
          durationMs={animDuration || Number(pending?.remainingMs ?? 4200)}
          spinId={pending?.spinId}
          number={shown?.n ?? null}
          color={shown?.color}
        />

        <text x={gx} y={90} className="g-table-title">
          ROULETTE
        </text>
        <text x={gx + 2} y={112} className="g-felt-caption">
          SINGLE ZERO · EUROPEAN TABLE · MIN 5
        </text>

        <g className="g-layout">
          <rect x={gx} y={gy} width={cw * 13} height={ch * 3} className="g-layout-bg" />
          {Array.from({ length: 12 }, (_, c) =>
            Array.from({ length: 3 }, (_, r) => {
              const n = cells(r, c);
              const red = REDS.has(n);
              return (
                <g key={`${c}-${r}`} className={`g-cell ${spinning ? "is-locked" : ""}`} onClick={() => place("straight", n)}>
                  <rect x={gx + cw + c * cw} y={gy + r * ch} width={cw} height={ch} className={`g-num ${red ? "red" : "black"}`} />
                  <text x={gx + cw + c * cw + cw / 2} y={gy + r * ch + ch / 2 + 6} textAnchor="middle" className="g-num-text">
                    {n}
                  </text>
                </g>
              );
            })
          )}
          <g className={`g-cell ${spinning ? "is-locked" : ""}`} onClick={() => place("straight", 0)}>
            <rect x={gx} y={gy} width={cw} height={ch * 3} className="g-num green" />
            <text x={gx + cw / 2} y={gy + (ch * 3) / 2 + 8} textAnchor="middle" className="g-num-text">
              0
            </text>
          </g>

          {["1st 12", "2nd 12", "3rd 12"].map((label, i) => (
            <g key={label} className={`g-cell ${spinning ? "is-locked" : ""}`} onClick={() => place(`dozen${i + 1}`)}>
              <rect x={gx + cw + i * 4 * cw} y={gy + 3 * ch + 2} width={4 * cw} height={34} className="g-outside" />
              <text x={gx + cw + i * 4 * cw + 2 * cw} y={gy + 3 * ch + 24} textAnchor="middle" className="g-outside-text">
                {label}
              </text>
            </g>
          ))}

          {[
            ["low", "1 to 18"],
            ["even", "EVEN"],
            ["red", "RED"],
            ["black", "BLACK"],
            ["odd", "ODD"],
            ["high", "19 to 36"]
          ].map(([kind, label], i) => (
            <g key={kind} className={`g-cell ${spinning ? "is-locked" : ""}`} onClick={() => place(kind)}>
              <rect
                x={gx + cw + i * 2 * cw}
                y={gy + 3 * ch + 40}
                width={2 * cw}
                height={40}
                className={`g-outside ${kind === "red" ? "tint-red" : kind === "black" ? "tint-black" : ""}`}
              />
              <text x={gx + cw + i * 2 * cw + cw} y={gy + 3 * ch + 65} textAnchor="middle" className="g-outside-text">
                {label}
              </text>
            </g>
          ))}

          {Array.from(bets.entries()).map(([key, b]) => {
            const p = pos(key);
            return p ? <ChipMark key={key} x={p.x} y={p.y} amount={b.total} mine={b.mine} small /> : null;
          })}
          {winRects.map((r, i) => (
            <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} className="g-win-ring" />
          ))}
        </g>

        <text x={gx + 2} y={gy + 3 * ch + 104} className="g-felt-caption">
          {pending
            ? `${fmt(myStake)} LOCKED ON THE FELT · BALL ROLLING`
            : myOpenTotal > 0
              ? `${fmt(myOpenTotal)} ON THE FELT · UNDO OR CLEAR BEFORE THE SPIN`
              : "STACK CHIPS, THEN CLICK THE FELT TO BET THE STACK"}
        </text>

        <text x={gx + 2} y={gy + 3 * ch + 150} className="g-bead-title">
          LAST NUMBERS
        </text>
        {Array.from({ length: 10 }, (_, i) => {
          const n = historyShown[i];
          const c = n === undefined ? "" : n === 0 ? "green" : REDS.has(n) ? "red" : "black";
          return (
            <g key={i} transform={`translate(${gx + 10 + i * 27} ${gy + 3 * ch + 178})`}>
              <circle r={10} className={`g-bead-dot ${c}`} />
              <text textAnchor="middle" y={3.5} className="g-bead-num">
                {n === undefined ? "·" : n}
              </text>
            </g>
          );
        })}

        {/* the party at the wheel */}
        <g transform="translate(52 540)">
          {table.seats.filter((s) => s.player).map((s, i) => (
            <g key={s.seat} transform={`translate(${i * 64} 0)`}>
              <circle r={12} className={`g-wheel-seat ${s.player!.id === meId ? "mine" : ""}`} />
              <text textAnchor="middle" y={4} className="g-wheel-seat-initial">
                {s.player!.id === meId ? "Y" : s.player!.name.slice(0, 1).toUpperCase()}
              </text>
              <text textAnchor="middle" y={25} className="g-wheel-seat-name">
                {s.player!.id === meId ? "YOU" : s.player!.name.split(" ")[0]}
              </text>
            </g>
          ))}
        </g>

        <g transform={`translate(778 536)`}>
          <rect x={-118} y={-28} width={236} height={56} rx={7} className="g-result-plaque" />
          {showResult && shown ? (
            <>
              <text x={-78} y={12} textAnchor="middle" className={`g-result-num ${shown.color}`}>
                {shown.n}
              </text>
              <text x={-22} y={-2} className="g-result-color">
                {shown.color.toUpperCase()}
              </text>
              <text x={-22} y={18} className="g-result-sub">
                {myStake ? `${myNet >= 0 ? "+" : ""}${fmt(myNet)} CHIPS` : "NO BETS ON THAT SPIN"}
              </text>
            </>
          ) : (
            <text x={0} y={pending ? -2 : 6} textAnchor="middle" className="g-result-color">
              {pending ? "NO MORE BETS" : "PLACE YOUR BETS"}
            </text>
          )}
          {pending && (
            <text x={0} y={16} textAnchor="middle" className="g-result-sub">
              BALL ROLLING…
            </text>
          )}
        </g>
        <text x={778} y={590} textAnchor="middle" className="g-wheel-caption">
          EUROPEAN WHEEL · SINGLE ZERO
        </text>
      </svg>

      <Console rules="Straight 35:1 · Red/black, even/odd, low/high 1:1 · Dozens 2:1" note={note || resultNote}>
        <BetBar value={amount} onChange={setAmount} disabled={spinning} available={chips} />
        <button className="g-btn ghost" onClick={() => removeBets(false)} disabled={spinning || busy || !myOpenBets.length}>
          Undo bet
        </button>
        <button className="g-btn ghost" onClick={() => removeBets(true)} disabled={spinning || busy || !myOpenBets.length}>
          Clear my bets
        </button>
        <button className="g-btn gold" onClick={spin} disabled={spinning || busy || !table.bets.length}>
          {pending ? "Ball rolling…" : "Spin the wheel"}
        </button>
      </Console>
    </div>
  );
}
