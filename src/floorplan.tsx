/** One continuous carpet, divided into areas. Areas are to scale, labelled, and clickable. */

export type Room = {
  id: string;
  numeral: string;
  name: string;
  note: string;
  blurb: string;
  stakes: string;
};

export type RoomPresence = {
  table?: string;
  members: { name: string; picture?: string; seat?: number; mine?: boolean }[];
};

export const ROOMS: Room[] = [
  {
    id: "slots",
    numeral: "I",
    name: "Slots",
    note: "The gallery",
    blurb: "Two rows of machines along the north wall. Six to a table, reels side by side, so your party watches every spin.",
    stakes: "5 – 500 a spin"
  },
  {
    id: "roulette",
    numeral: "II",
    name: "Roulette",
    note: "European wheel",
    blurb: "A single wheel under the chandelier. Every bet on the felt rides the same spin, and the number lands for the whole room.",
    stakes: "5 – 500 a bet"
  },
  {
    id: "craps",
    numeral: "III",
    name: "Craps",
    note: "One pair of dice",
    blurb: "The loudest corner of the floor. Pass-line players share the throw, the point, and the noise when it hits.",
    stakes: "5 – 500 on the line"
  },
  {
    id: "blackjack",
    numeral: "IV",
    name: "Blackjack",
    note: "Same dealer, all night",
    blurb: "Three tables, one dealer. Your hand stays yours; the table, the shoe and the count belong to everyone seated.",
    stakes: "25 – 500 a hand"
  },
  {
    id: "poker",
    numeral: "V",
    name: "Texas Hold'em",
    note: "The card room",
    blurb: "Two tables behind the brass rail. A shared board, private hole cards, and a showdown the whole party can follow.",
    stakes: "25 – 500 an ante"
  },
  {
    id: "baccarat",
    numeral: "VI",
    name: "Baccarat",
    note: "The salon",
    blurb: "Player against banker, dealt from a single shoe. Take a side, watch the squeeze, and let the salon keep its manners.",
    stakes: "25 – 500 a coup"
  },
  {
    id: "videopoker",
    numeral: "VII",
    name: "Video Poker",
    note: "The bar",
    blurb: "Jacks or better along the counter. Hold what you like, draw once, and let the rest of the party see the hand.",
    stakes: "5 – 500 a draw"
  },
  {
    id: "keno",
    numeral: "VIII",
    name: "Keno",
    note: "The lounge",
    blurb: "Pick five numbers and wait for the board. The slowest room in the house, and the only one worth a cigarette.",
    stakes: "5 – 100 a ticket"
  }
];

type Box = { x: number; y: number; w: number; h: number };

const inset = (b: Box, n: number): Box => ({ x: b.x + n, y: b.y + n, w: b.w - n * 2, h: b.h - n * 2 });

/** The eight areas tile the floor exactly: no gaps, one room from wall to wall. */
const BOX: Record<string, Box> = {
  slots: { x: 22, y: 24, w: 388, h: 242 },
  roulette: { x: 410, y: 24, w: 332, h: 242 },
  craps: { x: 742, y: 24, w: 436, h: 242 },
  blackjack: { x: 22, y: 266, w: 388, h: 226 },
  baccarat: { x: 410, y: 266, w: 332, h: 226 },
  poker: { x: 742, y: 266, w: 436, h: 226 },
  videopoker: { x: 22, y: 492, w: 720, h: 244 },
  keno: { x: 742, y: 492, w: 436, h: 244 }
};

function SlotsDecor({ b }: { b: Box }) {
  const machines = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 7; col++) {
      const x = b.x + 22 + col * 45;
      const y = b.y + 36 + row * 36;
      machines.push(
        <g key={`${row}-${col}`}>
          <rect x={x} y={y} width={34} height={24} rx={1} className="fp-object" />
          <circle cx={x + 11} cy={y + 12} r={4} className="fp-object-detail" />
          <circle cx={x + 22} cy={y + 12} r={2} className="fp-object-dot" />
        </g>
      );
    }
  }
  return <g>{machines}</g>;
}

function RouletteDecor({ b }: { b: Box }) {
  const cx = b.x + b.w / 2;
  const cy = b.y + 104;
  return (
    <g>
      <ellipse cx={cx} cy={cy} rx={96} ry={48} className="fp-table" />
      <ellipse cx={cx} cy={cy} rx={72} ry={34} className="fp-table-inner" />
      <circle cx={cx} cy={cy} r={17} className="fp-wheel" />
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2;
        return (
          <line
            key={i}
            x1={cx + Math.cos(a) * 7}
            y1={cy + Math.sin(a) * 7}
            x2={cx + Math.cos(a) * 15}
            y2={cy + Math.sin(a) * 15}
            className="fp-object-detail"
          />
        );
      })}
    </g>
  );
}

