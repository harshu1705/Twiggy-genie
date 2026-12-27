"use client";
import type { CSSProperties } from "react";
import type { Trace } from "./types";

const LABEL: Record<string, string> = {
  search_restaurants: "Scouting menus",
  get_menu: "Reading the menu",
  add_to_cart: "Adding to cart",
  view_cart: "Checking the cart",
  preview_order: "Writing up the bill",
  place_order: "Sending to the kitchen",
  track_order: "Locating the rider",
  cancel_order: "Cancelling",
};

const brief = (args: Record<string, unknown>): string => {
  const entries = Object.entries(args).filter(([, v]) => v !== undefined && v !== "");
  if (entries.length === 0) return "no arguments";
  return entries.map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join("/") : String(v)}`).join(" · ").slice(0, 110);
};

/** Every tool call becomes a kitchen order ticket that gets stamped when it finishes. */
export function Tickets({ trace, live }: { trace: Trace[]; live: boolean }) {
  if (trace.length === 0) return null;
  return (
    <details className="tg-rail" open={live}>
      <summary>
        <span className="tg-rail-title">Kitchen tickets</span>
        <span className="tg-rail-count">{trace.length}</span>
      </summary>
      <ol className="tg-tickets">
        {trace.map((t, i) => (
          <li key={`${t.id}-${t.name}-${i}`} className="tg-ticket" style={{ "--tilt": `${((i % 3) - 1) * 1.1}deg`, "--i": i } as CSSProperties}>
            <div className="tg-ticket-head">
              <span className="tg-ticket-no">No. {String(i + 1).padStart(2, "0")}</span>
              <b>{LABEL[t.name] ?? t.name}</b>
            </div>
            <code className="tg-ticket-args">{brief(t.args)}</code>
            {t.ok === undefined ? (
              <span className="tg-ticket-wait"><i /><i /><i /></span>
            ) : (
              <span className={`tg-stamp ${t.ok ? "ok" : "no"}`}>{t.ok ? "DONE" : "REFUSED"}</span>
            )}
            {t.summary && <small className={t.ok ? "" : "bad"}>{t.summary}</small>}
          </li>
        ))}
      </ol>
    </details>
  );
}
