import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { act, type SharedTable } from "./api";
import "./games.css";
import "./roulette.css";

type StageProps = { table: SharedTable; meId: string; refresh: () => void };

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const fmt = (n: number) => n.toLocaleString("en-US");

const REDS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
const WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
const SYMBOLS = ["🍒", "🍋", "🔔", "⭐", "💎", "7️⃣"];

const rankOf = (c: string) => c.slice(0, -1);
const suitOf = (c: string) => c.slice(-1);
const isRed = (c: string) => c.includes("♥") || c.includes("♦");
function rankValue(c: string) {
  const r = rankOf(c);
  if (r === "A") return 11;
  if (r === "K" || r === "Q" || r === "J") return 10;
  return Number(r);
}
function handTotal(cards: string[]) {
  let t = 0;
  let a = 0;
  for (const c of cards) {
    t += rankValue(c);
    if (c.startsWith("A")) a++;
  }
  while (t > 21 && a > 0) {
    t -= 10;
    a--;
  }
  return t;
}
const chipClass = (n: number) => (n >= 500 ? "c500" : n >= 100 ? "c100" : n >= 25 ? "c25" : "c5");

function useAct(table: SharedTable, refresh: () => void) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const send = async (type: string, payload: Record<string, unknown> = {}) => {
    setBusy(true);
    setNote(null);
    try {
      const r = await act(type, { tableId: table.id, ...payload });
      await refresh();
      return r as any;
    } catch (e: any) {
      setNote(e?.message || "The table refused that.");
      return null;
    } finally {
      setBusy(false);
    }
  };
  return { busy, note, setNote, send };
}

/* ——— shared furniture ——— */

function BetBar({ value, onChange, disabled }: { value: number; onChange: (n: number) => void; disabled?: boolean }) {
  return (
    <div className="betbar" role="group" aria-label="Chip size">
      {[5, 25, 100, 500].map((n) => (
        <button
          key={n}
          type="button"
          className={`bet-chip ${chipClass(n)} ${value === n ? "on" : ""}`}
          onClick={() => onChange(n)}
          disabled={disabled}
          title={`${n} chips`}
        >
          <span>{n}</span>
        </button>
      ))}
    </div>
  );
}

function Console({ rules, note, children }: { rules: string; note?: string | null; children: ReactNode }) {
  return (
    <div className="g-console">
      <p className="g-rules">{rules}</p>
      <div className="g-controls">{children}</div>
      {note && <p className="g-note">{note}</p>}
    </div>
  );
}

function TableDefs({ id }: { id: string }) {
  return (
    <defs>
      <radialGradient id={`${id}-felt`} cx="50%" cy="36%" r="74%">
        <stop offset="0%" stopColor="#1a7f5e" />
        <stop offset="52%" stopColor="#0e5239" />
        <stop offset="100%" stopColor="#062a1c" />
      </radialGradient>
      <linearGradient id={`${id}-rail`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#c39a58" />
        <stop offset="16%" stopColor="#7b5328" />
        <stop offset="52%" stopColor="#3d2812" />
        <stop offset="100%" stopColor="#171007" />
      </linearGradient>
      <pattern id={`${id}-weave`} width="7" height="7" patternUnits="userSpaceOnUse">
        <circle cx="1" cy="1" r="0.65" fill="rgba(243,238,228,0.055)" />
        <circle cx="4.5" cy="4.5" r="0.6" fill="rgba(0,0,0,0.14)" />
      </pattern>
      <filter id={`${id}-sh`} x="-20%" y="-20%" width="140%" height="150%">
        <feDropShadow dx="0" dy="10" stdDeviation="10" floodColor="#000000" floodOpacity="0.6" />
      </filter>
      <radialGradient id={`${id}-glow`} cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#e2c894" stopOpacity="0.5" />
        <stop offset="100%" stopColor="#e2c894" stopOpacity="0" />
      </radialGradient>
    </defs>
  );
}

function TableFrame({ id, x, y, w, h, rx = 44 }: { id: string; x: number; y: number; w: number; h: number; rx?: number }) {
  return (
    <g filter={`url(#${id}-sh)`}>
      <rect x={x} y={y} width={w} height={h} rx={rx} fill={`url(#${id}-rail)`} />
      <rect x={x + 7} y={y + 7} width={w - 14} height={h - 14} rx={rx - 7} fill="#2b1b0d" />
      <rect x={x + 14} y={y + 14} width={w - 28} height={h - 28} rx={rx - 14} fill={`url(#${id}-felt)`} stroke="rgba(226,200,148,0.34)" />
      <rect x={x + 14} y={y + 14} width={w - 28} height={h - 28} rx={rx - 14} fill={`url(#${id}-weave)`} />
    </g>
  );
}

function CardSvg({
  card,
  x,
  y,
  w = 54,
  h = 76,
  rot = 0,
  down = false,
  delay = 0,
  glow = false
}: {
  card: string;
  x: number;
  y: number;
  w?: number;
  h?: number;
  rot?: number;
  down?: boolean;
  delay?: number;
  glow?: boolean;
}) {
  const red = isRed(card);
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className="g-deal" style={{ animationDelay: `${delay}ms` }}>
        <g transform={`rotate(${rot} ${w / 2} ${h / 2})`}>
          {down ? (
            <>
              <rect width={w} height={h} rx={5} className="g-card-face g-card-back" />
              <rect x={4} y={4} width={w - 8} height={h - 8} rx={3} className="g-card-back-in" />
              <text x={w / 2} y={h / 2 + 5} textAnchor="middle" className="g-card-mono">
                CS
              </text>
            </>
          ) : (
            <>
              <rect width={w} height={h} rx={5} className={`g-card-face ${glow ? "g-card-glow" : ""}`} />
              <text x={6} y={15} className={`g-card-rank ${red ? "is-red" : ""}`}>
                {rankOf(card)}
              </text>
              <text x={6} y={26} className={`g-card-suit ${red ? "is-red" : ""}`}>
                {suitOf(card)}
              </text>
              <text x={w / 2} y={h / 2 + 11} textAnchor="middle" className={`g-card-pip ${red ? "is-red" : ""}`}>
                {suitOf(card)}
              </text>
              <text x={w - 6} y={h - 5} textAnchor="end" className={`g-card-rank small ${red ? "is-red" : ""}`}>
                {rankOf(card)}
              </text>
            </>
          )}
        </g>
      </g>
    </g>
  );
}