function CrapsDecor({ b }: { b: Box }) {
  const cx = b.x + b.w / 2;
  const cy = b.y + 104;
  return (
    <g>
      <ellipse cx={cx} cy={cy} rx={128} ry={52} className="fp-table" />
      <ellipse cx={cx} cy={cy} rx={100} ry={36} className="fp-table-inner" />
      {[-1, 1].map((s) => (
        <g key={s}>
          <rect x={cx + s * 26 - 11} y={cy - 11} width={22} height={22} rx={3} className="fp-die" />
          <circle cx={cx + s * 26 - 4} cy={cy - 4} r={1.6} className="fp-object-dot" />
          <circle cx={cx + s * 26 + 4} cy={cy + 4} r={1.6} className="fp-object-dot" />
        </g>
      ))}
    </g>
  );
}

function BlackjackDecor({ b }: { b: Box }) {
  return (
    <g>
      {[0, 1, 2].map((i) => {
        const cx = b.x + 70 + i * 100;
        const cy = b.y + 92;
        return (
          <g key={i}>
            <ellipse cx={cx} cy={cy} rx={48} ry={31} className="fp-table" />
            <ellipse cx={cx} cy={cy} rx={36} ry={23} className="fp-table-inner" />
            <rect x={cx - 16} y={cy - 22} width={12} height={17} rx={1} className="fp-card" transform={`rotate(-9 ${cx - 10} ${cy - 14})`} />
            <rect x={cx - 2} y={cy - 24} width={12} height={17} rx={1} className="fp-card" transform={`rotate(7 ${cx + 4} ${cy - 16})`} />
            <path d={`M ${cx - 48} ${cy + 31} A 48 31 0 0 0 ${cx + 48} ${cy + 31}`} className="fp-table-inner" fill="none" />
          </g>
        );
      })}
    </g>
  );
}

function BaccaratDecor({ b }: { b: Box }) {
  const cx = b.x + b.w / 2;
  const cy = b.y + 92;
  return (
    <g>
      <ellipse cx={cx} cy={cy} rx={118} ry={52} className="fp-table" />
      <ellipse cx={cx} cy={cy} rx={90} ry={36} className="fp-table-inner" />
      <rect x={cx - 30} y={cy - 12} width={16} height={23} rx={1} className="fp-card" transform={`rotate(-8 ${cx - 22} ${cy})`} />
      <rect x={cx - 8} y={cy - 14} width={16} height={23} rx={1} className="fp-card" />
      <rect x={cx + 14} y={cy - 12} width={16} height={23} rx={1} className="fp-card" transform={`rotate(8 ${cx + 22} ${cy})`} />
    </g>
  );
}

function PokerDecor({ b }: { b: Box }) {
  return (
    <g>
      {[0, 1].map((i) => {
        const cx = b.x + 120 + i * 180;
        const cy = b.y + 92;
        return (
          <g key={i}>
            <ellipse cx={cx} cy={cy} rx={68} ry={38} className="fp-table" />
            <ellipse cx={cx} cy={cy} rx={46} ry={24} className="fp-table-inner" />
            {[-26, -9, 9, 26].map((dx, j) => (
              <rect
                key={j}
                x={cx + dx - 5}
                y={cy - 8}
                width={10}
                height={15}
                rx={1}
                className="fp-card"
                transform={`rotate(${dx * 0.4} ${cx + dx} ${cy})`}
              />
            ))}
          </g>
        );
      })}
    </g>
  );
}

function VideoPokerDecor({ b }: { b: Box }) {
  return (
    <g>
      <rect x={b.x + 24} y={b.y + 16} width={b.w - 48} height={3} className="fp-shelf" />
      {Array.from({ length: 15 }, (_, i) => (
        <g key={`b${i}`}>
          <rect x={b.x + 36 + i * 45} y={b.y + 4} width={6} height={13} rx={2} className="fp-bottle" />
          <rect x={b.x + 38 + i * 45} y={b.y + 1} width={2} height={5} className="fp-bottle-neck" />
        </g>
      ))}
      {Array.from({ length: 9 }, (_, i) => (
        <g key={i}>
          <rect x={b.x + 26 + i * 72} y={b.y + 40} width={46} height={28} rx={1} className="fp-object" />
          <rect x={b.x + 32 + i * 72} y={b.y + 46} width={34} height={16} rx={1} className="fp-object-detail" />
        </g>
      ))}
      <rect x={b.x + 26} y={b.y + 122} width={b.w - 52} height={10} className="fp-counter" />
      {Array.from({ length: 9 }, (_, i) => (
        <circle key={i} cx={b.x + 52 + i * 76} cy={b.y + 152} r={7} className="fp-stool" />
      ))}
    </g>
  );
}

