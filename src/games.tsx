import { useEffect, useMemo, useRef, useState } from "react";
import type { Table, TableState } from "./api";
import { act } from "./api";
import "./games.css";

type Ctx = { table: Table; meId: number; refresh: () => void };
const cx = 500;
const WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
const ROULETTE_STEP = 360 / WHEEL.length;
const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
const GRID = [3, 6, 9, 12, 15, 18, 21, 24, 27, 30, 33, 36, 2, 5, 8, 11, 14, 17, 20, 23, 26, 29, 32, 35, 1, 4, 7, 10, 13, 16, 19, 22, 25, 28, 31, 34];
const DENOMS = [5, 25, 100, 500];

const chipClass = (n: number) => (n >= 500 ? "c500" : n >= 100 ? "c100" : n >= 25 ? "c25" : "c5");
const rankValue = (r: string) => (r === "A" ? 11 : ["K", "Q", "J", "10"].includes(r) ? 10 : Number(r));
const handTotal = (cards: string[]) => {
  let total = 0;
  let aces = 0;
  for (const c of cards) {
    const r = c.replace(/[♠♥♦♣]/g, "");
    if (r === "A") aces++;
    total += rankValue(r);
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces--;
  }
  return total;
};
const isRed = (c: string) => /[♥♦]/.test(c);
const shortId = (id: number) => `P${id}`;

const money = (n: number) => n.toLocaleString("en-US");

function useAction(tableId: number, refresh: () => void) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const run = async (type: string, body: Record<string, number | string> = {}) => {
    setBusy(true);
    const r = await act(tableId, type, body);
    if (!r.ok) setNote(r.error || "That bet did not sit.");
    else setNote(null);
    setBusy(false);
    refresh();
    return r;
  };
  return { busy, note, run, setNote };
}

function BetBar({ value, onChange, disabled }: { value: number; onChange: (n: number) => void; disabled?: boolean }) {
  return (
    <div className="betbar" role="group" aria-label="Chip denomination">
      {DENOMS.map((d) => (
        <button
          key={d}
          type="button"
          className={`bet-chip ${chipClass(d)} ${value === d ? "on" : ""}`}
          onClick={() => onChange(d)}
          disabled={disabled}
          aria-pressed={value === d}
        >
          <span>{d}</span>
        </button>
      ))}
    </div>
  );
}

function Console({ rules, note, children }: { rules: string; note?: string | null; children?: React.ReactNode }) {
  return (
    <div className="g-console">
      <p className="g-rules">{rules}</p>
      <div className="g-controls">{children}</div>
      {note ? <p className="g-note">{note}</p> : null}
    </div>
  );
}

function TableDefs({ id }: { id: string }) {
  return (
    <defs>
      <linearGradient id={`${id}-rail`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#5a3d1c" />
        <stop offset="0.45" stopColor="#a87b3e" />
        <stop offset="0.7" stopColor="#d7b273" />
        <stop offset="1" stopColor="#6b4a22" />
      </linearGradient>
      <linearGradient id={`${id}-felt`} x1="0" y1="0" x2="0.3" y2="1">
        <stop offset="0" stopColor="#0f5b44" />
        <stop offset="0.55" stopColor="#0b4837" />
        <stop offset="1" stopColor="#073327" />
      </linearGradient>
      <radialGradient id={`${id}-glow`} cx="0.5" cy="0.42" r="0.65">
        <stop offset="0" stopColor="#2c9b73" stopOpacity="0.35" />
        <stop offset="1" stopColor="#04120c" stopOpacity="0" />
      </radialGradient>
      <pattern id={`${id}-weave`} width="6" height="6" patternUnits="userSpaceOnUse">
        <path d="M0 6 L6 0" stroke="#ffffff" strokeOpacity="0.018" />
      </pattern>
      <filter id={`${id}-shadow`} x="-20%" y="-20%" width="140%" height="140%">
        <feDropShadow dx="0" dy="10" stdDeviation="12" floodColor="#000" floodOpacity="0.55" />
      </filter>
      <filter id={`${id}-soft`} x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="2.4" />
      </filter>
    </defs>
  );
}

function TableFrame({ id, children, vb = "0 0 1000 580" }: { id: string; children: React.ReactNode; vb?: string }) {
  return (
    <svg className="g-svg" viewBox={vb} role="img" aria-label="Casino table">
      <TableDefs id={id} />
      {children}
    </svg>
  );
}

function ChipMark({ x, y, amount, mine, r = 11 }: { x: number; y: number; amount: number; mine?: boolean; r?: number }) {
  return (
    <g>
      <circle cx={x} cy={y} r={r} className={`g-fchip ${chipClass(amount)} ${mine ? "mine" : ""}`} />
      <circle cx={x} cy={y} r={r * 0.56} fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="0.8" strokeDasharray="1 2" />
      <text x={x} y={y - r - 3} textAnchor="middle" className={`g-fchip-amt ${mine ? "mine" : ""}`}>
        {money(amount)}
      </text>
      <text x={x} y={y + 3.5} textAnchor="middle" className="g-fchip-amt" style={{ fontSize: 6.5 }}>{"●"}</text>
    </g>
  );
}

function CardSvg({ card, x, y, down, rot = 0, delay = 0, w = 52, h = 72 }: { card: string; x: number; y: number; down?: boolean; rot?: number; delay?: number; w?: number; h?: number }) {
  const rank = card.replace(/[♠♥♦♣]/g, "");
  const suit = card.slice(-1);
  const red = isRed(card);
  return (
    <g className="g-deal" style={{ animationDelay: `${delay}ms` }} transform={`translate(${x} ${y}) rotate(${rot} ${w / 2} ${h / 2})`}>
      <rect width={w} height={h} rx={5} className={down ? "g-card-back" : "g-card-face"} />
      {down ? (
        <>
          <rect x={4} y={4} width={w - 8} height={h - 8} rx={3} className="g-card-back-in" />
          <text x={w / 2} y={h / 2 + 4} textAnchor="middle" className="g-card-mono">
            CS
          </text>
        </>
      ) : (
        <>
          <text x={6} y={15} className={`g-card-rank ${red ? "is-red" : ""}`}>
            {rank}
          </text>
          <text x={6} y={26} className={`g-card-suit ${red ? "is-red" : ""}`}>
            {suit}
          </text>
          <text x={w / 2} y={h / 2 + 10} textAnchor="middle" className={`g-card-pip ${red ? "is-red" : ""}`}>
            {suit}
          </text>
          <text x={w - 6} y={h - 7} textAnchor="end" className={`g-card-rank small ${red ? "is-red" : ""}`}>
            {rank}
          </text>
        </>
      )}
    </g>
  );
}

function Die({ x, y, value, rolling, rot }: { x: number; y: number; value: number; rolling: boolean; rot: number }) {
  const pips: Record<number, [number, number][]> = {
    1: [[38, 38]],
    2: [[24, 24], [52, 52]],
    3: [[24, 24], [38, 38], [52, 52]],
    4: [[24, 24], [52, 24], [24, 52], [52, 52]],
    5: [[24, 24], [52, 24], [38, 38], [24, 52], [52, 52]],
    6: [[24, 22], [52, 22], [24, 38], [52, 38], [24, 54], [52, 54]],
  };
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className={rolling ? "g-tumble" : ""} transform={`rotate(${rot} 38 38)`}>
        <rect width={76} height={76} rx={12} className="g-die" />
        <rect x={5} y={5} width={66} height={66} rx={9} className="g-die-in" />
        {(pips[value] || pips[1]).map(([px, py], i) => (
          <circle key={i} cx={px} cy={py} r={5.2} className="g-pip" />
        ))}
      </g>
    </g>
  );
}