function ChipMark({ x, y, amount, mine, small }: { x: number; y: number; amount: number; mine?: boolean; small?: boolean }) {
  if (!amount) return null;
  const stack: number[] = [];
  let rest = amount;
  for (const d of [500, 100, 25, 5]) {
    while (rest >= d && stack.length < 3) {
      stack.push(d);
      rest -= d;
    }
  }
  const r = small ? 8 : 10.5;
  return (
    <g transform={`translate(${x} ${y})`} pointerEvents="none" className="g-chipmark">
      {stack.map((d, i) => (
        <circle key={i} cy={-i * 4} r={r} className={`g-fchip ${chipClass(d)} ${mine ? "mine" : ""}`} />
      ))}
      <text y={-stack.length * 4 - 7} textAnchor="middle" className={`g-fchip-amt ${mine ? "mine" : ""}`}>
        {fmt(amount)}
      </text>
    </g>
  );
}

const PIPS: Record<number, [number, number][]> = {
  1: [[0.5, 0.5]],
  2: [[0.29, 0.29], [0.71, 0.71]],
  3: [[0.27, 0.27], [0.5, 0.5], [0.73, 0.73]],
  4: [[0.29, 0.29], [0.71, 0.29], [0.29, 0.71], [0.71, 0.71]],
  5: [[0.29, 0.29], [0.71, 0.29], [0.5, 0.5], [0.29, 0.71], [0.71, 0.71]],
  6: [[0.29, 0.25], [0.71, 0.25], [0.29, 0.5], [0.71, 0.5], [0.29, 0.75], [0.71, 0.75]]
};

function Die({ value, x, y, size = 62, rot = 0, rolling = false }: { value: number; x: number; y: number; size?: number; rot?: number; rolling?: boolean }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className={rolling ? "g-tumble" : ""}>
        <g transform={`rotate(${rot} ${size / 2} ${size / 2})`}>
          <rect width={size} height={size} rx={size * 0.16} className="g-die" />
          <rect x={3} y={3} width={size - 6} height={size - 6} rx={size * 0.12} className="g-die-in" />
          {PIPS[value].map(([px, py], i) => (
            <circle key={i} cx={px * size} cy={py * size} r={size * 0.072} className="g-pip" />
          ))}
        </g>
      </g>
    </g>
  );
}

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
        <span>{bet ? (win && win > 0 ? `PAYS ${fmt(win)}` : `BET ${bet}`) : "READY"}</span>
      </div>
    </div>
  );
}