function KenoDecor({ b }: { b: Box }) {
  const cx = b.x + b.w / 2;
  const cy = b.y + 104;
  return (
    <g>
      <circle cx={cx} cy={cy} r={72} className="fp-table" />
      <circle cx={cx} cy={cy} r={50} className="fp-table-inner" />
      {Array.from({ length: 20 }, (_, i) => {
        const a = (i / 20) * Math.PI * 2 - Math.PI / 2;
        return (
          <circle
            key={i}
            cx={cx + Math.cos(a) * 61}
            cy={cy + Math.sin(a) * 61}
            r={2.4}
            className={i % 4 === 0 ? "fp-object-dot-lit" : "fp-object-dot"}
          />
        );
      })}
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
        return <circle key={`s${i}`} cx={cx + Math.cos(a) * 94} cy={cy + Math.sin(a) * 94} r={6} className="fp-stool" />;
      })}
    </g>
  );
}

function Decor({ id, b }: { id: string; b: Box }) {
  switch (id) {
    case "slots":
      return <SlotsDecor b={b} />;
    case "roulette":
      return <RouletteDecor b={b} />;
    case "craps":
      return <CrapsDecor b={b} />;
    case "blackjack":
      return <BlackjackDecor b={b} />;
    case "baccarat":
      return <BaccaratDecor b={b} />;
    case "poker":
      return <PokerDecor b={b} />;
    case "videopoker":
      return <VideoPokerDecor b={b} />;
    case "keno":
      return <KenoDecor b={b} />;
    default:
      return null;
  }
}

function seatSpots(roomId: string, b: Box, count: number) {
  const cx = b.x + b.w / 2;
  const cy = b.y + (roomId === "keno" ? 104 : 92);
  if (roomId === "slots" || roomId === "videopoker") {
    return Array.from({ length: count }, (_, i) => ({
      x: b.x + 42 + (i % 7) * 44,
      y: b.y + (roomId === "slots" ? 190 : 152)
    }));
  }
  if (roomId === "blackjack") {
    return Array.from({ length: count }, (_, i) => ({
      x: b.x + 70 + (i % 3) * 100 + (i % 2 ? 22 : -22),
      y: b.y + 120
    }));
  }
  if (roomId === "poker") {
    return Array.from({ length: count }, (_, i) => ({
      x: b.x + 120 + (i % 2) * 180 + (i % 2 ? 36 : -36),
      y: b.y + 120
    }));
  }
  const rx = roomId === "keno" ? 64 : 74;
  const ry = roomId === "keno" ? 40 : 34;
  return Array.from({ length: count }, (_, i) => {
    const a = Math.PI * (0.16 + 0.68 * (count === 1 ? 0.5 : i / (count - 1)));
    return { x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry + 18 };
  });
}

function SeatAvatar({ x, y, person, id }: { x: number; y: number; person: RoomPresence["members"][number]; id: string }) {
  const r = 11;
  const initial = (person.name || "?").slice(0, 1).toUpperCase();
  return (
    <g>
      <title>{`${person.name}${person.mine ? " (you)" : ""}`}</title>
      <defs>
        <clipPath id={id}>
          <circle cx={x} cy={y} r={r - 1.5} />
        </clipPath>
      </defs>
      <circle cx={x} cy={y} r={r + 2} className={`fp-seat-ring${person.mine ? " mine" : ""}`} />
      {person.picture ? (
        <image
          href={person.picture}
          x={x - r + 1.5}
          y={y - r + 1.5}
          width={(r - 1.5) * 2}
          height={(r - 1.5) * 2}
          preserveAspectRatio="xMidYMid slice"
          clipPath={`url(#${id})`}
        />
      ) : (
        <>
          <circle cx={x} cy={y} r={r - 1.5} className="fp-seat-fallback" />
          <text x={x} y={y + 3.6} textAnchor="middle" className="fp-seat-initial">
            {initial}
          </text>
        </>
      )}
    </g>
  );
}