function SlotStage({ table, meId, refresh }: Ctx) {
  const [denom, setDenom] = useState(25);
  const { busy, note, run } = useAction(table.id, refresh);
  const st = table.state || {};
  const spins = Number(st.spins || 0);
  const last = st.last || ["🍒", "🍋", "🔔"];
  const mine = (st.machines || {})[meId];
  const party = Object.entries(st.machines || {}) as [string, number[]][];
  const [rolling, setRolling] = useState(false);
  const spin = async () => {
    setRolling(true);
    await run("spin", { cost: denom });
    setTimeout(() => setRolling(false), 900);
  };

  const Cabinet = ({ reels, big, label, amount, spinning }: { reels: string[]; big?: boolean; label: string; amount: string; spinning: boolean }) => (
    <div className={`g-cabinet ${big ? "is-large" : ""} ${spinning ? "is-spinning" : ""}`}>
      <div className="g-cab-marquee">
        <span>CASINO SIM</span>
        <span className="g-cab-lamp" />
        <span>25¢</span>
      </div>
      <div className="g-cab-window">
        <span className="g-cab-payline" />
        {reels.map((r, i) => (
          <div key={i} className="g-cab-reel">
            <span>{r}</span>
          </div>
        ))}
      </div>
      <div className="g-cab-foot">
        <span>{label}</span>
        <b>{amount}</b>
      </div>
    </div>
  );

  return (
    <div className="g-stage">
      <div className="g-slots">
        <Cabinet reels={last} big label="YOUR MACHINE" amount={spins ? `PAYS ${money(Number(st.lastWin || 0))}` : "READY"} spinning={rolling} />
        <div className="g-slots-side">
          <p className="g-eyebrow">Paytable</p>
          <ul className="g-paytable">
            <li><span>7 7 7</span><b>50×</b></li>
            <li><span>💎 💎 💎</span><b>20×</b></li>
            <li><span>Three of a kind</span><b>8×</b></li>
            <li><span>Any pair</span><b>2×</b></li>
            <li><span>Any cherry</span><b>1½×</b></li>
          </ul>
          {party.length ? (
            <>
              <p className="g-eyebrow">Party machines</p>
              <div className="g-machines">
                {party.map(([id, reels]) => (
                  <Cabinet key={id} reels={reels} label={Number(id) === meId ? "You" : shortId(Number(id))} amount={`PAYS ${money(Number(st.lastWin || 0))}`} spinning={false} />
                ))}
              </div>
            </>
          ) : null}
        </div>
      </div>
      <Console rules="Three reels, one line. Reels pay left to right." note={note}>
        <BetBar value={denom} onChange={setDenom} />
        <button className="g-btn gold" onClick={spin} disabled={busy}>{busy ? "Spinning…" : `Pull · ${denom}`}</button>
      </Console>
    </div>
  );
}

