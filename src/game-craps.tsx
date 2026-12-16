import { useEffect, useState } from "react";
import {
  BET_MIN,
  BetBar,
  ChipMark,
  Console,
  Die,
  TableDefs,
  TableFrame,
  betProblem,
  chipClass,
  fmt,
  seatChips,
  sleep,
  useAct,
  type StageProps
} from "./game-shared";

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

export function CrapsStage({ table, meId, refresh }: StageProps) {
  const { busy, note, send, setNote } = useAct(table, refresh);
  const [amount, setAmount] = useState(25);
  const chips = seatChips(table, meId);
  const betNote = betProblem(amount, chips);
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
  const mineStakes = stakes.filter((s) => s.playerId === meId);
  const mineOpenTotal = mineStakes.reduce((sum, s) => sum + s.amount, 0);

  useEffect(() => {
    if (!rolling) setFaces(table.state?.dice || [1, 6]);
  }, [rolling, table.state?.dice?.[0], table.state?.dice?.[1]]);

  const placeKind = async (kind: CrapsZoneKind) => {
    if (rolling || busy) return;
    const problem = betProblem(amount, chips);
    if (problem) {
      setNote(problem);
      return;
    }
    setLastRoll(null);
    const r = await send("bet", { kind, amount });
    if (r?.result?.stake) setLastRoll(`${fmt(amount)} on ${kind.toUpperCase()} · waiting for the next roll`);
  };
  const place = () => placeKind("pass");

  const removeBets = async (all: boolean) => {
    if (rolling || busy || !mineStakes.length) return;
    const r = await send("remove-bet", all ? { all: true } : {});
    if (r?.result) {
      setLastRoll(null);
      setNote(`Removed ${r.result.removed} ${r.result.removed === 1 ? "bet" : "bets"} · ${fmt(r.result.refund)} chips back.`);
    }
  };

  const roll = async () => {
    if (rolling || busy) return;
    if (!hasLine) {
      const problem = betProblem(amount, chips);
      if (problem) {
        setNote(problem);
        return;
      }
      const placed = await send("bet", { kind: "pass", amount });
      if (!placed) return;
    }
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
        note={
          note ||
          (mineOpenTotal > 0 ? `${fmt(mineOpenTotal)} of open bets on the table · Undo or Clear before the next roll.` : null) ||
          (table.state?.history?.length ? `Last rolls · ${table.state.history.slice(0, 5).join(" · ")}` : null)
        }
      >
        <BetBar value={amount} onChange={setAmount} disabled={rolling} available={chips} />
        <button className="g-btn ghost" onClick={() => removeBets(false)} disabled={rolling || busy || !mineStakes.length}>
          Undo bet
        </button>
        <button className="g-btn ghost" onClick={() => removeBets(true)} disabled={rolling || busy || !mineStakes.length}>
          Clear my bets
        </button>
        <button className="g-btn ghost" onClick={place} disabled={rolling || busy || !!betNote}>
          {amount < BET_MIN ? "Pick chips to bet" : amount > chips ? "Not enough chips" : `Pass line · ${fmt(amount)}`}
        </button>
        <button className="g-btn gold" onClick={roll} disabled={rolling || busy}>
          {rolling ? "Rolling…" : "Roll the dice"}
        </button>
      </Console>
    </div>
  );
}