/** The party marker: a brass pill that names the table in full. */
function Presence({ b, people, table }: { b: Box; people: RoomPresence["members"]; table?: string }) {
  const shown = people.slice(0, 3);
  const extra = people.length - shown.length;
  const label = table ? `TABLE ${table}` : `${people.length} HERE`;
  const chipStep = 32;
  const chipsW = shown.length * chipStep + (extra > 0 ? 26 : 0);
  const width = 16 + chipsW + 10 + label.length * 12.8 + 16;
  const x = b.x + b.w - 14 - width;
  const y = b.y + 6;
  const names = people.map((p) => (p.mine ? `${p.name} (you)` : p.name)).join(", ");
  return (
    <g className="fp-presence">
      <title>{`${names}${table ? ` · table ${table}` : ""}`}</title>
      <rect x={x} y={y} width={width} height={52} rx={3} className="fp-presence-pill" />
      {shown.map((p, i) => (
        <g key={i}>
          <circle cx={x + 16 + 15 + i * chipStep} cy={y + 26} r={15} className="fp-presence-dot" />
          <text x={x + 16 + 15 + i * chipStep} y={y + 31} textAnchor="middle" className="fp-presence-initial">
            {(p.name || "?").slice(0, 1).toUpperCase()}
          </text>
        </g>
      ))}
      {extra > 0 && (
        <text x={x + 16 + 15 + shown.length * chipStep} y={y + 31} textAnchor="middle" className="fp-presence-more">
          +{extra}
        </text>
      )}
      <text x={x + 16 + chipsW + 10} y={y + 33} className="fp-presence-table">
        {label}
      </text>
    </g>
  );
}

