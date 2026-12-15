"use client";
import { useEffect, useState } from "react";
import { formatElapsed } from "@/lib/orderTiming";
import { cn } from "./ui";

/* One shared 1s ticker for every timer on the board, so a screen full of
 * order cards re-renders in lockstep instead of running N intervals. */
const listeners = new Set<(now: number) => void>();
let ticker: ReturnType<typeof setInterval> | null = null;

export function useNow(active = true): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const fn = (t: number) => setNow(t);
    listeners.add(fn);
    setNow(Date.now());
    if (!ticker) {
      ticker = setInterval(() => {
        const t = Date.now();
        listeners.forEach((l) => l(t));
      }, 1000);
    }
    return () => {
      listeners.delete(fn);
      if (!listeners.size && ticker) {
        clearInterval(ticker);
        ticker = null;
      }
    };
  }, [active]);
  return now;
}

/** Animated elapsed-time counter: digits tick every second with a small
 *  pop on the seconds, so "how long has this been cooking" reads at a
 *  glance without mental arithmetic. */
export default function ElapsedTimer({
  elapsedSec,
  className,
}: {
  elapsedSec: number;
  className?: string;
}) {
  const text = formatElapsed(elapsedSec);
  const head = text.slice(0, -1);
  const lastDigit = text.slice(-1);
  return (
    <span
      className={cn("font-extrabold tabular-nums tracking-tight", className)}
      aria-label={`Elapsed ${text}`}
    >
      {head}
      <span key={lastDigit + String(Math.floor(elapsedSec / 10))} className="timer-digit">
        {lastDigit}
      </span>
    </span>
  );
}
