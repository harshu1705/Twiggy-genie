// src/domain/lifecycle.ts
// Order status is a pure function of time, so no background worker is needed
// (serverless has none). Same inputs always give the same status.

export const STATUS_FLOW = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
] as const;
export type FlowStatus = (typeof STATUS_FLOW)[number];
export type OrderStatus = FlowStatus | "CANCELLED";

export interface LifecycleParams {
  placedAt: Date;
  now: Date;
  cancelledAt?: Date | null;
  prepMinutes: number;
  travelMinutes: number;
  stageSeconds: number; // demo speed: seconds per basic stage
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Seconds after placement at which each stage begins. */
export function buildTimeline(
  prepMinutes: number,
  travelMinutes: number,
  stageSeconds: number,
): Record<FlowStatus, number> {
  const S = stageSeconds;
  const secondsPerMinute = S / 10;
  const prepSec = clamp(Math.round(prepMinutes * secondsPerMinute), S, 6 * S);
  const travelSec = clamp(Math.round(travelMinutes * secondsPerMinute), S, 6 * S);
  const preparing = 2 * S;
  const out = preparing + prepSec;
  return {
    PLACED: 0,
    ACCEPTED: S,
    PREPARING: preparing,
    OUT_FOR_DELIVERY: out,
    DELIVERED: out + travelSec,
  };
}

function elapsedSeconds(p: LifecycleParams): number {
  return Math.max(0, (p.now.getTime() - p.placedAt.getTime()) / 1000);
}

function isCancelled(p: LifecycleParams): boolean {
  return !!p.cancelledAt && p.cancelledAt.getTime() <= p.now.getTime();
}

export function statusAt(p: LifecycleParams): OrderStatus {
  if (isCancelled(p)) return "CANCELLED";
  const timeline = buildTimeline(p.prepMinutes, p.travelMinutes, p.stageSeconds);
  const elapsed = elapsedSeconds(p);
  let current: FlowStatus = "PLACED";
  for (const s of STATUS_FLOW) if (elapsed >= timeline[s]) current = s;
  return current;
}

/** Every stage reached so far, with its timestamp (used to log order_events). */
export function transitionsReached(p: LifecycleParams): { status: FlowStatus; at: Date }[] {
  const timeline = buildTimeline(p.prepMinutes, p.travelMinutes, p.stageSeconds);
  const elapsed = elapsedSeconds(p);
  const out: { status: FlowStatus; at: Date }[] = [];
  for (const s of STATUS_FLOW) {
    if (elapsed < timeline[s]) break;
    const at = new Date(p.placedAt.getTime() + timeline[s] * 1000);
    if (p.cancelledAt && at.getTime() >= p.cancelledAt.getTime()) break;
    out.push({ status: s, at });
  }
  return out;
}

export function canCancel(status: OrderStatus): boolean {
  return status === "PLACED" || status === "ACCEPTED";
}

/** Remaining time shown to the user: the unfinished share of the timeline times the quoted ETA. */
export function etaRemainingMinutes(p: LifecycleParams & { etaMinutes: number }): number {
  if (isCancelled(p)) return 0;
  const timeline = buildTimeline(p.prepMinutes, p.travelMinutes, p.stageSeconds);
  const total = timeline.DELIVERED;
  const left = Math.max(0, total - elapsedSeconds(p));
  return Math.ceil((left / total) * p.etaMinutes);
}
