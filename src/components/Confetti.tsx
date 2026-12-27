"use client";
import { useMemo } from "react";
import type { CSSProperties } from "react";

const COLORS = ["#d6452d", "#f2a93b", "#4f7d3a", "#5a2a45", "#241c17"];

/** One-shot burst of paper confetti (pure CSS animation, removed from view when finished). */
export function Confetti({ pieces = 34 }: { pieces?: number }) {
  const items = useMemo(
    () => Array.from({ length: pieces }, (_, i) => ({
      left: 50 + (Math.random() - 0.5) * 18,
      dx: (Math.random() - 0.5) * 320,
      dy: 90 + Math.random() * 170,
      rot: Math.random() * 720 - 360,
      delay: Math.random() * 0.18,
      dur: 1.1 + Math.random() * 0.9,
      color: COLORS[i % COLORS.length],
      w: 6 + Math.random() * 6,
    })),
    [pieces],
  );
  return (
    <div className="tg-confetti" aria-hidden="true">
      {items.map((p, i) => (
        <span key={i} style={{ left: `${p.left}%`, width: p.w, height: p.w * 0.45, background: p.color, animationDelay: `${p.delay}s`, animationDuration: `${p.dur}s`, "--dx": `${p.dx}px`, "--dy": `${p.dy}px`, "--rot": `${p.rot}deg` } as CSSProperties} />
      ))}
    </div>
  );
}
