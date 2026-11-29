import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  act,
  authenticateLunemo,
  createParty,
  fetchState,
  getToken,
  joinParty,
  leaveParty,
  lunemoConfig,
  logout,
  openTable,
  setToken,
  sitAt,
  type GameState,
  type PartyMember,
  type SharedTable
} from "./api";
import { readLunemoCallback, startLunemoSignIn } from "./lunemo";
import { FloorPlan, ROOMS, type Room, type RoomPresence } from "./floorplan";
import { AnimatedNumber, Celebration, type Win } from "./flair";

type Member = NonNullable<GameState["party"]>["members"][number];
type Party = NonNullable<GameState["party"]>;

const roomById = (id: string | null): Room => ROOMS.find((r) => r.id === id) ?? ROOMS[0];

function useGameState() {
  const [state, setState] = useState<GameState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    if (!getToken()) {
      setLoading(false);
      return;
    }
    try {
      const r = await fetchState();
      setState(r.state);
      setError(null);
    } catch (e: any) {
      if (/Not signed in|401/.test(e?.message || "")) {
        setToken(null);
        setState(null);
      } else setError(e?.message || "Could not reach the floor.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 2500);
    return () => clearInterval(t);
  }, [refresh]);
  return { state, setState, error, setError, loading, refresh };
}

function Avatar({ m }: { m: { name: string; picture: string | null } }) {
  if (m.picture) return <img className="avatar" src={m.picture} alt="" />;
  return <span className="avatar">{(m.name || "?").slice(0, 1).toUpperCase()}</span>;
}

function TopBar({
  me,
  party,
  onSignOut
}: {
  me?: GameState["me"];
  party?: Party | null;
  onSignOut?: () => void;
}) {
  return (
    <header className="topbar">
      <div className="brand">
        <div className="monogram">CS</div>
        <div>
          <h1>Casino Sim</h1>
          <p>Las Vegas · Private Floor</p>
        </div>
      </div>
      <div className="topbar-actions">
        {me ? (
          <>
            {party && (
              <span className="tag">
                Party <b>{party.code}</b>
              </span>
            )}
            <span className="tag">
              <b>
                <AnimatedNumber value={me.chips} />
              </b>{" "}
              chips
            </span>
            <span className="who">{me.name}</span>
            {onSignOut && (
              <button className="btn ghost small" onClick={onSignOut}>
                Sign out
              </button>
            )}
          </>
        ) : (
          <span className="eyebrow" style={{ letterSpacing: "0.26em" }}>
            By invitation
          </span>
        )}
      </div>
    </header>
  );
}

/* ——— the plan ——— */

function FloorSection({
  selected,
  onSelect,
  signedIn,
  onEnter,
  counts,
  presence
}: {
  selected: string;
  onSelect: (id: string) => void;
  signedIn: boolean;
  onEnter: () => void;
  counts?: Record<string, number>;
  presence?: Record<string, RoomPresence>;
}) {
  const room = roomById(selected);
  const here = presence?.[room.id];
  return (
    <section>
      <div className="section-head">
        <div>
          <span className="numeral">I</span>
          <h2>The Floor</h2>
        </div>
        <p className="muted">Eight rooms, one roof. Select a room on the plan; the brass line marks your table.</p>
      </div>
      <FloorPlan active={room.id} onPick={onSelect} tables={counts} presence={presence} />
      <div className="floor-list">
        {ROOMS.map((r) => (
          <button key={r.id} className={r.id === room.id ? "is-active" : ""} onClick={() => onSelect(r.id)}>
            {r.name}
            <span>{r.numeral}</span>
          </button>
        ))}
      </div>
      <div className="floor-readout">
        <div>
          <span className="eyebrow">
            Room {room.numeral} · {room.note}
          </span>
          <h3>{room.name}</h3>
          <p className="muted">{room.blurb}</p>
          {here && here.members.length > 0 && (
            <p className="party-here">
              <span className="party-here-dot" />
              <span>
                Your party{here.members.length > 1 ? " are" : " is"}{" "}
                {here.table ? (
                  <>
                    at table <b>{here.table}</b>
                  </>
                ) : (
                  "in this room"
                )}{" "}
                · {here.members.map((m) => (m.mine ? "you" : m.name.split(" ")[0])).join(", ")}
              </span>
            </p>
          )}
        </div>
        <div className="readout-actions">
          <span className="stakes">{room.stakes}</span>
          <button className="btn" onClick={onEnter}>
            {signedIn ? "Enter the room" : "Sign in to play"}
          </button>
        </div>
      </div>
    </section>
  );
}

/* ——— table layout ——— */