function SlotsStage({ table, meId, refresh }: StageProps) {
  const { busy, note, send } = useAct(table, refresh);
  const [bet, setBet] = useState(25);
  const [spinning, setSpinning] = useState(false);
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
        <button type="button" className={`g-lever ${spinning ? "is-pulled" : ""}`} onClick={spin} disabled={spinning || busy} aria-label="Pull the lever">
          <span className="g-lever-arm" />
          <span className="g-lever-knob" />
          <span className="g-lever-text">{spinning ? "SPINNING" : "PULL"}</span>
        </button>
      </div>
      <div className="g-slots">
        <Cabinet large symbols={faces} name="Your machine" bet={spinning ? bet : mine?.bet} win={mine?.win} spinning={spinning} big={mineBig} />
        <div className="g-slots-side">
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
          <p className="g-eyebrow">Live party feed</p>
          <div className="g-party-list">
            {liveFeed.length ? liveFeed.map((s, i) => (
              <div key={i} className="g-party-row">
                <span className="g-party-name">{s.name} · {(s.spin || []).join(" ")}</span>
                <span className={`g-party-tag ${s.win > 0 ? "good" : ""}`}>{s.win > 0 ? `+${fmt(s.win)}` : `-${fmt(s.bet)}`}</span>
              </div>
            )) : <p className="g-party-empty">No spins yet. Pull first.</p>}
          </div>
          <p className="g-eyebrow">Party machines</p>
          <div className="g-machines">
            {table.seats.map((s) => {
              const last = s.player ? spins[s.player.id] : null;
              return (
                <Cabinet
                  key={s.seat}
                  symbols={last?.spin || ["—", "—", "—"]}
                  name={s.player ? (s.player.id === meId ? "You" : s.player.name.split(" ")[0]) : `Open seat ${s.seat + 1}`}
                  bet={last?.bet}
                  win={last?.win}
                  hot={Boolean(last && last.bet && last.win >= last.bet * 8)}
                />
              );
            })}
          </div>
        </div>
      </div>
      <Console rules="Three reels, one line. Reels pay left to right." note={note}>
        <BetBar value={bet} onChange={setBet} disabled={spinning} />
        <button className="g-btn gold" onClick={spin} disabled={spinning || busy}>
          {spinning ? "Spinning…" : `Pull · ${bet}`}
        </button>
      </Console>
    </div>
  );
}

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

