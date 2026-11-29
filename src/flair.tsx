import { useEffect, useRef, useState } from "react";

/** A balance that counts to its new value instead of jumping. */
export function AnimatedNumber({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  const prev = useRef(value);

  useEffect(() => {
    const from = prev.current;
    const to = value;
    prev.current = value;
    if (from === to) return;
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / 650);
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(Math.round(from + (to - from) * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  return <>{shown.toLocaleString()}</>;
}

export type Win = { id: number; amount: number; game: string };

/** A short gold burst when the house pays. */
export function Celebration({ win }: { win: Win | null }) {
  if (!win) return null;
  return (
    <div className="celebrate" key={win.id} aria-live="polite">
      <div className="celebrate-glow" />
      <div className="celebrate-copy">
        <span className="celebrate-kicker">{win.game}</span>
        <strong>Win</strong>
        <span className="celebrate-amount">+{win.amount.toLocaleString()}</span>
      </div>
      <div className="celebrate-pieces" aria-hidden="true">
        {Array.from({ length: 28 }, (_, i) => {
          const a = (i / 28) * Math.PI * 2;
          const dist = 160 + (i % 5) * 70;
          return (
            <span
              key={i}
              className={`piece p${i % 4}`}
              style={{
                ["--dx" as any]: `${Math.cos(a) * dist}px`,
                ["--dy" as any]: `${Math.sin(a) * dist * 0.7}px`,
                animationDelay: `${(i % 6) * 70}ms`,
                animationDuration: `${1100 + (i % 4) * 260}ms`
              }}
            />
          );
        })}
      </div>
    </div>
  );
}