function RouletteStage({ table, meId, refresh }: Ctx) {
  const [denom, setDenom] = useState(25);
  const [rot, setRot] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [shown, setShown] = useState<number | null>(null);
  const { busy, note, run } = useAction(table.id, refresh);
  const st = table.state || {};
  const bets = ((st.bets || []) as { player: number; spot: string; amount: number }[]);
  const onSpot = (spot: string) => bets.filter((b) => b.spot === spot).reduce((s, b) => s + b.amount, 0);
  const mine = (spot: string) => bets.some((b) => b.spot === spot && b.player === meId);
  const number = st.number === null || st.number === undefined ? null : Number(st.number);
  const color = String(st.color || "");
  const history = (st.history || []) as number[];

  useEffect(() => {
    if (number === null) {
      setShown(null);
      return;
    }
    const idx = WHEEL.indexOf(number);
    // Land the winning pocket under the ball, then reveal the number.
    setRot((r) => r + 6 * 360 + (((-idx * ROULETTE_STEP - r) % 360) + 360) % 360);
    setSpinning(true);
    const t = setTimeout(() => {
      setShown(number);
      setSpinning(false);
    }, 4300);
    return () => clearTimeout(t);
  }, [number, st.spin]);

  const place = async (spot: string) => {
    if (spinning) return;
    await run("bet", { spot, amount: denom });
  };
  const spin = async () => {
    setSpinning(true);
    await run("spin");
  };

  const feltX = 60;
  const feltY = 60;
  const cellW = 33;
  const cellH = 27;
  const wheelR = 138;
  const wheelX = 700;
  const wheelY = 290;

  return (
    <div className="g-stage">
      <TableFrame id="roulette">
        <rect x={20} y={20} width={960} height={540} rx={30} fill="rgba(0,0,0,0.35)" filter="url(#roulette-shadow)" />
        <rect x={20} y={20} width={960} height={540} rx={30} fill="url(#roulette-rail)" />
        <rect x={30} y={30} width={940} height={520} rx={24} fill="#2a1a0c" />
        <rect x={38} y={38} width={924} height={504} rx={20} fill="url(#roulette-felt)" />
        <rect x={38} y={38} width={924} height={504} rx={20} fill="url(#roulette-weave)" />
        <rect x={38} y={38} width={924} height={504} rx={20} fill="url(#roulette-glow)" />
        <text x={feltX + 8} y={feltY - 4} className="g-felt-title">ROULETTE</text>

        <rect x={feltX} y={feltY + 10} width={cellW} height={cellH * 3} className="g-num green" />
        <text x={feltX + cellW / 2} y={feltY + 10 + cellH * 1.5 + 5} textAnchor="middle" className="g-num-text">0</text>
        {GRID.map((n, i) => {
          const col = Math.floor(i / 3);
          const row = i % 3;
          const x = feltX + cellW + col * cellW;
          const y = feltY + 10 + row * cellH;
          const spot = `n${n}`;
          const amt = onSpot(spot);
          return (
            <g key={n} className="g-cell" onClick={() => place(spot)}>
              <rect x={x} y={y} width={cellW} height={cellH} className={`g-num ${RED.has(n) ? "red" : "black"}`} />
              <text x={x + cellW / 2} y={y + cellH / 2 + 5} textAnchor="middle" className="g-num-text">{n}</text>
              {amt > 0 ? <ChipMark x={x + cellW / 2} y={y + cellH / 2} amount={amt} mine={mine(spot)} r={9} /> : null}
            </g>
          );
        })}
        {["1st 12", "2nd 12", "3rd 12"].map((label, i) => {
          const x = feltX + cellW + i * cellW * 4;
          const y = feltY + 10 + cellH * 3 + 4;
          const spot = `dozen${i + 1}`;
          const amt = onSpot(spot);
          return (
            <g key={label} className="g-cell" onClick={() => place(spot)}>
              <rect x={x} y={y} width={cellW * 4 - 2} height={cellH} className="g-outside" />
              <text x={x + cellW * 2 - 1} y={y + cellH / 2 + 3.5} textAnchor="middle" className="g-outside-text">{label.toUpperCase()}</text>
              {amt > 0 ? <ChipMark x={x + cellW * 2 - 1} y={y + cellH / 2} amount={amt} mine={mine(spot)} r={9} /> : null}
            </g>
          );
        })}
        {["1 to 18", "EVEN", "RED", "BLACK", "ODD", "19 to 36"].map((label, i) => {
          const x = feltX + cellW + i * cellW * 2;
          const y = feltY + 10 + cellH * 4 + 8;
          const spot = label === "RED" ? "red" : label === "BLACK" ? "black" : label.toLowerCase().replace(/ /g, "");
          const amt = onSpot(spot);
          return (
            <g key={label} className="g-cell" onClick={() => place(spot)}>
              <rect x={x} y={y} width={cellW * 2 - 2} height={cellH} className={`g-outside ${label === "RED" ? "tint-red" : label === "BLACK" ? "tint-black" : ""}`} />
              <text x={x + cellW - 1} y={y + cellH / 2 + 3.5} textAnchor="middle" className="g-outside-text">{label.toUpperCase()}</text>
              {amt > 0 ? <ChipMark x={x + cellW - 1} y={y + cellH / 2} amount={amt} mine={mine(spot)} r={9} /> : null}
            </g>
          );
        })}

        <RouletteWheel x={wheelX} y={wheelY} r={wheelR} rot={rot} spinning={spinning} shown={shown} color={color} />
        <text x={wheelX} y={wheelY + wheelR + 34} textAnchor="middle" className="g-felt-caption">EUROPEAN WHEEL · SINGLE ZERO</text>
        <text x={wheelX} y={wheelY + wheelR + 52} textAnchor="middle" className="g-felt-sub">
          {shown !== null ? `${shown} ${color.toUpperCase()}` : history.length ? `LAST · ${history.slice(0, 8).join(" · ")}` : "SPIN TO OPEN THE TABLE"}
        </text>

        <text x={feltX + 8} y={feltY + 212} className="g-felt-caption">PLACE YOUR CHIPS ON THE FELT · 5 TO 500 A BET</text>
      </TableFrame>
      <Console rules="Straight 35:1 · Red/black, even/odd, low/high 1:1 · Dozens 2:1" note={note}>
        <BetBar value={denom} onChange={setDenom} disabled={spinning} />
        <button className="g-btn gold" onClick={spin} disabled={busy || spinning}>{spinning ? "No more bets…" : "Spin the wheel"}</button>
      </Console>
    </div>
  );
}

