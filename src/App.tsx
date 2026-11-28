import { useCallback, useEffect, useMemo, useState } from "react";
import {
  act,
  authenticateLunemo,
  createParty,
  fetchState,
  joinParty,
  leaveParty,
  lunemoConfig,
  logout,
  openTable,
  sitAt,
  setToken,
  getToken,
  type GameState,
  type SharedTable
} from "./api";
import { readLunemoCallback, startLunemoSignIn } from "./lunemo";

const GAMES = [
  { id: "slots", art: "🎰", name: "Slots", blurb: "Six machines side-by-side. Spin together, win together.", shape: "row" },
  { id: "roulette", art: "🎡", name: "Roulette", blurb: "One European wheel. Everybody's bets ride the same spin.", shape: "oval" },
  { id: "craps", art: "🎲", name: "Craps", blurb: "One hot table, shared dice, pass-line crew energy.", shape: "oval" },
  { id: "blackjack", art: "🂡", name: "Blackjack", blurb: "Same table, same dealer. Your hand is your own.", shape: "arc" },
  { id: "poker", art: "♠️", name: "Texas Hold'em", blurb: "Same felt, shared community cards, party showdown.", shape: "oval" },
  { id: "baccarat", art: "🃏", name: "Baccarat", blurb: "Player vs banker. Bet the side, sweat the squeeze.", shape: "arc" },
  { id: "videopoker", art: "🎴", name: "Video Poker", blurb: "Jacks or better. Solo hands, visible to the party.", shape: "row" },
  { id: "keno", art: "🔮", name: "Keno", blurb: "Pick 5, sweat 20. Lounge game with the crew.", shape: "oval" }
];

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
      } else setError(e?.message || "Could not load the floor.");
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

function avatar(m: { name: string; picture: string | null }) {
  return m.picture ? <img className="avatar" src={m.picture} alt="" /> : <span className="avatar">🎭</span>;
}

