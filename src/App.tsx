import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  authenticateLunemo,
  createGuestInvite,
  createParty,
  fetchState,
  getToken,
  joinParty,
  leaveParty,
  lunemoConfig,
  logout,
  openTable,
  redeemGuestInvite,
  setToken,
  sitAt,
  updatePartySettings,
  type GameState,
  type PartyMember,
  type SharedTable
} from "./api";
import { readLunemoCallback, startLunemoSignIn } from "./lunemo";
import { FloorPlan, ROOMS, type Room, type RoomPresence } from "./floorplan";
import { AnimatedNumber, Celebration, type Win } from "./flair";
import { GameStage } from "./games";
import "./games-repair.css";
import "./party-settings.css";

type Member = NonNullable<GameState["party"]>["members"][number];
type Party = NonNullable<GameState["party"]>;

const roomById = (id: string | null): Room => ROOMS.find((r) => r.id === id) ?? ROOMS[0];

const GAME_LABELS: Record<string, string> = {
  slots: "Slots",
  roulette: "Roulette",
  craps: "Craps",
  blackjack: "Blackjack",
  poker: "Poker",
  baccarat: "Baccarat",
  videopoker: "Video Poker",
  keno: "Keno"
};
const ALL_GAME_IDS = Object.keys(GAME_LABELS);

function inviteFromUrl(): string {
  try {
    return (new URLSearchParams(location.search).get("invite") || "")
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, "")
      .slice(0, 12);
  } catch {
    return "";
  }
}

const HERO_WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
const HERO_REDS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);

const polarPoint = (cx: number, cy: number, r: number, deg: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as const;
};

function heroSector(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number) {
  const [x0, y0] = polarPoint(cx, cy, r1, a0);
  const [x1, y1] = polarPoint(cx, cy, r1, a1);
  const [x2, y2] = polarPoint(cx, cy, r0, a1);
  const [x3, y3] = polarPoint(cx, cy, r0, a0);
  return `M ${x0} ${y0} A ${r1} ${r1} 0 0 1 ${x1} ${y1} L ${x2} ${y2} A ${r0} ${r0} 0 0 0 ${x3} ${y3} Z`;
}