function TableLayout({ table, meId, onSit }: { table: SharedTable; meId: string; onSit: (seat: number) => void }) {
  const seats = table.seats;
  const cx = 200;
  const cy = 122;
  const long = table.game === "slots" || table.game === "videopoker";
  const rx = long ? 152 : 132;
  const ry = long ? 56 : 64;
  const phase = table.state?.phase;
  const hideHole = table.game === "blackjack" && phase === "player";
  const dice = table.state?.dice || [1, 6];
  const centre =
    table.game === "roulette"
      ? `№ ${table.state?.number ?? "—"}`
      : table.game === "craps"
      ? table.state?.point
        ? `Point ${table.state.point}`
        : `Come out · ${dice[0]} + ${dice[1]}`
      : table.game === "blackjack"
      ? hideHole
        ? "Dealer holds"
        : "Dealer shows"
      : phase === "done"
      ? "Round settled"
      : "Place your bets";
  const dealer: string[] = table.state?.dealer?.length ? table.state.dealer : ["🂠", "🂠"];
  return (
    <svg viewBox="-40 -50 480 330" className="table-svg" role="img" aria-label={`${table.game} table layout`}>
      <defs>
        <linearGradient id="tblRail" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#a67c3f" />
          <stop offset="42%" stopColor="#5f431f" />
          <stop offset="100%" stopColor="#291b0d" />
        </linearGradient>
        <radialGradient id="tblFelt" cx="50%" cy="34%" r="72%">
          <stop offset="0%" stopColor="#1d7d5b" />
          <stop offset="58%" stopColor="#0f5138" />
          <stop offset="100%" stopColor="#083324" />
        </radialGradient>
        <filter id="tblShadow" x="-25%" y="-25%" width="150%" height="160%">
          <feDropShadow dx="0" dy="7" stdDeviation="8" floodColor="#000000" floodOpacity="0.55" />
        </filter>
      </defs>

      <text x={cx} y={-22} textAnchor="middle" className="tbl-label">
        {table.game} · round {table.round}
      </text>

      <g filter="url(#tblShadow)">
        <ellipse cx={cx} cy={cy} rx={rx + 18} ry={ry + 15} fill="url(#tblRail)" />
        <ellipse cx={cx} cy={cy} rx={rx + 9} ry={ry + 7} fill="#33240f" />
        <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="url(#tblFelt)" stroke="rgba(226,200,148,0.5)" strokeWidth="1.2" />
        <ellipse cx={cx} cy={cy} rx={rx - 20} ry={ry - 17} fill="none" stroke="rgba(243,238,228,0.14)" strokeDasharray="1 7" />
      </g>

      <g>
        <rect x={cx - 52} y={cy - ry + 12} width={104} height={16} rx={2} fill="rgba(5,18,13,0.6)" stroke="rgba(226,200,148,0.3)" />
        {Array.from({ length: 9 }, (_, i) => (
          <circle
            key={i}
            cx={cx - 40 + i * 10}
            cy={cy - ry + 20}
            r={3.4}
            fill={i % 3 === 0 ? "#e2c894" : i % 3 === 1 ? "#cdd6cd" : "#8d3b3b"}
            stroke="rgba(0,0,0,0.4)"
          />
        ))}
      </g>

      {table.game === "roulette" ? (
        <g>
          <circle cx={cx} cy={cy} r={34} fill="#0b1f18" stroke="rgba(226,200,148,0.55)" strokeWidth="1.5" />
          {Array.from({ length: 18 }, (_, i) => {
            const a = (i / 18) * Math.PI * 2;
            return (
              <line
                key={i}
                x1={cx + Math.cos(a) * 14}
                y1={cy + Math.sin(a) * 14}
                x2={cx + Math.cos(a) * 32}
                y2={cy + Math.sin(a) * 32}
                stroke="rgba(243,238,228,0.22)"
                strokeWidth="1"
              />
            );
          })}
          <circle cx={cx} cy={cy} r={13} fill="#08120e" stroke="rgba(226,200,148,0.4)" />
          <text x={cx} y={cy + 5} textAnchor="middle" className="tbl-centre">
            {table.state?.number ?? "—"}
          </text>
        </g>
      ) : table.game === "craps" ? (
        <g>
          {[0, 1].map((i) => (
            <g key={i}>
              <rect x={cx - 38 + i * 28} y={cy - 16} width={28} height={28} rx={4} fill="#f3eee4" stroke="rgba(0,0,0,0.25)" />
              <text x={cx - 24 + i * 28} y={cy + 4} textAnchor="middle" fontSize={15} fontWeight={600} fill="#14110a">
                {dice[i] ?? 1}
              </text>
            </g>
          ))}
        </g>
      ) : table.game === "blackjack" ? (
        <g>
          {dealer.map((c, i) => {
            const hidden = hideHole && i === 1;
            return (
              <g key={i} transform={`translate(${cx - 28 + i * 30}, ${cy - 22}) rotate(${i === 0 ? -6 : 6} 12 17)`}>
                <rect width={24} height={36} rx={2} fill={hidden ? "#0b1f18" : "#f3eee4"} stroke={hidden ? "rgba(226,200,148,0.45)" : "rgba(0,0,0,0.24)"} />
                <text x={12} y={22} textAnchor="middle" fontSize={9} fill={hidden ? "#e2c894" : "#14110a"}>
                  {hidden ? "✦" : c}
                </text>
              </g>
            );
          })}
        </g>
      ) : (
        <g>
          {[0, 1].map((i) => (
            <g key={i} transform={`rotate(${i === 0 ? -8 : 8} ${cx} ${cy})`}>
              <rect x={cx - 30 + i * 22} y={cy - 20} width={22} height={32} rx={2} fill="#f3eee4" stroke="rgba(0,0,0,0.22)" />
              <rect x={cx - 26 + i * 22} y={cy - 16} width={14} height={24} rx={1} fill="none" stroke="rgba(20,17,10,0.25)" />
            </g>
          ))}
        </g>
      )}

      <text x={cx} y={cy + ry - 18} textAnchor="middle" className="tbl-centre" style={{ fontSize: 11, fill: "rgba(226,200,148,0.72)" }}>
        {centre}
      </text>

      {seats.map((s) => {
        const i = s.seat;
        const a = (i / seats.length) * Math.PI * 2 - Math.PI / 2;
        const x = cx + Math.cos(a) * (rx + 34);
        const y = cy + Math.sin(a) * (ry + 46);
        const isMe = s.player?.id === meId;
        const isFriend = !!s.player && !isMe;
        return (
          <g key={i} className="seat" onClick={() => onSit(i)}>
            <path
              d={`M ${x - 24} ${y + 20} A 24 14 0 0 0 ${x + 24} ${y + 20}`}
              fill="none"
              stroke={isFriend || isMe ? "rgba(226,200,148,0.6)" : "rgba(243,238,228,0.18)"}
              strokeWidth={1.4}
            />
            <circle
              cx={x}
              cy={y}
              r={19}
              fill={s.player ? "#b9924a" : "rgba(5,12,9,0.8)"}
              stroke={isFriend || isMe ? "#f3eee4" : "rgba(226,200,148,0.35)"}
              strokeWidth={isFriend || isMe ? 2.2 : 1.2}
              className={isFriend ? "friend-dot" : undefined}
            />
            <text x={x} y={y + 5} textAnchor="middle" fontSize={12} fontWeight={600} fill={s.player ? "#14110a" : "#f3eee4"}>
              {s.player ? (s.player.name || "?").slice(0, 1).toUpperCase() : i + 1}
            </text>
            <text x={x} y={y + 36} textAnchor="middle" className="tbl-seat-name" fill={isFriend ? "#e2c894" : undefined}>
              {s.player ? (isMe ? "you" : s.player.name.split(" ")[0]) : `seat ${i + 1}`}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/* ——— game pieces ——— */

function BetChips({ onPick }: { value: number; onPick: (n: number) => void }) {
  return (
    <div className="chips">
      {[5, 25, 100, 500].map((n) => (
        <button key={n} className={`chip c${n}`} onClick={() => onPick(n)} title={`${n} chips`}>
          {n}
        </button>
      ))}
    </div>
  );
}

function Card({ c }: { c: string; red?: boolean }) {
  if (c === "🂠") return <div className="pcard down">✦</div>;
  const isRed = c.includes("♥") || c.includes("♦");
  return <div className={`pcard ${isRed ? "red" : ""}`}>{c}</div>;
}

function SlotsView({ table, refresh }: { table: SharedTable; refresh: () => void }) {
  const [bet, setBet] = useState(25);
  const [spinning, setSpinning] = useState(false);
  const spins = table.state?.spins || {};
  const spin = async () => {
    setSpinning(true);
    try {
      await act("spin", { tableId: table.id, bet });
      await refresh();
    } catch (e: any) {
      alert(e.message);
    } finally {
      setSpinning(false);
    }
  };
  return (
    <div className="game-grid">
      <section className="panel">
        <h3>Your machine</h3>
        <p className="hint">Stake per spin · 5 to 500</p>
        <BetChips value={bet} onPick={setBet} />
        <div style={{ height: 18 }} />
        <button className="btn" onClick={spin} disabled={spinning}>
          {spinning ? "Spinning…" : `Spin · ${bet}`}
        </button>
      </section>
      <section className="panel">
        <h3>Machines at this table</h3>
        <p className="hint">Every seated player's last spin, side by side.</p>
        <div className="machines">
          {table.seats
            .filter((s) => s.player)
            .map((s) => {
              const last = spins[s.player!.id];
              return (
                <div className="machine" key={s.seat}>
                  <div className="spread">
                    <span className="who">{s.player!.name}</span>
                    <span className="fine">Seat {s.seat + 1}</span>
                  </div>
                  <div className="reels" style={{ marginTop: 12 }}>
                    {(last?.spin || ["🍒", "🍒", "🍒"]).map((sym: string, i: number) => (
                      <div className="reel" key={i}>
                        {sym}
                      </div>
                    ))}
                  </div>
                  <p className="fine" style={{ margin: "10px 0 0" }}>
                    {last ? `Stake ${last.bet} · ${last.win > 0 ? `paid ${last.win}` : "no pay"}` : "No spin yet"}
                  </p>
                </div>
              );
            })}
          {!table.seats.some((s) => s.player) && <p className="muted">Take a seat to open a machine.</p>}
        </div>
      </section>
    </div>
  );
}

function RouletteView({ table, refresh }: { table: SharedTable; refresh: () => void }) {
  const [amount, setAmount] = useState(25);
  const [num, setNum] = useState(7);
  const [spin, setSpin] = useState(0);
  const doBet = async (kind: string) => {
    try {
      await act("bet", { tableId: table.id, kind, amount, number: num });
      await refresh();
    } catch (e: any) {
      alert(e.message);
    }
  };
  const doSpin = async () => {
    try {
      const r: any = await act("spin", { tableId: table.id });
      setSpin((s) => s + 720 + (r?.result?.number ?? 0) * 9.7);
      await refresh();
    } catch (e: any) {
      alert(e.message);
    }
  };
  const bets: [string, string][] = [
    ["straight", `№ ${num} · 35:1`],
    ["red", "Red · 1:1"],
    ["black", "Black · 1:1"],
    ["even", "Even"],
    ["odd", "Odd"],
    ["low", "1–18"],
    ["high", "19–36"],
    ["dozen1", "First 12"],
    ["dozen2", "Second 12"]
  ];
  return (
    <div className="game-grid">
      <section className="panel" style={{ textAlign: "center" }}>
        <h3>European wheel</h3>
        <p className="hint">One wheel, one spin, the whole room.</p>
        <div className="wheel" style={{ transform: `rotate(${spin}deg)` }}>
          <div className="wheel-center">{table.state?.number ?? "—"}</div>
        </div>
        <p className="fine" style={{ marginBottom: 16 }}>
          Last · {table.state?.history?.slice(0, 6).join(" · ") || "—"}
        </p>
        <button className="btn" onClick={doSpin}>
          Spin the wheel
        </button>
      </section>
      <section className="panel">
        <h3>
          Bets this round <span className="fine">({table.bets.length})</span>
        </h3>
        <div className="row" style={{ marginBottom: 16 }}>
          <BetChips value={amount} onPick={setAmount} />
          <input
            type="number"
            min={0}
            max={36}
            value={num}
            onChange={(e) => setNum(Number(e.target.value))}
            style={{ width: 88 }}
            title="Straight-up number"
          />
        </div>
        <div className="bets">
          {bets.map(([k, label]) => (
            <button key={k} className={`bet ${k}`} onClick={() => doBet(k)}>
              {label}
            </button>
          ))}
        </div>
        <div style={{ height: 16 }} />
        <div className="bet-list">
          {table.bets.map((b, i) => (
            <div key={i}>
              <strong>{b.playerName}</strong>
              <span>
                {b.kind} · {b.amount}
              </span>
            </div>
          ))}
          {!table.bets.length && <span className="muted">No bets on the felt yet.</span>}
        </div>
      </section>
    </div>
  );
}

function CrapsView({ table, refresh }: { table: SharedTable; refresh: () => void }) {
  const [amount, setAmount] = useState(25);
  const roll = async () => {
    try {
      await act("roll", { tableId: table.id });
      await refresh();
    } catch (e: any) {
      alert(e.message);
    }
  };
  const bet = async () => {
    try {
      await act("bet", { tableId: table.id, kind: "pass", amount });
      await refresh();
    } catch (e: any) {
      alert(e.message);
    }
  };
  const [d1, d2] = table.state?.dice || [1, 6];
  const faces = ["⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];
  return (
    <div className="game-grid">
      <section className="panel" style={{ textAlign: "center" }}>
        <h3>Come-out roll</h3>
        <p className="hint">{table.state?.point ? `Point is ${table.state.point}` : "The table is waiting on a point."}</p>
        <div className="dice">
          {faces[d1 - 1]} {faces[d2 - 1]}
        </div>
        <p className="fine" style={{ margin: "16px 0" }}>
          {table.state?.history?.slice(0, 4).join(" · ") || "No rolls yet"}
        </p>
        <div className="chips" style={{ justifyContent: "center", marginBottom: 16 }}>
          <BetChips value={amount} onPick={setAmount} />
        </div>
        <div className="row" style={{ justifyContent: "center" }}>
          <button className="btn ghost" onClick={bet}>
            Pass line · {amount}
          </button>
          <button className="btn" onClick={roll}>
            Roll the dice
          </button>
        </div>
      </section>
      <section className="panel">
        <h3>
          On the line <span className="fine">({table.bets.length})</span>
        </h3>
        <div className="bet-list">
          {table.bets.map((b, i) => (
            <div key={i}>
              <strong>{b.playerName}</strong>
              <span>
                {b.kind} · {b.amount}
              </span>
            </div>
          ))}
          {!table.bets.length && <span className="muted">Nobody on the line yet.</span>}
        </div>
      </section>
    </div>
  );
}

function BlackjackView({ table, meId, refresh }: { table: SharedTable; meId: string; refresh: () => void }) {
  const [amount, setAmount] = useState(50);
  const hands = table.state?.hands || {};
  const mine = hands[meId];
  const phase = table.state?.phase;
  const hideHole = phase === "player";
  const waiting = !!mine && !mine.live && phase === "player";
  const call = async (type: string, extra: any = {}) => {
    try {
      await act(type, { tableId: table.id, ...extra });
      await refresh();
    } catch (e: any) {
      alert(e.message);
    }
  };
  return (
    <div className="game-grid">
      <section className="panel">
        <h3>Dealer</h3>
        <p className="hint">One shoe, every seat.</p>
        <div className="cards">
          {(table.state?.dealer || ["🂠", "🂠"]).map((c: string, i: number) => (
            <Card key={i} c={hideHole && i === 1 ? "🂠" : c} />
          ))}
        </div>
        <div style={{ height: 18 }} />
        {waiting ? (
          <p className="muted">The shoe is open until every hand at this table is finished.</p>
        ) : !mine?.live ? (
          <>
            <BetChips value={amount} onPick={setAmount} />
            <div style={{ height: 16 }} />
            <button className="btn" onClick={() => call("bet", { amount })}>
              Deal · {amount}
            </button>
          </>
        ) : (
          <div className="row">
            <button className="btn" onClick={() => call("hit")}>
              Hit
            </button>
            <button className="btn ghost" onClick={() => call("stand")}>
              Stand
            </button>
            <button className="btn ghost" onClick={() => call("double")}>
              Double
            </button>
          </div>
        )}
        {mine && !mine.live && mine.outcome && (
          <p className="fine" style={{ marginTop: 14, color: mine.prize > 0 ? "var(--brass-light)" : "#c98a8a" }}>
            {mine.outcome} · {mine.prize > 0 ? `paid ${mine.prize}` : `lost ${mine.bet}`}
          </p>
        )}
      </section>
      <section className="panel">
        <h3>Seats at this table</h3>
        <p className="hint">Your cards stay your own; the dealer belongs to everyone.</p>
        {Object.entries<any>(hands).map(([pid, h]) => (
          <div key={pid} style={{ marginBottom: 16 }}>
            <div className="spread" style={{ marginBottom: 8 }}>
              <strong style={{ fontFamily: "var(--display)", fontSize: 18, fontWeight: 400 }}>{h.name}</strong>
              <span className="fine">
                {h.live ? `bet ${h.bet}` : h.outcome ? `${h.outcome} · ${h.prize > 0 ? `+${h.prize}` : `−${h.bet}`}` : `bet ${h.bet}`}
              </span>
            </div>
            <div className="cards">
              {h.cards.map((c: string, i: number) => (
                <Card key={i} c={c} />
              ))}
            </div>
          </div>
        ))}
        {!Object.keys(hands).length && <p className="muted">No hands yet. Deal in and your party sees your cards.</p>}
      </section>
    </div>
  );
}

function PokerView({ table, meId, refresh }: { table: SharedTable; meId: string; refresh: () => void }) {
  const [amount, setAmount] = useState(50);
  const hands = table.state?.hands || {};
  const community: string[] = table.state?.community || [];
  const mine = hands[meId];
  const call = async (type: string, extra: any = {}) => {
    try {
      const r: any = await act(type, { tableId: table.id, ...extra });
      await refresh();
      if (r?.result?.winners) alert(`Pot ${r.result.pot} → ${r.result.winners.map((w: any) => `${w.name} (${w.hand})`).join(", ")}`);
    } catch (e: any) {
      alert(e.message);
    }
  };
  return (
    <div className="game-grid">
      <section className="panel">
        <h3>The board</h3>
        <p className="hint">Community cards belong to the table.</p>
        <div className="cards">
          {community.length ? community.map((c, i) => <Card key={i} c={c} />) : <span className="muted">No flop yet — ante to deal the board.</span>}
        </div>
        <div style={{ height: 18 }} />
        <BetChips value={amount} onPick={setAmount} />
        <div className="row" style={{ marginTop: 16 }}>
          <button className="btn" onClick={() => call("ante", { amount })}>
            Ante · {amount}
          </button>
          <button className="btn ghost" onClick={() => call("showdown")}>
            Showdown
          </button>
        </div>
        {table.state?.lastWinner && (
          <p className="muted" style={{ marginTop: 16 }}>
            Last: {table.state.lastWinner.map((w: any) => `${w.name} — ${w.hand}`).join(" · ")}
          </p>
        )}
      </section>
      <section className="panel">
        <h3>Hands at the table</h3>
        <p className="hint">Hole cards stay face down until showdown.</p>
        {Object.entries<any>(hands).map(([pid, h]) => (
          <div key={pid} style={{ marginBottom: 16 }}>
            <div className="spread" style={{ marginBottom: 8 }}>
              <strong style={{ fontFamily: "var(--display)", fontSize: 18, fontWeight: 400 }}>{h.name}</strong>
              <span className="fine">ante {h.bet}</span>
            </div>
            <div className="cards">
              {h.cards.map((c: string, i: number) => (
                <Card key={i} c={pid === meId ? c : "🂠"} />
              ))}
            </div>
          </div>
        ))}
        {!Object.keys(hands).length && <p className="muted">Nobody in yet.</p>}
        {mine && <p className="fine">Your hand · {mine.cards.join(" ")}</p>}
      </section>
    </div>
  );
}

function BaccaratView({ table, refresh }: { table: SharedTable; refresh: () => void }) {
  const [amount, setAmount] = useState(50);
  const [side, setSide] = useState("player");
  const deal = async () => {
    try {
      const r: any = await act("deal", { tableId: table.id, amount, side });
      await refresh();
      if (r?.result) alert(`${r.result.winner} wins · prize ${r.result.prize}`);
    } catch (e: any) {
      alert(e.message);
    }
  };
  return (
    <div className="game-grid">
      <section className="panel">
        <h3>The shoe</h3>
        <p className="hint">Take a side, then let the salon deal.</p>
        <div className="row">
          <select value={side} onChange={(e) => setSide(e.target.value)}>
            <option value="player">Player · 1:1</option>
            <option value="banker">Banker · 0.95:1</option>
            <option value="tie">Tie · 8:1</option>
          </select>
          <BetChips value={amount} onPick={setAmount} />
        </div>
        <div style={{ height: 18 }} />
        <button className="btn" onClick={deal}>
          Deal · {amount}
        </button>
      </section>
      <section className="panel">
        <h3>Last hand {table.state?.winner ? `— ${table.state.winner}` : ""}</h3>
        <p className="hint">Player</p>
        <div className="cards">
          {(table.state?.player || []).map((c: string, i: number) => (
            <Card key={i} c={c} />
          ))}
        </div>
        <div style={{ height: 16 }} />
        <p className="hint">Banker</p>
        <div className="cards">
          {(table.state?.banker || []).map((c: string, i: number) => (
            <Card key={i} c={c} />
          ))}
        </div>
      </section>
    </div>
  );
}

function VideoPokerView({ table, meId, refresh }: { table: SharedTable; meId: string; refresh: () => void }) {
  const [amount, setAmount] = useState(25);
  const [hold, setHold] = useState<boolean[]>([false, false, false, false, false]);
  const mine = table.state?.hands?.[meId];
  const call = async (type: string, extra: any = {}) => {
    try {
      const r: any = await act(type, { tableId: table.id, ...extra });
      await refresh();
      if (r?.result?.label) alert(`${r.result.label} · prize ${r.result.prize ?? 0}`);
    } catch (e: any) {
      alert(e.message);
    }
  };
  return (
    <div className="game-stack">
      <section className="panel">
        <h3>Jacks or better</h3>
        <p className="hint">Hold what you like, then draw once.</p>
        {!mine ? (
          <div className="row">
            <BetChips value={amount} onPick={setAmount} />
            <button className="btn" onClick={() => call("deal", { amount })}>
              Deal · {amount}
            </button>
          </div>
        ) : (
          <>
            <div className="cards">
              {mine.cards.map((c: string, i: number) => (
                <button
                  key={i}
                  className="card-hold"
                  onClick={() => setHold((h) => h.map((v, j) => (j === i ? !v : v)))}
                  style={{ background: "none", border: 0, padding: 0, cursor: "pointer", opacity: hold[i] ? 1 : 0.6 }}
                >
                  <Card c={c} />
                  <span className="fine" style={{ display: "block", textAlign: "center", marginTop: 6 }}>
                    {hold[i] ? "held" : "hold"}
                  </span>
                </button>
              ))}
            </div>
            <div style={{ height: 18 }} />
            <button className="btn" onClick={() => call("draw", { hold })}>
              Draw
            </button>
          </>
        )}
      </section>
    </div>
  );
}

function KenoView({ table, refresh }: { table: SharedTable; refresh: () => void }) {
  const [amount, setAmount] = useState(10);
  const [picks, setPicks] = useState<number[]>([]);
  const toggle = (n: number) =>
    setPicks((p) => (p.includes(n) ? p.filter((x) => x !== n) : p.length >= 5 ? p : [...p, n]));
  const play = async () => {
    try {
      await act("play", { tableId: table.id, amount, picks });
      await refresh();
    } catch (e: any) {
      alert(e.message);
    }
  };
  const draw: number[] = table.state?.draw || [];
  return (
    <div className="game-grid">
      <section className="panel">
        <h3>Pick five</h3>
        <p className="hint">{picks.length} of 5 chosen · 20 numbers drawn</p>
        <div className="numgrid">
          {Array.from({ length: 40 }, (_, i) => i + 1).map((n) => (
            <button key={n} className={picks.includes(n) ? "on" : ""} onClick={() => toggle(n)}>
              {n}
            </button>
          ))}
        </div>
        <div style={{ height: 18 }} />
        <div className="row">
          <BetChips value={amount} onPick={setAmount} />
          <button className="btn" onClick={play}>
            Play · {amount}
          </button>
        </div>
      </section>
      <section className="panel">
        <h3>Last draw</h3>
        <p className="hint">The board is shared with your party.</p>
        <p style={{ fontFamily: "var(--display)", fontSize: 24, letterSpacing: "0.06em", lineHeight: 1.5 }}>
          {draw.length ? draw.join(" · ") : "No draw yet"}
        </p>
        <div className="bet-list" style={{ marginTop: 14 }}>
          {Object.values<any>(table.state?.lastPicks || {}).map((e, i) => (
            <div key={i}>
              <strong>{e.name}</strong>
              <span>
                {e.picks.join(", ")} → {e.hits}/5 · +{e.prize}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

/* ——— party & activity ——— */

function PartyPanel({
  party,
  busy,
  onCreate,
  onJoin,
  onLeave
}: {
  party: Party | null;
  busy: boolean;
  onCreate: () => void;
  onJoin: (code: string) => void;
  onLeave: () => void;
}) {
  const [code, setCode] = useState("");
  return (
    <section className="panel">
      <div className="panel-head">
        <h3>Your party</h3>
        <span className="eyebrow">Six letters</span>
      </div>
      {!party ? (
        <>
          <p className="sub">Open a party and your friends take the seats beside you.</p>
          <div className="party-form">
            <button className="btn small" onClick={onCreate} disabled={busy}>
              Create
            </button>
            <input
              placeholder="CODE"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              maxLength={8}
              aria-label="Party code"
            />
            <button className="btn ghost small" onClick={() => onJoin(code)} disabled={busy || !code}>
              Join
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="spread">
            <span className="code">{party.code}</span>
            <button className="btn ghost small" onClick={onLeave} disabled={busy}>
              Leave
            </button>
          </div>
          <div className="members">
            {party.members.map((m: Member) => (
              <span className="member" key={m.id}>
                <Avatar m={m} />
                <b>{m.name}</b>
                {m.chips.toLocaleString()}
              </span>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

function ActivityPanel({ ledger }: { ledger: GameState["ledger"] }) {
  return (
    <section className="panel">
      <div className="panel-head">
        <h3>The book</h3>
        <span className="eyebrow">Tonight</span>
      </div>
      <div className="ledger">
        {ledger.map((l) => {
          const note = l.note.toLowerCase().startsWith(l.game.toLowerCase()) ? l.note.slice(l.game.length).trim() : l.note;
          return (
            <div key={l.id}>
              <span>
                <b>{l.game}</b> · {note}
              </span>
              <span className={l.delta > 0 ? "up" : "down"}>
                {l.delta > 0 ? "+" : ""}
                {l.delta}
              </span>
            </div>
          );
        })}
        {!ledger.length && <span className="muted">The book is clean. Nothing played yet.</span>}
      </div>
    </section>
  );
}

/* ——— app ——— */

export default function App() {
  const { state, error, setError, loading, refresh } = useGameState();
  const [cfg, setCfg] = useState<{ enabled: boolean; issuer: string; clientId: string } | null>(null);
  const [selected, setSelected] = useState("roulette");
  const [room, setRoom] = useState<string | null>(null);
  const [tableId, setTableId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    lunemoConfig()
      .then(setCfg)
      .catch(() => setCfg({ enabled: true, issuer: "https://lunemo.vercel.app", clientId: "casinosim" }));
  }, []);

  useEffect(() => {
    const cb = readLunemoCallback();
    if (cb?.kind === "code" && cfg) {
      setBusy(true);
      authenticateLunemo({ code: cb.code, verifier: cb.verifier, redirectUri: `${location.origin}${location.pathname}` })
        .then((r) => {
          setToken(r.token);
          setError(null);
          refresh();
        })
        .catch((e: any) => setError(e.message))
        .finally(() => setBusy(false));
    } else if (cb?.kind === "error") {
      setError(cb.message);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfg]);

  const me = state?.me;
  const tables = state?.tables || [];
  const activeTable = tables.find((t) => t.id === tableId) || null;
  const roomTables = useMemo(() => tables.filter((t) => t.game === room), [tables, room]);
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const t of tables) c[t.game] = (c[t.game] || 0) + 1;
    return c;
  }, [tables]);
  const presence = useMemo(() => {
    const out: Record<string, RoomPresence> = {};
    const seen = new Set<string>();
    for (const t of tables) {
      const code = t.id.slice(0, 4).toUpperCase();
      for (const s of t.seats) {
        const p = s.player;
        if (!p || seen.has(p.id)) continue;
        seen.add(p.id);
        const entry = out[t.game] ?? (out[t.game] = { table: code, members: [] });
        if (entry.table !== code) entry.table = undefined;
        entry.members.push({ name: p.name, mine: p.id === me?.id });
      }
    }
    return out;
  }, [tables, me?.id]);

  const prevChips = useRef<number | null>(null);
  const [win, setWin] = useState<Win | null>(null);
  useEffect(() => {
    const chips = state?.me?.chips;
    if (typeof chips !== "number") return;
    const before = prevChips.current;
    prevChips.current = chips;
    if (before === null || chips <= before) return;
    setWin({ id: Date.now(), amount: chips - before, game: state?.ledger?.[0]?.game || "the house" });
    const timer = setTimeout(() => setWin(null), 3200);
    return () => clearTimeout(timer);
  }, [state?.me?.chips, state?.ledger]);

  const wrap = async (fn: () => Promise<any>) => {
    setBusy(true);
    setError(null);
    try {
      const r = await fn();
      await refresh();
      return r;
    } catch (e: any) {
      setError(e.message);
      return null;
    } finally {
      setBusy(false);
    }
  };

  const signIn = () => cfg && startLunemoSignIn(cfg.issuer, cfg.clientId);
  const openRoom = (id: string) => {
    setSelected(id);
    if (!me) return signIn();
    setRoom(id);
    setTableId(null);
  };

  if (loading || (busy && !me)) {
    return (
      <div className="loading">
        <div>
          <span className="eyebrow">Casino Sim</span>
          <h1>Opening the floor…</h1>
        </div>
      </div>
    );
  }

  if (!me) {
    return (
      <>
        <TopBar />
        <main className="shell">
          <section className="masthead">
            <div>
              <span className="eyebrow">Las Vegas · Private floor · MMXXVI</span>
              <h1 className="display">
                The whole floor,
                <br />
                <em>held for your party.</em>
              </h1>
              <p className="lede">
                Eight rooms under one roof: a single roulette wheel, one pair of dice, and tables where your friends sit
                beside you. Sign in with Lunemo and the doors open.
              </p>
              <div className="cta-row">
                <button className="btn" onClick={signIn} disabled={!cfg?.enabled}>
                  Continue with Lunemo
                </button>
                <span className="fine">OAuth 2.0 · PKCE · no password reaches this app</span>
              </div>
              {error && <p className="error">{error}</p>}
            </div>
            <aside className="house-card">
              <span className="eyebrow">The house</span>
              <div className="house-list">
                <div>
                  <span className="eyebrow muted">Eight rooms</span>
                  <p>From the slot gallery to the keno lounge, all on one floor.</p>
                </div>
                <div>
                  <span className="eyebrow muted">Shared felt</span>
                  <p>One wheel, one pair of dice, one dealer — your party plays the same round.</p>
                </div>
                <div>
                  <span className="eyebrow muted">A private party</span>
                  <p>Six letters, shared once. Your friends take the seats beside you.</p>
                </div>
              </div>
            </aside>
          </section>

          <FloorSection selected={selected} onSelect={setSelected} signedIn={false} onEnter={() => openRoom(selected)} />

          <section className="notes">
            <div>
              <span className="numeral">II</span>
              <h3>Shared tables</h3>
              <p>
                Roulette and craps play one round for the whole room. Blackjack, poker and baccarat keep the dealer
                common and your hand private. Slots line up machine next to machine.
              </p>
            </div>
            <div>
              <span className="numeral">III</span>
              <h3>Parties</h3>
              <p>
                Open a table and share the six-letter code. Seats, bets, spins and cards refresh for everyone every
                few seconds, so nobody misses the turn.
              </p>
            </div>
            <div>
              <span className="numeral">IV</span>
              <h3>One account</h3>
              <p>
                Lunemo supplies an opaque account id and a public profile. No password, no email, nothing else crosses
                the wire. Ten thousand chips are on the house.
              </p>
            </div>
          </section>

          <footer className="site-foot">
            <span>Casino Sim · Las Vegas</span>
            <span>Play money only · 10,000 chips on the house</span>
          </footer>
        </main>
      </>
    );
  }

  const signOut = () =>
    wrap(async () => {
      await logout();
      setToken(null);
      window.location.reload();
    });

  return (
    <>
      <TopBar me={me} party={state?.party} onSignOut={signOut} />
      <Celebration win={win} />
      <main className="shell">
        {error && <p className="error">{error}</p>}

        {activeTable ? (
          <>
            <div className="room-head">
              <button
                className="link"
                onClick={() => {
                  setTableId(null);
                }}
              >
                ← Back to the room
              </button>
              <h2>{roomById(activeTable.game).name}</h2>
              <p className="lede">
                {roomById(activeTable.game).note} · round {activeTable.round} ·{" "}
                {activeTable.seats.filter((s) => s.player).length}/{activeTable.seats.length} seated
              </p>
            </div>
            <div className="game-stack">
              <TableLayout
                table={activeTable}
                meId={me.id}
                onSit={(seat) => wrap(() => sitAt(activeTable.id, seat))}
              />
              {activeTable.game === "slots" && <SlotsView table={activeTable} refresh={refresh} />}
              {activeTable.game === "roulette" && <RouletteView table={activeTable} refresh={refresh} />}
              {activeTable.game === "craps" && <CrapsView table={activeTable} refresh={refresh} />}
              {activeTable.game === "blackjack" && <BlackjackView table={activeTable} meId={me.id} refresh={refresh} />}
              {activeTable.game === "poker" && <PokerView table={activeTable} meId={me.id} refresh={refresh} />}
              {activeTable.game === "baccarat" && <BaccaratView table={activeTable} refresh={refresh} />}
              {activeTable.game === "videopoker" && <VideoPokerView table={activeTable} meId={me.id} refresh={refresh} />}
              {activeTable.game === "keno" && <KenoView table={activeTable} refresh={refresh} />}
            </div>
          </>
        ) : room ? (
          <>
            <div className="room-head">
              <button
                className="link"
                onClick={() => {
                  setRoom(null);
                  setTableId(null);
                }}
              >
                ← The floor
              </button>
              <h2>{roomById(room).name}</h2>
              <p className="lede">{roomById(room).blurb}</p>
              <div className="room-actions">
                <span className="stakes">{roomById(room).stakes}</span>
                <button
                  className="btn"
                  disabled={busy}
                  onClick={() =>
                    wrap(async () => {
                      const r = await openTable(room);
                      if (r?.tableId) {
                        await sitAt(r.tableId, 0);
                        setTableId(r.tableId);
                      }
                    })
                  }
                >
                  Open a table
                </button>
              </div>
            </div>

            <div className="table-lines">
              {roomTables.map((t) => {
                const mine = t.seats.find((s) => s.player?.id === me.id);
                return (
                <div className="table-line" key={t.id}>
                  <div>
                    <h4>
                      Table {t.id.slice(0, 4).toUpperCase()} <span className="fine">· round {t.round}</span>
                    </h4>
                    <p className="muted">
                      {t.seats.filter((s) => s.player).length} of {t.seats.length} seats taken
                      {t.seats.some((s) => s.player)
                        ? ` · ${(t.seats.map((s) => s.player).filter(Boolean) as PartyMember[])
                            .map((p) => (p.id === me.id ? "you" : p.name.split(" ")[0]))
                            .join(", ")}`
                        : ""}
                      {t.partyId === (state?.party?.id ?? "") ? " · your party" : ""}
                    </p>
                  </div>
                  <div className="table-thumb">
                    <TableLayout table={t} meId={me.id} onSit={(seat) => wrap(async () => {
                      await sitAt(t.id, seat);
                      setTableId(t.id);
                    })} />
                  </div>
                  <button
                    className="btn ghost small"
                    onClick={() =>
                      wrap(async () => {
                        if (!mine) await sitAt(t.id, t.seats.find((s) => !s.player)?.seat ?? 0);
                        setTableId(t.id);
                      })
                    }
                  >
                    {mine ? "Enter table" : "Take a seat"}
                  </button>
                </div>
                );
              })}
              {!roomTables.length && (
                <p className="muted" style={{ padding: "24px 0" }}>
                  No {roomById(room).name.toLowerCase()} table open yet. Set one for the party.
                </p>
              )}
            </div>
          </>
        ) : (
          <section className="hub">
            <FloorSection
              selected={selected}
              onSelect={setSelected}
              signedIn
              onEnter={() => openRoom(selected)}
              counts={counts}
              presence={presence}
            />
            <aside className="rail">
              <PartyPanel
                party={state?.party ?? null}
                busy={busy}
                onCreate={() => wrap(createParty)}
                onJoin={(code) => wrap(() => joinParty(code))}
                onLeave={() => wrap(leaveParty)}
              />
              <ActivityPanel ledger={state?.ledger || []} />
            </aside>
          </section>
        )}
      </main>
    </>
  );
}