function RouletteWheel({ x, y, r, rot, spinning, shown, color }: { x: number; y: number; r: number; rot: number; spinning: boolean; shown: number | null; color: string }) {
  const sector = ROULETTE_STEP;
  return (
    <g>
      <circle cx={x} cy={y} r={r + 26} className="g-wheel-rail" filter="url(#roulette-shadow)" />
      <circle cx={x} cy={y} r={r + 16} className="g-wheel-rim" />
      <circle cx={x} cy={y} r={r + 10} fill="#1b120a" stroke="rgba(226,200,148,0.35)" />
      <g className="g-wheel-rotor" style={{ transform: `rotate(${rot}deg)`, transformOrigin: `${x}px ${y}px` }}>
        {WHEEL.map((n, i) => {
          const a0 = i * sector - 90 - sector / 2;
          const a1 = a0 + sector;
          const p = (ang: number, rad: number) => [x + Math.cos((ang * Math.PI) / 180) * rad, y + Math.sin((ang * Math.PI) / 180) * rad];
          const [x0, y0] = p(a0, r);
          const [x1, y1] = p(a1, r);
          const [x2, y2] = p(a1, r * 0.62);
          const [x3, y3] = p(a0, r * 0.62);
          const cls = n === 0 ? "green" : RED.has(n) ? "red" : "black";
          return (
            <g key={n}>
              <path d={`M${x0} ${y0} A${r} ${r} 0 0 1 ${x1} ${y1} L${x2} ${y2} A${r * 0.62} ${r * 0.62} 0 0 0 ${x3} ${y3} Z`} className={`g-sector ${cls}`} />
              <text x={x} y={y - r * 0.72} textAnchor="middle" className="g-wheel-num">
                {n}
              </text>
            </g>
          );
        })}
        {WHEEL.map((n, i) => (
          <g key={`t${n}`} transform={`rotate(${i * sector} ${x} ${y})`}>
            <line x1={x} y1={y - r * 0.62} x2={x} y2={y - r * 0.98} stroke="rgba(0,0,0,0.45)" strokeWidth="0.8" />
          </g>
        ))}
        <circle cx={x} cy={y} r={r * 0.62} className="g-wheel-inner" />
        <circle cx={x} cy={y} r={r * 0.47} className="g-wheel-cone" />
        <circle cx={x} cy={y} r={r * 0.12} fill="#c39a58" stroke="#5a3d1c" />
      </g>
      <text x={x} y={y - 4} textAnchor="middle" className="g-wheel-brand">
        {spinning ? "NO MORE BETS" : shown !== null ? color.toUpperCase() : "PLACE BETS"}
      </text>
      <text x={x} y={y + 18} textAnchor="middle" className="g-wheel-brand-num">
        {shown !== null && !spinning ? shown : ""}
      </text>
      <g className={spinning ? "g-ball is-orbit" : "g-ball"} style={{ transformOrigin: `${x}px ${y}px` }}>
        <circle cx={x} cy={y - r * 0.82} r={6.5} className="g-ball-dot" />
      </g>
      <circle cx={x} cy={y - r * 0.82} r={2.5} className="g-ball-pin" />
    </g>
  );
}

function CrapsStage({ table, meId, refresh }: Ctx) {
  const [denom, setDenom] = useState(25);
  const { busy, note, run } = useAction(table.id, refresh);
  const st = table.state || {};
  const point = st.point ? Number(st.point) : null;
  const dice = (st.dice || [1, 1]) as number[];
  const rolling = st.rolling === true;
  const bets = ((st.bets || []) as { player: number; spot: string; amount: number }[]);
  const mine = bets.filter((b) => b.player === meId).reduce((s, b) => s + b.amount, 0);
  const onLine = bets.reduce((s, b) => s + b.amount, 0);
  const roll = () => run("roll", { cost: denom });
  const place = () => run("bet", { spot: "pass", amount: denom });

  return (
    <div className="g-stage">
      <TableFrame id="craps">
        <rect x={20} y={20} width={960} height={540} rx={30} fill="rgba(0,0,0,0.35)" filter="url(#craps-shadow)" />
        <rect x={20} y={20} width={960} height={540} rx={30} fill="url(#craps-rail)" />
        <rect x={30} y={30} width={940} height={520} rx={24} fill="#2a1a0c" />
        <rect x={38} y={38} width={924} height={504} rx={20} fill="url(#craps-felt)" />
        <rect x={38} y={38} width={924} height={504} rx={20} fill="url(#craps-weave)" />
        <rect x={38} y={38} width={924} height={504} rx={20} fill="url(#craps-glow)" />
        <text x={500} y={196} textAnchor="middle" className="g-felt-title">CRAPS</text>

        {[4, 5, 6, 8, 9, 10].map((n, i) => {
          const x = 330 + i * 60;
          const on = point === n;
          return (
            <g key={n}>
              <rect x={x} y={210} width={54} height={44} rx={5} className={`g-point-box ${on ? "on" : ""}`} />
              <text x={x + 27} y={239} textAnchor="middle" className={`g-point-text ${on ? "on" : ""}`}>{n}</text>
              {on ? (
                <>
                  <circle cx={x + 44} cy={217} r={6} className="g-puck on" />
                  <text x={x + 44} y={219.5} textAnchor="middle" className="g-puck-text">ON</text>
                </>
              ) : null}
            </g>
          );
        })}
        <text x={500} y={285} textAnchor="middle" className="g-felt-caption">
          {point ? `POINT IS ${point} · ROLL IT AGAIN` : "COME-OUT ROLL · 7 OR 11 WINS"}
        </text>

        <g transform="translate(424 330)">
          <Die x={0} y={0} value={dice[0] || 1} rolling={rolling} rot={-8} />
          <Die x={92} y={6} value={dice[1] || 1} rolling={rolling} rot={11} />
        </g>
        <text x={500} y={455} textAnchor="middle" className="g-felt-sub">
          {dice[0] && dice[1] ? `${dice[0]} + ${dice[1]} = ${dice[0] + dice[1]}` : "PICK A LINE, THEN ROLL"}
        </text>

        <g className="g-cell" onClick={place}>
          <rect x={150} y={352} width={700} height={62} rx={6} className="g-passline" />
          <text x={500} y={380} textAnchor="middle" className="g-passline-text">PASS LINE</text>
          <text x={500} y={400} textAnchor="middle" className="g-passline-sub">PAYS 1:1 · CLICK TO PLACE A CHIP</text>
          {onLine > 0 ? <ChipMark x={190} y={382} amount={onLine} mine={mine > 0} r={12} /> : null}
          {mine > 0 ? <text x={190} y={412} textAnchor="middle" className="g-bet-name">YOU</text> : null}
        </g>
        <text x={500} y={470} textAnchor="middle" className="g-felt-sub">
          {onLine > 0 ? `${money(onLine)} ON THE LINE` : "THE PASS LINE IS OPEN"}
        </text>
      </TableFrame>
      <Console
        rules="Pass line: 7 or 11 wins on the come-out; a point must repeat before a 7."
        note={note || (st.history?.length ? `Last rolls · ${st.history.slice(0, 5).join(" · ")}` : null)}
      >
        <BetBar value={denom} onChange={setDenom} disabled={rolling} />
        <button className="g-btn" onClick={place} disabled={busy || rolling}>Pass line · {denom}</button>
        <button className="g-btn gold" onClick={roll} disabled={busy || rolling}>{rolling ? "Rolling…" : "Roll the dice"}</button>
      </Console>
    </div>
  );
}