export function FloorPlan({
  active,
  onPick,
  tables,
  presence,
  disabled
}: {
  active: string | null;
  onPick: (id: string) => void;
  tables?: Record<string, number>;
  presence?: Record<string, RoomPresence>;
  disabled?: string[];
}) {
  return (
    <svg className="floorplan" viewBox="0 0 1200 780" role="group" aria-label="Casino floor plan">
      <defs>
                <pattern id="fpRoomCarpet" width="132" height="132" patternUnits="userSpaceOnUse">
          <rect width="132" height="132" fill="#171239" />
          <path d="M0 66 H132 M66 0 V132" stroke="rgba(226,200,148,0.10)" strokeWidth="1" />
          <path d="M66 18 L102 66 L66 114 L30 66 Z" fill="none" stroke="rgba(185,146,74,0.22)" strokeWidth="1.2" />
          <path d="M66 36 L88 66 L66 96 L44 66 Z" fill="rgba(185,146,74,0.12)" />
          <circle cx="66" cy="66" r="5" fill="rgba(226,200,148,0.28)" />
          <circle cx="12" cy="12" r="2" fill="rgba(226,200,148,0.18)" />
          <circle cx="120" cy="12" r="2" fill="rgba(226,200,148,0.18)" />
          <circle cx="12" cy="120" r="2" fill="rgba(226,200,148,0.18)" />
          <circle cx="120" cy="120" r="2" fill="rgba(226,200,148,0.18)" />
        </pattern>
        <pattern id="fpPathCarpet" width="88" height="48" patternUnits="userSpaceOnUse">
          <rect width="88" height="48" fill="#4c1424" />
          <rect x="3" y="3" width="82" height="42" fill="none" stroke="rgba(226,200,148,0.28)" strokeWidth="1" />
          <path d="M44 8 L68 24 L44 40 L20 24 Z" fill="none" stroke="rgba(240,213,154,0.36)" strokeWidth="1.2" />
          <circle cx="44" cy="24" r="3" fill="rgba(240,213,154,0.38)" />
          <circle cx="10" cy="24" r="1.5" fill="rgba(240,213,154,0.25)" />
          <circle cx="78" cy="24" r="1.5" fill="rgba(240,213,154,0.25)" />
        </pattern>
        <linearGradient id="fpWood" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#241408" />
          <stop offset="38%" stopColor="#120903" />
          <stop offset="62%" stopColor="#1d1107" />
          <stop offset="100%" stopColor="#0b0703" />
        </linearGradient>
        <radialGradient id="fpVignette" cx="50%" cy="44%" r="76%">
          <stop offset="52%" stopColor="#000000" stopOpacity="0" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.62" />
        </radialGradient>
        <linearGradient id="fpCarpetEdge" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0b0d0e" />
          <stop offset="100%" stopColor="#08090a" />
        </linearGradient>
      </defs>

      <rect x="0" y="0" width="1200" height="780" fill="url(#fpWood)" />
      <rect x="10" y="10" width="1180" height="760" fill="none" stroke="rgba(226,200,148,0.24)" />
      <rect x="22" y="24" width="1156" height="712" fill="url(#fpRoomCarpet)" />
      <rect x="22" y="24" width="1156" height="712" fill="url(#fpVignette)" pointerEvents="none" />

      {ROOMS.map((room, index) => {
        const b = inset(BOX[room.id], 7);
        const count = tables?.[room.id] ?? 0;
        const people = presence?.[room.id]?.members ?? [];
        const spots = seatSpots(room.id, b, Math.max(people.length, 1));
        const closed = !!disabled?.includes(room.id);
        return (
          <g
            key={room.id}
            className={`fp-room${active === room.id ? " is-active" : ""}${closed ? " is-closed" : ""}`}
            style={{ animationDelay: `${index * 55}ms` }}
            onClick={() => onPick(room.id)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onPick(room.id);
              }
            }}
            role="button"
            tabIndex={0}
            aria-label={`${room.name} — ${closed ? "closed in this party" : room.note}`}
          >
            <rect x={b.x} y={b.y} width={b.w} height={b.h} className="fp-hit" />
            <rect x={b.x + 2} y={b.y + 2} width={b.w - 4} height={b.h - 4} rx={8} className="fp-room-carpet" />
            <rect x={b.x + 4} y={b.y + 4} width={b.w - 8} height={b.h - 8} className="fp-zone" />
            <Decor id={room.id} b={b} />
            {people.map((p, i) => (
              <SeatAvatar key={`${p.name}-${i}`} x={(spots[i] ?? spots[0]).x} y={(spots[i] ?? spots[0]).y} person={p} id={`fpav-${room.id}-${i}`} />
            ))}

            <text x={b.x + 20} y={b.y + b.h - 47} className="fp-numeral">
              {room.numeral}
            </text>
            <text x={b.x + 20} y={b.y + b.h - 22} className="fp-room-name">
              {room.name}
            </text>
            <text x={b.x + b.w - 20} y={b.y + b.h - 22} textAnchor="end" className="fp-room-note">
              {closed ? "Closed" : room.note}
            </text>

            {count > 0 && (
              <g>
                <circle cx={b.x + 23} cy={b.y + 21} r={3} className="fp-live-dot" />
                <text x={b.x + 32} y={b.y + 24} className="fp-live-count">
                  {count} {count === 1 ? "table" : "tables"}
                </text>
              </g>
            )}

            {people.length > 0 && <Presence b={b} people={people} table={presence?.[room.id]?.table} />}
          </g>
        );
      })}

      <g pointerEvents="none" aria-hidden="true">
        {[400, 732].map((x) => (
          <g key={`v${x}`}>
            <rect x={x} y={24} width={20} height={712} fill="url(#fpPathCarpet)" className="fp-path" />
            <line x1={x} y1={24} x2={x} y2={736} className="fp-path-edge" />
            <line x1={x + 20} y1={24} x2={x + 20} y2={736} className="fp-path-edge" />
          </g>
        ))}
        {[257, 483].map((y) => (
          <g key={`h${y}`}>
            <rect x={22} y={y} width={1156} height={20} fill="url(#fpPathCarpet)" className="fp-path" />
            <line x1={22} y1={y} x2={1178} y2={y} className="fp-path-edge" />
            <line x1={22} y1={y + 20} x2={1178} y2={y + 20} className="fp-path-edge" />
          </g>
        ))}
        {[410, 742].map((x) =>
          [266, 492].map((y) => (
            <g key={`${x}-${y}`}>
              <circle cx={x} cy={y} r={11} className="fp-path-joint" />
              <circle cx={x} cy={y} r={5} className="fp-path-medallion" />
            </g>
          ))
        )}
        <text x={410} y={610} textAnchor="middle" transform="rotate(-90 410 610)" className="fp-aisle-label">
          MAIN PROMENADE
        </text>
        <text x={742} y={170} textAnchor="middle" transform="rotate(-90 742 170)" className="fp-aisle-label">
          EAST PROMENADE
        </text>
        <text x={600} y={271} textAnchor="middle" className="fp-aisle-label">
          NORTH CROSS AISLE
        </text>
        <text x={600} y={497} textAnchor="middle" className="fp-aisle-label">
          SOUTH CROSS AISLE
        </text>
      </g>

      <text x="600" y="760" textAnchor="middle" className="fp-caption">
        PLAN OF THE FLOOR · 1:200 · SELECT AN AREA
      </text>
    </svg>
  );
}
