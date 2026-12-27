"use client";
import { useEffect, useRef, useState } from "react";

/** Eases a number toward its target (used for totals that "tick" instead of jumping). */
export function useEased(target: number, ms = 550): number {
  const [value, setValue] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const start = performance.now();
    const origin = from.current;
    let raf = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      const eased = 1 - Math.pow(1 - t, 3);
      const v = origin + (target - origin) * eased;
      from.current = v;
      setValue(v);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return value;
}

export function Money({ value, className }: { value: number; className?: string }) {
  const v = useEased(value);
  return <span className={`tg-num ${className ?? ""}`}>₹{Math.round(v)}</span>;
}