function BlackjackStage({ table, meId, refresh }: Ctx) {
  const [denom, setDenom] = useState(50);
  const { busy, note, run } = useAction(table.id, refresh);
  const st = table.state || {};
  const dealer = (st.dealer || []) as string[];
  const hands = (st.hands || {}) as Record<string, { cards: string[]; bet: number; done: boolean; outcome?: string }>;
  const hideHole = st.phase === "play";
  const my = hands[meId];
  const phase = String(st.phase || "idle");
  const cy = 265;

  const seatPos = (i: number) => {
    const n = Math.max(1, table.seats.length);
    const a = (150 - (n === 1 ? 60 : (i / (n - 1)) * 120)) * (Math.PI / 180);
    return { x: cx + Math.cos(a) * 412, y: cy + Math.sin(a) * 200 };
  };

  const start = () => run("bet", { amount: denom });
  return (
    <div className="g-stage">
      <TableFrame id="bj">
        <rect x={20} y={20} width={960} height={540} rx={190} fill="rgba(0,0,0,0.35)" filter="url(#bj-shadow)" />
        <rect x={20} y={20} width={960} height={540} rx={190} fill="url(#bj-rail)" />
        <rect x={30} y={30} width={940} height={520} rx={182} fill="#2a1a0c" />
        <rect x={38} y={38} width={924} height={504} rx={174} fill="url(#bj-felt)" />
        <rect x={38} y={38} width={924} height={504} rx={174} fill="url(#bj-weave)" />
        <rect x={38} y={38} width={924} height={504} rx={174} fill="url(#bj-glow)" />
        <path d="M170 290 A 340 190 0 0 1 830 290" className="g-arc" />
        <text x={cx} y={72} textAnchor="middle" className="g-felt-title">
          BLACKJACK
        </text>
        <text x={cx} y={92} textAnchor="middle" className="g-felt-caption">
          PAYS 3 TO 2 · INSURANCE PAYS 2 TO 1
        </text>
        <text x={cx} y={246} textAnchor="middle" className="g-felt-sub">
          DEALER MUST DRAW TO 16 AND STAND ON ALL 17s
        </text>

        <g transform={`translate(${cx - 150} 108)`}>
          <text className="g-dealer-label">DEALER</text>
          <rect x={-6} y={8} width={64} height={30} rx={3} className="g-total" />
          <text x={26} y={28} textAnchor="middle" className="g-total-text">
            {dealer.length && !(hideHole && dealer.length > 1) ? handTotal(hideHole ? [dealer[0]] : dealer) : dealer.length ? handTotal([dealer[0]]) : 0}
          </text>
        </g>

        <g transform="translate(786 96)">
          <rect width={132} height={44} rx={4} className="g-shoe" />
          <rect x={9} y={9} width={114} height={26} rx={2} className="g-shoe-in" />
          <text x={66} y={26} textAnchor="middle" className="g-shoe-text">SHOE · 6 DECKS</text>
        </g>

        {dealer.map((c, i) => {
          const n = dealer.length;
          const hidden = hideHole && i === 1;
          const x = cx - ((n - 1) * 30) / 2 + i * 30 - 28;
          return <CardSvg key={`${i}-${c}-${hidden}`} card={c} x={x} y={138} down={hidden} rot={i === 0 ? -5 : 5} delay={i * 90} w={56} h={78} />;
        })}

        {table.seats.map((s, i) => {
          const p = seatPos(i);
          const h = s.player ? hands[s.player.id] : undefined;
          const isMe = s.player?.id === meId;
          const cards = h?.cards || [];
          return (
            <g key={s.seat}>
              <circle cx={p.x} cy={p.y} r={34} className={`g-bet-circle ${isMe ? "mine" : ""} ${s.player ? "taken" : ""}`} />
              <circle cx={p.x} cy={p.y} r={27} className="g-bet-circle-in" />
              {h ? (
                <>
                  <ChipMark x={p.x} y={p.y + 12} amount={h.bet} mine={isMe} r={9} />
                </>
              ) : (
                <text x={p.x} y={p.y + 4} textAnchor="middle" className="g-bet-circle-text">
                  {s.player ? "IN" : "BET"}
                </text>
              )}
              {cards.map((c, j) => (
                <CardSvg
                  key={j}
                  card={c}
                  x={p.x - 26 + (j - (cards.length - 1) / 2) * 17}
                  y={p.y - 104 - Math.abs(j - (cards.length - 1) / 2) * 2}
                  rot={isMe ? -3 + j * 3 : 0}
                  delay={j * 90}
                  w={52}
                  h={72}
                />
              ))}
              <rect x={p.x - 40} y={p.y + 36} width={80} height={20} rx={2} className={isMe ? "g-nameplate mine" : "g-nameplate"} />
              <text x={p.x} y={p.y + 50} textAnchor="middle" className="g-nameplate-text">
                {s.player?.name?.slice(0, 10) || "OPEN SEAT"}
              </text>
              {h && cards.length ? (
                <text x={p.x} y={p.y + 76} textAnchor="middle" className={`g-hand-total ${h.outcome === "bust" ? "bad" : h.outcome === "win" || h.outcome === "blackjack" ? "good" : ""}`}>
                  {handTotal(cards)}{h.outcome ? ` · ${h.outcome.toUpperCase()}` : ""}
                </text>
              ) : null}
            </g>
          );
        })}
      </TableFrame>
      <Console rules="Blackjack pays 3:2 · Dealer stands on all 17s · Split not offered" note={note}>
        {!my || phase === "idle" ? (
          <>
            <BetBar value={denom} onChange={setDenom} />
            <button className="g-btn gold" onClick={start} disabled={busy || !table.seats.some((s) => s.player?.id === meId)}>Deal · {denom}</button>
          </>
        ) : (
          <>
            <button className="g-btn" onClick={() => run("hit")} disabled={busy || my.done}>Hit</button>
            <button className="g-btn" onClick={() => run("stand")} disabled={busy || my.done}>Stand</button>
            <button className="g-btn" onClick={() => run("double")} disabled={busy || my.done || my.cards.length > 2}>Double</button>
            <span className="g-console-meta">Seat 1 · Round {String(st.round || 1)}</span>
          </>
        )}
      </Console>
    </div>
  );
}