function HeroArt() {
  const step = 360 / HERO_WHEEL.length;
  return (
    <svg className="hero-art-svg" viewBox="0 0 560 560" aria-hidden="true">
      <defs>
        <radialGradient id="heroTableGlow" cx="50%" cy="42%" r="62%">
          <stop offset="0%" stopColor="#1e6b53" stopOpacity="0.72" />
          <stop offset="58%" stopColor="#0b2d24" stopOpacity="0.5" />
          <stop offset="100%" stopColor="#050c0a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="heroGold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fff0c8" />
          <stop offset="45%" stopColor="#d5ad63" />
          <stop offset="100%" stopColor="#8e652d" />
        </linearGradient>
        <radialGradient id="heroGoldHub" cx="36%" cy="30%" r="76%">
          <stop offset="0%" stopColor="#fff4d6" />
          <stop offset="46%" stopColor="#d6ae66" />
          <stop offset="100%" stopColor="#77521f" />
        </radialGradient>
        <radialGradient id="heroGreen" cx="50%" cy="38%" r="70%">
          <stop offset="0%" stopColor="#1b634d" />
          <stop offset="100%" stopColor="#061913" />
        </radialGradient>
        <filter id="heroShadow" x="-30%" y="-30%" width="160%" height="170%">
          <feDropShadow dx="0" dy="16" stdDeviation="16" floodColor="#000000" floodOpacity="0.55" />
        </filter>
      </defs>

      <circle cx="280" cy="280" r="268" fill="url(#heroTableGlow)" />
      <circle cx="280" cy="280" r="262" fill="none" stroke="rgba(240,216,164,0.22)" strokeWidth="1" />
      <circle cx="280" cy="280" r="254" fill="none" stroke="rgba(240,216,164,0.1)" strokeDasharray="1 8" />

      {Array.from({ length: 72 }, (_, i) => (
        <line
          key={i}
          x1="280"
          y1={i % 6 === 0 ? 20 : 26}
          x2="280"
          y2={i % 6 === 0 ? 46 : 38}
          transform={`rotate(${i * 5} 280 280)`}
          stroke={i % 6 === 0 ? "rgba(240,216,164,0.62)" : "rgba(240,216,164,0.24)"}
          strokeWidth={i % 6 === 0 ? 1.3 : 0.8}
        />
      ))}

      {Array.from({ length: 8 }, (_, i) => {
        const [x, y] = polarPoint(280, 280, 238, i * 45 + 22.5);
        return <path key={i} d={`M ${x} ${y - 6} L ${x + 5} ${y} L ${x} ${y + 6} L ${x - 5} ${y} Z`} fill="url(#heroGold)" opacity="0.72" />;
      })}

      <g filter="url(#heroShadow)">
        <circle cx="280" cy="280" r="222" fill="#1a1008" stroke="rgba(240,216,164,0.5)" strokeWidth="2.2" />
        <circle cx="280" cy="280" r="214" fill="url(#heroGreen)" stroke="rgba(0,0,0,0.65)" strokeWidth="4" />
        <circle cx="280" cy="280" r="193" fill="none" stroke="rgba(240,216,164,0.36)" strokeWidth="1" />
        <circle cx="280" cy="280" r="181" fill="none" stroke="rgba(240,216,164,0.16)" strokeWidth="0.9" />
      </g>

      <g className="hero-wheel-rotor">
        {HERO_WHEEL.map((n, i) => {
          const a0 = i * step - step / 2;
          const mid = i * step;
          const color = n === 0 ? "green" : HERO_REDS.has(n) ? "red" : "black";
          const [tx, ty] = polarPoint(280, 280, 150, mid);
          return (
            <g key={n}>
              <path d={heroSector(280, 280, 116, 170, a0, a0 + step)} className={`hero-sector ${color}`} />
              <text x={tx} y={ty} textAnchor="middle" dominantBaseline="central" className="hero-sector-num">
                {n}
              </text>
            </g>
          );
        })}
        <circle cx="280" cy="280" r="170" fill="none" stroke="url(#heroGold)" strokeWidth="3.2" />
        <circle cx="280" cy="280" r="116" fill="none" stroke="url(#heroGold)" strokeWidth="2.2" />
        <circle cx="280" cy="280" r="108" fill="#092219" stroke="rgba(240,216,164,0.32)" />
        {Array.from({ length: 16 }, (_, i) => (
          <line key={i} x1="280" y1="280" x2={polarPoint(280, 280, 108, i * 22.5)[0]} y2={polarPoint(280, 280, 108, i * 22.5)[1]} stroke="rgba(240,216,164,0.14)" strokeWidth="0.9" />
        ))}
        <circle cx="280" cy="280" r="48" fill="url(#heroGoldHub)" stroke="#7e5724" strokeWidth="2" />
        <circle cx="280" cy="280" r="36" fill="none" stroke="rgba(66,42,12,0.35)" />
        <path d="M280 251 L286 274 L309 280 L286 286 L280 309 L274 286 L251 280 L274 274 Z" fill="#3f2a10" opacity="0.6" />
        <circle cx="280" cy="280" r="7" fill="#f8e6bd" stroke="#7e5724" />
      </g>

      <g className="hero-ball-orbit">
        <circle cx="280" cy="73" r="7.5" fill="#fff7e5" stroke="rgba(0,0,0,0.35)" strokeWidth="0.8" />
        <circle cx="278" cy="71" r="2.4" fill="#ffffff" opacity="0.85" />
      </g>
    </svg>
  );
}