/** Top-down table layout with seat + friend markers. Shown BEFORE joining a game. */
function TableLayout({ table, meId, onSit }: { table: SharedTable; meId: string; onSit: (seat: number) => void }) {
  const seats = table.seats;
  const cx = 200;
  const cy = 110;
  const rx = table.game === "slots" || table.game === "videopoker" ? 150 : 130;
  const ry = 62;
  return (
    <svg viewBox="0 0 400 220" className="table-svg" role="img" aria-label={`${table.game} table layout`}>
      <text x={cx} y={30} textAnchor="middle" className="felt-label">
        {table.game.toUpperCase()} · ROUND {table.round}
      </text>
      <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="none" stroke="rgba(245,196,81,0.7)" strokeWidth={2.5} />
      <ellipse cx={cx} cy={cy} rx={rx - 18} ry={ry - 18} fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth={1} />
      <text x={cx} y={cy + 5} textAnchor="middle" className="felt-label">
        {table.game === "roulette" ? `№ ${table.state?.number ?? "—"}` : table.game === "craps" ? (table.state?.point ? `POINT ${table.state.point}` : "COME OUT") : "PLACE YOUR BETS"}
      </text>
      {seats.map((s) => {
        const i = s.seat;
        const a = (i / seats.length) * Math.PI * 2 - Math.PI / 2;
        const x = cx + Math.cos(a) * (rx + 28);
        const y = cy + Math.sin(a) * (ry + 42);
        const isMe = s.player?.id === meId;
        const isFriend = !!s.player && !isMe;
        return (
          <g key={i} className="seat" onClick={() => onSit(i)}>
            <circle
              cx={x}
              cy={y}
              r={17}
              fill={s.player ? "#f5c451" : "rgba(0,0,0,0.55)"}
              stroke={isFriend ? "#ffe9a8" : isMe ? "#39e6c3" : "rgba(255,255,255,0.5)"}
              strokeWidth={isFriend || isMe ? 3 : 1.5}
              className={isFriend ? "friend-dot" : undefined}
            />
            <text x={x} y={y + 4} textAnchor="middle" fontSize={11} fontWeight={800} fill={s.player ? "#111" : "#fff"}>
              {s.player ? (s.player.name || "?").slice(0, 1).toUpperCase() : i + 1}
            </text>
            <text x={x} y={y + 30} textAnchor="middle" fontSize={10} fill={isFriend ? "#ffe9a8" : "rgba(255,255,255,0.8)"}>
              {s.player ? (isMe ? "you" : s.player.name.split(" ")[0]) : `seat ${i + 1}`}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function Card({ c, red }: { c: string; red?: boolean }) {
  if (c === "🂠") return <div className="pcard down">✦</div>;
  const isRed = c.includes("♥") || c.includes("♦");
  return <div className={`pcard ${isRed || red ? "red" : ""}`}>{c}</div>;
}

function BetChips({ value, onPick }: { value: number; onPick: (n: number) => void }) {
  return (
    <div className="chip-row">
      {[5, 25, 100, 500].map((n) => (
        <div key={n} className={`chip c${n}`} onClick={() => onPick(n)} title={`${n} chips`}>
          {n}
        </div>
      ))}
    </div>
  );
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
  const entries = Object.entries<any>(spins);
  return (
    <div className="grid">
      <div className="card">
        <h3>Your machine</h3>
        <BetChips value={bet} onPick={setBet} />
        <div style={{ height: 8 }} />
        <button className="btn" onClick={spin} disabled={spinning}>{spinning ? "Spinning…" : `Spin · ${bet} chips`}</button>
      </div>
      <div className="card">
        <h3>Party machines — side by side</h3>
        <p className="muted">When you and a friend both pick slots, your reels sit next to each other and update live.</p>
        <div className="slot-pair">
          {table.seats.filter((s) => s.player).map((s) => {
            const last = spins[s.player!.id];
            return (
              <div className="machine" key={s.seat}>
                <div className="row">{avatar(s.player!)}<strong>{s.player!.name}</strong><span className="muted">seat {s.seat + 1}</span></div>
                <div style={{ height: 8 }} />
                <div className="reels">
                  {(last?.spin || ["🎰", "🎰", "🎰"]).map((sym: string, i: number) => (
                    <div className="reel" key={i}>{sym}</div>
                  ))}
                </div>
                <p className="muted">{last ? `bet ${last.bet} · ${last.win > 0 ? `won ${last.win} 🎉` : "no win"}` : "no spin yet"}</p>
              </div>
            );
          })}
          {!entries.length && <p className="muted">No spins yet. Be the first.</p>}
        </div>
      </div>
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
  return (
    <div className="grid">
      <div className="card" style={{ textAlign: "center" }}>
        <div className="wheel" style={{ transform: `rotate(${spin}deg)` }}>
          <div className="wheel-center">{table.state?.number ?? "—"}</div>
        </div>
        <p className="muted">The same wheel for everyone at this table. Last: {table.state?.history?.slice(0, 5).join(" · ") || "—"}</p>
        <button className="btn" onClick={doSpin}>Spin the shared wheel</button>
      </div>
      <div className="card">
        <h3>Bets this round ({table.bets.length})</h3>
        <div className="row">
          <BetChips value={amount} onPick={setAmount} />
          <input type="number" min={0} max={36} value={num} onChange={(e) => setNum(Number(e.target.value))} style={{ width: 90 }} title="Straight-up number" />
        </div>
        <div style={{ height: 8 }} />
        <div className="grid" style={{ gridTemplateColumns: "repeat(3,1fr)" }}>
          {["straight", "red", "black", "even", "odd", "low", "high", "dozen1", "dozen2"].map((k) => (
            <button key={k} className={`betbtn ${k === "red" ? "red" : k === "black" ? "black" : k === "straight" ? "green" : ""}`} onClick={() => doBet(k)}>{k === "straight" ? `№ ${num} 35:1` : k}</button>
          ))}
        </div>
        <div style={{ height: 10 }} />
        <div className="bet-list">
          {table.bets.map((b, i) => (
            <div key={i} className="row"><strong>{b.playerName}</strong><span className="muted">{b.kind} · {b.amount}</span></div>
          ))}
          {!table.bets.length && <span className="muted">No bets yet — yours and your friends' show up here together.</span>}
        </div>
      </div>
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
    <div className="grid">
      <div className="card" style={{ textAlign: "center" }}>
        <div className="dice">{faces[d1 - 1]} {faces[d2 - 1]}</div>
        <h3>{table.state?.point ? `Point is ${table.state.point}` : "Come-out roll"}</h3>
        <p className="muted">Shared dice for the whole table · {table.state?.history?.slice(0, 4).join(" · ") || "no rolls yet"}</p>
        <div className="row" style={{ justifyContent: "center" }}>
          <BetChips value={amount} onPick={setAmount} />
        </div>
        <div style={{ height: 8 }} />
        <div className="row" style={{ justifyContent: "center" }}>
          <button className="btn ghost" onClick={bet}>Bet pass line · {amount}</button>
          <button className="btn" onClick={roll}>Roll the dice</button>
        </div>
      </div>
      <div className="card">
        <h3>Table bets ({table.bets.length})</h3>
        <div className="bet-list">
          {table.bets.map((b, i) => (
            <div key={i} className="row"><strong>{b.playerName}</strong><span className="muted">{b.kind} · {b.amount}</span></div>
          ))}
          {!table.bets.length && <span className="muted">Nobody's on the line yet.</span>}
        </div>
      </div>
    </div>
  );
}

function BlackjackView({ table, meId, refresh }: { table: SharedTable; meId: string; refresh: () => void }) {
  const [amount, setAmount] = useState(50);
  const hands = table.state?.hands || {};
  const mine = hands[meId];
  const call = async (type: string, extra: any = {}) => {
    try {
      await act(type, { tableId: table.id, ...extra });
      await refresh();
    } catch (e: any) {
      alert(e.message);
    }
  };
  return (
    <div className="grid">
      <div className="card">
        <h3>Dealer</h3>
        <div className="playing-cards">
          {(table.state?.dealer || ["🂠", "🂠"]).map((c: string, i: number) => (
            <Card key={i} c={mine?.live ? (i === 1 ? "🂠" : c) : c} />
          ))}
        </div>
        <p className="muted">Same dealer for every seat at this table.</p>
        {!mine?.live && (
          <div className="row">
            <BetChips value={amount} onPick={setAmount} />
            <button className="btn" onClick={() => call("bet", { amount })}>Deal · {amount}</button>
          </div>
        )}
        {mine?.live && (
          <div className="row">
            <button className="btn" onClick={() => call("hit")}>Hit</button>
            <button className="btn ghost" onClick={() => call("stand")}>Stand</button>
            <button className="btn ghost" onClick={() => call("double")}>Double</button>
          </div>
        )}
      </div>
      <div className="card">
        <h3>Seats at this table</h3>
        {Object.entries<any>(hands).map(([pid, h]) => (
          <div key={pid} style={{ marginBottom: 10 }}>
            <div className="row"><strong>{h.name}</strong><span className="muted">bet {h.bet}</span></div>
            <div className="playing-cards" style={{ marginTop: 6 }}>
              {h.cards.map((c: string, i: number) => (
                <Card key={i} c={c} />
              ))}
            </div>
          </div>
        ))}
        {!Object.keys(hands).length && <p className="muted">No hands yet. Deal in and your friends see your cards live.</p>}
      </div>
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
    <div className="grid">
      <div className="card">
        <h3>Community cards (shared)</h3>
        <div className="playing-cards">
          {community.length ? community.map((c, i) => <Card key={i} c={c} />) : <span className="muted">No flop yet — ante to deal one for the table.</span>}
        </div>
        <div style={{ height: 10 }} />
        <div className="row">
          <BetChips value={amount} onPick={setAmount} />
          <button className="btn" onClick={() => call("ante", { amount })}>Ante · {amount}</button>
          <button className="btn ghost" onClick={() => call("showdown")}>Showdown</button>
        </div>
        {table.state?.lastWinner && <p className="muted">Last: {table.state.lastWinner.map((w: any) => `${w.name} — ${w.hand}`).join(" · ")}</p>}
      </div>
      <div className="card">
        <h3>Hands at the table</h3>
        {Object.entries<any>(hands).map(([pid, h]) => (
          <div key={pid} className="row" style={{ marginBottom: 8 }}>
            <strong>{h.name}</strong>
            <div className="playing-cards">
              {h.cards.map((c: string, i: number) => (
                <Card key={i} c={pid === meId ? c : "🂠"} />
              ))}
            </div>
            <span className="muted">ante {h.bet}</span>
          </div>
        ))}
        {!Object.keys(hands).length && <p className="muted">Nobody's in. Your hole cards stay hidden; the board is shared.</p>}
        {mine && <p className="muted">Your hand: {mine.cards.join(" ")} — only you see it until showdown.</p>}
      </div>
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
    <div className="grid">
      <div className="card">
        <h3>Squeeze</h3>
        <div className="row">
          <select value={side} onChange={(e) => setSide(e.target.value)}>
            <option value="player">Player 1:1</option>
            <option value="banker">Banker 0.95:1</option>
            <option value="tie">Tie 8:1</option>
          </select>
          <BetChips value={amount} onPick={setAmount} />
          <button className="btn" onClick={deal}>Deal · {amount}</button>
        </div>
      </div>
      <div className="card">
        <h3>Last hand {table.state?.winner ? `— ${table.state.winner} won` : ""}</h3>
        <p className="muted">Player</p>
        <div className="playing-cards">{(table.state?.player || []).map((c: string, i: number) => <Card key={i} c={c} />)}</div>
        <p className="muted">Banker</p>
        <div className="playing-cards">{(table.state?.banker || []).map((c: string, i: number) => <Card key={i} c={c} />)}</div>
      </div>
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
    <div className="card">
      <h3>Video poker — Jacks or better</h3>
      {!mine ? (
        <div className="row"><BetChips value={amount} onPick={setAmount} /><button className="btn" onClick={() => call("deal", { amount })}>Deal · {amount}</button></div>
      ) : (
        <>
          <div className="playing-cards">
            {mine.cards.map((c: string, i: number) => (
              <div key={i} onClick={() => setHold((h) => h.map((v, j) => (j === i ? !v : v)))} style={{ cursor: "pointer", opacity: hold[i] ? 1 : 0.75 }}>
                <Card c={c} />
                <div className="muted" style={{ textAlign: "center" }}>{hold[i] ? "HELD" : "tap to hold"}</div>
              </div>
            ))}
          </div>
          <div style={{ height: 8 }} />
          <button className="btn" onClick={() => call("draw", { hold })}>Draw</button>
        </>
      )}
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
    <div className="grid">
      <div className="card">
        <h3>Pick 5 (you have {picks.length})</h3>
        <div className="numgrid">
          {Array.from({ length: 40 }, (_, i) => i + 1).map((n) => (
            <button key={n} className={picks.includes(n) ? "on" : ""} onClick={() => toggle(n)}>{n}</button>
          ))}
        </div>
        <div style={{ height: 8 }} />
        <div className="row"><BetChips value={amount} onPick={setAmount} /><button className="btn" onClick={play}>Play keno · {amount}</button></div>
      </div>
      <div className="card">
        <h3>Last draw</h3>
        <p>{draw.length ? draw.join(" · ") : "No draw yet."}</p>
        {Object.values<any>(table.state?.lastPicks || {}).map((e, i) => (
          <p className="muted" key={i}>{e.name}: {e.picks.join(", ")} → {e.hits}/5 · +{e.prize}</p>
        ))}
      </div>
    </div>
  );
}

export default function App() {
  const { state, error, setError, loading, refresh } = useGameState();
  const [cfg, setCfg] = useState<{ enabled: boolean; issuer: string; clientId: string } | null>(null);
  const [view, setView] = useState<{ game: string; tableId: string | null }>({ game: "slots", tableId: null });
  const [joinCode, setJoinCode] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    lunemoConfig().then(setCfg).catch(() => setCfg({ enabled: true, issuer: "https://lunemo.vercel.app", clientId: "casinosim" }));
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
  const tablesForGame = useMemo(
    () => (state?.tables || []).filter((t) => t.game === view.game),
    [state, view.game]
  );
  const activeTable = (state?.tables || []).find((t) => t.id === view.tableId) || null;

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

  if (loading || busy) {
    return (
      <div className="wrap">
        <div className="hero"><h2>Felt, neon & <em>your crew.</em></h2><p>Loading the casino floor…</p></div>
      </div>
    );
  }

  if (!me) {
    return (
      <>
        <div className="topbar">
          <div className="brand"><div className="brand-mark">🎲</div><div><h1>Casino Sim</h1><p>multiplayer Vegas · Lunemo sign-in</p></div></div>
        </div>
        <div className="wrap">
          <div className="hero">
            <h2>A gorgeous Vegas night, <em>with your party.</em></h2>
            <p>Slots side-by-side, one shared roulette wheel, the same craps dice, and blackjack &amp; poker at the same table with the same dealer. Sign in with Lunemo to take a seat — no password, no keys, just your Lunemo account.</p>
            <div style={{ height: 14 }} />
            <div className="row">
              <button className="btn" onClick={() => cfg && startLunemoSignIn(cfg.issuer, cfg.clientId)}>Continue with Lunemo</button>
              <span className="muted">OAuth 2.0 + PKCE · only an opaque account id + public profile ever reach this app</span>
            </div>
            {error && <div style={{ height: 10 }} />}{error && <div className="error">{error}</div>}
          </div>
          <div className="grid games">
            {GAMES.map((g) => (
              <div className="card" key={g.id}>
                <div className="art">{g.art}</div>
                <h3>{g.name}</h3>
                <p>{g.blurb}</p>
                <span className="pill">sign in to play</span>
              </div>
            ))}
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="topbar">
        <div className="brand">
          <div className="brand-mark">🎲</div>
          <div><h1>Casino Sim</h1><p>{state?.party ? `party ${state.party.code}` : "solo — start or join a party"}</p></div>
        </div>
        <div className="row">
          <span className="pill">🎭 {me.name} · <strong>{me.chips.toLocaleString()}</strong> chips</span>
          <button className="btn ghost small" onClick={() => wrap(async () => { await logout(); setToken(null); window.location.reload(); })}>Sign out</button>
        </div>
      </div>
      <div className="wrap">
        {error && <div className="error" style={{ marginBottom: 12 }}>{error}</div>}

        <div className="card">
          <div className="spread">
            <div>
              <h3 style={{ margin: "0 0 4px" }}>Multiplayer party</h3>
              <p className="muted" style={{ margin: 0 }}>Create a table and your friends sit with you. Seats, bets and the wheel update for everyone.</p>
            </div>
            <div className="row">
              {!state?.party ? (
                <>
                  <button className="btn small" disabled={busy} onClick={() => wrap(createParty)}>Create party</button>
                  <input placeholder="CODE" value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())} style={{ width: 110, textTransform: "uppercase" }} />
                  <button className="btn ghost small" disabled={busy || !joinCode} onClick={() => wrap(() => joinParty(joinCode))}>Join</button>
                </>
              ) : (
                <>
                  <span className="code">{state.party.code}</span>
                  <button className="btn ghost small" disabled={busy} onClick={() => wrap(leaveParty)}>Leave</button>
                </>
              )}
            </div>
          </div>
          {(state?.party?.members?.length ?? 0) > 0 && (
            <div className="row" style={{ marginTop: 10 }}>
              {state!.party!.members.map((m) => (
                <span className="member" key={m.id}>{avatar(m)}{m.name} · {m.chips.toLocaleString()}</span>
              ))}
            </div>
          )}
        </div>

        <div style={{ height: 14 }} />

        {!activeTable ? (
          <>
            <div className="grid games">
              {GAMES.map((g) => (
                <div className="card" key={g.id} style={view.game === g.id ? { borderColor: "var(--gold)" } : {}}>
                  <div className="art">{g.art}</div>
                  <h3>{g.name}</h3>
                  <p>{g.blurb}</p>
                  <button className="btn small" onClick={() => setView({ game: g.id, tableId: null })}>View tables</button>
                </div>
              ))}
            </div>

            <div className="layout">
              <div className="card">
                <h3 style={{ marginTop: 0 }}>{GAMES.find((g) => g.id === view.game)?.name} — table layout first</h3>
                <p className="muted">Pick a table below to preview its seats. Gold seats are your friends — click any open seat to sit with them.</p>
                {tablesForGame.length === 0 && <p className="muted">No {view.game} tables yet. Open one for the party.</p>}
                {tablesForGame.map((t) => (
                  <div key={t.id} style={{ marginBottom: 16 }}>
                    <TableLayout
                      table={t}
                      meId={me.id}
                      onSit={(seat) => wrap(async () => { await sitAt(t.id, seat); setView({ game: view.game, tableId: t.id }); })}
                    />
                    <div className="row" style={{ marginTop: 8 }}>
                      <button className="btn small" onClick={() => setView({ game: view.game, tableId: t.id })}>Play at this table</button>
                      <span className="muted">{t.seats.filter((s) => s.player).length}/{t.seats.length} seated · round {t.round}</span>
                    </div>
                  </div>
                ))}
                <div style={{ height: 8 }} />
                <button className="btn" disabled={busy} onClick={() => wrap(async () => { const r = await openTable(view.game); if (r?.tableId) setView({ game: view.game, tableId: r.tableId }); })}>
                  Open a {view.game} table{state?.party ? " for the party" : ""}
                </button>
              </div>
              <div className="card">
                <h3 style={{ marginTop: 0 }}>Recent activity</h3>
                <div className="log">
                  {(state?.ledger || []).map((l) => (
                    <div key={l.id}>{l.game} · {l.delta > 0 ? `+${l.delta}` : l.delta} · {l.note}</div>
                  ))}
                  {!(state?.ledger || []).length && <span>Nothing yet — the felt is fresh.</span>}
                </div>
                <div className="banner" style={{ marginTop: 12 }}>
                  <strong>How shared tables work</strong>
                  <p className="muted" style={{ margin: "6px 0 0" }}>Slots: each seated friend spins their own machine, shown side-by-side. Roulette &amp; craps: one wheel / one pair of dice for the table — every bet rides the same spin or roll. Blackjack, poker, baccarat: same table, same dealer, separate hands.</p>
                </div>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="row">
              <button className="btn ghost small" onClick={() => setView({ game: activeTable.game, tableId: null })}>← All {activeTable.game} tables</button>
              <span className="pill">{activeTable.game} · round {activeTable.round}</span>
            </div>
            <div style={{ height: 10 }} />
            <TableLayout
              table={activeTable}
              meId={me.id}
              onSit={(seat) => wrap(() => sitAt(activeTable.id, seat))}
            />
            <div style={{ height: 12 }} />
            {activeTable.game === "slots" && <SlotsView table={activeTable} refresh={refresh} />}
            {activeTable.game === "roulette" && <RouletteView table={activeTable} refresh={refresh} />}
            {activeTable.game === "craps" && <CrapsView table={activeTable} refresh={refresh} />}
            {activeTable.game === "blackjack" && <BlackjackView table={activeTable} meId={me.id} refresh={refresh} />}
            {activeTable.game === "poker" && <PokerView table={activeTable} meId={me.id} refresh={refresh} />}
            {activeTable.game === "baccarat" && <BaccaratView table={activeTable} refresh={refresh} />}
            {activeTable.game === "videopoker" && <VideoPokerView table={activeTable} meId={me.id} refresh={refresh} />}
            {activeTable.game === "keno" && <KenoView table={activeTable} refresh={refresh} />}
          </>
        )}
      </div>
    </>
  );
}