function PokerStage({ table, meId, refresh }: Ctx) {
  const [denom, setDenom] = useState(50);
  const { busy, note, run } = useAction(table.id, refresh);
  const st = table.state || {};
  const community = (st.community || []) as string[];
  const hands = (st.hands || {}) as Record<string, string[]>;
  const showdown = (st.lastWinner || {}) as { playerId?: number; hand?: string; amount?: number };
  const my = hands[meId] || [];
  const ante = Math.max(0, ...table.seats.map((s) => Number(s.ante || 0)));
  const pot = Number(st.pot || 0) || table.seats.reduce((sum, s) => sum + Number(s.ante || 0), 0);
  const cy = 265;

  const pos = (i: number) => {
    const n = Math.max(1, table.seats.length);
    const a = (-90 + (i * 360) / n) * (Math.PI / 180);
    return { x: cx + Math.cos(a) * 400, y: cy + Math.sin(a) * 205 };
  };

  return (
    <div className="g-stage">
      <TableFrame id="poker">
        <ellipse cx={cx} cy={cy} rx={470} ry={232} fill="rgba(0,0,0,0.4)" filter="url(#poker-shadow)" />
        <ellipse cx={cx} cy={cy} rx={470} ry={232} fill="url(#poker-rail)" />
        <ellipse cx={cx} cy={cy} rx={452} ry={216} fill="#2a1a0c" />
        <ellipse cx={cx} cy={cy} rx={440} ry={205} fill="url(#poker-felt)" />
        <ellipse cx={cx} cy={cy} rx={440} ry={205} fill="url(#poker-weave)" />
        <ellipse cx={cx} cy={cy} rx={440} ry={205} fill="url(#poker-glow)" />
        <ellipse cx={cx} cy={cy} rx={330} ry={140} className="g-poker-line" />
        <text x={cx} y={168} textAnchor="middle" className="g-felt-title">
          TEXAS HOLD&apos;EM
        </text>
        <text x={cx} y={186} textAnchor="middle" className="g-felt-caption">
          NO LIMIT · SHOWDOWN AFTER THE RIVER
        </text>

        {[0, 1, 2, 3, 4].map((i) => (
          <g key={i}>
            <rect x={cx - 186 + i * 72} y={196} width={64} height={92} rx={5} className="g-card-slot" />
            {community[i] ? <CardSvg card={community[i]} x={cx - 186 + i * 72} y={196} delay={i * 90} w={64} h={92} /> : null}
          </g>
        ))}

        <ellipse cx={cx} cy={338} rx={58} ry={17} className="g-pot-felt" />
        <ChipMark x={cx} y={338} amount={pot || ante || 25} r={10.5} />
        <text x={cx} y={368} textAnchor="middle" className="g-felt-caption">POT {money(pot || ante)}</text>
        {showdown.hand ? (
          <text x={cx} y={452} textAnchor="middle" className="g-winner">
            {showdown.hand} · {money(Number(showdown.amount || 0))}
          </text>
        ) : null}

        {table.seats.map((s, i) => {
          const p = pos(i);
          const cards = s.player ? hands[s.player.id] || [] : [];
          const isMe = s.player?.id === meId;
          const top = p.y < cy;
          const nameY = top ? p.y - 40 : p.y + 46;
          const cardY = top ? p.y + 34 : p.y - 108;
          return (
            <g key={s.seat}>
              <circle cx={p.x} cy={p.y} r={34} className={`g-poker-seat ${isMe ? "mine" : ""}`} />
              <text x={p.x} y={p.y + 6} textAnchor="middle" className="g-poker-initial">
                {s.player ? s.player.name.slice(0, 1).toUpperCase() : "·"}
              </text>
              {cards.map((c, j) => (
                <CardSvg key={j} card={c} x={p.x - 24 + j * 9} y={cardY} rot={j ? 4 : -3} delay={j * 80} w={46} h={64} />
              ))}
              <text x={p.x} y={nameY} textAnchor="middle" className="g-poker-name">
                {s.player ? (isMe ? "YOU" : s.player.name.slice(0, 10)) : "OPEN"}
              </text>
              {s.player ? <text x={p.x} y={nameY + 14} textAnchor="middle" className="g-ante">{money(Number(s.ante || 0))} ANTE</text> : null}
            </g>
          );
        })}
      </TableFrame>
      <Console rules="Two hole cards, five shared. Ante, then showdown; best five-card hand takes the pot." note={note || (my.length ? "Your hand is live. Call the showdown when the table is ready." : null)}>
        <BetBar value={denom} onChange={setDenom} />
        <button className="g-btn gold" onClick={() => run("ante", { amount: denom })} disabled={busy}>Ante · {denom}</button>
        <button className="g-btn" onClick={() => run("showdown")} disabled={busy}>Showdown</button>
      </Console>
    </div>
  );
}

