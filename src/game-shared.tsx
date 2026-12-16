import { useState, type ReactNode } from "react";
import { act, type SharedTable } from "./api";

export type StageProps = { table: SharedTable; meId: string; refresh: () => void };

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
export const fmt = (n: number) => n.toLocaleString("en-US");

export const REDS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
export const WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
export const SYMBOLS = ["🍒", "🍋", "🔔", "⭐", "💎", "7️⃣"];

export const rankOf = (c: string) => c.slice(0, -1);
export const suitOf = (c: string) => c.slice(-1);
export const isRed = (c: string) => c.includes("♥") || c.includes("♦");
export function rankValue(c: string) {
  const r = rankOf(c);
  if (r === "A") return 11;
  if (r === "K" || r === "Q" || r === "J") return 10;
  return Number(r);
}
export function handTotal(cards: string[]) {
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
export const chipClass = (n: number) => (n >= 500 ? "c500" : n >= 100 ? "c100" : n >= 25 ? "c25" : "c5");
export const CHIP_VALUES = [5, 25, 100, 500];
export const BET_MIN = 5;
export const BET_MAX = 1_000_000;

export function stackFromAmount(total: number): number[] {
  const out: number[] = [];
  let rest = Math.max(0, Math.floor(total / 5) * 5);
  for (const chip of [...CHIP_VALUES].reverse()) {
    const count = Math.floor(rest / chip);
    for (let i = 0; i < count; i++) out.push(chip);
    rest -= count * chip;
  }
  return out;
}

export function seatChips(table: SharedTable, meId: string): number {
  return table.seats.find((s) => s.player?.id === meId)?.player?.chips ?? 0;
}

export function betProblem(amount: number, chips: number): string | null {
  if (amount < BET_MIN) return "Pick one or more chips to build your bet.";
  if (amount > chips) return "Not enough chips for that bet.";
  return null;
}

export function useAct(table: SharedTable, refresh: () => void) {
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

export function BetBar({
  value,
  onChange,
  disabled,
  available
}: {
  value: number;
  onChange: (n: number) => void;
  disabled?: boolean;
  available?: number;
}) {
  const [stack, setStack] = useState<number[]>(() => stackFromAmount(value));
  const total = stack.reduce((sum, chip) => sum + chip, 0);
  const cap = Math.min(available ?? BET_MAX, BET_MAX);
  const counts: Record<number, number> = {};
  for (const chip of stack) counts[chip] = (counts[chip] || 0) + 1;
  const parts = CHIP_VALUES.filter((chip) => counts[chip]).map((chip) => `${counts[chip]}×${fmt(chip)}`);

  const update = (next: number[]) => {
    setStack(next);
    onChange(next.reduce((sum, chip) => sum + chip, 0));
  };
  const add = (chip: number) => {
    if (disabled || total + chip > cap) return;
    update([...stack, chip]);
  };
  const undo = () => {
    if (disabled || !stack.length) return;
    update(stack.slice(0, -1));
  };
  const clear = () => {
    if (disabled || !stack.length) return;
    update([]);
  };

  return (
    <div className="betbar" role="group" aria-label="Bet chips">
      <div className="bet-chips">
        {CHIP_VALUES.map((n) => {
          const count = counts[n] || 0;
          const blocked = Boolean(disabled || total + n > cap);
          return (
            <button
              key={n}
              type="button"
              className={`bet-chip ${chipClass(n)} ${count ? "on" : ""}`}
              onClick={() => add(n)}
              disabled={blocked}
              aria-label={`Add ${n} chip${count ? `, ${count} already in stack` : ""}`}
              title={blocked && !disabled && total + n > cap ? `Stack limit: ${fmt(cap)} chips` : `Add a ${n} chip`}
            >
              <span>{n}</span>
              {count > 0 && <b className="bet-chip-count">×{count}</b>}
            </button>
          );
        })}
      </div>
      <div className="bet-stack" aria-live="polite">
        {parts.length ? (
          <>
            <span className="bet-stack-chips">{parts.join(" + ")}</span>
            <span className="bet-stack-total">= {fmt(total)}</span>
            <button type="button" className="bet-stack-btn" onClick={undo} disabled={disabled} title="Remove the last chip">
              Undo
            </button>
            <button type="button" className="bet-stack-btn" onClick={clear} disabled={disabled} title="Remove all chips">
              Clear
            </button>
          </>
        ) : (
          <span className="bet-stack-empty">Pick one or more chips to build your bet.</span>
        )}
      </div>
    </div>
  );
}

export function Console({ rules, note, children }: { rules: string; note?: string | null; children: ReactNode }) {
  return (
    <div className="g-console">
      <p className="g-rules">{rules}</p>
      <div className="g-controls">{children}</div>
      {note && <p className="g-note">{note}</p>}
    </div>
  );
}

export function TableDefs({ id }: { id: string }) {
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

export function TableFrame({ id, x, y, w, h, rx = 44 }: { id: string; x: number; y: number; w: number; h: number; rx?: number }) {
  return (
    <g filter={`url(#${id}-sh)`}>
      <rect x={x} y={y} width={w} height={h} rx={rx} fill={`url(#${id}-rail)`} />
      <rect x={x + 7} y={y + 7} width={w - 14} height={h - 14} rx={rx - 7} fill="#2b1b0d" />
      <rect x={x + 14} y={y + 14} width={w - 28} height={h - 28} rx={rx - 14} fill={`url(#${id}-felt)`} stroke="rgba(226,200,148,0.34)" />
      <rect x={x + 14} y={y + 14} width={w - 28} height={h - 28} rx={rx - 14} fill={`url(#${id}-weave)`} />
    </g>
  );
}

export function CardSvg({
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

export function ChipMark({ x, y, amount, mine, small }: { x: number; y: number; amount: number; mine?: boolean; small?: boolean }) {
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

export const PIPS: Record<number, [number, number][]> = {
  1: [[0.5, 0.5]],
  2: [[0.29, 0.29], [0.71, 0.71]],
  3: [[0.27, 0.27], [0.5, 0.5], [0.73, 0.73]],
  4: [[0.29, 0.29], [0.71, 0.29], [0.29, 0.71], [0.71, 0.71]],
  5: [[0.29, 0.29], [0.71, 0.29], [0.5, 0.5], [0.29, 0.71], [0.71, 0.71]],
  6: [[0.29, 0.25], [0.71, 0.25], [0.29, 0.5], [0.71, 0.5], [0.29, 0.75], [0.71, 0.75]]
};

export function Die({ value, x, y, size = 62, rot = 0, rolling = false }: { value: number; x: number; y: number; size?: number; rot?: number; rolling?: boolean }) {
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