function RoomGlyph({ id }: { id: string }) {
  return (
    <span className="room-glyph" aria-hidden="true">
      <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        {id === "slots" && (
          <>
            <rect x="5" y="6" width="22" height="20" rx="4" />
            <path d="M12.5 6v20M19.5 6v20M7.5 16h2M15 16h2M22.5 16h2" />
          </>
        )}
        {id === "roulette" && (
          <>
            <circle cx="16" cy="16" r="11" />
            <circle cx="16" cy="16" r="2.8" />
            <path d="M16 5v4M16 23v4M5 16h4M23 16h4M8.2 8.2l2.8 2.8M21 21l2.8 2.8M23.8 8.2L21 11M11 21l-2.8 2.8" />
          </>
        )}
        {id === "craps" && (
          <>
            <rect x="5" y="7" width="12" height="12" rx="3" transform="rotate(-8 11 13)" />
            <rect x="15" y="13" width="12" height="12" rx="3" transform="rotate(8 21 19)" />
            <circle cx="9" cy="11" r="1" fill="currentColor" stroke="none" />
            <circle cx="13" cy="15" r="1" fill="currentColor" stroke="none" />
            <circle cx="19" cy="17" r="1" fill="currentColor" stroke="none" />
            <circle cx="23" cy="21" r="1" fill="currentColor" stroke="none" />
          </>
        )}
        {id === "blackjack" && (
          <>
            <rect x="5" y="9" width="12" height="17" rx="2" transform="rotate(-10 11 17.5)" />
            <rect x="13" y="6" width="13" height="18" rx="2" transform="rotate(7 19.5 15)" />
            <path d="M18 11.5l1.7 3.2 1.7-3.2M18 18h3.4" transform="rotate(7 19.5 15)" />
          </>
        )}
        {id === "poker" && (
          <>
            <path d="M16 4c3 5 8 7 8 12a5 5 0 0 1-8 4 5 5 0 0 1-8-4c0-5 5-7 8-12Z" />
            <path d="M16 20v7M12 27h8" />
          </>
        )}
        {id === "baccarat" && (
          <>
            <rect x="4" y="9" width="10" height="14" rx="2" transform="rotate(-14 9 16)" />
            <rect x="11" y="8" width="10" height="14" rx="2" />
            <rect x="18" y="9" width="10" height="14" rx="2" transform="rotate(14 23 16)" />
          </>
        )}
        {id === "videopoker" && (
          <>
            <rect x="7" y="5" width="18" height="22" rx="3" />
            <path d="M16 20s-4.5-2.7-4.5-6a2.7 2.7 0 0 1 4.5-2 2.7 2.7 0 0 1 4.5 2c0 3.3-4.5 6-4.5 6Z" />
          </>
        )}
        {id === "keno" && (
          <>
            <rect x="4" y="4" width="24" height="24" rx="5" />
            {[10, 16, 22].flatMap((x) => [10, 16, 22].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.4" fill="currentColor" stroke="none" />))}
          </>
        )}
      </svg>
    </span>
  );
}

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
        setError("Your session has ended. Sign in with Lunemo or enter a new invite code.");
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
        <div className="brand-copy">
          <h1>Casino Sim</h1>
          <p>Las Vegas · Private Floor</p>
        </div>
      </div>
      <div className="topbar-actions">
        {me ? (
          <>
            {party && (
              <span className="tag tag-party">
                <i className="tag-dot" />Party <b>{party.code}</b>
              </span>
            )}
            {me.isGuest && (
              <span className="tag tag-guest">
                <i className="tag-dot" />Guest
              </span>
            )}
            <span className="tag tag-chips">
              <i className="chip-glyph" aria-hidden="true" />
              <b>
                <AnimatedNumber value={me.chips} />
              </b>
              <span>chips</span>
            </span>
            <span className="who">
              <Avatar m={me} />
              <span className="who-name">{me.name}</span>
            </span>
            {onSignOut && (
              <button className="btn ghost small" onClick={onSignOut}>
                Sign out
              </button>
            )}
          </>
        ) : (
          <span className="tag tag-invite">
            <i className="tag-dot" />By invitation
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
  presence,
  games
}: {
  selected: string;
  onSelect: (id: string) => void;
  signedIn: boolean;
  onEnter: () => void;
  counts?: Record<string, number>;
  presence?: Record<string, RoomPresence>;
  games?: string[] | null;
}) {
  const room = roomById(selected);
  const roomOpen = !games || games.includes(room.id);
  const here = presence?.[room.id];
  const found = here && here.members.length ? null : Object.entries(presence || {}).find(([, v]) => v.members.length > 0);
  const where = here && here.members.length ? { room, data: here } : found ? { room: roomById(found[0]), data: found[1] } : null;
  return (
    <section className="floor-section" id="the-floor">
      <div className="section-head">
        <div className="section-title">
          <span className="section-crest">I</span>
          <div>
            <span className="eyebrow">The house floor</span>
            <h2>The Floor</h2>
          </div>
        </div>
        <p className="muted">Eight rooms, one roof. Choose a room on the plan. The gold line marks your table.</p>
      </div>
      <div className="floor-frame">
        <FloorPlan
          active={room.id}
          onPick={onSelect}
          tables={counts}
          presence={presence}
          disabled={games ? ROOMS.filter((r) => !games.includes(r.id)).map((r) => r.id) : []}
        />
        <div className="floor-list">
          {ROOMS.map((r) => {
            const open = !games || games.includes(r.id);
            return (
              <button
                key={r.id}
                className={`${r.id === room.id ? "is-active" : ""}${open ? "" : " is-closed"}`}
                onClick={() => onSelect(r.id)}
                aria-pressed={r.id === room.id}
                disabled={!open}
                title={open ? undefined : "Not open in this party"}
              >
                {r.name}
                <span>{r.numeral}</span>
              </button>
            );
          })}
        </div>
        <div className="floor-readout">
          <div className="readout-main">
            <RoomGlyph id={room.id} />
            <div className="readout-copy">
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
          </div>
          <div className="readout-actions">
            <span className="stakes">{roomOpen ? room.stakes : "Closed in this party"}</span>
            <button className="btn btn-enter" onClick={onEnter} disabled={!roomOpen}>
              <span>{!roomOpen ? "Not open in this party" : signedIn ? "Enter the room" : "Sign in to play"}</span>
              <b aria-hidden="true">→</b>
            </button>
          </div>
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
  meId,
  isGuest,
  busy,
  onCreate,
  onJoin,
  onLeave,
  onCreateInvite,
  onSaveSettings
}: {
  party: Party | null;
  meId: string;
  isGuest: boolean;
  busy: boolean;
  onCreate: () => void;
  onJoin: (code: string) => void;
  onLeave: () => void;
  onCreateInvite: () => void;
  onSaveSettings: (startingChips: number, games: string[]) => void;
}) {
  const [code, setCode] = useState("");
  const [copied, setCopied] = useState(false);
  const isHost = !!party && party.hostId === meId;
  const guestInvite = party?.guestInvite ?? null;
  const [chipsInput, setChipsInput] = useState(String(party?.startingChips ?? 10000));
  const [gameDraft, setGameDraft] = useState<string[]>(party?.games ?? ALL_GAME_IDS);
  const gamesKey = (party?.games ?? ALL_GAME_IDS).join(",");
  useEffect(() => {
    setChipsInput(String(party?.startingChips ?? 10000));
    setGameDraft(party?.games ?? ALL_GAME_IDS);
  }, [party?.id, party?.startingChips, gamesKey]);
  const chipNum = Math.floor(Number(chipsInput));
  const chipsValid = Number.isFinite(chipNum) && chipNum >= 100 && chipNum <= 1000000;

  const copyInvite = async () => {
    if (!guestInvite) return;
    try {
      await navigator.clipboard.writeText(guestInvite.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const expiryLabel = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "soon";
    return d.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  };

  const leave = () => {
    if (isHost && !window.confirm("Dissolve this party? Guests will lose access right away.")) return;
    onLeave();
  };

  return (
    <section className="panel party-panel">
      <div className="panel-head">
        <div>
          <span className="eyebrow">Six letters</span>
          <h3>Your party</h3>
        </div>
        {party && <span className="panel-badge"><i className="live-dot" />Open</span>}
      </div>
      {!party ? (
        isGuest ? (
          <p className="sub">Guest access only works inside an active party. Ask your host for a new invite code.</p>
        ) : (
          <>
            <p className="sub">Open a party and your friends take the seats beside you.</p>
            <div className="party-form">
              <input
                placeholder="PARTY CODE"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                maxLength={8}
                aria-label="Party code"
              />
              <button className="btn ghost small" onClick={() => onJoin(code)} disabled={busy || !code}>
                Join
              </button>
            </div>
            <button className="btn small party-create" onClick={onCreate} disabled={busy}>
              Create a new party
            </button>
          </>
        )
      ) : (
        <>
          <div className="party-code-row">
            <div className="party-code-box">
              <span className="mini-label">Party code</span>
              <span className="code">{party.code}</span>
            </div>
            <button
              className={`btn ghost small${isHost ? " btn-dissolve" : ""}`}
              onClick={leave}
              disabled={busy}
              title={isHost ? "Dissolve this party and remove every guest" : undefined}
            >
              {isHost ? "Dissolve" : "Leave"}
            </button>
          </div>
          <div className="members">
            {party.members.map((m: Member) => (
              <span className="member" key={m.id}>
                <Avatar m={m} />
                <b>{m.name}</b>
                {m.id === party.hostId ? (
                  <span className="member-role">Host</span>
                ) : m.isGuest ? (
                  <span className="member-role guest">Guest</span>
                ) : null}
                <span className="member-chips">{m.chips.toLocaleString()}</span>
              </span>
            ))}
          </div>
          {isHost && (
            <div className="party-settings">
              <div className="guest-invite-head">
                <div>
                  <span className="mini-label">Party rules</span>
                  <strong>Starting money &amp; games</strong>
                </div>
                <span className="invite-badge">Host</span>
              </div>
              <label className="party-setting-field" htmlFor="party-starting-chips">
                <span>Starting money</span>
                <div className="party-chips-input">
                  <input
                    id="party-starting-chips"
                    type="number"
                    min={100}
                    max={1000000}
                    step={100}
                    value={chipsInput}
                    onChange={(e) => setChipsInput(e.target.value)}
                    disabled={busy}
                  />
                  <span>chips each</span>
                </div>
              </label>
              <div className="party-game-grid" role="group" aria-label="Games open in this party">
                {ALL_GAME_IDS.map((g) => {
                  const on = gameDraft.includes(g);
                  return (
                    <button
                      key={g}
                      type="button"
                      className={`party-game-toggle${on ? " is-on" : ""}`}
                      aria-pressed={on}
                      onClick={() =>
                        setGameDraft((cur) => (cur.includes(g) ? cur.filter((x) => x !== g) : [...cur, g]))
                      }
                      disabled={busy}
                    >
                      {GAME_LABELS[g]}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                className="btn small guest-invite-create"
                onClick={() => onSaveSettings(chipNum, gameDraft)}
                disabled={busy || !chipsValid || !gameDraft.length}
              >
                Save party rules
              </button>
              <p className="invite-hint">
                Starting money applies to every member when saved. Only selected games open in this party.
              </p>
            </div>
          )}
          {!isGuest && (
            <div className="guest-invite-box">
              <div className="guest-invite-head">
                <div>
                  <span className="mini-label">Guest invite</span>
                  <strong>Invite someone without Lunemo</strong>
                </div>
                {guestInvite && <span className="invite-badge">One use</span>}
              </div>
              {guestInvite ? (
                <>
                  <div className="invite-code-row">
                    <code className="invite-code">{guestInvite.code}</code>
                    <button type="button" className="btn ghost small" onClick={copyInvite}>
                      {copied ? "Copied" : "Copy"}
                    </button>
                  </div>
                  <p className="invite-hint">Single use · Expires {expiryLabel(guestInvite.expiresAt)}</p>
                  <button type="button" className="invite-refresh" onClick={onCreateInvite} disabled={busy}>
                    Generate a new code
                  </button>
                </>
              ) : (
                <>
                  <p className="invite-hint">Create a one-time code for a guest. The code works once, then closes.</p>
                  <button type="button" className="btn small guest-invite-create" onClick={onCreateInvite} disabled={busy}>
                    Create invite code
                  </button>
                </>
              )}
            </div>
          )}
          {isGuest && (
            <p className="guest-note">You joined with a one-time invite. If the party is dissolved, your guest access ends.</p>
          )}
        </>
      )}
    </section>
  );
}

function ActivityPanel({ ledger }: { ledger: GameState["ledger"] }) {
  return (
    <section className="panel activity-panel">
      <div className="panel-head">
        <div>
          <span className="eyebrow">Tonight</span>
          <h3>The book</h3>
        </div>
        <span className="panel-ornament" aria-hidden="true">✦</span>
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
  const [showGuest, setShowGuest] = useState(() => Boolean(inviteFromUrl()));
  const [inviteCode, setInviteCode] = useState(() => inviteFromUrl());
  const [guestName, setGuestName] = useState("");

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

  const partyGames = state?.party?.games ?? null;
  const partyGamesKey = partyGames ? partyGames.join(",") : "";
  useEffect(() => {
    if (!partyGames || !partyGames.length) return;
    if (!partyGames.includes(selected)) setSelected(partyGames[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.party?.id, partyGamesKey]);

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
        entry.members.push({ name: p.name, picture: p.picture || undefined, seat: s.seat, mine: p.id === me?.id });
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
    if (state?.party?.games && !state.party.games.includes(id)) {
      setError("That game is not open in this party.");
      return;
    }
    wrap(async () => {
      const r = await openTable(id);
      if (r?.tableId) {
        setRoom(id);
        setTableId(r.tableId);
      }
    });
  };

  const redeemGuest = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await redeemGuestInvite({ code: inviteCode, name: guestName });
      setToken(r.token);
      history.replaceState({}, "", location.pathname);
      setInviteCode("");
      setGuestName("");
      setShowGuest(false);
      await refresh();
    } catch (err: any) {
      setError(err?.message || "Could not join that party.");
    } finally {
      setBusy(false);
    }
  };

  if (loading || (busy && !me)) {
    return (
      <div className="loading">
        <div className="loading-inner">
          <div className="monogram">CS</div>
          <span className="eyebrow">Casino Sim</span>
          <h1>Opening the floor…</h1>
          <span className="loading-bar" aria-hidden="true"><i /></span>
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
            <div className="hero-copy">
              <span className="eyebrow hero-kicker">
                <i className="live-dot gold" /> Las Vegas · Private floor · MMXXVI
              </span>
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
                <button className="btn btn-hero" onClick={signIn} disabled={!cfg?.enabled}>
                  <span>Continue with Lunemo</span>
                  <b aria-hidden="true">→</b>
                </button>
                <a className="hero-link" href="#the-floor">
                  Tour the floor <span aria-hidden="true">↓</span>
                </a>
              </div>
              <div className={`guest-entry${showGuest ? " is-open" : ""}`}>
                <button
                  type="button"
                  className="guest-entry-toggle"
                  onClick={() => setShowGuest((v) => !v)}
                  aria-expanded={showGuest}
                  aria-controls="guest-invite-form"
                >
                  <i className="guest-entry-dot" aria-hidden="true" />
                  Have an invite code?
                  <b>{showGuest ? "Hide" : "Enter as guest"}</b>
                </button>
                {showGuest && (
                  <form className="guest-form" id="guest-invite-form" onSubmit={redeemGuest}>
                    <div className="guest-form-field">
                      <label htmlFor="guest-invite-code">Invite code</label>
                      <input
                        id="guest-invite-code"
                        value={inviteCode}
                        onChange={(e) =>
                          setInviteCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 12))
                        }
                        placeholder="XXXX-XXXX"
                        autoComplete="off"
                        spellCheck={false}
                        maxLength={12}
                        required
                        disabled={busy}
                      />
                    </div>
                    <div className="guest-form-field">
                      <label htmlFor="guest-name">Guest name</label>
                      <input
                        id="guest-name"
                        value={guestName}
                        onChange={(e) => setGuestName(e.target.value)}
                        placeholder="Name at the table"
                        autoComplete="given-name"
                        maxLength={24}
                        required
                        disabled={busy}
                      />
                    </div>
                    <button
                      type="submit"
                      className="btn small guest-form-submit"
                      disabled={
                        busy ||
                        inviteCode.replace(/[^A-Z0-9]/g, "").length < 8 ||
                        guestName.trim().length < 2
                      }
                    >
                      {busy ? "Joining…" : "Join party"} <b aria-hidden="true">→</b>
                    </button>
                  </form>
                )}
              </div>
              {error && <p className="error">{error}</p>}
              <div className="hero-stats">
                <div className="hero-stat">
                  <b>08</b>
                  <span>Rooms under one roof</span>
                </div>
                <div className="hero-stat">
                  <b>01</b>
                  <span>Shared wheel &amp; dice</span>
                </div>
                <div className="hero-stat">
                  <b>10K</b>
                  <span>Welcome chips on us</span>
                </div>
              </div>
              <p className="fine">OAuth 2.0 · PKCE · no password reaches this app</p>
            </div>

            <div className="hero-stack">
              <div className="hero-art">
                <HeroArt />
                <span className="hero-ribbon">Private floor · Est. MMXXVI</span>
                <div className="hero-float hero-float-a">
                  <span>Tonight</span>
                  <b>Eight rooms open</b>
                </div>
                <div className="hero-float hero-float-b">
                  <i className="live-dot" />
                  <span>Table open</span>
                  <b>Roulette</b>
                </div>
              </div>
              <aside className="house-card">
                <div className="house-card-head">
                  <span className="eyebrow">The house</span>
                  <span className="house-mark" aria-hidden="true">✦</span>
                </div>
                <div className="house-list">
                  <div>
                    <span className="house-num">01</span>
                    <div>
                      <strong>Eight rooms</strong>
                      <p>From the slot gallery to the keno lounge, all on one floor.</p>
                    </div>
                  </div>
                  <div>
                    <span className="house-num">02</span>
                    <div>
                      <strong>Shared felt</strong>
                      <p>One wheel, one pair of dice, one dealer — your party plays the same round.</p>
                    </div>
                  </div>
                  <div>
                    <span className="house-num">03</span>
                    <div>
                      <strong>A private party</strong>
                      <p>Six letters, shared once. Your friends take the seats beside you.</p>
                    </div>
                  </div>
                </div>
              </aside>
            </div>
          </section>

          <FloorSection selected={selected} onSelect={setSelected} signedIn={false} onEnter={() => openRoom(selected)} />

          <section className="notes">
            <article className="note-card">
              <span className="numeral">II</span>
              <h3>Shared tables</h3>
              <p>
                Roulette and craps play one round for the whole room. Blackjack, poker and baccarat keep the dealer
                common and your hand private. Slots line up machine next to machine.
              </p>
            </article>
            <article className="note-card">
              <span className="numeral">III</span>
              <h3>Parties</h3>
              <p>
                Step into any room — the table is already set. Share the six-letter party code, or invite someone
                without Lunemo with a single-use code. Friends take the seats beside you, and everything refreshes
                for the whole table.
              </p>
            </article>
            <article className="note-card">
              <span className="numeral">IV</span>
              <h3>One account</h3>
              <p>
                Lunemo supplies an opaque account id and a public profile. No password, no email, nothing else crosses
                the wire. Friends without Lunemo can enter with a one-time guest invite. The host chooses the starting
                stack and open rooms.
              </p>
            </article>
          </section>

          <footer className="site-foot">
            <span className="site-foot-brand">
              <b>CS</b>Casino Sim · Las Vegas
            </span>
            <span>Play money only · Starting stacks set by the host</span>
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
                className="link back-link"
                onClick={() => {
                  setTableId(null);
                }}
              >
                <span aria-hidden="true">←</span> Back to the room
              </button>
              <div className="room-head-row">
                <div className="room-head-copy">
                  <span className="eyebrow">
                    Room {roomById(activeTable.game).numeral} · {roomById(activeTable.game).note}
                  </span>
                  <h2>{roomById(activeTable.game).name}</h2>
                  <p className="lede">{roomById(activeTable.game).blurb}</p>
                </div>
                <div className="room-facts">
                  <span className="fact-pill">
                    <i className="live-dot" /> Live table
                  </span>
                  <span className="fact-pill">
                    Round <b>{activeTable.round}</b>
                  </span>
                  <span className="fact-pill">
                    <b>{activeTable.seats.filter((s) => s.player).length}</b> / {activeTable.seats.length} seated
                  </span>
                </div>
              </div>
            </div>
            <div className="game-stack">
              <GameStage table={activeTable} meId={me.id} refresh={refresh} />
            </div>
          </>
        ) : room ? (
          <>
            <div className="room-head">
              <button
                className="link back-link"
                onClick={() => {
                  setRoom(null);
                  setTableId(null);
                }}
              >
                <span aria-hidden="true">←</span> The floor
              </button>
              <div className="room-head-row">
                <div className="room-head-copy">
                  <span className="eyebrow">
                    Room {roomById(room).numeral} · {roomById(room).note}
                  </span>
                  <h2>{roomById(room).name}</h2>
                  <p className="lede">{roomById(room).blurb}</p>
                </div>
              </div>
              <p className="room-wait">
                <span className="spinner" aria-hidden="true" /> Taking your seat at the {roomById(room).name.toLowerCase()} table…
              </p>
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
              games={partyGames}
            />
            <aside className="rail">
              <PartyPanel
                party={state?.party ?? null}
                meId={me.id}
                isGuest={!!me.isGuest}
                busy={busy}
                onCreate={() => wrap(createParty)}
                onJoin={(code) => wrap(() => joinParty(code))}
                onLeave={() => wrap(leaveParty)}
                onCreateInvite={() => wrap(createGuestInvite)}
                onSaveSettings={(startingChips, games) =>
                  wrap(() => updatePartySettings({ startingChips, games }))
                }
              />
              <ActivityPanel ledger={state?.ledger || []} />
            </aside>
          </section>
        )}
      </main>
    </>
  );
}