function BaccaratStage({ table, meId, refresh }: Ctx) {
  const [denom, setDenom] = useState(50);
  const { busy, note, run } = useAction(table.id, refresh);
  const st = table.state || {};
  const player = (st.player || []) as string[];
  const banker = (st.banker || []) as string[];
  const winner = String(st.winner || "");
  const bets = ((st.bets || []) as { player: number; spot: string; amount: number }[]);
  const on = (spot: string) => bets.filter((b) => b.spot === spot).reduce((s, b) => s + b.amount, 0);
  const mineOn = (spot: string) => bets.some((b) => b.spot === spot && b.player === meId);
  const score = (cards: string[]) => {
    if (!cards.length) return null;
    return cards.reduce((s, c) => {
      const r = c.replace(/[♠♥♦♣]/g, "");
      return s + Math.min(rankValue(r) === 11 ? 1 : rankValue(r), 10);
    }, 0) % 10;
  };
  const pScore = score(player);
  const bScore = score(banker);

  const Box = ({ label, odds, spot, cls, won }: { label: string; odds: string; spot: string; cls: string; won: boolean }) => (
    <g className="g-cell" onClick={() => run("bet", { spot, amount: denom })}>
      <rect x={66} y={spot === "player" ? 186 : spot === "banker" ? 264 : 342} width={214} height={66} rx={8} className={`g-bac-box ${cls} ${on(spot) ? "on" : ""} ${won ? "won" : ""}`} />
      <text x={108} y={spot === "player" ? 216 : spot === "banker" ? 294 : 372} className="g-bac-label">{label}</text>
      <text x={108} y={spot === "player" ? 230 : spot === "banker" ? 308 : 386} className="g-bac-odds">{odds}</text>
      {on(spot) > 0 ? <ChipMark x={240} y={spot === "player" ? 219 : spot === "banker" ? 297 : 375} amount={on(spot)} mine={mineOn(spot)} r={11} /> : null}
    </g>
  );

  return (
    <div className="g-stage">
      <TableFrame id="bac">
        <rect x={20} y={20} width={960} height={540} rx={30} fill="rgba(0,0,0,0.35)" filter="url(#bac-shadow)" />
        <rect x={20} y={20} width={960} height={540} rx={30} fill="url(#bac-rail)" />
        <rect x={30} y={30} width={940} height={520} rx={24} fill="#2a1a0c" />
        <rect x={38} y={38} width={924} height={504} rx={20} fill="url(#bac-felt)" />
        <rect x={38} y={38} width={924} height={504} rx={20} fill="url(#bac-weave)" />
        <rect x={38} y={38} width={924} height={504} rx={20} fill="url(#bac-glow)" />
        <text x={500} y={134} textAnchor="middle" className="g-felt-title">BACCARAT</text>
        <text x={500} y={152} textAnchor="middle" className="g-felt-caption">PUNTO BANCO · PLAYER 1:1 · BANKER 0.95:1 · TIE 8:1</text>

        <Box label="PLAYER" odds="1 to 1" spot="player" cls="player" won={winner === "player"} />
        <Box label="BANKER" odds="0.95 to 1" spot="banker" cls="banker" won={winner === "banker"} />
        <Box label="TIE" odds="8 to 1" spot="tie" cls="tie" won={winner === "tie"} />

        {[["PLAYER", 574, 150], ["BANKER", 574, 264]].map(([label, hx], idx) => {
          const hy = idx === 0 ? 150 : 264;
          const cards = idx === 0 ? player : banker;
          return (
            <g key={String(label)}>
              <text x={Number(hx) + 60} y={Number(hy)} textAnchor="middle" className="g-bac-hand-label">{label}</text>
              <rect x={Number(hx) + 60 - 44} y={Number(hy) + 20} width={88} height={34} rx={17} className="g-score" />
              <text x={Number(hx) + 60} y={Number(hy) + 43} textAnchor="middle" className="g-score-text">
                {idx === 0 ? (pScore === null ? "—" : pScore) : (bScore === null ? "—" : bScore)}
              </text>
              {cards.length ? cards.map((c, i) => (
                <CardSvg key={i} card={c} x={Number(hx) - 26 + i * 26} y={Number(hy) + 60} rot={i * 4} delay={i * 100} w={52} h={72} />
              )) : (
                <rect x={Number(hx) - 16} y={Number(hy) + 60} width={52} height={72} rx={5} className="g-card-slot" />
              )}
            </g>
          );
        })}

        <g transform="translate(772 150)">
          <rect width={156} height={40} rx={3} className="g-shoe" />
          <rect x={7} y={7} width={142} height={26} rx={2} className="g-shoe-in" />
          <text x={78} y={24} textAnchor="middle" className="g-shoe-text">SHOE · 8 DECKS</text>
        </g>
        {winner ? (
          <text x={702} y={330} textAnchor="middle" className={`g-bac-winner ${winner}`}>{winner.toUpperCase()} WINS</text>
        ) : (
          <text x={702} y={330} textAnchor="middle" className="g-felt-sub">PLACE YOUR BET</text>
        )}
        <text x={500} y={500} textAnchor="middle" className="g-felt-sub">CHOOSE A BOX, THEN LET THE SALON DEAL</text>
      </TableFrame>
      <Console rules="Closest to nine wins. Tens and face cards count zero; aces count one." note={note}>
        <BetBar value={denom} onChange={setDenom} />
        <button className="g-btn gold" onClick={() => run("deal")} disabled={busy}>Deal · {denom} on player</button>
      </Console>
    </div>
  );
}