function RouletteWheel({ rotation, spinning, number, color }: { rotation: number; spinning: boolean; number: number | null; color?: string }) {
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
      <g className="g-wheel-rotor" style={{ transform: `rotate(${rotation}deg)`, transformOrigin: `${cx}px ${cy}px` }}>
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
      <g className={spinning ? "g-ball-orbit" : ""} style={{ transformOrigin: `${cx}px ${cy}px` }}>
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

function RouletteStage({ table, meId, refresh }: StageProps) {
  const { busy, note, send, setNote } = useAct(table, refresh);
  const [amount, setAmount] = useState(25);
  const [spinning, setSpinning] = useState(false);
  const [frozen, setFrozen] = useState<SharedTable["bets"] | null>(null);
  const number = typeof table.state?.number === "number" ? table.state.number : null;
  const color = table.state?.color as string | undefined;
  const startIdx = number !== null ? WHEEL.indexOf(number) : 0;
  const [rot, setRot] = useState(-startIdx * ROULETTE_STEP);
  const [shown, setShown] = useState<{ n: number; color: string } | null>(number !== null ? { n: number, color: color || "" } : null);

  const gx = 52;
  const gy = 132;
  const cw = 41;
  const ch = 44;

  const settled = (table.state?.lastBets ?? null) as SharedTable["bets"] | null;
  const showResult = !spinning && !!shown && !!settled;
  // Only a frozen snapshot that belongs to the current result may be shown.
  const frozenOk = frozen && (spinning || !!settled) ? frozen : null;
  const betsOnFelt = frozenOk ?? (showResult ? settled! : table.bets);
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

  const place = async (kind: string, n?: number) => {
    if (spinning || busy) return;
    setFrozen(null);
    setShown(null);
    const r = await send("bet", { kind, amount, number: n ?? -1 });
    if (r) setNote(`${amount} on ${betLabel(kind, n)}.`);
  };

  const spin = async () => {
    if (spinning || busy) return;
    if (!table.bets.length) {
      setNote("Put a chip on the felt first — the whole room rides the same spin.");
      return;
    }
    setFrozen(table.bets.slice());
    setSpinning(true);
    setShown(null);
    const r = await send("spin");
    const n = r?.result?.number;
    if (typeof n === "number") {
      const target = rot + 6 * 360 + (((-WHEEL.indexOf(n) * ROULETTE_STEP - rot) % 360) + 360) % 360;
      setRot(target);
      await sleep(4300);
      setShown({ n, color: r.result.color });
    }
    setSpinning(false);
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

  const myBets = betsOnFelt.filter((b) => b.playerId === meId);
  const myStake = myBets.reduce((s, b) => s + b.amount, 0);
  const myReturn = showResult && shown ? myBets.reduce((s, b) => s + betReturn(b.kind, b.amount, b.payload, shown.n), 0) : 0;
  const myNet = myReturn - myStake;
  const resultNote = showResult && shown
    ? `${shown.n} ${shown.color.toUpperCase()}${myStake ? ` · ${myNet >= 0 ? "+" : ""}${fmt(myNet)} chips` : ""}`
    : null;
  const historyShown = spinning ? (table.state?.history || []).slice(1) : table.state?.history || [];

  return (
    <div className="g-stage">
      <svg viewBox="0 0 1000 620" className="g-svg" role="img" aria-label="Roulette table">
        <TableDefs id="rlt" />
        <TableFrame id="rlt" x={14} y={10} w={972} h={600} rx={56} />
        <RouletteWheel rotation={rot} spinning={spinning} number={shown?.n ?? null} color={shown?.color} />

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
                <g key={`${c}-${r}`} className="g-cell" onClick={() => place("straight", n)}>
                  <rect x={gx + cw + c * cw} y={gy + r * ch} width={cw} height={ch} className={`g-num ${red ? "red" : "black"}`} />
                  <text x={gx + cw + c * cw + cw / 2} y={gy + r * ch + ch / 2 + 6} textAnchor="middle" className="g-num-text">
                    {n}
                  </text>
                </g>
              );
            })
          )}
          <g className="g-cell" onClick={() => place("straight", 0)}>
            <rect x={gx} y={gy} width={cw} height={ch * 3} className="g-num green" />
            <text x={gx + cw / 2} y={gy + (ch * 3) / 2 + 8} textAnchor="middle" className="g-num-text">
              0
            </text>
          </g>

          {["1st 12", "2nd 12", "3rd 12"].map((label, i) => (
            <g key={label} className="g-cell" onClick={() => place(`dozen${i + 1}`)}>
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
            <g key={kind} className="g-cell" onClick={() => place(kind)}>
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
          {myStake > 0 ? `${fmt(myStake)} ON THE FELT` : "PLACE YOUR CHIPS ON THE FELT · 5 TO 500 A BET"}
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
            <text x={0} y={6} textAnchor="middle" className="g-result-color">
              {spinning ? "NO MORE BETS" : "PLACE YOUR BETS"}
            </text>
          )}
        </g>
        <text x={778} y={590} textAnchor="middle" className="g-wheel-caption">
          EUROPEAN WHEEL · SINGLE ZERO
        </text>
      </svg>

      <Console rules="Straight 35:1 · Red/black, even/odd, low/high 1:1 · Dozens 2:1" note={resultNote || note}>
        <BetBar value={amount} onChange={setAmount} disabled={spinning} />
        <button className="g-btn gold" onClick={spin} disabled={spinning || busy}>
          {spinning ? "No more bets…" : "Spin the wheel"}
        </button>
      </Console>
    </div>
  );
}

/* ——— CRAPS ——— */

type CrapsZoneKind = "pass" | "dont" | "field" | "come" | "odds" | "big6" | "big8";
type CrapsStakeView = {
  id: string;
  playerId: string;
  name?: string;
  kind: CrapsZoneKind;
  amount: number;
  number: number | null;
};

function CrapsZone({
  x,
  y,
  w,
  h,
  title,
  sub,
  total,
  mine,
  disabled,
  onClick
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
  sub?: string;
  total: number;
  mine: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <g className={`g-cell ${disabled ? "is-disabled" : ""}`} onClick={() => !disabled && onClick()}>
      <rect x={x} y={y} width={w} height={h} rx={5} className="g-craps-zone" />
      <text x={x + w / 2} y={y + (sub ? 21 : h / 2 + 4)} textAnchor="middle" className="g-craps-zone-title">
        {title}
      </text>
      {sub && (
        <text x={x + w / 2} y={y + 38} textAnchor="middle" className="g-craps-zone-sub">
          {sub}
        </text>
      )}
      {total > 0 && <ChipMark x={x + w - 34} y={y + h - 18} amount={total} mine={mine} small />}
    </g>
  );
}

