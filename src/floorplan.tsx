/** Top-down plan of the floor. Rooms are drawn to scale, labelled, and clickable. */

export type Room = {
  id: string;
  numeral: string;
  name: string;
  note: string;
  blurb: string;
  stakes: string;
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

const BOX: Record<string, Box> = {
  slots: { x: 44, y: 52, w: 352, h: 196 },
  roulette: { x: 428, y: 52, w: 300, h: 196 },
  craps: { x: 760, y: 52, w: 396, h: 196 },
  blackjack: { x: 44, y: 282, w: 300, h: 190 },
  baccarat: { x: 376, y: 282, w: 352, h: 190 },
  poker: { x: 760, y: 282, w: 396, h: 190 },
  videopoker: { x: 44, y: 506, w: 520, h: 204 },
  keno: { x: 596, y: 506, w: 560, h: 204 }
};

function SlotsDecor({ b }: { b: Box }) {
  const machines = [];
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 7; col++) {
      const x = b.x + 22 + col * 45;
      const y = b.y + 34 + row * 34;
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
  const cy = b.y + 92;
  return (
    <g>
      <ellipse cx={cx} cy={cy} rx={94} ry={46} className="fp-table" />
      <ellipse cx={cx} cy={cy} rx={70} ry={32} className="fp-table-inner" />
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
  const cy = b.y + 92;
  return (
    <g>
      <ellipse cx={cx} cy={cy} rx={124} ry={50} className="fp-table" />
      <ellipse cx={cx} cy={cy} rx={96} ry={34} className="fp-table-inner" />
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
        const cx = b.x + 56 + i * 94;
        const cy = b.y + 82;
        return (
          <g key={i}>
            <ellipse cx={cx} cy={cy} rx={46} ry={30} className="fp-table" />
            <rect x={cx - 16} y={cy - 22} width={12} height={17} rx={1} className="fp-card" transform={`rotate(-9 ${cx - 10} ${cy - 14})`} />
            <rect x={cx - 2} y={cy - 24} width={12} height={17} rx={1} className="fp-card" transform={`rotate(7 ${cx + 4} ${cy - 16})`} />
            <path d={`M ${cx - 46} ${cy + 30} A 46 30 0 0 0 ${cx + 46} ${cy + 30}`} className="fp-table-inner" fill="none" />
          </g>
        );
      })}
    </g>
  );
}

function BaccaratDecor({ b }: { b: Box }) {
  const cx = b.x + b.w / 2;
  const cy = b.y + 84;
  return (
    <g>
      <ellipse cx={cx} cy={cy} rx={116} ry={52} className="fp-table" />
      <ellipse cx={cx} cy={cy} rx={88} ry={36} className="fp-table-inner" />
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
        const cx = b.x + 118 + i * 160;
        const cy = b.y + 84;
        return (
          <g key={i}>
            <ellipse cx={cx} cy={cy} rx={66} ry={38} className="fp-table" />
            <ellipse cx={cx} cy={cy} rx={44} ry={24} className="fp-table-inner" />
            {[-24, -8, 8, 24].map((dx, j) => (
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
      {Array.from({ length: 7 }, (_, i) => (
        <g key={i}>
          <rect x={b.x + 26 + i * 68} y={b.y + 34} width={44} height={28} rx={1} className="fp-object" />
          <rect x={b.x + 32 + i * 68} y={b.y + 40} width={32} height={16} rx={1} className="fp-object-detail" />
        </g>
      ))}
      <rect x={b.x + 26} y={b.y + 116} width={b.w - 52} height={10} className="fp-counter" />
      {Array.from({ length: 9 }, (_, i) => (
        <circle key={i} cx={b.x + 46 + i * 60} cy={b.y + 140} r={7} className="fp-stool" />
      ))}
    </g>
  );
}

function KenoDecor({ b }: { b: Box }) {
  const cx = b.x + b.w / 2;
  const cy = b.y + 86;
  return (
    <g>
      <circle cx={cx} cy={cy} r={62} className="fp-table" />
      <circle cx={cx} cy={cy} r={44} className="fp-table-inner" />
      {Array.from({ length: 20 }, (_, i) => {
        const a = (i / 20) * Math.PI * 2 - Math.PI / 2;
        return (
          <circle
            key={i}
            cx={cx + Math.cos(a) * 53}
            cy={cy + Math.sin(a) * 53}
            r={2.2}
            className={i % 4 === 0 ? "fp-object-dot-lit" : "fp-object-dot"}
          />
        );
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

export function FloorPlan({
  active,
  onPick,
  tables
}: {
  active: string | null;
  onPick: (id: string) => void;
  tables?: Record<string, number>;
}) {
  return (
    <svg className="floorplan" viewBox="0 0 1200 760" role="group" aria-label="Casino floor plan">
      <defs>
        <radialGradient id="fpFelt" cx="50%" cy="45%" r="70%">
          <stop offset="0%" stopColor="#11503c" />
          <stop offset="62%" stopColor="#0a3427" />
          <stop offset="100%" stopColor="#061d15" />
        </radialGradient>
        <linearGradient id="fpCarpet" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0b0d0e" />
          <stop offset="100%" stopColor="#08090a" />
        </linearGradient>
      </defs>

      <rect x="0" y="0" width="1200" height="760" fill="url(#fpCarpet)" />
      <rect x="22" y="24" width="1156" height="712" className="fp-wall" />

      {[410, 742].map((x) => (
        <line key={x} x1={x} y1="36" x2={x} y2="724" className="fp-aisle" />
      ))}
      {[266, 492].map((y) => (
        <line key={y} x1="36" y1={y} x2="1164" y2={y} className="fp-aisle" />
      ))}

      {ROOMS.map((room) => {
        const b = BOX[room.id];
        const count = tables?.[room.id] ?? 0;
        return (
          <g
            key={room.id}
            className={`fp-room${active === room.id ? " is-active" : ""}`}
            onClick={() => onPick(room.id)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onPick(room.id);
              }
            }}
            role="button"
            tabIndex={0}
            aria-label={`${room.name} — ${room.note}`}
          >
            <rect x={b.x} y={b.y} width={b.w} height={b.h} className="fp-hit" />
            <rect x={b.x} y={b.y} width={b.w} height={b.h} className="fp-room-felt" fill="url(#fpFelt)" />
            <rect x={b.x + 10} y={b.y + 10} width={b.w - 20} height={b.h - 20} className="fp-inlay" />
            <Decor id={room.id} b={b} />

            <text x={b.x + 20} y={b.y + b.h - 47} className="fp-numeral">
              {room.numeral}
            </text>
            <text x={b.x + 20} y={b.y + b.h - 22} className="fp-room-name">
              {room.name}
            </text>
            <text x={b.x + b.w - 20} y={b.y + b.h - 22} textAnchor="end" className="fp-room-note">
              {room.note}
            </text>

            {count > 0 && (
              <g>
                <circle cx={b.x + b.w - 26} cy={b.y + 26} r={4} className="fp-live-dot" />
                <text x={b.x + b.w - 36} y={b.y + 30} textAnchor="end" className="fp-live-count">
                  {count} {count === 1 ? "table" : "tables"}
                </text>
              </g>
            )}
          </g>
        );
      })}

      <g className="fp-medallion" aria-hidden="true">
        <circle cx="600" cy="267" r="11" />
        <text x="600" y="271" textAnchor="middle">
          CS
        </text>
      </g>
      <text x="600" y="742" textAnchor="middle" className="fp-caption">
        PLAN OF THE FLOOR · 1:200 · SELECT A ROOM
      </text>
    </svg>
  );
}
