// POKER — 5-card eval (simplified categories)
export function pokerRank(cards: string[]): { cat: number; tie: number[] } {
  const vals = cards.map((c) => {
    const r = c.slice(0, -1);
    return r === "A" ? 14 : r === "K" ? 13 : r === "Q" ? 12 : r === "J" ? 11 : parseInt(r, 10);
  });
  const suits = cards.map((c) => c.slice(-1));
  const flush = suits.every((s) => s === suits[0]);
  const sorted = [...vals].sort((a, b) => b - a);
  const counts = new Map<number, number>();
  for (const v of vals) counts.set(v, (counts.get(v) ?? 0) + 1);
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const uniq = [...new Set(sorted)].sort((a, b) => b - a);
  let straightHigh = 0;
  if (uniq.length === 5) {
    if (uniq[0] - uniq[4] === 4) straightHigh = uniq[0];
    if (uniq.join(",") === "14,5,4,3,2") straightHigh = 5;
  }
  if (flush && straightHigh) return { cat: 8, tie: [straightHigh] };
  if (groups[0][1] === 4) return { cat: 7, tie: [groups[0][0], groups[1][0]] };
  if (groups[0][1] === 3 && groups[1][1] === 2) return { cat: 6, tie: [groups[0][0], groups[1][0]] };
  if (flush) return { cat: 5, tie: sorted };
  if (straightHigh) return { cat: 4, tie: [straightHigh] };
  if (groups[0][1] === 3) return { cat: 3, tie: [groups[0][0], ...sorted.filter((v) => v !== groups[0][0])] };
  if (groups[0][1] === 2 && groups[1][1] === 2) return { cat: 2, tie: [Math.max(groups[0][0], groups[1][0]), Math.min(groups[0][0], groups[1][0]), sorted.find((v) => v !== groups[0][0] && v !== groups[1][0])!] };
  if (groups[0][1] === 2) return { cat: 1, tie: [groups[0][0], ...sorted.filter((v) => v !== groups[0][0])] };
  return { cat: 0, tie: sorted };
}

export function compareRanks(a: { cat: number; tie: number[] }, b: { cat: number; tie: number[] }): number {
  if (a.cat !== b.cat) return a.cat > b.cat ? 1 : -1;
  const len = Math.max(a.tie.length, b.tie.length);
  for (let i = 0; i < len; i++) {
    const x = a.tie[i] ?? 0;
    const y = b.tie[i] ?? 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}

export function best5(seven: string[]): { cat: number; tie: number[]; hand: string[] } {
  let best: any = null;
  for (let a = 0; a < 7; a++)
    for (let b = a + 1; b < 7; b++)
      for (let c = b + 1; c < 7; c++)
        for (let d = c + 1; d < 7; d++)
          for (let e = d + 1; e < 7; e++) {
            const h = [seven[a], seven[b], seven[c], seven[d], seven[e]];
            const r = pokerRank(h);
            if (!best || compareRanks(r, best) > 0) best = { ...r, hand: h };
          }
  return best;
}

export const POKER_NAMES = ["high card", "pair", "two pair", "three of a kind", "straight", "flush", "full house", "four of a kind", "straight flush"];