function CrapsStage({ table, meId, refresh }: StageProps) {
  const { busy, note, send } = useAct(table, refresh);
  const [amount, setAmount] = useState(25);
  const [rolling, setRolling] = useState(false);
  const [faces, setFaces] = useState<[number, number]>(table.state?.dice || [1, 6]);
  const [lastRoll, setLastRoll] = useState<string | null>(null);
  const point: number | null = table.state?.point ?? null;
  const memberName = (id: string) => table.members.find((m) => m.id === id)?.name.split(" ")[0] || "Player";
  const openBets = table.bets.filter((b: any) => ["pass", "dont", "field", "come", "odds", "big6", "big8"].includes(b.kind) && b.payload?.active !== false);
  const stateStakes = (table.state?.stakes || []) as CrapsStakeView[];
  const stakes: CrapsStakeView[] = stateStakes.length
    ? stateStakes
    : openBets.map((b: any, i: number) => ({
        id: `bet-${i}`,
        playerId: b.playerId,
        name: b.playerName,
        kind: b.kind as CrapsZoneKind,
        amount: b.amount,
        number: typeof b.payload?.number === "number" ? b.payload.number : point
      }));
  const stakeName = (s: CrapsStakeView) => (s.playerId === meId ? "YOU" : s.name || memberName(s.playerId));
  const totalFor = (kinds: CrapsZoneKind[]) => stakes.filter((s) => kinds.includes(s.kind)).reduce((sum, s) => sum + s.amount, 0);
  const mineFor = (kinds: CrapsZoneKind[]) => stakes.filter((s) => s.playerId === meId && kinds.includes(s.kind)).reduce((sum, s) => sum + s.amount, 0);
  const totalOnLine = totalFor(["pass"]);
  const hasLine = stakes.some((s) => ["pass", "dont", "come"].includes(s.kind));

  useEffect(() => {
    if (!rolling) setFaces(table.state?.dice || [1, 6]);
  }, [rolling, table.state?.dice?.[0], table.state?.dice?.[1]]);

  const placeKind = async (kind: CrapsZoneKind) => {
    if (rolling || busy) return;
    setLastRoll(null);
    const r = await send("bet", { kind, amount });
    if (r?.result?.stake) setLastRoll(`${amount} on ${kind.toUpperCase()} · waiting for the next roll`);
  };
  const place = () => placeKind("pass");

  const roll = async () => {
    if (rolling || busy) return;
    if (!hasLine) await send("bet", { kind: "pass", amount });
    setLastRoll(null);
    setRolling(true);
    const t = setInterval(() => {
      setFaces([1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)]);
    }, 80);
    const r = await send("roll");
    await sleep(1000);
    clearInterval(t);
    setRolling(false);
    const resolved = r?.result?.resolved || [];
    const sum = r?.result?.sum;
    if (typeof sum === "number") {
      const paid = resolved.filter((x: any) => x.prize > 0);
      setLastRoll(
        paid.length
          ? `${sum}: ${paid.map((x: any) => `${x.name || "A player"} +${fmt(x.prize)}`).join(" · ")}`
          : `${sum}: no paid bets`
      );
    }
  };

  return (
    <div className="g-stage">
      <svg viewBox="0 0 1000 580" className="g-svg" role="img" aria-label="Craps table">
        <TableDefs id="crp" />
        <TableFrame id="crp" x={14} y={10} w={972} h={560} rx={110} />
        <text x={500} y={54} textAnchor="middle" className="g-table-title">
          CRAPS
        </text>

        <g>
          {[4, 5, 6, 8, 9, 10].map((n, i) => {
            const x = 330 + i * 62;
            const on = point === n;
            return (
              <g key={n}>
                <rect x={x} y={70} width={54} height={42} rx={4} className={`g-point-box ${on ? "on" : ""}`} />
                <text x={x + 27} y={98} textAnchor="middle" className={`g-point-text ${on ? "on" : ""}`}>
                  {n}
                </text>
              </g>
            );
          })}
          <g transform={`translate(${point ? 330 + [4, 5, 6, 8, 9, 10].indexOf(point) * 62 + 44 : 236} 84)`}>
            <circle r={11} className={`g-puck ${point ? "on" : ""}`} />
            <text textAnchor="middle" y={4} className="g-puck-text">
              {point ? "ON" : "OFF"}
            </text>
          </g>
        </g>

        <text x={500} y={146} textAnchor="middle" className="g-felt-caption">
          {point ? `POINT IS ${point} · ROLL IT AGAIN` : "COME OUT ROLL · 7 OR 11 WINS"}
        </text>

        {[40, 708].map((sideX) => (
          <g key={sideX}>
            <CrapsZone
              x={sideX}
              y={170}
              w={252}
              h={34}
              title="DON'T PASS · BAR 12"
              sub="2, 3 WIN · 12 PUSHES"
              total={totalFor(["dont"])}
              mine={mineFor(["dont"]) > 0}
              onClick={() => placeKind("dont")}
            />
            <CrapsZone
              x={sideX}
              y={212}
              w={252}
              h={64}
              title="FIELD"
              sub="2/12 PAY 2:1 · 3,4,9,10,11 PAY 1:1"
              total={totalFor(["field"])}
              mine={mineFor(["field"]) > 0}
              onClick={() => placeKind("field")}
            />
            <CrapsZone
              x={sideX}
              y={284}
              w={252}
              h={44}
              title={`COME${point ? ` · POINT ${point}` : ""}`}
              sub="AFTER THE POINT · SAME AS PASS"
              total={totalFor(["come"])}
              mine={mineFor(["come"]) > 0}
              disabled={!point}
              onClick={() => placeKind("come")}
            />
            <CrapsZone
              x={sideX}
              y={336}
              w={252}
              h={44}
              title="BIG 6 · PAYS 1:1"
              sub="6 BEFORE 7"
              total={totalFor(["big6"])}
              mine={mineFor(["big6"]) > 0}
              onClick={() => placeKind("big6")}
            />
            <CrapsZone
              x={sideX}
              y={388}
              w={252}
              h={44}
              title="BIG 8 · PAYS 1:1"
              sub="8 BEFORE 7"
              total={totalFor(["big8"])}
              mine={mineFor(["big8"]) > 0}
              onClick={() => placeKind("big8")}
            />
          </g>
        ))}

        {/* chip rail: the house stacks, always on the table */}
        <g transform="translate(150 112)">
          <rect x={-6} y={-14} width={700} height={30} rx={6} className="g-chip-rail" />
          {[5, 25, 100, 500].map((v, i) => (
            <g key={v} transform={`translate(${18 + i * 34} 0)`}>
              <circle r={10} className={`g-fchip ${chipClass(v)}`} />
              <text y={3.4} textAnchor="middle" className="g-rail-num">{v}</text>
            </g>
          ))}
        </g>

        <CrapsZone
          x={322}
          y={170}
          w={356}
          h={64}
          title="PASS LINE · PAYS 1:1"
          sub="CLICK TO PLACE A CHIP"
          total={totalOnLine}
          mine={mineFor(["pass"]) > 0}
          onClick={() => placeKind("pass")}
        />
        {stakes.filter((s) => s.kind === "pass").slice(0, 5).map((s, i) => (
          <text key={s.id} x={352 + i * 68} y={254} textAnchor="middle" className="g-bet-name">
            {stakeName(s)}
          </text>
        ))}
        <CrapsZone
          x={322}
          y={268}
          w={356}
          h={52}
          title={`ODDS · TRUE ODDS${point ? ` ON ${point}` : ""}`}
          sub="BEHIND YOUR PASS OR COME NUMBER"
          total={totalFor(["odds"])}
          mine={mineFor(["odds"]) > 0}
          disabled={!point}
          onClick={() => placeKind("odds")}
        />

        <g>
          <Die value={faces[0]} x={426} y={334} size={76} rot={-8} rolling={rolling} />
          <Die value={faces[1]} x={522} y={324} size={76} rot={11} rolling={rolling} />
        </g>

        <text x={500} y={458} textAnchor="middle" className="g-felt-sub">
          {totalOnLine > 0 ? `${fmt(totalOnLine)} ON THE LINE` : "PLACE A LINE BET TO ROLL"}
        </text>
        <text x={500} y={482} textAnchor="middle" className="g-felt-caption">
          {lastRoll || "EVERY PRINTED BOX ON THIS LAYOUT TAKES A CHIP"}
        </text>
      </svg>

      <Console
        rules="Pass, don't-pass, come, field, odds and big 6/8 all ride the same roll. Field pays 2:1 on 2 or 12; odds pay true odds."
        note={note || (table.state?.history?.length ? `Last rolls · ${table.state.history.slice(0, 5).join(" · ")}` : null)}
      >
        <BetBar value={amount} onChange={setAmount} disabled={rolling} />
        <button className="g-btn ghost" onClick={place} disabled={rolling || busy}>
          Pass line · {amount}
        </button>
        <button className="g-btn gold" onClick={roll} disabled={rolling || busy}>
          {rolling ? "Rolling…" : "Roll the dice"}
        </button>
      </Console>
    </div>
  );
}

