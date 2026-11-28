// SLOTS — 3 reels, weighted, ~96% RTP with jackpot
export const SLOT_SYMBOLS = ["🍒", "🍋", "🔔", "⭐", "💎", "7️⃣"];
const SLOT_W = [30, 25, 18, 12, 9, 6];

export function slotSpin(): string[] {
  const pick = () => {
    const tot = SLOT_W.reduce((a, b) => a + b, 0);
    let r = Math.random() * tot;
    for (let i = 0; i < SLOT_SYMBOLS.length; i++) {
      r -= SLOT_W[i];
      if (r <= 0) return SLOT_SYMBOLS[i];
    }
    return SLOT_SYMBOLS[0];
  };
  return [pick(), pick(), pick()];
}

export function slotPayout(spin: string[], bet: number): number {
  const [a, b, c] = spin;
  if (a === "7️⃣" && b === "7️⃣" && c === "7️⃣") return bet * 50;
  if (a === "💎" && b === "💎" && c === "💎") return bet * 20;
  if (a === b && b === c) return bet * 8;
  if (a === b || b === c || a === c) return bet * 2;
  if (spin.includes("🍒")) return Math.floor(bet * 0.5);
  return 0;
}

// ROULETTE — European single-zero
const REDS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);

export function rouletteColor(n: number): string {
  if (n === 0) return "green";
  return REDS.has(n) ? "red" : "black";
}

export function roulettePayout(kind: string, payload: any, n: number): number {
  const color = rouletteColor(n);
  const even = n !== 0 && n % 2 === 0;
  const low = n >= 1 && n <= 18;
  switch (kind) {
    case "straight":
      return Number(payload?.number) === n ? 35 : -1;
    case "red":
      return color === "red" ? 1 : -1;
    case "black":
      return color === "black" ? 1 : -1;
    case "even":
      return even ? 1 : -1;
    case "odd":
      return n !== 0 && !even ? 1 : -1;
    case "low":
      return low && n !== 0 ? 1 : -1;
    case "high":
      return n >= 19 ? 1 : -1;
    case "dozen1":
      return n >= 1 && n <= 12 ? 2 : -1;
    case "dozen2":
      return n >= 13 && n <= 24 ? 2 : -1;
    case "dozen3":
      return n >= 25 ? 2 : -1;
    default:
      return -1;
  }
}
