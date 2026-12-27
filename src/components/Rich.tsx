import type { ReactNode } from "react";

/** Tiny markdown: **bold**, `code`, and "- " bullets. Nothing else, nothing risky (no raw HTML). */
export function Rich({ text }: { text: string }) {
  return (
    <div className="tg-rich">
      {text.split("\n").map((line, i) => {
        if (!line.trim()) return <div key={i} className="tg-gap" />;
        const bullet = line.startsWith("- ");
        const parts = (bullet ? line.slice(2) : line).split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
        const nodes: ReactNode[] = parts.map((p, j) =>
          p.startsWith("**") ? <strong key={j}>{p.slice(2, -2)}</strong> : p.startsWith("`") ? <code key={j}>{p.slice(1, -1)}</code> : <span key={j}>{p}</span>,
        );
        return <p key={i} className={bullet ? "tg-bullet" : undefined}>{nodes}</p>;
      })}
    </div>
  );
}