/* ——— BLACKJACK ——— */

function BlackjackStage({ table, meId, refresh }: StageProps) {
  const { busy, note, send, setNote } = useAct(table, refresh);
  const [amount, setAmount] = useState(50);
  const hands = table.state?.hands || {};
  const phase = table.state?.phase;
  const dealer: string[] = table.state?.dealer?.length ? table.state.dealer : [];
  const hideHole = phase === "player";
  const mine = hands[meId];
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
        <text x={cx} y={124} textAnchor="middle" className="g-table-title">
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
          const h = s.player ? hands[s.player.id] : null;
          const isMe = s.player?.id === meId;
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

              <rect x={p.x - 40} y={p.y + 36} width={80} height={20} rx={2} className={isMe ? "g-nameplate mine"  : "g-nameplate"} />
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
        note={note || (waiting ? "The shoe is open until every hand at this table is finished." : null)}
      >
        <BetBar value={amount} onChange={setAmount} disabled={!!mine?.live || busy || insuranceOpen} />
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
          <button className="g-btn gold" onClick={() => call("bet", { amount })} disabled={busy || waiting || insuranceOpen}>
            {waiting || insuranceOpen ? "Hand in play" : `Deal · ${amount}`}
          </button>
        )}
        {mySeat >= 0 && <span className="g-console-meta">Seat {mySeat + 1} · Round {table.round}</span>}
      </Console>
    </div>
  );
}

