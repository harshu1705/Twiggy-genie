"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { readSse } from "@/lib/sse";
import { Confetti } from "./Confetti";
import { HouseIcon, PotIcon, Scooter } from "./icons";
import { useEased } from "./Money";
import type { Order } from "./types";

const STAGES = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"] as const;
const NICE: Record<string, string> = { PLACED: "Order in", ACCEPTED: "Accepted", PREPARING: "Cooking", OUT_FOR_DELIVERY: "On the way", DELIVERED: "Delivered", CANCELLED: "Cancelled" };
const ROUTE = "M30 72 C 80 14, 130 104, 184 54 S 262 22, 290 44";

/** Progress along the route for each status (the rider only rides during OUT_FOR_DELIVERY). */
function progressFor(o: Order): number {
  switch (o.status) {
    case "PLACED": return 0;
    case "ACCEPTED": return 0.03;
    case "PREPARING": return 0.08;
    case "OUT_FOR_DELIVERY": {
      const total = Math.max(1, o.eta_minutes);
      return 0.15 + 0.8 * Math.min(1, Math.max(0, 1 - o.eta_remaining_minutes / total));
    }
    case "DELIVERED": return 1;
    default: return 0;
  }
}

export function OrderTracker({ order, token, onChange }: { order: Order; token: string; onChange: (o: Order) => void }) {
  const pathRef = useRef<SVGPathElement>(null);
  const riderRef = useRef<SVGGElement>(null);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState("");
  const [burst, setBurst] = useState(true);
  const p = useEased(progressFor(order), 1400);
  const finished = order.status === "DELIVERED" || order.status === "CANCELLED";

  useEffect(() => { const t = setTimeout(() => setBurst(false), 2600); return () => clearTimeout(t); }, []);

  useEffect(() => {
    const path = pathRef.current;
    const rider = riderRef.current;
    if (!path || !rider) return;
    const len = path.getTotalLength();
    const here = path.getPointAtLength(len * p);
    const ahead = path.getPointAtLength(Math.min(len, len * p + 2));
    const angle = (Math.atan2(ahead.y - here.y, ahead.x - here.x) * 180) / Math.PI;
    rider.setAttribute("transform", `translate(${here.x} ${here.y}) rotate(${Math.abs(angle) > 80 ? 0 : angle / 3})`);
  }, [p]);

  useEffect(() => {
    let stop = false;
    (async () => {
      try {
        const res = await fetch(`/api/orders/${order.order_id}/events`, { headers: { Authorization: `Bearer ${token}` } });
        await readSse(res, (e) => { const ev = e as { type: string; order?: Order }; if (!stop && ev.type === "status" && ev.order) onChange(ev.order); });
      } catch { /* the user can still ask Genie for the status */ }
    })();
    return () => { stop = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order.order_id, token]);

  async function cancel() {
    setCancelling(true); setError("");
    try {
      const res = await fetch(`/api/orders/${order.order_id}/cancel`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
      const json = await res.json();
      if (res.ok) onChange(json); else setError(json?.error?.message ?? "Could not cancel");
    } catch { setError("Could not reach the server"); } finally { setCancelling(false); }
  }

  const stageIndex = useMemo(() => Math.max(0, STAGES.indexOf(order.status as (typeof STAGES)[number])), [order.status]);
  const cancelled = order.status === "CANCELLED";

  return (
    <section className={`tg-track ${cancelled ? "cancelled" : ""}`} aria-label="Order tracking" aria-live="polite">
      {burst && !cancelled && <Confetti />}
      <header>
        <div><span className="tg-receipt-kicker">{cancelled ? "Cancelled" : finished ? "Delivered" : "Live order"}</span><h3>{order.restaurant.name}</h3></div>
        <span className="tg-badge">{NICE[order.status] ?? order.status}</span>
      </header>

      <svg className="tg-route" viewBox="0 0 320 118" role="img" aria-label={`Rider progress: ${NICE[order.status] ?? order.status}`}>
        <path d={ROUTE} className="bed" ref={pathRef} />
        <path d={ROUTE} className="trail" pathLength={1} style={{ strokeDasharray: `${p} 1.01` }} />
        <g transform="translate(6 60)"><foreignObject width="40" height="40"><div className="tg-pin"><PotIcon size={30} /></div></foreignObject></g>
        <g transform="translate(272 24)"><foreignObject width="42" height="42"><div className="tg-pin"><HouseIcon size={32} /></div></foreignObject></g>
        {!cancelled && (
          <g ref={riderRef} transform="translate(30 72)" className={order.status === "OUT_FOR_DELIVERY" ? "tg-rider riding" : "tg-rider"}>
            <foreignObject x="-22" y="-34" width="48" height="40"><div><Scooter size={44} /></div></foreignObject>
          </g>
        )}
      </svg>

      <ol className="tg-steps">
        {STAGES.map((s, i) => (
          <li key={s} className={cancelled ? "" : i < stageIndex ? "done" : i === stageIndex ? "now" : ""}>
            <span className="dot" /><span className="lbl">{NICE[s]}</span>
          </li>
        ))}
      </ol>

      <p className="tg-track-meta">
        ₹{order.total} · {finished ? (cancelled ? "this order was cancelled" : "enjoy your meal") : `about ${order.eta_remaining_minutes} min left`}
      </p>
      <ul className="tg-times">{order.timeline.map((t) => <li key={t.status}>{NICE[t.status] ?? t.status} <time>{new Date(t.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</time></li>)}</ul>
      {error && <p role="alert" className="tg-note strong">{error}</p>}
      {(order.status === "PLACED" || order.status === "ACCEPTED") && (
        <button className="tg-btn danger" onClick={cancel} disabled={cancelling}>{cancelling ? "Cancelling…" : "Cancel order"}</button>
      )}
    </section>
  );
}
