import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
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
import { GameStage } from "./games";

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
  const found = here && here.members.length ? null : Object.entries(presence || {}).find(([, v]) => v.members.length > 0);
  const where = here && here.members.length ? { room, data: here } : found ? { room: roomById(found[0]), data: found[1] } : null;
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
          {where && (
            <p className="party-here">
              <span className="party-here-dot" />
              <span>
                Your party is{" "}
                {where.data.table ? (
                  <>
                    at table <b>{where.data.table}</b>
                  </>
                ) : (
                  "in this room"
                )}
                {where.room.id !== room.id ? ` · ${where.room.name}` : ""}{" "}
                · {where.data.members.map((m) => (m.mine ? "you" : m.name.split(" ")[0])).join(", ")}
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
            <text x={x} y={y < cy - 30 ? y - 26 : y + 36} textAnchor="middle" className="tbl-seat-name" fill={isFriend ? "#e2c894" : undefined}>
              {s.player ? (isMe ? "you" : s.player.name.split(" ")[0]) : `seat ${i + 1}`}
            </text>
          </g>
        );
      })}
    </svg>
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
    if (/push/i.test(state?.ledger?.[0]?.note || "")) return;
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
              <GameStage table={activeTable} meId={me.id} refresh={refresh} />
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