/* ——— POKER ——— */

function PokerStage({ table, meId, refresh }: StageProps) {
  const { busy, note, send } = useAct(table, refresh);
  const [amount, setAmount] = useState(50);
  const hands = table.state?.hands || {};
  const community: string[] = table.state?.community || [];
  const mine = hands[meId];
  const pot = Object.values<any>(hands).reduce((s, h) => s + (h.bet || 0), 0);
  const winner = table.state?.lastWinner as { name: string; hand: string; cards: string[] }[] | undefined;
  const cx = 500;
  const cy = 265;

  const pos = (i: number) => {
    const n = Math.max(1, table.seats.length);
    const a = (-90 + (i * 360) / n) * (Math.PI / 180);
    return { x: cx + Math.cos(a) * 400, y: cy + Math.sin(a) * 205 };
  };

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
          NO LIMIT · SHOWDOWN AFTER THE RIVER
        </text>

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
                {s.player ? (s.player.id === meId ? "Y" : s.player.name.slice(0, 1).toUpperCase()) : "·"}
              </text>
              <text x={p.x} y={nameY} className="g-poker-name" textAnchor="middle">
                {s.player ? (s.player.id === meId ? "YOU" : s.player.name.split(" ")[0]) : "OPEN"}{h ? ` · ${fmt(h.bet)}` : ""}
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
                  down={!isMe && !winner}
                  delay={i * 90}
                />
              ))}
            </g>
          );
        })}

        {winner && (
          <g transform="translate(500 452)">
            <text textAnchor="middle" className="g-winner">
              {winner.map((w) => `${w.name} · ${w.hand}`).join("  ·  ")}
            </text>
          </g>
        )}
      </svg>

      <Console
        rules="Two hole cards, five shared. Ante, then showdown; best five-card hand takes the pot."
        note={note || (mine ? "Ante is in. Call the showdown when the table is ready." : null)}
      >
        <BetBar value={amount} onChange={setAmount} disabled={busy} />
        <button className="g-btn gold" onClick={() => send("ante", { amount })} disabled={busy}>
          Ante · {amount}
        </button>
        <button className="g-btn ghost" onClick={() => send("showdown")} disabled={busy || !Object.keys(hands).length}>
          Showdown
        </button>
      </Console>
    </div>
  );
}

/* ——— BACCARAT ——— */