function VideoPokerStage({ table, meId, refresh }: Ctx) {
  const [denom, setDenom] = useState(25);
  const { busy, note, run } = useAction(table.id, refresh);
  const st = table.state || {};
  const hands = (st.hands || {}) as Record<string, string[]>;
  const drawn = (st.drawn || {}) as Record<string, string[]>;
  const mine = hands[meId];
  const result = drawn[meId];
  const [hold, setHold] = useState<number[]>([]);
  const cards = mine || result || [];
  const credits = Number(table.seats.find((s) => s.player?.id === meId)?.chips || 0);

  const deal = async () => {
    setHold([]);
    await run("deal", { cost: denom });
  };
  const draw = async () => run("draw", { hold: hold.join(",") });
  const toggle = (i: number) => setHold((h) => (h.includes(i) ? h.filter((x) => x !== i) : [...h, i]));

  return (
    <div className="g-stage">
      <div className="g-vp">
        <div className="g-vp-machine">
          <div className="g-vp-top">
            <span>VIDEO POKER</span>
            <span className="g-vp-credit">CREDITS · {money(credits)}</span>
          </div>
          <div className="g-vp-cards">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="g-vp-slot">
                {cards.length ? (
                  <button type="button" className={`g-hold ${hold.includes(i) ? "on" : ""}`} onClick={() => toggle(i)} disabled={!!result}>
                    <span className="g-hold-tag">{hold.includes(i) ? "HELD" : "HOLD"}</span>
                    <CardSvg card={cards[i]} x={0} y={0} w={72} h={104} />
                  </button>
                ) : (
                  <div className="g-vp-empty"><span className="g-card-mono">CS</span></div>
                )}
              </div>
            ))}
          </div>
          <div className="g-vp-status">
            {result ? <span className="good">DRAW COMPLETE · DEAL AGAIN</span> : cards.length ? "HOLD WHAT YOU LIKE · THEN DRAW" : "PLACE A BET AND DEAL"}
          </div>
        </div>
        <div>
          <p className="g-eyebrow">Jacks or better</p>
          <ul className="g-paytable">
            <li><span>Royal flush</span><b>250×</b></li>
            <li><span>Straight flush</span><b>50×</b></li>
            <li><span>Four of a kind</span><b>25×</b></li>
            <li><span>Full house</span><b>9×</b></li>
            <li><span>Flush</span><b>6×</b></li>
            <li><span>Straight</span><b>4×</b></li>
            <li><span>Three of a kind</span><b>3×</b></li>
            <li><span>Two pair</span><b>2×</b></li>
            <li><span>Jacks or better</span><b>1×</b></li>
          </ul>
        </div>
      </div>
      <Console rules="Hold any card, draw once. A pair of jacks or better pays." note={note}>
        <BetBar value={denom} onChange={setDenom} disabled={!!mine} />
        {result ? (
          <button className="g-btn gold" onClick={deal} disabled={busy}>Deal · {denom}</button>
        ) : mine ? (
          <button className="g-btn gold" onClick={draw} disabled={busy}>Draw</button>
        ) : (
          <button className="g-btn gold" onClick={deal} disabled={busy}>Deal · {denom}</button>
        )}
      </Console>
    </div>
  );
}

function KenoStage({ table, meId, refresh }: Ctx) {
  const [denom, setDenom] = useState(10);
  const { busy, note, run } = useAction(table.id, refresh);
  const st = table.state || {};
  const draw = (st.draw || []) as number[];
  const picks = (st.lastPicks || {})[meId] as number[] | undefined;
  const [sel, setSel] = useState<number[]>([]);
  const [revealed, setRevealed] = useState(0);
  const hit = picks ? picks.filter((p) => draw.includes(p)) : [];
  const paid = Number(st.lastPaid || 0);

  useEffect(() => {
    if (!draw.length) {
      setRevealed(0);
      return;
    }
    setRevealed(0);
    const t = setInterval(() => setRevealed((n) => (n >= draw.length ? (clearInterval(t), n) : n + 1)), 90);
    return () => clearInterval(t);
  }, [draw.join("-")]);

  const toggle = (n: number) => setSel((s) => (s.includes(n) ? s.filter((x) => x !== n) : s.length < 10 ? [...s, n] : s));
  const play = () => run("play", { picks: sel.join(","), cost: denom });

  return (
    <div className="g-stage">
      <div className="g-keno">
        <div className="g-keno-board">
          <div className="g-keno-head">
            <span>KENO LOUNGE</span>
            <span>{draw.length ? `${draw.length} OF 40 DRAWN` : "PICK UP TO 10"}</span>
          </div>
          <div className="g-keno-grid">
            {Array.from({ length: 40 }, (_, i) => i + 1).map((n) => {
              const isPick = sel.includes(n) || (picks?.includes(n) ?? false);
              const shown = draw.slice(0, revealed).includes(n);
              const isHit = shown && isPick;
              return (
                <button
                  key={n}
                  type="button"
                  className={`g-keno-num ${isPick ? "picked" : ""} ${shown ? "shown" : ""} ${isHit ? "hit" : ""}`}
                  onClick={() => toggle(n)}
                >
                  {n}
                </button>
              );
            })}
          </div>
        </div>
        <div>
          <p className="g-eyebrow">Your ticket</p>
          <div className="g-ticket">
            {sel.length ? sel.map((n) => <span key={n}>{n}</span>) : (picks || []).length ? picks.map((n) => <span key={n}>{n}</span>) : <span>—</span>}
          </div>
          <ul className="g-paytable">
            <li><span>5 hits</span><b>100×</b></li>
            <li><span>4 hits</span><b>20×</b></li>
            <li><span>3 hits</span><b>4×</b></li>
            <li><span>2 hits</span><b>1×</b></li>
          </ul>
          <p className={`g-keno-result ${paid ? "good" : ""}`}>
            {picks ? `${hit.length}/${picks.length} · ${paid ? `PAID ${money(paid)}` : "NO PAY"}` : "Pick five numbers. Twenty are drawn; the board belongs to the room."}
          </p>
        </div>
      </div>
      <Console rules="Pick five numbers. Twenty are drawn; the board belongs to the room." note={note}>
        <BetBar value={denom} onChange={setDenom} />
        <button className="g-btn gold" onClick={play} disabled={busy || sel.length < 2}>{busy ? "Drawing…" : `Play · ${denom}`}</button>
      </Console>
    </div>
  );
}

const STAGES: Record<string, (p: Ctx) => JSX.Element> = {
  slots: SlotStage,
  roulette: RouletteStage,
  craps: CrapsStage,
  blackjack: BlackjackStage,
  poker: PokerStage,
  baccarat: BaccaratStage,
  videopoker: VideoPokerStage,
  keno: KenoStage,
};

export function GameStage({ table, meId, refresh }: { table: Table; meId: number; refresh: () => void }) {
  const Stage = STAGES[table.game];
  if (!Stage) return <p className="muted">This table is still being felted.</p>;
  return <Stage table={table} meId={meId} refresh={refresh} />;
}