function BaccaratStage({ table, meId, refresh }: StageProps) {
  const { busy, note, send } = useAct(table, refresh);
  const [amount, setAmount] = useState(50);
  const [side, setSide] = useState<"player" | "banker" | "tie">("player");
  const player: string[] = table.state?.player || [];
  const banker: string[] = table.state?.banker || [];
  const winner = table.state?.winner as string | undefined;

  const score = (cards: string[]) => cards.reduce((s, c) => s + Math.min(rankValue(c) === 11 ? 1 : rankValue(c), 10), 0) % 10;
  const bets = table.bets.filter((b) => b.kind.startsWith("baccarat-"));
  const pendingBets = winner ? [] : bets;
  const totals = {
    player: pendingBets.filter((b) => b.kind === "baccarat-player").reduce((s, b) => s + b.amount, 0),
    banker: pendingBets.filter((b) => b.kind === "baccarat-banker").reduce((s, b) => s + b.amount, 0),
    tie: pendingBets.filter((b) => b.kind === "baccarat-tie").reduce((s, b) => s + b.amount, 0)
  };
  const settled = (table.state?.settlements || []) as { playerId: string; side: string; bet: number; prize: number }[];
  const mySettled = settled.filter((s) => s.playerId === meId);
  const myPrize = mySettled.reduce((s, r) => s + r.prize, 0);
  const myStake = mySettled.reduce((s, r) => s + r.bet, 0);

  const place = () => {
    if (busy || winner) return;
    send("deal", { amount, side });
  };
  const dealCoup = () => {
    if (busy || !pendingBets.length) return;
    send("deal", { resolve: true });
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
            ? `LAST HAND · ${winner.toUpperCase()} · ${settled.length} ${settled.length === 1 ? "BET" : "BETS"} SHARED IT`
            : pendingBets.length
              ? `${pendingBets.length} ${pendingBets.length === 1 ? "BET" : "BETS"} WAITING · DEAL ONE SHARED COUP`
              : "SIX SEATS · PLACE A BET, THEN DEAL ONE SHARED COUP"}
        </text>
      </svg>

      <Console rules="Every bet in the current coup rides one shared hand. Closest to nine wins." note={note}>
        <BetBar value={amount} onChange={setAmount} disabled={busy || !!winner} />
        <button className="g-btn ghost" onClick={place} disabled={busy || !!winner}>
          Bet · {amount} on {side}
        </button>
        <button className="g-btn gold" onClick={dealCoup} disabled={busy || !pendingBets.length}>
          Deal shared coup{pendingBets.length ? ` · ${pendingBets.length} ${pendingBets.length === 1 ? "bet" : "bets"}` : ""}
        </button>
      </Console>
    </div>
  );
}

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

function VideoPokerStage({ table, meId, refresh }: StageProps) {
  const { busy, note, send } = useAct(table, refresh);
  const [amount, setAmount] = useState(25);
  const [hold, setHold] = useState<boolean[]>([false, false, false, false, false]);
  const [drawn, setDrawn] = useState<{ cards: string[]; label: string; prize: number } | null>(null);
  const mine = table.state?.hands?.[meId];

  useEffect(() => {
    if (mine) setHold([false, false, false, false, false]);
  }, [mine?.cards?.join("")]);

  const deal = async () => {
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
        <BetBar value={amount} onChange={setAmount} disabled={!!mine || busy} />
        {mine ? (
          <button className="g-btn gold" onClick={draw} disabled={busy}>
            Draw
          </button>
        ) : (
          <button className="g-btn gold" onClick={deal} disabled={busy}>
            Deal · {amount}
          </button>
        )}
      </Console>
    </div>
  );
}

/* ——— KENO ——— */

function KenoStage({ table, meId, refresh }: StageProps) {
  const { busy, note, send } = useAct(table, refresh);
  const [amount, setAmount] = useState(10);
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
        <BetBar value={amount} onChange={setAmount} disabled={busy} />
        <button className="g-btn gold" onClick={play} disabled={busy || picks.length !== 5}>
          {picks.length === 5 ? `Play · ${amount}` : `Pick ${5 - picks.length} more`}
        </button>
      </Console>
    </div>
  );
}

/* ——— stage switch ——— */

export function GameStage(props: StageProps) {
  switch (props.table.game) {
    case "slots":
      return <SlotsStage {...props} />;
    case "roulette":
      return <RouletteStage {...props} />;
    case "craps":
      return <CrapsStage {...props} />;
    case "blackjack":
      return <BlackjackStage {...props} />;
    case "poker":
      return <PokerStage {...props} />;
    case "baccarat":
      return <BaccaratStage {...props} />;
    case "videopoker":
      return <VideoPokerStage {...props} />;
    case "keno":
      return <KenoStage {...props} />;
    default:
      return null;
  }
}
